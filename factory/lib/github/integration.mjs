// Optional Git-QA pipeline. It is deliberately conservative:
//   - plan is read-only,
//   - execution requires factory_trusted=1,
//   - every rebase happens in a throwaway worktree,
//   - only a new factory/integration/<branch> ref is pushed,
//   - main is never merged or force-pushed,
//   - a conflict is a team escalation, not a guessed edit.
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { DATA_DIR, all, get, run, tx } from '../db.mjs'
import { config, newId, nowIso } from '../store.mjs'
import { escalate } from '../escalations.mjs'
import { trace } from '../trace.mjs'
import { chooseRoute } from '../model-router.mjs'
import { chat } from '../llm.mjs'
import { repoById, worktreeSlug } from './store.mjs'
import { branchOverview, createPullRequest } from './service.mjs'

const execFileAsync = promisify(execFile)

export const RISK_LEVELS = Object.freeze([
  { level: 0, key: 'read_only', label: 'Lesen', auto: true },
  { level: 1, key: 'analysis', label: 'Analyse', auto: true },
  { level: 2, key: 'isolated_rebase', label: 'Rebase im Wegwerf-Worktree', auto: true },
  { level: 3, key: 'push_pr', label: 'Integrationsbranch + PR', auto: true, review: true },
  { level: 4, key: 'merge_force_delete', label: 'Merge/Force/Loeschen', auto: false, review: true },
  { level: 5, key: 'data_loss_unclear', label: 'Datenverlust, Richtung unklar', auto: false, block: true },
])

export function riskSpec(level) {
  return RISK_LEVELS.find((entry) => entry.level === Number(level)) || RISK_LEVELS[0]
}

export function riskForBranch(branch) {
  if (branch.isBase) return 0
  // A deletion in a feature branch is not a factory deletion: main stays
  // untouched and a human decides the PR. It only blocks when the direction is
  // unclear because the branch also conflicts with the baseline.
  if (Number(branch.deletedFiles) > 0 && branch.conflict) return 5
  if (branch.conflict) return 2
  if (Number(branch.ahead) > 0) return 3
  return 1
}

export function trustRepo(repoId, trusted) {
  const repo = repoById(repoId)
  run('UPDATE github_repos SET factory_trusted = ? WHERE id = ?', trusted ? 1 : 0, repo.id)
  return { ...repo, factory_trusted: trusted ? 1 : 0 }
}

export function repoTrust(repoId) {
  return Number(repoById(repoId).factory_trusted || 0) === 1
}

