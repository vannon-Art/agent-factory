// Treiber fuer echte Fremd-Issue-Missionen mit Debug-Option. Kein Mock:
// prepare prueft Issue und Basiscommit, run startet den echten Daemon mit
// FACTORY_DEBUG=1 und POST /api/missions, extract sichert den Workspace-Diff
// als Patch, verify spielt den Patch auf einen frischen Klon und fuehrt den
// Testbefehl aus. Beweis sind Patch und Ergebnis-JSON.
//
// Beispiele:
//   node factory/tools/issue-run.mjs prepare --case all
//   node factory/tools/issue-run.mjs verify --case hermes-skills-42 --patch docs/evidence/factory-issues/hermes-skills-42.patch --base <sha>
//   NVIDIA_API_KEY=... node factory/tools/issue-run.mjs run --case cartiq-crawler-12 --attempt r1
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { freePort, startDaemon } from '../test/daemon-fixture.mjs'
import {
  cloneAtBase, extractPatch, inspectIssue, parseIssueUrl, prepareCase, readJsonFile,
  verifyPatchOnFreshClone, writeEvidencePair,
} from '../lib/github/issue-evidence.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..', '..')
const CASES_FILE = path.join(HERE, 'issue-cases.json')
const WORKSPACES = 'factory/test/.task-runs/external'
const MANIFESTS = 'factory/test/.task-runs/external/cases'
const RUNS = 'factory/test/.task-runs/external-runs'
const VERIFY = 'factory/test/.task-runs/external-verify'
const TERMINAL = new Set(['complete', 'failed', 'cancelled', 'blocked'])
const PROVIDERS = {
  nvidia: {
    keys: ['NVIDIA_API_KEY', 'NVIDIA_NIM_API_KEY'],
    models: ['nvidia/nemotron-3.5-lightning-30b-a3b', 'nvidia/nemotron-3.5-super-vl-120b-a12b'],
  },
  agnes: { keys: ['AGNES_API_KEY'], models: ['agnes-2.5-flash'] },
}
const argv = process.argv.slice(2)
const command = argv[0] || 'help'
const arg = (name, fallback = '') => {
  const at = argv.indexOf(name)
  return at >= 0 && argv[at + 1] !== undefined && !argv[at + 1].startsWith('--') ? argv[at + 1] : fallback
}
const has = (name) => argv.includes(name)
const rel = (file) => path.relative(ROOT, file).split(path.sep).join('/')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const out = (value) => console.log(typeof value === 'string' ? value : JSON.stringify(value, null, 2))

function loadCases() {
  return readJsonFile(CASES_FILE).cases || {}
}

function resolveCase(name, issueArg = '') {
  const cases = loadCases()
  if (name && cases[name]) {
    return { ...cases[name], slug: name, issue: parseIssueUrl(cases[name].issueUrl) }
  }
  if (issueArg || /^https:/.test(name || '')) {
    const issue = parseIssueUrl(issueArg || name)
    const found = Object.entries(cases).find(([, value]) => parseIssueUrl(value.issueUrl).url === issue.url)
    return { ...(found ? found[1] : {}), slug: found ? found[0] : issue.slug, issue }
  }
  throw Object.assign(new Error(`Fall unbekannt: ${name || '(leer)'}. Bekannt: ${Object.keys(cases).join(', ')}`), { code: 'bad_case' })
}

function manifestFile(slug) {
  return path.join(ROOT, MANIFESTS, `${slug}.json`)
}

function projectEnvMap() {
  const map = {}
  const file = path.join(ROOT, 'factory', '.env')
  if (existsSync(file)) {
    for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
      const trimmed = line.trim()
      if (!trimmed || trimmed.startsWith('#')) continue
      const eq = trimmed.indexOf('=')
      if (eq < 1) continue
      const key = trimmed.slice(0, eq).trim()
      const value = trimmed.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '')
      if (key && value !== '') map[key] = value
    }
  }
  return map
}

function projectEnvValue(name) {
  if (process.env[name]) return process.env[name]
  return projectEnvMap()[name] || ''
}

