// Autonomer Reparaturpfad: Scheitert die Gate-Pruefung an echten
// Testprotokollen, wandert der konkrete Fehler zurueck an den Editor; nach
// dessen Aenderung prueft das Gate dieselben Ziele erneut. Die Runden sind
// begrenzt und laufen als Kette (replacesJobId), damit der Loop-Guard greift.
import { chainJobs, detectRepeatedFailure } from './loop-guard.mjs'
import { delegateBlocker, delegateBlockerToEditor, gateBlockerFor, reviewBlockerFor } from './blocker-delegation.mjs'

export const REPAIR_LIMIT = 2
export const REPAIR_MARKER = '[gate-reparatur]'
export const RECHECK_MARKER = '[gate-nachpruefung]'
export const REVIEW_REPAIR_MARKER = '[review-reparatur]'
export const REVIEW_RECHECK_MARKER = '[review-nachpruefung]'
export const REVIEW_LIMIT = 2
export const STAGE_REVIEW_ROLES = Object.freeze({
  'plan-review': 'crosscheck', 'adversarial-review': 'evil-twin', harden: 'test-agent',
})
export const STAGE_REPAIR_ROLES = Object.freeze({
  'plan-review': 'orchestrator', 'adversarial-review': 'editor', harden: 'editor',
})
const reviewRoleFor = (job) => {
  const stage = clean(job?.stage)
  const role = clean(job?.role)
  if (STAGE_REVIEW_ROLES[stage] === role) return { stage, role }
  const found = Object.keys(STAGE_REVIEW_ROLES).find((key) => STAGE_REVIEW_ROLES[key] === role)
  return found && role !== 'gate' ? { stage: found, role } : null
}
const reviewBlockOf = (job) => {
  const contract = job?.result?.contract
  if (!contract || typeof contract !== 'object') return null
  const findings = (Array.isArray(contract.findings) ? contract.findings : [])
    .filter((entry) => entry && typeof entry === 'object')
    .map((entry) => [clean(entry.problem), entry.required_correction && `Korrektur: ${clean(entry.required_correction)}`].filter(Boolean).join(' - '))
    .filter(Boolean)
  const text = clean(contract.blockedReason)
    || (Array.isArray(contract.board?.knownIssues) ? contract.board.knownIssues.map(clean).filter(Boolean).join('; ') : '')
  const blocked = clean(contract.verdict) === 'block' || (clean(job?.state) === 'blocked' && Boolean(findings.length || text))
  if (!blocked) return null
  return { findings, text: [findings.join('; '), text].filter(Boolean).join(' · ') || 'Verdict block ohne Begruendung.' }
}

const clean = (value) => (typeof value === 'string' ? value.trim() : '')
const clip = (value, max) => (value.length > max ? `${value.slice(0, max - 1)}…` : value)
const flat = (value, max) => clip(String(value ?? '').replace(/\s+/g, ' ').trim(), max)
const generationOf = (job) => (Number.isInteger(job?.generation) && job.generation > 0 ? job.generation : 1)

// Nur echte, gescheiterte Protokolle zaehlen; Behauptungen ohne Lauf nicht.
export function failedProtocols(result) {
  const protocols = Array.isArray(result?.testProtocols) ? result.testProtocols : []
  return protocols
    .filter((protocol) => protocol && protocol.ok === false)
    .map((protocol) => ({
      path: clean(protocol.path),
      command: clean(protocol.command),
      exitCode: Number.isInteger(protocol.exitCode) ? protocol.exitCode : null,
      stdout: String(protocol.stdout ?? ''),
      stderr: String(protocol.stderr ?? ''),
    }))
}

function chain(jobs, job) {
  return chainJobs(Array.isArray(jobs) ? jobs : [], job?.id)
}

// Anzahl bereits gelaufener Reparaturrunden in derselben Kette.
export function repairRounds(jobs, job) {
  return chain(jobs, job).filter((entry) => entry.role === 'editor' && clean(entry.goal).includes(REPAIR_MARKER)).length
}