// Stage 3 (push + PR) gets a model review before anything leaves the machine.
// The review is not an "accept all": it must return a JSON verdict, and a
// timeout, a missing route or malformed JSON is a rejection. Stages 0-2 stay
// local; stages 4-5 never auto-approve.
export async function modelReview(run) {
  const task = [
    'Pruefe den folgenden Git-QA-Plan vor einem Push.',
    'Quellbranches duerfen beliebige gueltige Git-Namen haben. Gepusht wird nur der neue Zielbranch factory/integration/<branch>; danach wird ein PR gegen die Basis geoeffnet.',
    'Ein Push in einen neuen Integrationsbranch und ein PR loeschen keine Daten. main bleibt unveraendert.',
    'Blockiere nur, wenn der Push selbst unvermeidbar Daten loescht oder die Richtung trotz Kontext unklar ist. Ein Konflikt allein ist kein Datenverlust.',
    'Antworte ausschliesslich mit JSON: {"approved":boolean,"reason":"...","risks":["..."]}.',
    JSON.stringify({ base: run.baseBranch, branches: run.branches.map((row) => ({
      source: row.branch, target: `factory/integration/${row.branch}`,
      ahead: row.ahead, behind: row.behind, changedFiles: row.changedFiles,
      deletedFiles: row.deletedFiles, conflict: Boolean(row.conflict), risk: row.risk_level,
    })) }),
  ].join('\n')
  let selection = null
  try {
    selection = chooseRoute({ role: 'git-integrator', task, config, reserve: false })
  } catch {
    selection = null
  }
  if (!selection) return { approved: false, reason: 'Keine Modellroute fuer die Git-QA-Pruefung', risks: ['no_model_route'] }
  const response = await chat({
    config,
    messages: [
      { role: 'system', content: 'Du bist der Git-Integrator. Du pruefst Plaene, keine Diffs. Du erfindest keine Befunde. Antworte nur als JSON.' },
      { role: 'user', content: task },
    ],
    model: selection.model.id,
    providerId: selection.providerId,
    routes: selection.routes,
    maxSteps: 0,
    limitRpm: Number(config.rpmLimit || 40),
    role: 'git-integrator',
    jobId: null,
    sessionId: null,
    contract: null,
  })
  const match = String(response?.content || '').match(/\{[\s\S]*\}/)
  if (!match) return { approved: false, reason: 'Modellpruefung lieferte kein JSON', risks: ['invalid_review'] }
  let verdict
  try { verdict = JSON.parse(match[0]) } catch { return { approved: false, reason: 'Modellpruefung lieferte kein gueltiges JSON', risks: ['invalid_review'] } }
  return {
    approved: verdict.approved === true,
    reason: String(verdict.reason || '').slice(0, 2000),
    risks: Array.isArray(verdict.risks) ? verdict.risks.slice(0, 20).map((risk) => String(risk).slice(0, 300)) : [],
    provider: response.provider || selection.providerId,
    model: response.model || selection.model.id,
  }
}

function escalateBlocked(runRow) {
  for (const row of runRow.branches.filter((branch) => Number(branch.risk_level) >= 4)) {
    try {
      escalate({
        cause: `github.qa_blocked:${runRow.id}:${row.branch}`,
        evidence: JSON.stringify({
          runId: runRow.id, repo: runRow.plan?.fullName || runRow.repoId, branch: row.branch,
          riskLevel: row.risk_level, deletedFiles: row.deleted_files, conflict: Boolean(row.conflict),
        }),
        severity: 'high',
        owner: 'team',
        nextAction: `Frag das Team: Branch ${row.branch} gegen ${runRow.baseBranch} pruefen. Ohne Teamfreigabe kein Push und kein Reset.`,
      })
    } catch (error) {
      trace('github.qa.escalation_error', { runId: runRow.id, branch: row.branch, error: error.message })
    }
  }
}

export async function reviewIntegrationRun(id, { reviewFn = modelReview } = {}) {
  const runRow = getIntegrationRun(id)
  if (!runRow) throw Object.assign(new Error('Git-QA-Lauf unbekannt'), { code: 'not_found' })
  // Nur vor dem Start pruefen. Ein laufender oder abgeschlossener Lauf darf
  // nicht per Review wieder auf approved springen und ein zweites Mal pushen.
  if (!['planned', 'approved', 'needs_review'].includes(runRow.state)) {
    throw Object.assign(
      new Error(`Git-QA-Lauf ist im Zustand ${runRow.state} und kann nicht geprueft werden`),
      { code: 'conflict' },
    )
  }
  const risks = runRow.branches.map((row) => Number(row.risk_level) || 0)
  const maxRisk = risks.length ? Math.max(...risks) : 0
  if (maxRisk >= 4) {
    escalateBlocked(runRow)
    const branches = runRow.branches.filter((row) => Number(row.risk_level) >= 4).map((row) => row.branch)
    const level = maxRisk >= 5 ? 5 : 4
    const review = {
      approved: false,
      reason: level >= 5
        ? 'Stufe 5: Datenverlust und Konflikt sind zusammen nicht eindeutig. Das Team muss die Richtung entscheiden.'
        : 'Stufe 4: Merge, Force oder Loeschen ist nicht automatisch erlaubt. Das Team muss die Aktion freigeben.',
      risks: branches.map((branch) => 'blocked:' + branch),
      level,
    }
    run(
      'UPDATE github_integration_runs SET state = ?, review = ?, reviewed_at = ?, updated_at = ? WHERE id = ?',
      level >= 5 ? 'blocked' : 'needs_review',
      JSON.stringify(review).slice(0, 20000), nowIso(), nowIso(), id,
    )
    return getIntegrationRun(id)
  }
  let review = { approved: true, reason: 'Stufen 0-2 sind lokal und ohne Push', risks: [] }
  if (maxRisk === 3) {
    try {
      review = await reviewFn(runRow)
    } catch (error) {
      review = { approved: false, reason: `Modellpruefung fehlgeschlagen: ${String(error.message || error).slice(0, 500)}`, risks: ['review_error'] }
    }
  }
  const approved = review?.approved === true
  run(
    'UPDATE github_integration_runs SET state = ?, review = ?, reviewed_at = ?, updated_at = ? WHERE id = ?',
    approved ? 'approved' : 'needs_review',
    JSON.stringify(review || {}).slice(0, 20000), nowIso(), nowIso(), id,
  )
  await trace('github.qa.review', {
    runId: id, approved, maxRisk,
    reason: String(review?.reason || '').slice(0, 300),
    provider: review?.provider || null, model: review?.model || null,
  })
  return getIntegrationRun(id)
}

