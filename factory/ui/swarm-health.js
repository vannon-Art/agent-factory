// Schwarm-Health-Visualizer: bildet Agenten-Knoten auf ihren aktuellen
// Aufgaben-Zustand ab und liefert Farbcodes, Puls-Profile und Gesamt-Vitalitaet.
import { phaseOfJob } from '/ui/l4-phases.js'

export const HEALTH_STATES = Object.freeze([
  { id: 'running', label: 'schmiedet', color: 'var(--signal)', hex: '#d7ff3f', cadence: 'fast', order: 0 },
  { id: 'verifying', label: 'wägt ab', color: 'var(--sky)', hex: '#78c8ff', cadence: 'medium', order: 1 },
  { id: 'waiting', label: 'harrt', color: 'var(--warn)', hex: '#ffb84d', cadence: 'steady', order: 2 },
  { id: 'failed', label: 'gescheitert', color: 'var(--bad)', hex: '#ff6259', cadence: 'urgent', order: 3 },
  { id: 'healthy', label: 'gestärkt', color: 'var(--mint)', hex: '#6ef7c8', cadence: 'calm', order: 4 },
  { id: 'idle', label: 'ruht', color: 'var(--dim)', hex: '#a19280', cadence: 'ambient', order: 5 },
])

const HEALTH_BY_ID = new Map(HEALTH_STATES.map((item) => [item.id, item]))

const RECENT_FAILURE_MS = 120_000
const RECENT_SUCCESS_MS = 30_000

function jobTimestamp(job) {
  const raw = job?.finishedAt || job?.startedAt || job?.createdAt || 0
  const ts = typeof raw === 'number' ? raw : Date.parse(raw)
  return Number.isFinite(ts) ? ts : 0
}

function jobsForAgent(agent, jobs = []) {
  const id = String(agent?.id || '')
  const role = String(agent?.role || '')
  const isSynthetic = id === `role-${role}`
  return jobs
    .filter((j) => {
      if (!j) return false
      if (j.agentId) {
        if (j.agentId === id) return true
        return isSynthetic && j.role === role
      }
      return j.role === role
    })
    .sort((a, b) => jobTimestamp(b) - jobTimestamp(a))
}

export function deriveAgentHealth(agent = {}, ctx = {}) {
  const role = String(agent.role || '')
  const id = String(agent.id || role || 'agent')
  const now = Number(ctx.now || Date.now())
  const jobs = Array.isArray(ctx.jobs) ? ctx.jobs : []
  const currentJob = ctx.currentJob || null
  const ping = ctx.pingState instanceof Map ? ctx.pingState.get(role) : (ctx.pingState?.[role] || null)
  const runningRoles = ctx.runningRoles instanceof Set ? ctx.runningRoles : new Set(ctx.runningRoles || [])

  const matched = jobsForAgent(agent, jobs)
  const onDuty = Boolean(
    currentJob && (
      (currentJob.agentId && currentJob.agentId === id) ||
      (!currentJob.agentId && currentJob.role === role) ||
      id === `role-${role}`
    ),
  )

  const activeJob = matched.find((j) => j.state === 'running') || (onDuty ? currentJob : null)
  const hasSpecificRunningElsewhere = Boolean(
    !activeJob &&
    jobs.some((j) => j && j.role === role && j.state === 'running' && j.agentId && j.agentId !== id),
  )
  const isRunning = Boolean(activeJob) || (runningRoles.has(role) && !hasSpecificRunningElsewhere)

  let stateId = 'idle'
  let reason = 'bereit im Atelier'

  if (isRunning) {
    const phase = phaseOfJob(activeJob || { state: 'running' })
    if (phase.id === 'verifying') {
      stateId = 'verifying'
      reason = phase.outcome === 'cancelling' ? 'Abbruch wird geprüft' : `Auftrag in ${phase.label}`
    } else {
      stateId = 'running'
      reason = activeJob?.task ? `arbeitet: ${String(activeJob.task).slice(0, 48)}` : 'arbeitet an Auftrag'
    }
  } else {
    const latestJob = matched[0] || null
    const latestTs = jobTimestamp(latestJob)
    const elapsedMs = latestTs > 0 ? Math.max(0, now - latestTs) : 0
    const latestPhase = latestJob ? phaseOfJob(latestJob) : null
    const isFailure = Boolean(
      latestJob &&
      latestPhase?.id === 'terminal' &&
      (latestPhase.outcome === 'failed' || latestPhase.outcome === 'blocked' || latestPhase.outcome === 'warn'),
    )
    const hasWaiting = matched.some((j) => j.state === 'waiting' || j.state === 'queued')

    if (isFailure && (!latestTs || elapsedMs < RECENT_FAILURE_MS)) {
      stateId = 'failed'
      reason = latestPhase.outcome === 'blocked'
        ? 'Auftrag blockiert'
        : latestPhase.outcome === 'warn'
          ? 'Abschluss mit Warnungen'
          : `Auftrag fehlgeschlagen (Exit ${latestJob.exit ?? '—'})`
    } else if (hasWaiting || ping === 'open') {
      stateId = 'waiting'
      reason = ping === 'open' ? 'offener Ping wartet auf Abruf' : 'Auftrag wartet in Queue/Delegation'
    } else if (ping === 'fetched' || ping === 'seen') {
      stateId = 'verifying'
      reason = ping === 'fetched' ? 'Ping abgerufen, wird geprüft' : 'Ping gelesen, Antwort offen'
    } else if (latestJob && latestPhase?.outcome === 'complete' && (!latestTs || elapsedMs < RECENT_SUCCESS_MS)) {
      stateId = 'healthy'
      reason = 'Auftrag sauber abgeschlossen'
    }
  }

  const meta = HEALTH_BY_ID.get(stateId) || HEALTH_BY_ID.get('idle')
  return {
    agentId: id,
    role,
    state: meta.id,
    label: meta.label,
    color: meta.color,
    hex: meta.hex,
    cadence: meta.cadence,
    reason,
  }
}