function gateJobOf(jobs, job) {
  return chain(jobs, job).find((entry) => entry.role === 'gate') || null
}

export function repairDecision({ job, result, jobs = [], limit = REPAIR_LIMIT } = {}) {
  const goal = clean(job?.goal)
  if (goal.includes(REVIEW_REPAIR_MARKER) && Object.values(STAGE_REPAIR_ROLES).includes(clean(job?.role))) {
    const state = clean(job?.state)
    if (!['complete', 'complete_with_warnings', 'partial'].includes(state)) return null
    const review = chain(jobs, job).find((entry) => reviewRoleFor(entry)?.role === clean(entry.role)) || null
    return { action: 'review-recheck', reviewJob: review }
  }
  if (job?.role === 'editor' && goal.includes(REPAIR_MARKER)) {
    const state = clean(job?.state)
    if (['complete', 'complete_with_warnings', 'partial'].includes(state)) {
      return { action: 'recheck', gateJob: gateJobOf(jobs, job) }
    }
    return null
  }
  const reviewInfo = reviewRoleFor(job)
  if (reviewInfo && job?.role !== 'gate') {
    const block = reviewBlockOf(job)
    if (!block) return null
    const rounds = chain(jobs, job).filter((entry) => clean(entry.goal).includes(REVIEW_REPAIR_MARKER)).length
    if (rounds >= REVIEW_LIMIT) return { action: 'stop', reason: 'repair_budget_exceeded', rounds, limit: REVIEW_LIMIT }
    return {
      action: 'review-repair', round: rounds + 1, limit: REVIEW_LIMIT,
      role: STAGE_REPAIR_ROLES[reviewInfo.stage], stage: reviewInfo.stage, block,
    }
  }
  if (job?.role !== 'gate') return null
  const failures = failedProtocols(result)
  if (failures.length === 0) return null
  const rounds = repairRounds(jobs, job)
  if (rounds >= limit) return { action: 'stop', reason: 'repair_budget_exceeded', rounds, limit }
  return { action: 'repair', round: rounds + 1, limit, failures }
}

export function reviewRepairGoalText({ reviewJob, block, round = 1, limit = REVIEW_LIMIT } = {}) {
  return [
    `${REVIEW_REPAIR_MARKER} Runde ${round}/${limit}: Die Pruefung (${clean(reviewJob?.role) || 'review'}) hat den Stand blockiert.`,
    'Behebe die genannten Maengel im Workspace und belege die Aenderung; die Pruefung wiederholt sich danach.',
    `Befunde: ${flat(block?.text, 900)}`,
    `Urspruenglicher Pruefauftrag (${clean(reviewJob?.id) || 'unbekannt'}):`,
    clip(clean(reviewJob?.goal), 900),
  ].join('\n')
}

export function reviewRecheckGoalText({ reviewJob, repairJob } = {}) {
  return [
    `${REVIEW_RECHECK_MARKER} Nach der Reparatur (Job ${clean(repairJob?.id) || 'unbekannt'}) die Pruefung wiederholen und die Befunde gegen den Stand pruefen.`,
    clip(clean(reviewJob?.goal), 1200),
  ].join('\n')
}