function branchRow(runId, branch, plan) {
  const risk = riskForBranch(branch)
  const ahead = Number(branch.ahead) || 0
  const state = risk >= 5 ? 'blocked' : risk === 2 ? 'needs_team' : risk >= 4 ? 'needs_review' : ahead === 0 ? 'skipped' : 'planned'
  return {
    runId,
    branch: branch.name,
    head: branch.head || '',
    ahead,
    behind: Number(branch.behind) || 0,
    changedFiles: Number(branch.changedFiles) || 0,
    deletedFiles: Number(branch.deletedFiles) || 0,
    conflict: branch.conflict ? 1 : 0,
    riskLevel: risk,
    action: risk >= 4 ? 'block' : branch.conflict ? 'conflict-review' : ahead === 0 ? 'skip' : 'rebase+pr',
    state,
    prNumber: null,
    error: '',
    updatedAt: nowIso(),
    plan,
  }
}

// Ein Deckel, eine Zahl. Vorher schnitt der Plan mit dem rohen `maxParallel`,
// meldete `min(3, …)` und die Ausfuehrung nahm `slice(0, 3)`: eine Welle konnte
// Branches enthalten, die nie einen Worktree bekamen, und die gemeldete Zahl
// war nicht die ausgefuehrte.
export const PARALLEL_CAP = 3

export function parallelCap(value) {
  const number = Number(value)
  return Math.max(1, Math.min(PARALLEL_CAP, Number.isFinite(number) && number > 0 ? number : PARALLEL_CAP))
}

// Eine gespeicherte Welle kann aus einem alten Plan laenger als der Deckel
// sein. Sie wird dann in Deckel-Stuecke geteilt; kein Branch faellt weg.
export function waveSegments(wave, cap = PARALLEL_CAP) {
  const rows = Array.isArray(wave) ? wave : []
  const size = parallelCap(cap)
  const segments = []
  for (let i = 0; i < rows.length; i += size) segments.push(rows.slice(i, i + size))
  return segments
}

