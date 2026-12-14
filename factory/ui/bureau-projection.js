// Datenprojektion des Büros: Runtime-Status -> Figuren, Zustände, Plätze.
// Kein React, kein DOM, kein Zufall. Die Geometrie kommt aus bureau-layout.js,
// die Bewegung aus bureau-motion.js. Leer bleibt leer; fehlende Quellen werden
// markiert, nicht durch erfundene Agenten oder Jobs ersetzt.
import { accentFor, canonicalRole, nameFor, poolIdFor } from '/ui/cast.js'
import { deriveAgentHealth } from '/ui/swarm-health.js'
import { phaseOfJob } from '/ui/l4-phases.js'
import { PORTRAIT_ART_POOLS } from '/ui/agent-visuals.js'
import {
  BUREAU_H,
  BUREAU_ROOMS,
  BUREAU_W,
  assignStations,
  pathFor,
  roomById,
  targetFor,
} from '/ui/bureau-layout.js'

export { BUREAU_H, BUREAU_W }
export const BUREAU_ZONES = BUREAU_ROOMS

export const BUREAU_STATES = Object.freeze(['idle', 'work', 'walk', 'talk', 'review', 'cheer', 'waiting', 'failed', 'done'])

// Angezeigte Verbindungszustaende. Ein unbekannter Wert wird als Text
// durchgereicht, nicht auf `live` umgeschrieben.
export const CONNECTION_STATES = Object.freeze(['live', 'stale', 'reconnecting', 'offline', 'replay', 'truncated', 'missing'])

export const STATE_LABELS = Object.freeze({
  idle: 'bereit', work: 'bei der Arbeit', walk: 'unterwegs', talk: 'im Gespraech',
  review: 'prueft', cheer: 'freut sich', waiting: 'wartet', failed: 'gescheitert', done: 'fertig',
})

// Nur echte Signale. Kein Job, kein Ping, kein Abschluss -> `idle`.
function stateFor(agent, health, ctx) {
  const role = canonicalRole(agent.role)
  const ping = ctx.pingState.get(role) || null
  if (health.state === 'failed') return 'failed'
  if (ping === 'open' || ping === 'fetched' || ping === 'seen') return 'talk'
  if (ctx.talkRoles.has(role)) return 'talk'
  const queuedNow = ctx.jobs.some((job) => canonicalRole(job.role) === role && String(job.state || '') === 'queued')
  if (queuedNow) return 'walk'
  if (health.state === 'waiting') return 'waiting'
  if (health.state === 'verifying') return 'review'
  if (health.state === 'running') {
    const phase = phaseOfJob(ctx.currentJob || agent.currentJob || { state: 'running' })
    if (phase.id === 'verifying') return 'review'
    return 'work'
  }
  if (health.state === 'healthy') return 'cheer'
  const complete = ctx.jobs.some((job) => canonicalRole(job.role) === role && ['complete', 'done'].includes(String(job.state || '')))
  if (complete) return 'done'
  return 'idle'
}

export function projectBureau({ status = {}, routing = {}, board = {}, connection = {}, focusZone = null, now = Date.now() } = {}) {
  const agentsIn = Array.isArray(status.agents) ? status.agents : []
  const jobs = Array.isArray(status.jobs) ? status.jobs : []
  const currentJob = status.missions?.current?.job || null
  const pingState = new Map()
  for (const [role, value] of Object.entries(status.pings || {})) pingState.set(canonicalRole(role), value)
  const runningRoles = new Set(jobs.filter((job) => job.state === 'running').map((job) => canonicalRole(job.role)))

  // Frischer Thread-Ping oder Kommentar je Rolle: das echte Talk-Signal.
  const talkRoles = new Set()
  for (const thread of Array.isArray(board.threads) ? board.threads : []) {
    for (const ping of thread.pings || []) {
      if (['open', 'fetched', 'seen'].includes(String(ping.state || 'open'))) talkRoles.add(canonicalRole(ping.role))
    }
    for (const comment of thread.comments || []) {
      const at = Date.parse(comment.at || comment.createdAt || '')
      if (Number.isFinite(at) && now - at >= 0 && now - at < 120_000) talkRoles.add(canonicalRole(comment.author))
    }
  }

  const healthCtx = {
    jobs,
    currentJob,
    pingState,
    runningRoles,
    talkRoles,
    now,
    connection,
    blocked: {
      missions: Number(status.blockedMissions || 0),
      jobs: Number(status.blockedJobs || 0),
    },
  }

  const connectionState = connection.state ? String(connection.state) : 'live'
  const stations = assignStations(agentsIn)
  const grouped = new Map()
  for (const agent of agentsIn) {
    const station = stations.get(String(agent.id))
    const zone = station?.room || 'office'
    const list = grouped.get(zone) || []
    list.push(agent)
    grouped.set(zone, list)
  }

  const zones = BUREAU_ROOMS.map((room) => ({
    ...room,
    focus: [room.x + room.w / 2, room.y + room.h / 2],
    count: (grouped.get(room.id) || []).length,
    active: focusZone === room.id,
    dimmed: Boolean(focusZone && focusZone !== room.id),
  }))

  const agents = []
  for (const agent of agentsIn) {
    const station = stations.get(String(agent.id))
    if (!station) continue
    const pool = poolIdFor(agent.role)
    const health = deriveAgentHealth(agent, healthCtx)
    const state = stateFor(agent, health, healthCtx)
    const target = targetFor(station, state)
    const path = pathFor(station, target)
    const job = jobs.find((entry) => entry.agentId === agent.id && entry.state === 'running') ||
      jobs.find((entry) => canonicalRole(entry.role) === canonicalRole(agent.role) && entry.state === 'running') ||
      null
    const room = roomById(station.room)
    agents.push({
      id: String(agent.id),
      role: canonicalRole(agent.role),
      name: nameFor(agent.role),
      accent: accentFor(agent.role),
      pool,
      zone: station.room,
      roomLabel: room?.label || station.room,
      stationId: station.id,
      seat: station.id,
      x: station.x,
      y: station.y,
      home: { x: station.x, y: station.y },
      target,
      path,
      scale: station.scale,
      layer: station.layer,
      desk: station.desk,
      state,
      stateLabel: STATE_LABELS[state],
      dimmed: Boolean(focusZone && focusZone !== station.room),
      jobId: job?.id || null,
      task: job?.task ? String(job.task).slice(0, 80) : '',
      // Jenova hat keinen Store-Lock. Das Template-Portraet bleibt sichtbar,
      // aber die fehlende Freigabe wird nicht verschwiegen.
      lockMissing: pool === 'jenova',
      hasPortrait: PORTRAIT_ART_POOLS.includes(pool),
      connection: connectionState,
    })
  }

  const focus = zones.find((zone) => zone.id === focusZone) || null
  return {
    width: BUREAU_W,
    height: BUREAU_H,
    zones,
    agents,
    focus,
    empty: agents.length === 0,
    missing: agentsIn.length === 0 ? 'Kein Agent im Status. Die Buehne bleibt leer.' : '',
    counts: BUREAU_STATES.reduce((acc, state) => {
      acc[state] = agents.filter((agent) => agent.state === state).length
      return acc
    }, {}),
    signals: {
      connection: connectionState,
      stale: connectionState === 'stale',
      reconnecting: connectionState === 'reconnecting',
      offline: connectionState === 'offline',
      replay: connectionState === 'replay',
      truncated: connectionState === 'truncated',
      missing: connectionState === 'missing',
      routingKeys: Array.isArray(routing.keys) ? routing.keys.length : 0,
      threads: Array.isArray(board.threads) ? board.threads.length : 0,
    },
  }
}