export function summarizeSwarmHealth(nodes = [], ctx = {}) {
  const counts = {
    running: 0,
    verifying: 0,
    waiting: 0,
    failed: 0,
    healthy: 0,
    idle: 0,
    total: 0,
  }
  const byAgentId = new Map()
  for (const agent of nodes || []) {
    if (!agent?.id) continue
    const entry = deriveAgentHealth(agent, ctx)
    byAgentId.set(agent.id, entry)
    counts[entry.state] = (counts[entry.state] || 0) + 1
    counts.total += 1
  }

  const connState = ctx.connection?.state || 'live'
  const cooling = Boolean(ctx.cooling)

  const blockedMissions = Math.max(0, Number(ctx.blocked?.missions || 0))
  const blockedJobs = Math.max(0, Number(ctx.blocked?.jobs || 0))
  // Die Buehne zeigt zuerst blockierte Missionen. Nur wenn keine Mission
  // blockiert ist, aber Jobs haengen, nennt sie die Jobs.
  const blocked = blockedMissions || blockedJobs
  let overall = 'nominal'
  let overallLabel = 'Bühne ruhig'
  let overallColor = 'var(--mint)'

  if (connState === 'offline' || counts.failed > 0) {
    overall = 'critical'
    overallLabel = counts.failed > 0 ? `${counts.failed} Fehler` : 'Offline'
    overallColor = 'var(--bad)'
  } else if (blocked > 0) {
    overall = 'degraded'
    overallLabel = `${blocked} blockiert`
    overallColor = 'var(--warn)'
  } else if (counts.waiting > 0 || cooling || connState === 'stale') {
    overall = 'degraded'
    overallLabel = counts.waiting > 0 ? `${counts.waiting} wartet` : cooling ? 'Cooldown' : 'Veraltet'
    overallColor = 'var(--warn)'
  } else if (counts.running > 0 || counts.verifying > 0) {
    overall = 'active'
    overallLabel = counts.running > 0 ? `${counts.running} aktiv` : `${counts.verifying} prüft`
    overallColor = 'var(--signal)'
  }

  let score = 100
  // Blockierte Arbeit senkt den Score auch dann, wenn die Buehne noch keine
  // Knoten hat. Sonst widerspricht "100 %" dem Label "blockiert".
  if (counts.total > 0 || blocked > 0) {
    const penalty = (counts.failed * 35) + (counts.waiting * 12) + (blocked * 8) + (cooling ? 10 : 0) + (connState === 'offline' ? 40 : connState === 'stale' ? 15 : 0)
    score = Math.max(0, Math.min(100, Math.round(100 - penalty / Math.max(1, counts.total > 2 ? Math.sqrt(counts.total) : 1))))
  } else if (connState === 'offline') {
    score = 0
  }

  return {
    counts,
    byAgentId,
    overall,
    overallLabel,
    overallColor,
    score,
    states: HEALTH_STATES,
  }
}