// Alle Key- und Basis-URL-Variablen aus der lokalen .env an den Daemon geben,
// damit der konfigurierte Key-Pool und die Reserve-Provider real nutzbar sind.
// Prozesswerte gewinnen; Namen bleiben sichtbar, Werte werden nie geloggt.
function providerEnvFromProject() {
  const map = projectEnvMap()
  const out = {}
  for (const [name, value] of Object.entries(map)) {
    if (!/(_API_KEY|_API_KEYS|_BASE_URL)$/.test(name) && name !== 'FACTORY_MODEL') continue
    out[name] = process.env[name] !== undefined ? process.env[name] : value
  }
  return out
}

// Der Schreib-Guard bindet eine Mission an ein verbundenes Repository
// (`github_repos`). Ein fremder Issue-Klon wird deshalb vor dem Missionsstart
// als Repository genau dieses Workspace-Pfads registriert; ohne diese Zeile
// hat die Mission kein Schreibrecht und der Editor kann keinen Patch anlegen.
// Die Registrierung schreibt in die globale DB des Daemon-Datenverzeichnisses.
async function registerWorkspaceRepo(daemonDir, issue, workspaceDir, defaultBranch = 'main') {
  const storeUrl = pathToFileURL(path.join(ROOT, 'factory', 'lib', 'github', 'store.mjs')).href
  const payload = {
    fullName: `${issue.owner}/${issue.repo}`,
    defaultBranch: defaultBranch || 'main',
    localPath: realpathSync(workspaceDir),
  }
  const script = `
    const { saveRepo } = await import(process.env.ISSUE_REPO_STORE)
    const payload = JSON.parse(process.env.ISSUE_REPO_PAYLOAD)
    const repo = saveRepo({ fullName: payload.fullName, defaultBranch: payload.defaultBranch, localPath: payload.localPath })
    console.log(JSON.stringify({ id: repo.id, fullName: repo.full_name, localPath: repo.local_path }))
  `
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', script], {
    cwd: ROOT,
    env: {
      ...process.env,
      FACTORY_DATA_DIR: daemonDir,
      FACTORY_DB: path.join(daemonDir, 'factory.db'),
      FACTORY_MODE: 'development',
      ISSUE_REPO_STORE: storeUrl,
      ISSUE_REPO_PAYLOAD: JSON.stringify(payload),
    },
    encoding: 'utf8',
    timeout: 30000,
  })
  if (result.status !== 0) {
    throw new Error(`Repo-Bindung fehlgeschlagen: ${String(result.stderr || result.stdout || result.error?.message || '').slice(-400)}`)
  }
  const line = String(result.stdout || '').trim().split(/\r?\n/).at(-1) || '{}'
  return JSON.parse(line)
}

async function httpJson(url, init = {}) {
  const response = await fetch(url, init)
  const text = await response.text()
  let body = text
  try { body = JSON.parse(text) } catch { /* Text bleibt fuer die Fehlermeldung */ }
  return { status: response.status, body }
}