// A plan is a snapshot, not a promise that the remote still looks the same.
// Each branch gets its own row so a later execution cannot silently drop one.
export async function buildIntegrationPlan(repoId, { maxParallel = 3, token, fetchImpl } = {}) {
  const parallel = parallelCap(maxParallel)
  const overview = await branchOverview(repoId, { token, fetchImpl })
  // Local-only branches cannot be rebased from origin/<branch>. They stay in
  // the overview, but the pipeline plan only contains remote material.
  const candidates = overview.branches.filter((branch) => !branch.isBase && branch.hasRemote && Number(branch.ahead) > 0)
  const planned = candidates.map((branch) => branchRow('', branch, 'plan'))
  // Clean work first, then conflicts. The order is deterministic: repository
  // owners can read it, and the push sequence is not a side effect of SQL.
  planned.sort((a, b) => a.riskLevel - b.riskLevel || b.ahead - a.ahead || a.branch.localeCompare(b.branch))
  const waves = []
  for (let i = 0; i < planned.length; i += parallel) waves.push(planned.slice(i, i + parallel).map((row) => row.branch))
  return {
    repoId: overview.repoId,
    fullName: overview.fullName,
    baseBranch: overview.baseBranch,
    maxParallel: parallel,
    branches: planned,
    waves,
    blocked: planned.filter((row) => row.riskLevel >= 4).map((row) => row.branch),
    needsTeam: planned.filter((row) => row.riskLevel === 2 || row.riskLevel >= 5).map((row) => row.branch),
    createdAt: nowIso(),
  }
}

export async function createIntegrationRun(repoId, { maxParallel = 3, token, fetchImpl } = {}) {
  const repo = repoById(repoId)
  const plan = await buildIntegrationPlan(repo.id, { maxParallel, token, fetchImpl })
  const id = newId('gitqa')
  const at = nowIso()
  tx(() => {
    run(
      `INSERT INTO github_integration_runs(id, repo_id, base_branch, state, max_parallel, plan, created_at, updated_at)
       VALUES (?, ?, ?, 'planned', ?, ?, ?, ?)`,
      id, repo.id, plan.baseBranch, plan.maxParallel, JSON.stringify(plan).slice(0, 200000), at, at,
    )
    for (const row of plan.branches) {
      run(
        `INSERT INTO github_integration_branches
         (run_id, branch, head, ahead, behind, changed_files, deleted_files, conflict,
          risk_level, action, state, error, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?)`,
        id, row.branch, row.head, row.ahead, row.behind, row.changedFiles, row.deletedFiles,
        row.conflict, row.riskLevel, row.action, row.state, at,
      )
    }
  })
  const created = getIntegrationRun(id)
  // Stufe 4/5 braucht keine Modellroute: die Entscheidung ist bereits klar
  // blockiert. Das Verdikt wird sofort gespeichert, damit die UI den Grund
  // zeigt, statt „Prüfung steht aus“ neben einem toten Startknopf zu stellen.
  if (plan.branches.some((row) => row.riskLevel >= 4)) return reviewIntegrationRun(id)
  return created
}

function mapRun(row) {
  if (!row) return null
  let plan = {}
  // Bestand: ein kaputter Plan faellt auf {}; die Zeile bleibt lesbar.
  try { plan = JSON.parse(row.plan || '{}') } catch {}
  return {
    id: row.id,
    repoId: row.repo_id,
    baseBranch: row.base_branch,
    state: row.state,
    maxParallel: Number(row.max_parallel),
    plan,
    review: (() => { try { return JSON.parse(row.review || '{}') } catch { return {} } })(),
    reviewedAt: row.reviewed_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    branches: all('SELECT * FROM github_integration_branches WHERE run_id = ? ORDER BY risk_level, branch', row.id),
  }
}

export function getIntegrationRun(id) {
  return mapRun(get('SELECT * FROM github_integration_runs WHERE id = ?', String(id || '')))
}

export function latestIntegrationRun(repoId) {
  const row = get(
    'SELECT * FROM github_integration_runs WHERE repo_id = ? ORDER BY created_at DESC, id DESC LIMIT 1',
    String(repoId || ''),
  )
  return mapRun(row)
}

async function git(args, cwd, { allowFailure = false, timeoutMs = 120000 } = {}) {
  try {
    const { stdout, stderr } = await execFileAsync('git', args, {
      cwd,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_PAGER: 'cat' },
      timeout: timeoutMs,
      windowsHide: true,
      maxBuffer: 32 * 1024 * 1024,
      encoding: 'utf8',
    })
    return { ok: true, stdout: String(stdout || '').trim(), stderr: String(stderr || '').trim() }
  } catch (error) {
    const result = { ok: false, stdout: String(error?.stdout || '').trim(), stderr: String(error?.stderr || '').trim() }
    if (!allowFailure) throw Object.assign(new Error(`git ${args[0]}: ${result.stderr || result.stdout || error.message}`), { code: 'github_git_error' })
    return result
  }
}

