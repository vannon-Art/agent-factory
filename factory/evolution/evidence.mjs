// Evidenz-Dossier fuer die Routine: kompakt, deterministisch, ohne Keys.
// Phase 1 sieht alles Relevante vom User-Input bis zum Ergebnis; Phase 2
// bekommt nur den Auftrag und das Inventar.
const MAX_TEXT = 400
const MAX_JOBS = 20
const MAX_EVENTS = 40
const MAX_THREADS = 10
const MAX_MESSAGES = 10
const MAX_RUNS = 10
const MAX_NOTES = 20
const SEVERITY_RANK = { high: 0, medium: 1, low: 2 }

const clean = (value) => (typeof value === 'string' ? value.trim() : '')
// Objekte (z. B. ein Handoff als Objekt) werden als JSON-Text gekuerzt statt
// als "[object Object]" im Dossier zu landen.
const asText = (value) => {
  if (typeof value === 'string') return value
  if (value === null || value === undefined) return ''
  if (typeof value === 'object') {
    try { return JSON.stringify(value) ?? '' } catch { return '' }
  }
  return String(value)
}
const cut = (value, max = MAX_TEXT) => {
  const text = asText(value)
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}
const safe = (fn, fallback) => { try { return fn() } catch { return fallback } }
const list = (value) => (Array.isArray(value) ? value : [])

function contractOf(job) {
  const contract = job?.result?.contract
  if (!contract || typeof contract !== 'object') return null
  const tests = list(contract.tests).map((entry) => ({ name: cut(entry?.name, 80), status: cut(entry?.status, 20) }))
  return {
    status: cut(contract.status, 40),
    summary: cut(contract.summary),
    evidenceCount: list(contract.evidence).length,
    tests,
    passedTests: tests.filter((entry) => entry.status === 'passed').length,
    verdict: cut(contract.verdict, 40) || null,
    findingsCount: list(contract.findings).length,
    handoff: cut(contract.board?.handoff),
  }
}

function jobView(job) {
  const result = job?.result && typeof job.result === 'object' ? job.result : {}
  const plan = result.promptPlan && typeof result.promptPlan === 'object' ? result.promptPlan : null
  const provider = result.provider && typeof result.provider === 'object'
    ? { providerId: cut(result.provider.providerId, 80), model: cut(result.provider.model, 120) }
    : null
  const skillIds = plan ? list(plan.skillIds).map((id) => cut(id, 80)) : []
  return {
    id: job.id,
    role: job.role,
    goal: cut(job.goal),
    state: job.state,
    exit: job.exit ?? null,
    missionId: job.missionId ?? null,
    stage: job.stage ?? null,
    generation: job.generation ?? 1,
    errorCode: cut(result.code, 80) || null,
    loopGuard: Boolean(result.loopGuard?.stopped),
    hasDelivery: Boolean(job.deliverable),
    handoff: cut(result.contract?.board?.handoff),
    skillIds,
    provider,
    promptPlan: plan ? {
      skillIds,
      baseParts: list(plan.baseParts).map((part) => cut(part, 40)),
      blockIds: list(plan.blockIds).map((id) => cut(id, 80)),
      intentIds: list(plan.intentIds).map((id) => cut(id, 80)),
      chars: Number.isInteger(plan.chars) ? plan.chars : null,
    } : null,
    contract: contractOf(job),
    createdAt: job.createdAt ?? null,
    updatedAt: job.updatedAt ?? null,
  }
}