// Fortsetzung fuer Reparaturjobs in der Inline-Kette (Chat): ein reparatur-
// oder pruefjob mit Vertragsfehler laeuft begrenzt weiter, statt die Kette
// abzubrechen; identische Fehler stoppen ueber den Loop-Guard.
export function nextRepairStep({ ctx, job, now = Date.now, newJobId, maxGenerations = 3 } = {}) {
  const store = ctx?.store
  if (!store || typeof store.getJob !== 'function' || typeof store.listJobs !== 'function') return null
  const stored = store.getJob(job?.id)
  if (!stored) return null
  const goal = clean(stored.goal)
  const marked = [REPAIR_MARKER, RECHECK_MARKER, REVIEW_REPAIR_MARKER, REVIEW_RECHECK_MARKER].some((marker) => goal.includes(marker))
  if (!marked) return null
  const state = clean(stored.state)
  if (!['failed', 'partial'].includes(state)) return null
  if (stored.exit === 95 || ['contract_invalid', 'role_invalid', 'delegation_invalid'].includes(clean(stored.result?.code))) return null
  const generation = generationOf(stored)
  if (generation >= maxGenerations) return null
  const jobs = store.listJobs()
  const detection = detectRepeatedFailure(chainJobs(jobs, stored.id))
  if (detection.repeated) {
    markLoopGuard({
      store, job: stored, now,
      marker: { stopped: true, reason: detection.reason, evidence: detection.evidence },
    })
    return null
  }
  const created = store.createJob({
    id: newJobId(), role: stored.role, goal: stored.goal,
    missionId: stored.missionId ?? null, stage: stored.stage ?? null,
    replacesJobId: stored.id, generation: generation + 1, now: now(),
  })
  ctx.eventLog.append({
    type: 'job.assigned', jobId: created.id,
    payload: {
      state: 'queued', retry: true, attempt: generation + 1, maxAttempts: maxGenerations,
      replacesJobId: stored.id, reason: clean(stored.result?.code) || 'retry',
    },
  })
  return created
}

export function repairGoalText({ gateJob, failures = [], round = 1, limit = REPAIR_LIMIT } = {}) {
  const lines = [
    `${REPAIR_MARKER} Runde ${round}/${limit}: Die Gate-Pruefung ist an echten Testprotokollen gescheitert.`,
    'Repariere die Ursache im Workspace, umgehe keine Tests und erfinde keine Belege. Lies jede geaenderte Datei zur Kontrolle erneut und melde die Aenderung im Ergebnisvertrag.',
    `Urspruenglicher Pruefauftrag (gate ${clean(gateJob?.id) || 'unbekannt'}):`,
    clip(clean(gateJob?.goal), 900),
    'Gescheiterte Protokolle:',
  ]
  for (const failure of failures) {
    lines.push(`- ${failure.path || failure.command || 'Pruefung'} (Exit ${failure.exitCode ?? 'unbekannt'})`)
    lines.push(`  stderr: ${flat(failure.stderr, 500) || '(leer)'}`)
    lines.push(`  stdout: ${flat(failure.stdout, 300) || '(leer)'}`)
  }
  return lines.join('\n')
}

export function recheckGoalText({ gateJob, repairJob } = {}) {
  return [
    `${RECHECK_MARKER} Nach der Reparatur (Job ${clean(repairJob?.id) || 'unbekannt'}) die Gate-Pruefung erneut ausfuehren: run_check fuer die gescheiterten Ziele wiederholen und Exit-Code, stdout und stderr woertlich belegen.`,
    clip(clean(gateJob?.goal), 1200),
  ].join('\n')
}

function markLoopGuard({ store, job, marker, now }) {
  const base = job.result && typeof job.result === 'object' ? job.result : {}
  store.finishJob(job.id, {
    state: job.state, exit: job.exit, result: { ...base, loopGuard: marker }, deliverable: job.deliverable, now: now(),
  })
}

function rejectDelegation({ ctx, job, error, now }) {
  if (error?.code !== 'delegation_invalid') throw error
  const base = job.result && typeof job.result === 'object' ? job.result : {}
  const marker = { code: error.code, errors: error.errors || [], message: error.message || 'Delegation abgelehnt.' }
  ctx.store.finishJob(job.id, {
    state: job.state, exit: job.exit, result: { ...base, delegationRejected: marker }, deliverable: job.deliverable, now: now(),
  })
  return { handled: true, stopped: true, rejected: true, errors: marker.errors }
}