function setBranch(runId, branch, patch) {
  const fields = Object.keys(patch)
  if (!fields.length) return
  const values = fields.map((key) => patch[key])
  run(`UPDATE github_integration_branches SET ${fields.map((key) => `${key} = ?`).join(', ')}, updated_at = ? WHERE run_id = ? AND branch = ?`,
    ...values, nowIso(), runId, branch)
}

// Welche Integrations-Refs existieren schon auf dem Remote? Ein zweiter Lauf
// wuerde sie ueberschreiben; das ist ein Force-Push und braucht Zustimmung.
async function remoteIntegrationRefs(runRow, repo) {
  const names = runRow.branches.map((row) => `factory/integration/${row.branch}`)
  if (!names.length) return []
  const result = await git(['ls-remote', '--heads', 'origin', ...names], repo.local_path, { allowFailure: true })
  if (!result.ok) return []
  const existing = new Set()
  for (const line of String(result.stdout || '').split('\n')) {
    const ref = line.split('\t')[1] || ''
    if (ref.startsWith('refs/heads/')) existing.add(ref.slice('refs/heads/'.length))
  }
  return names.filter((name) => existing.has(name))
}

// Die Zustimmung nennt den zu ueberschreibenden Remote-Branch im Klartext.
// Sie liegt im Review desselben Laufs, damit ein zweiter Lauf sie nicht erbt.
export function approveForcePush(id, { branch, approvedBy = '' } = {}) {
  const runRow = getIntegrationRun(id)
  if (!runRow) throw Object.assign(new Error('Git-QA-Lauf unbekannt'), { code: 'not_found' })
  if (!['planned', 'approved', 'needs_review', 'needs_approval'].includes(runRow.state)) {
    throw Object.assign(
      new Error(`Git-QA-Lauf ist im Zustand ${runRow.state}; Force-Freigabe nicht mehr moeglich`),
      { code: 'conflict' },
    )
  }
  const wanted = String(branch || '').trim()
  const allowed = runRow.branches.map((row) => `factory/integration/${row.branch}`)
  if (!allowed.includes(wanted)) {
    throw Object.assign(
      new Error(`Branch ${wanted || '(leer)'} gehoert nicht zu diesem Lauf`),
      { code: 'bad_request', allowed },
    )
  }
  const review = { ...(runRow.review || {}) }
  const forcePush = Array.isArray(review.forcePush) ? review.forcePush.slice() : []
  if (!forcePush.includes(wanted)) forcePush.push(wanted)
  review.forcePush = forcePush
  review.forcePushBy = String(approvedBy || '').trim() || 'operator'
  review.forcePushAt = nowIso()
  // Der Modell-Review bleibt das Urteil; die Zustimmung schaltet nur den
  // Force-Teil frei. Ist der Lauf noch nicht modellfreigegeben, bleibt er es.
  const state = runRow.state === 'needs_approval' && review.approved === true ? 'approved' : runRow.state
  run('UPDATE github_integration_runs SET state = ?, review = ?, updated_at = ? WHERE id = ?',
    state, JSON.stringify(review).slice(0, 20000), nowIso(), id)
  return getIntegrationRun(id)
}