async function prepareOne(c, baseOverride, workspaceRoot) {
  const workspaceDir = path.resolve(ROOT, workspaceRoot || WORKSPACES, c.slug)
  const prepared = await prepareCase({
    issue: c.issue,
    workspaceDir,
    baseCommit: baseOverride,
    token: process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '',
  })
  mkdirSync(path.dirname(manifestFile(c.slug)), { recursive: true })
  const manifest = {
    ...prepared,
    issueUrl: c.issue.url,
    task: c.task || '',
    goal: c.goal || '',
    acceptance: c.acceptance || '',
    testCommand: c.testCommand || '',
    workspace: rel(workspaceDir),
  }
  writeFileSync(manifestFile(c.slug), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
  if (!has('--json')) console.log(`CASE ${c.slug}: state=${prepared.issueState} usable=${prepared.usable ? 'ja' : 'nein'} base=${prepared.baseCommit} workspace=${manifest.workspace} manifest=${rel(manifestFile(c.slug))}`)
  return manifest
}

async function cmdPrepare() {
  const name = arg('--case', 'all')
  const cases = loadCases()
  const list = name === 'all' ? Object.keys(cases) : [name]
  const results = []
  for (const key of list) {
    const c = resolveCase(key)
    results.push(await prepareOne(c, arg('--base', ''), arg('--workspace-root', WORKSPACES)))
  }
  if (has('--json')) out(results)
  if (results.some((item) => !item.usable)) process.exitCode = 2
}

async function cmdVerify() {
  const c = resolveCase(arg('--case', ''), arg('--issue', ''))
  let base = arg('--base', '')
  if (!base && existsSync(manifestFile(c.slug))) base = readJsonFile(manifestFile(c.slug)).baseCommit || ''
  if (!base) throw new Error('--base fehlt und kein prepare-Manifest gefunden')
  const patchFile = path.resolve(ROOT, arg('--patch', ''))
  if (!arg('--patch', '') || !existsSync(patchFile)) throw new Error(`Patch-Datei fehlt: ${patchFile}`)
  const testCommand = arg('--test-command', c.testCommand || '')
  const name = arg('--name', path.basename(patchFile, '.patch'))
  const verifyDir = arg('--dir', '') ? path.resolve(ROOT, arg('--dir', '')) : path.join(ROOT, VERIFY, name)
  const venvArg = arg('--venv', c.venv || '')
  const result = await verifyPatchOnFreshClone({
    issue: c.issue,
    baseCommit: base,
    patchText: readFileSync(patchFile, 'utf8'),
    testCommand,
    verifyDir,
    venvDir: venvArg ? path.resolve(ROOT, venvArg) : '',
    timeoutMs: Number(arg('--timeout-sec', '900')) * 1000,
  })
  const doc = {
    kind: 'issue-patch-verify',
    slug: c.slug,
    issueUrl: c.issue.url,
    baseCommit: base,
    patchFile: rel(patchFile),
    ...result,
    verifyClone: rel(result.verifyClone),
  }
  const outFile = arg('--out', '')
  if (outFile) {
    const target = path.resolve(ROOT, outFile)
    mkdirSync(path.dirname(target), { recursive: true })
    writeFileSync(target, `${JSON.stringify(doc, null, 2)}\n`, 'utf8')
  }
  out(doc)
  if (!doc.applyOk || (testCommand && doc.testExit !== 0)) process.exitCode = 1
}

async function cmdExtract() {
  const workspaceDir = path.resolve(ROOT, arg('--workspace', ''))
  if (!arg('--workspace', '') || !existsSync(path.join(workspaceDir, '.git'))) {
    throw new Error('--workspace zeigt auf keinen Git-Klon')
  }
  const c = resolveCase(arg('--case', ''), arg('--issue', ''))
  let base = arg('--base', '')
  if (!base && existsSync(manifestFile(c.slug))) base = readJsonFile(manifestFile(c.slug)).baseCommit || ''
  const extracted = await extractPatch({ workspaceDir, baseCommit: base })
  const outDir = arg('--out-dir', 'factory/test/.task-runs/extracted')
  const name = arg('--name', c.slug)
  const doc = {
    kind: 'issue-patch-extract',
    slug: c.slug,
    issueUrl: c.issue.url,
    repo: `${c.issue.owner}/${c.issue.repo}`,
    baseCommit: extracted.baseCommit,
    workspace: rel(workspaceDir),
    changedFiles: extracted.changedFiles,
    ignoredUntracked: extracted.ignoredUntracked,
    extractedAt: new Date().toISOString(),
  }
  const written = writeEvidencePair({ rootDir: ROOT, outDir, name, patch: extracted.patch, evidence: doc })
  out({ ...written.doc, patchFile: written.patchRef, jsonFile: written.jsonRef })
}

function jobSummary(job) {
  if (!job) return ''
  for (const key of ['contractSummary', 'summary', 'resultSummary']) {
    if (typeof job[key] === 'string' && job[key].trim()) return job[key].trim().slice(0, 800)
  }
  const raw = job.contract ?? job.result ?? job.outcome ?? null
  if (raw && typeof raw === 'object') {
    const text = raw.summary || raw.result || raw.message || raw.text || ''
    if (text) return String(text).trim().slice(0, 800)
  }
  return ''
}

async function cmdRun() {
  const c = resolveCase(arg('--case', ''), arg('--issue', ''))
  const provider = arg('--provider', 'nvidia')
  const providerDef = PROVIDERS[provider]
  if (!providerDef) throw new Error(`Provider unbekannt: ${provider}`)
  const keyName = providerDef.keys.find((name) => projectEnvValue(name))
  const apiKey = keyName ? projectEnvValue(keyName) : ''
  if (!apiKey) {
    throw Object.assign(
      new Error(`Kein API-Schluessel fuer ${provider}: ${providerDef.keys.join(' oder ')} ist weder in der Prozessumgebung noch in factory/.env gesetzt.`),
      { code: 'missing_key', exit: 3 },
    )
  }
  const goal = arg('--goal', c.goal || '')
  const acceptance = arg('--acceptance', c.acceptance || '')
  const testCommandOverride = arg('--test-command', '')
  if (!goal || !acceptance) throw new Error('--goal und --acceptance fehlen (oder Fall in issue-cases.json ergaenzen)')
  const baseOverride = arg('--base', '')
  const task = arg('--task', c.task || 'mid')
  const attempt = arg('--attempt', 'r1')
  // Echte Fremd-Issue-Missionen laufen ueber sieben Stufen; ein 60-Minuten-
  // Deckel hat den laufenden hermes-Lauf mitten in der Planung abgebrochen.
  // Der Deckel ist ein Notstopp, keine Zielzeit.
  const timeoutMinArg = arg('--timeout-min', '180')
  const evidenceDir = arg('--evidence-dir', 'docs/evidence/factory-issues')
  const explicitName = has('--name')
  let name = arg('--name', c.slug)
  let evidenceJson = path.resolve(ROOT, evidenceDir, `${name}.json`)
  let evidencePatch = path.resolve(ROOT, evidenceDir, `${name}.patch`)
  if (!has('--force') && !explicitName && (existsSync(evidenceJson) || existsSync(evidencePatch))) {
    name = `${c.slug}-${attempt}`
    evidenceJson = path.resolve(ROOT, evidenceDir, `${name}.json`)
    evidencePatch = path.resolve(ROOT, evidenceDir, `${name}.patch`)
    if (existsSync(evidenceJson) || existsSync(evidencePatch)) {
      name = `${c.slug}-${attempt}-${Date.now()}`
      evidenceJson = path.resolve(ROOT, evidenceDir, `${name}.json`)
      evidencePatch = path.resolve(ROOT, evidenceDir, `${name}.patch`)
    }
  }
  if ((existsSync(evidenceJson) || existsSync(evidencePatch)) && !has('--force')) {
    throw Object.assign(new Error(`Beleg existiert schon: ${rel(evidenceJson)} (--name oder --force waehlen)`), { code: 'evidence_exists' })
  }
  const runDir = path.join(ROOT, RUNS, task, attempt)
  rmSync(runDir, { recursive: true, force: true })
  const workspaceDir = path.join(runDir, 'workspace')
  const manifest = existsSync(manifestFile(c.slug)) ? readJsonFile(manifestFile(c.slug)) : null
  const base = baseOverride || manifest?.baseCommit || ''
  if (!base) throw new Error(`Kein Basiscommit: zuerst prepare --case ${c.slug} oder --base angeben`)
  let issueBody = manifest?.issueBody || ''
  if (!issueBody) issueBody = (await inspectIssue(c.issue, { token: process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '' })).body
  const fullGoal = [
    goal,
    '',
    `GitHub-Issue: ${c.issue.url}`,
    `Titel: ${manifest?.issueTitle || c.issue.slug}`,
    issueBody ? `\nIssue-Text:\n${issueBody}` : '',
  ].filter(Boolean).join('\n')

  await cloneAtBase({ issue: c.issue, workspaceDir, baseCommit: base, sourceDir: manifest?.workspace ? path.resolve(ROOT, manifest.workspace) : '' })
  const venvDir = c.venv ? path.resolve(ROOT, c.venv) : ''
  if (venvDir && existsSync(venvDir)) {
    symlinkSync(venvDir, path.join(workspaceDir, '.venv'), process.platform === 'win32' ? 'junction' : 'dir')
  }
  const dataDir = path.join(runDir, 'daemon-data')
  mkdirSync(dataDir, { recursive: true })
  const debugPort = await freePort()
  const providerEnv = providerEnvFromProject()
  const daemon = await startDaemon({
    root: ROOT,
    dataDir,
    name: 'daemon',
    env: {
      ...providerEnv,
      FACTORY_DEBUG: '1',
      FACTORY_DEBUG_PORT: String(debugPort),
      FACTORY_PROVIDER: provider,
      [keyName]: apiKey,
      FACTORY_WORKERS: '1',
      FACTORY_RPM_LIMIT: '40',
      FACTORY_KEY_WAIT_MS: '600000',
      FACTORY_TOKEN: '',
      FACTORY_TOKEN_REQUIRED: '',
      FACTORY_BASE_URL: '',
      FACTORY_WORKSPACES: `${c.slug}=${workspaceDir}|rw`,
    },
  })
  const startedAt = new Date().toISOString()
  const journal = []
  const attempts = []
  let missionId = null
  let session = null
  let mission = null
  let debug = { enabled: true, port: debugPort, snapshotOk: false, routes: 0 }
  let exitCode = 1
  let crash = null
  let testResult = null
  let extracted = null
  try {
    await daemon.ready()
    const repoBinding = await registerWorkspaceRepo(daemon.dir, c.issue, workspaceDir, manifest?.defaultBranch || 'main')
    const snap = await httpJson(`http://127.0.0.1:${debugPort}/api/debug/snapshot`, { headers: { 'x-factory-debug': '1' } })
    debug.snapshotOk = snap.status === 200
    debug.routes = Array.isArray(snap.body?.routes) ? snap.body.routes.length : 0
    const pool = []
    const envModel = projectEnvValue('FACTORY_MODEL')
    const seededModels = [...new Set([providerDef.models.includes(envModel) ? envModel : '', ...providerDef.models].filter(Boolean))]
    for (const model of seededModels) {
      const seeded = await httpJson(`${daemon.base}/api/config/models`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ provider, model, pool: true }),
      })
      pool.push({ model, status: seeded.status, saved: Boolean(seeded.body?.saved) })
    }
    debug.pool = pool
    debug.repoBinding = repoBinding
    const created = await httpJson(`${daemon.base}/api/sessions`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: `${c.slug} ${attempt}`, project: 'external', workspace: c.slug }),
    })
    session = created.body?.session || created.body
    if (![200, 201].includes(created.status) || !session?.id) throw new Error(`Session: HTTP ${created.status} ${JSON.stringify(created.body).slice(0, 300)}`)
    debug.session = { id: session.id, workspace: session.workspace }
    const started = await httpJson(`${daemon.base}/api/missions`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ goal: fullGoal, sessionId: session.id, acceptance }),
    })
    missionId = started.body?.mission?.id || started.body?.id || null
    if (![200, 201, 202].includes(started.status) || !missionId) {
      throw new Error(`Mission: HTTP ${started.status} ${JSON.stringify(started.body).slice(0, 300)}`)
    }
    console.log(`MISSION ${missionId} (${c.slug}, ${provider}, debug=${debugPort})`)
    const timeoutMin = Number(timeoutMinArg)
    const deadline = Date.now() + timeoutMin * 60 * 1000
    let signature = ''
    while (Date.now() < deadline) {
      const current = await httpJson(`${daemon.base}/api/missions/${missionId}`)
      mission = current.body?.mission || current.body
      const signatureNext = `${mission?.state}/${mission?.stage}/${mission?.revision}`
      if (signatureNext !== signature) {
        journal.push({
          at: new Date().toISOString(), state: mission?.state, stage: mission?.stage,
          revision: mission?.revision, error: mission?.error || null,
        })
        console.log(`MISSION ${mission?.state}/${mission?.stage} rev=${mission?.revision}${mission?.error ? ` — ${String(mission.error).slice(0, 160)}` : ''}`)
        signature = signatureNext
      }
      if (TERMINAL.has(String(mission?.state || ''))) break
      await sleep(10000)
    }
    if (!mission) mission = { state: 'timeout', stage: '', error: 'kein Missionsstand' }
    else if (!TERMINAL.has(String(mission.state))) {
      mission = { ...mission, state: 'timeout', error: `Zeitlimit ${timeoutMin} min erreicht` }
    }
    await sleep(1000)
    const trace = await httpJson(`${daemon.base}/api/trace?since=0&limit=20000`)
    const events = trace.body?.events || []
    const done = events.filter((event) => event.type === 'routing.done').map((event) => event.data || event)
    const status = await httpJson(`${daemon.base}/api/status?sessionId=${encodeURIComponent(session.id)}`)
    const jobs = status.body?.jobs || []
    const editorJobs = jobs.filter((job) => job.role === 'editor')
    const last = editorJobs.at(-1) || jobs.at(-1) || null
    const providers = [...new Set(done.map((event) => event.provider).filter(Boolean))]
    const models = [...new Set(done.map((event) => event.modell || event.model).filter(Boolean))]
    const tokens = done.reduce((sum, event) => sum + Number(event.tokens || 0), 0)
    const failed = jobs.filter((job) => ['failed', 'blocked'].includes(job.state))
      .map((job) => ({ id: job.id, role: job.role, state: job.state, exit: job.exit, error: String(job.error || '').slice(0, 300) }))
    const jobId = last?.id || mission?.jobId || missionId
    const jobExit = last?.exit ?? (mission.state === 'complete' ? 0 : null)
    extracted = await extractPatch({ workspaceDir, baseCommit: base })
    const testCommand = testCommandOverride || c.testCommand || ''
    if (extracted.patch.trim() && testCommand) {
      testResult = await verifyPatchOnFreshClone({
        issue: c.issue,
        baseCommit: extracted.baseCommit,
        patchText: extracted.patch,
        testCommand,
        verifyDir: path.join(ROOT, VERIFY, `${c.slug}-${attempt}`),
        sourceDir: manifest?.workspace ? path.resolve(ROOT, manifest.workspace) : '',
        venvDir,
      })
    }
    const hasPatch = Boolean(extracted.patch.trim())
    const verifyOk = !testResult || (testResult.applyOk && testResult.testExit === 0)
    if (mission.state === 'complete' && hasPatch && verifyOk) exitCode = 0
    else if (mission.state === 'blocked' || mission.state === 'failed' || mission.state === 'cancelled') exitCode = 2
    else if (mission.state === 'complete' && !hasPatch) exitCode = 4
    else if (mission.state === 'complete' && !verifyOk) exitCode = 5
    else exitCode = 3
    const evidence = {
      kind: 'factory-issue-mission',
      task,
      slug: c.slug,
      issueUrl: c.issue.url,
      issueTitle: manifest?.issueTitle || '',
      repo: `${c.issue.owner}/${c.issue.repo}`,
      baseCommit: base,
      runDir: rel(runDir),
      missionId,
      jobId,
      attempt,
      attempts: [{
        attempt, jobId, state: last?.state || mission.state, exit: jobExit,
        provider: providers[0] || provider, model: models.at(-1) || null,
      }],
      state: mission.state,
      exit: jobExit,
      provider: providers[0] || provider,
      model: models.at(-1) || null,
      models,
      usage: { tokens },
      contractSummary: jobSummary(last),
      changedFiles: extracted.changedFiles,
      ignoredUntracked: extracted.ignoredUntracked,
      debug,
      mission: {
        id: missionId, state: mission.state, stage: mission.stage || null,
        revision: mission.revision ?? null, error: mission.error || null, journal,
      },
      jobs: {
        total: jobs.length,
        byRole: jobs.reduce((map, job) => { map[job.role] = (map[job.role] || 0) + 1; return map }, {}),
        failed,
      },
      trace: {
        rows: events.length, routingCalls: done.length, tokens, providers, models,
        byType: events.reduce((map, event) => { map[event.type] = (map[event.type] || 0) + 1; return map }, {}),
      },
      testCommand: testCommand || null,
      testExit: testResult?.testExit ?? null,
      testSummary: testResult?.testSummary || null,
      testOutputTail: testResult?.testOutputTail || null,
      verifyClone: testResult ? rel(testResult.verifyClone) : null,
      verifiedAt: testResult?.verifiedAt || null,
      startedAt,
      finishedAt: new Date().toISOString(),
      resultExit: exitCode,
    }
    const written = writeEvidencePair({ rootDir: ROOT, outDir: evidenceDir, name, patch: extracted.patch, evidence })
    console.log(`BELEG ${written.jsonRef}${written.patchRef ? ` patch=${written.patchRef} sha256=${written.doc.patchSha256}` : ' (kein Patch)'}`)
  } catch (error) {
    crash = String(error?.stack || error)
    exitCode = error?.code === 'missing_key' ? 3 : 1
    console.error(`FEHLER ${error?.message || error}`)
  } finally {
    try { await daemon.stop() } catch (error) { console.error(`daemon stop: ${error.message}`) }
    try { writeFileSync(path.join(runDir, 'daemon.log'), daemon.log(), 'utf8') } catch { /* Log nur zur Diagnose */ }
    if (crash) {
      const evidence = {
        kind: 'factory-issue-mission', task, slug: c.slug, issueUrl: c.issue.url,
        repo: `${c.issue.owner}/${c.issue.repo}`, baseCommit: base, runDir: rel(runDir),
        missionId, state: mission?.state || 'crash', exit: null, attempt, crash,
        debug, startedAt, finishedAt: new Date().toISOString(), resultExit: exitCode,
      }
      const written = writeEvidencePair({ rootDir: ROOT, outDir: evidenceDir, name: `${name}-crash`, patch: '', evidence })
      console.error(`Beleg ${written.jsonRef}`)
    }
  }
  process.exit(exitCode)
}

