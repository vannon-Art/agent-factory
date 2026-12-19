// Autonomer Reparaturpfad: Scheitert die Gate-Pruefung an echten
// Testprotokollen, wandert der konkrete Fehler zurueck an den Editor; nach
// dessen Aenderung prueft das Gate dieselben Ziele erneut. Die Runden sind
// begrenzt und laufen als Kette (replacesJobId), damit der Loop-Guard greift.
import { chainJobs } from './loop-guard.mjs'

export const REPAIR_LIMIT = 2
export const REPAIR_MARKER = '[gate-reparatur]'
export const RECHECK_MARKER = '[gate-nachpruefung]'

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
  if (job?.role === 'editor' && goal.includes(REPAIR_MARKER)) {
    const state = clean(job?.state)
    if (['complete', 'complete_with_warnings', 'partial'].includes(state)) {
      return { action: 'recheck', gateJob: gateJobOf(jobs, job) }
    }
    return null
  }
  if (job?.role !== 'gate') return null
  const failures = failedProtocols(result)
  if (failures.length === 0) return null
  const rounds = repairRounds(jobs, job)
  if (rounds >= limit) return { action: 'stop', reason: 'repair_budget_exceeded', rounds, limit }
  return { action: 'repair', round: rounds + 1, limit, failures }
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
    const created = store.createJob({
      id: newJobId(), role: 'editor',
      goal: repairGoalText({ gateJob: stored, failures: decision.failures, round: decision.round, limit: decision.limit }),
      replacesJobId: stored.id, generation: nextGeneration, now: now(),
    })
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
  if (decision.action === 'stop') {
    markLoopGuard({
      store, job: stored, now,
      marker: { stopped: true, reason: decision.reason, evidence: [stored.id], rounds: decision.rounds, limit: decision.limit },
    })
    return { handled: true, stopped: true }
  }
  return { handled: false }
}