async function prepareBranch({ run, repo, branch, token, fetchImpl, forceBranches = [] }) {
  if (Number(branch.ahead) <= 0) {
    return { branch: branch.branch, state: 'skipped', error: 'Keine Commits gegen die Basis' }
  }
  if (branch.risk_level >= 4) {
    return { branch: branch.branch, state: 'needs_review', error: 'Merge/Force/Loeschen ist nicht automatisch erlaubt' }
  }
  if (branch.conflict) {
    return { branch: branch.branch, state: 'needs_team', error: 'Konflikt gegen die Basis; Teamentscheidung noetig' }
  }
  const temp = path.join(DATA_DIR, 'github', 'qa', run.id, worktreeSlug(branch.branch))
  const integrationBranch = `factory/integration/${branch.branch}`
  const added = await git(['worktree', 'add', '--detach', temp, `origin/${branch.branch}`], repo.local_path, { allowFailure: true })
  if (!added.ok) return { branch: branch.branch, state: 'failed', error: added.stderr || 'Worktree konnte nicht angelegt werden' }
  // `getIntegrationRun` liefert camelCase; die Zeile aus SQL traegt snake_case.
  // Vorher stand hier nur `run.base_branch` — die Ausfuehrung rebaste gegen
  // `origin/undefined` und meldete das als Konflikt.
  const base = run.baseBranch || run.base_branch
  let rebase = await git(['rebase', `origin/${base}`], temp, { allowFailure: true })
  if (!rebase.ok) {
    await git(['rebase', '--abort'], temp, { allowFailure: true })
    await git(['worktree', 'remove', '--force', temp], repo.local_path, { allowFailure: true })
    return { branch: branch.branch, state: 'needs_team', error: `Rebase-Konflikt; Worktree abgebrochen: ${String(rebase.stderr || rebase.stdout || '').slice(0, 300)}` }
  }
  const checkout = await git(['checkout', '-B', integrationBranch], temp, { allowFailure: true })
  if (!checkout.ok) {
    await git(['worktree', 'remove', '--force', temp], repo.local_path, { allowFailure: true })
    return { branch: branch.branch, state: 'failed', error: checkout.stderr || 'Integrationsbranch konnte nicht angelegt werden' }
  }
  // Standard ist ein normaler Push. Force ueberschreibt einen vorhandenen
  // Remote-Branch und laeuft nur, wenn `approveForcePush` genau diesen Ref
  // namentlich freigegeben hat.
  const force = forceBranches.includes(integrationBranch)
  const push = await git(
    force
      ? ['push', '--force-with-lease', 'origin', `HEAD:refs/heads/${integrationBranch}`]
      : ['push', 'origin', `HEAD:refs/heads/${integrationBranch}`],
    temp,
    { allowFailure: true },
  )
  await git(['worktree', 'remove', '--force', temp], repo.local_path, { allowFailure: true })
  if (!push.ok) return { branch: branch.branch, state: 'failed', error: push.stderr || 'Push abgelehnt' }
  let pr = null
  try {
    pr = await createPullRequest(repo.id, {
      token, fetchImpl, head: integrationBranch, base: run.base_branch,
      title: `Integration: ${branch.branch} → ${run.base_branch}`,
      body: `Automatisch vorbereitet von der Factory Git-QA-Pipeline.\n\nQuelle: ${branch.branch}\nBasis: ${run.base_branch}\nRisiko: ${riskSpec(branch.risk_level).label}`,
    })
  } catch (error) {
    return { branch: branch.branch, state: 'failed', error: `Push ok, PR fehlgeschlagen: ${error.message}` }
  }
  return { branch: branch.branch, state: 'complete', prNumber: pr.number || null, error: '' }
}