export function collectDossier({ store, eventLog, triggerJob, now = Date.now } = {}) {
  const at = typeof now === 'function' ? now() : now
  const jobs = safe(() => store.listJobs(), []).slice(-MAX_JOBS).map(jobView)
  const triggerView = triggerJob ? jobView(triggerJob) : null
  const trigger = triggerView ? { jobId: triggerJob.id, skills: triggerView.skillIds, ...triggerView } : null
  const missions = safe(() => store.listMissions(), []).slice(-MAX_JOBS).map((mission) => ({
    id: mission.id, goal: cut(mission.goal), stageIndex: mission.stageIndex, state: mission.state,
  }))
  const threads = safe(() => store.listThreads(), []).slice(-MAX_THREADS).map((thread) => ({
    id: thread.id, title: cut(thread.title, 120), role: thread.role,
    messages: safe(() => store.listMessages(thread.id), []).slice(-MAX_MESSAGES).map((message) => ({
      author: message.author, text: cut(message.text), status: message.status, createdAt: message.createdAt ?? null,
    })),
  }))
  const events = safe(() => eventLog.list(), []).slice(-MAX_EVENTS).map((event) => ({
    seq: event.seq, type: event.type, jobId: event.jobId ?? null, payload: cut(JSON.stringify(event.payload ?? {}), 300),
  }))
  const promptBlocks = safe(() => store.listPromptBlocks({ status: 'active' }), []).map((block) => ({
    id: block.id, role: block.role, part: block.part, title: cut(block.title, 120), body: cut(block.body), weight: block.weight,
  }))
  const skillBlocks = safe(() => store.listSkillBlocks({ status: 'active' }), []).map((block) => ({
    id: block.id, skillId: block.skillId, title: cut(block.title, 120), body: cut(block.body),
    roles: block.roles, stages: block.stages, weight: block.weight,
  }))
  const intents = safe(() => store.listIntents({ status: 'active' }), []).map((intent) => ({
    id: intent.id, title: cut(intent.title, 120), role: intent.role, stage: intent.stage,
    skillId: intent.skillId, part: intent.part, weight: intent.weight, rationale: cut(intent.rationale, 200),
  }))
  const priorRuns = safe(() => store.listRoutineRuns({ limit: MAX_RUNS }), []).map((run) => ({
    id: run.id, status: run.status, task: cut(run.task), error: cut(run.error), createdAt: run.createdAt ?? null,
  }))
  const notes = safe(() => store.listRoutineNotes({ limit: MAX_NOTES }), []).map((note) => ({
    kind: note.kind, content: cut(note.content), createdAt: note.createdAt ?? null,
  }))
  return { generatedAt: at, trigger, jobs, missions, threads, events, promptBlocks, skillBlocks, intents, priorRuns, notes }
}

export function detectAnomalies(dossier = {}) {
  const anomalies = []
  const add = (code, severity, subject, detail) => anomalies.push({
    code, severity, subject: String(subject ?? 'global'), detail: cut(detail, 240),
  })
  const roleFailures = new Map()
  for (const job of list(dossier.jobs)) {
    const subject = job.id || 'job'
    if (job.state === 'failed' || job.state === 'blocked') {
      add(job.state === 'blocked' ? 'job_blocked' : 'job_failed', job.state === 'blocked' ? 'medium' : 'high', subject, `${job.role}: ${job.errorCode || job.state}`)
      roleFailures.set(job.role, (roleFailures.get(job.role) || 0) + 1)
    }
    if (job.loopGuard) add('loop_guard', 'high', subject, 'Loop-Guard hat die Kette gestoppt.')
    if (job.errorCode === 'contract_invalid') add('contract_invalid', 'high', subject, 'Antwort enthielt keinen gueltigen Vertrag.')
    if (job.errorCode === 'delivery_failed') add('delivery_failed', 'high', subject, 'Lieferung konnte nicht erzeugt werden.')
    const contract = job.contract
    if (contract && (job.state === 'complete' || job.state === 'complete_with_warnings')) {
      if (contract.evidenceCount === 0) add('missing_evidence', 'medium', subject, 'Abschluss ohne Beleg.')
      if (job.hasDelivery && contract.passedTests === 0) add('missing_passed_test', 'medium', subject, 'Lieferung ohne bestandenen Test.')
      if (!contract.handoff) add('missing_handoff', 'low', subject, 'Abschluss ohne Handoff.')
    }
  }
  for (const [role, count] of roleFailures) {
    if (count >= 2) add('repeated_role_failure', 'medium', role, `${count} fehlgeschlagene Laeufe derselben Rolle.`)
  }
  for (const run of list(dossier.priorRuns)) {
    if (run.status === 'failed') add('routine_failed', 'medium', run.id || 'routine', run.error || 'Routine-Lauf fehlgeschlagen.')
  }
  anomalies.sort((a, b) => (
    (SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity])
    || (a.code < b.code ? -1 : a.code > b.code ? 1 : 0)
    || (a.subject < b.subject ? -1 : a.subject > b.subject ? 1 : 0)
  ))
  return anomalies
}