// Fuehrt die Entscheidung aus: Editor-Reparatur, Gate-Nachpruefung oder
// ehrlicher Stopp. Liefert { handled }, damit die normale Fortsetzung nicht
// dieselbe Gate-Pruefung blind wiederholt.
export function applyRepair({ ctx, job, now = Date.now, newJobId } = {}) {
  const store = ctx?.store
  if (!store || typeof store.getJob !== 'function' || typeof store.listJobs !== 'function') return { handled: false }
  const stored = store.getJob(job?.id)
  if (!stored) return { handled: false }
  const decision = repairDecision({ job: stored, result: stored.result, jobs: store.listJobs() }) || { action: 'none' }
  const nextGeneration = generationOf(stored) + 1
  if (decision.action === 'repair') {
    const blocker = gateBlockerFor({ job: stored, failures: decision.failures })
    let created
    try {
      created = delegateBlockerToEditor({
        ctx, blocker, newJobId, now, marker: REPAIR_MARKER, round: decision.round, limit: decision.limit,
        replacesJobId: stored.id, generation: nextGeneration, intro: 'Die Gate-Pruefung ist an echten Testprotokollen gescheitert.',
      })
    } catch (error) { return rejectDelegation({ ctx, job: stored, error, now }) }
    ctx.eventLog.append({
      type: 'job.assigned', jobId: created.id,
      payload: { state: 'queued', repair: true, round: decision.round, maxRounds: decision.limit, replacesJobId: stored.id },
    })
    return { handled: true, stopped: false, job: created, round: decision.round }
  }
  if (decision.action === 'recheck' && decision.gateJob) {
    const created = store.createJob({
      id: newJobId(), role: 'gate', goal: recheckGoalText({ gateJob: decision.gateJob, repairJob: stored }),
      missionId: decision.gateJob.missionId ?? null, stage: decision.gateJob.stage || null,
      replacesJobId: stored.id, generation: nextGeneration, now: now(),
    })
    ctx.eventLog.append({
      type: 'job.assigned', jobId: created.id,
      payload: { state: 'queued', repair: true, recheck: true, replacesJobId: stored.id },
    })
    return { handled: true, stopped: false, job: created }
  }
  if (decision.action === 'review-repair') {
    const blocker = reviewBlockerFor({ job: stored, block: decision.block })
    let created
    try {
      created = decision.role === 'editor'
        ? delegateBlockerToEditor({ ctx, blocker, newJobId, now, marker: REVIEW_REPAIR_MARKER, round: decision.round, limit: decision.limit, replacesJobId: stored.id, generation: nextGeneration, intro: `Die Pruefung (${clean(stored.role) || 'review'}) hat den Stand blockiert.` })
        : delegateBlocker({ ctx, targetRole: decision.role, blocker, newJobId, now, marker: REVIEW_REPAIR_MARKER, round: decision.round, limit: decision.limit, replacesJobId: stored.id, generation: nextGeneration, intro: `Die Pruefung (${clean(stored.role) || 'review'}) hat den Stand blockiert.` })
    } catch (error) { return rejectDelegation({ ctx, job: stored, error, now }) }
    ctx.eventLog.append({
      type: 'job.assigned', jobId: created.id,
      payload: { state: 'queued', repair: true, round: decision.round, maxRounds: decision.limit, replacesJobId: stored.id },
    })
    return { handled: true, stopped: false, job: created, round: decision.round }
  }
  if (decision.action === 'review-recheck') {
    const reviewJob = decision.reviewJob
    if (!reviewJob) return { handled: false }
    const created = store.createJob({
      id: newJobId(), role: clean(reviewJob.role),
      goal: reviewRecheckGoalText({ reviewJob, repairJob: stored }),
      missionId: reviewJob.missionId ?? null, stage: reviewJob.stage || null,
      replacesJobId: stored.id, generation: nextGeneration, now: now(),
    })
    ctx.eventLog.append({
      type: 'job.assigned', jobId: created.id,
      payload: { state: 'queued', repair: true, recheck: true, replacesJobId: stored.id },
    })
    return { handled: true, stopped: false, job: created }
  }
  if (decision.action === 'stop') {
    markLoopGuard({
      store, job: stored, now,
      marker: { stopped: true, reason: decision.reason, evidence: [stored.id], rounds: decision.rounds, limit: decision.limit },
    })
    return { handled: true, stopped: true }
  }
  return { handled: false }
}