// Execution is opt-in at the repository level. The original branch is never
// touched; a new integration branch is the only thing pushed.
export async function startIntegrationRun(id, { token, fetchImpl, reviewFn = modelReview } = {}) {
  let runRow = getIntegrationRun(id)
  if (!runRow) throw Object.assign(new Error('Git-QA-Lauf unbekannt'), { code: 'not_found' })
  const repo = repoById(runRow.repoId)
  if (Number(repo.factory_trusted || 0) !== 1) {
    throw Object.assign(new Error('GitHub ist diesem Repository nicht anvertraut; Plan bleibt read-only'), { code: 'github_trust_required' })
  }
  if (!['planned', 'approved', 'needs_review'].includes(runRow.state)) {
    throw Object.assign(new Error('Lauf ist nicht mehr im Planstatus'), { code: 'conflict' })
  }
  if (runRow.state !== 'approved') {
    runRow = await reviewIntegrationRun(id, { reviewFn })
    if (runRow.state !== 'approved') {
      const reason = runRow.review?.reason || 'Modellpruefung nicht bestanden'
      throw Object.assign(new Error(`Git-QA nicht freigegeben: ${reason}`), { code: 'github_review_required' })
    }
  }
  // Force ist verboten, solange nicht `approveForcePush` den Ref namentlich
  // freigegeben hat. Die Pruefung steht vor dem Start: kein Branch bekommt
  // einen Worktree, kein Push passiert, und der Zustand ist sichtbar.
  const forceBranches = Array.isArray(runRow.review?.forcePush) ? runRow.review.forcePush : []
  const pending = (await remoteIntegrationRefs(runRow, repo)).filter((name) => !forceBranches.includes(name))
  if (pending.length) {
    const list = pending.map((name) => `origin/${name}`).join(', ')
    const review = {
      ...(runRow.review || {}),
      reason: `Force-Push braucht Zustimmung: ${list} existiert bereits. Freigabe je Branch per POST /api/github/integration/${id}/force.`,
      needsApproval: pending,
    }
    run('UPDATE github_integration_runs SET state = ?, review = ?, updated_at = ? WHERE id = ?',
      'needs_approval', JSON.stringify(review).slice(0, 20000), nowIso(), id)
    throw Object.assign(
      new Error(`Force-Push nicht freigegeben: ${list}`),
      { code: 'github_force_approval_required', branches: pending },
    )
  }
  run('UPDATE github_integration_runs SET state = ?, updated_at = ? WHERE id = ?', 'running', nowIso(), id)
  const byBranch = new Map(runRow.branches.map((row) => [row.branch, row]))
  const waves = Array.isArray(runRow.plan?.waves) && runRow.plan.waves.length
    ? runRow.plan.waves
    : [runRow.branches.map((row) => row.branch)]
  // Dieselbe Grenze wie im Plan. Ein alter Plan mit laengeren Wellen wird in
  // Deckel-Stuecke geteilt; es gibt keinen stillen Schnitt mehr.
  const cap = parallelCap(runRow.plan?.maxParallel ?? runRow.maxParallel)
  let failed = 0
  for (const wave of waves) {
    for (const segment of waveSegments(wave, cap)) {
      const results = await Promise.all(segment.map(async (name) => {
        const row = byBranch.get(name)
        if (!row) return null
        const result = await prepareBranch({ run: runRow, repo, branch: row, token, fetchImpl, forceBranches })
        if (result.state === 'needs_team') {
          try {
            escalate({
              cause: `github.qa_conflict:${runRow.id}:${name}`,
              evidence: JSON.stringify({ runId: runRow.id, repo: repo.full_name, branch: name, error: result.error }),
              severity: 'high',
              owner: 'team',
              nextAction: `Branch ${name} gegen ${runRow.baseBranch} pruefen; Konflikt manuell oder per Team-Modell aufloesen.`,
            })
          } catch (error) {
            await trace('github.qa.escalation_error', { runId: runRow.id, branch: name, error: error.message })
          }
        }
        setBranch(runRow.id, name, {
          state: result.state,
          error: String(result.error || '').slice(0, 1000),
          ...(result.prNumber ? { pr_number: result.prNumber } : {}),
        })
        if (!['complete', 'skipped'].includes(result.state)) failed += 1
        return result
      }))
      await trace('github.qa.wave', { runId: runRow.id, segment, results: results.filter(Boolean) })
    }
  }
  const final = failed ? 'partial' : 'complete'
  run('UPDATE github_integration_runs SET state = ?, updated_at = ? WHERE id = ?', final, nowIso(), id)
  return getIntegrationRun(id)
}