async function cmdProbe() {
  const c = resolveCase(arg('--case', ''), arg('--issue', ''))
  if (!c.goal || !c.acceptance) throw new Error('Probe braucht goal und acceptance (aus issue-cases.json oder --goal/--acceptance)')
  const manifest = existsSync(manifestFile(c.slug)) ? readJsonFile(manifestFile(c.slug)) : null
  const base = arg('--base', manifest?.baseCommit || '')
  if (!base) throw new Error(`Kein Basiscommit: zuerst prepare --case ${c.slug} oder --base angeben`)
  const probeDir = path.join(ROOT, RUNS, 'probe', c.slug)
  rmSync(probeDir, { recursive: true, force: true })
  const workspaceDir = path.join(probeDir, 'workspace')
  await cloneAtBase({ issue: c.issue, workspaceDir, baseCommit: base, sourceDir: manifest?.workspace ? path.resolve(ROOT, manifest.workspace) : '' })
  const debugPort = await freePort()
  const daemon = await startDaemon({
    root: ROOT, dataDir: path.join(probeDir, 'daemon-data'), name: 'daemon',
    env: {
      FACTORY_DEBUG: '1', FACTORY_DEBUG_PORT: String(debugPort), FACTORY_WORKERS: '0',
      FACTORY_TOKEN: '', FACTORY_TOKEN_REQUIRED: '', FACTORY_BASE_URL: '', NVIDIA_BASE_URL: '', AGNES_BASE_URL: '',
      FACTORY_WORKSPACES: `${c.slug}=${workspaceDir}|rw`,
    },
  })
  let doc = null
  try {
    await daemon.ready()
    const snap = await httpJson(`http://127.0.0.1:${debugPort}/api/debug/snapshot`, { headers: { 'x-factory-debug': '1' } })
    const created = await httpJson(`${daemon.base}/api/sessions`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: `probe ${c.slug}`, project: 'external', workspace: c.slug }),
    })
    const session = created.body?.session || created.body
    const started = await httpJson(`${daemon.base}/api/missions`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ goal: arg('--goal', c.goal), sessionId: session?.id, acceptance: arg('--acceptance', c.acceptance) }),
    })
    const missionId = started.body?.mission?.id || started.body?.id || null
    const found = missionId ? await httpJson(`${daemon.base}/api/missions/${missionId}`) : null
    const mission = found?.body?.mission || found?.body || null
    doc = {
      kind: 'issue-mission-probe', slug: c.slug, issueUrl: c.issue.url, baseCommit: base,
      probeDir: rel(probeDir), debugPort, snapshotStatus: snap.status,
      snapshotProject: snap.body?.project || snap.body?.site || null, routes: Array.isArray(snap.body?.routes) ? snap.body.routes.length : 0,
      sessionStatus: created.status, sessionId: session?.id || null, workspace: session?.workspace || null,
      missionStartStatus: started.status, missionId, missionState: mission?.state || null,
      missionStage: mission?.stage || null, fetchedAt: new Date().toISOString(),
      note: 'Nur Startweg ohne Modellaufruf (FACTORY_WORKERS=0); erzeugt keinen Patch und zaehlt nicht als Missionserfolg.',
    }
    console.log(JSON.stringify(doc, null, 2))
    if (started.status !== 201 || !missionId || mission?.state !== 'running') process.exitCode = 1
  } finally {
    await daemon.stop()
    writeFileSync(path.join(probeDir, 'daemon.log'), daemon.log(), 'utf8')
  }
}

async function main() {
  if (command === 'prepare') return cmdPrepare()
  if (command === 'verify') return cmdVerify()
  if (command === 'extract') return cmdExtract()
  if (command === 'probe') return cmdProbe()
  if (command === 'run') return cmdRun()
  console.log('Aufruf: node factory/tools/issue-run.mjs <prepare|verify|extract|probe|run> [Optionen]')
  process.exitCode = 2
}

main().catch((error) => {
  console.error(`FEHLER ${error?.message || error}`)
  process.exitCode = error?.exit || (error?.code === 'missing_key' ? 3 : 1)
})
