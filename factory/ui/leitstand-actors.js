// Regie statt Aufstellung. Diese Datei entscheidet aus dem Laufzustand, was
// eine Figur tut: am Platz arbeiten, aufstehen, zu einem anderen Tisch laufen,
// mit jemandem reden, warten, überlastet sein, feiern oder ausfallen.
//
// Sie kennt keine Pixel und keinen Canvas. Sie gibt Weltkoordinaten (1060x560),
// eine Pose und eine Blickrichtung zurück; das Zeichnen macht die Bühne.
import { assignStations, roomById } from '/ui/bureau-layout.js'

const WALK_SPEED = 96 // Welteinheiten pro Sekunde
const FAIL_HOLD_MS = 12_000
const CHEER_HOLD_MS = 6_000
const TALK_TTL_MS = 5 * 60_000

const pick = (list, index) => list[index % Math.max(1, list.length)] || null

// Ein Job-Zustand je Rolle, nicht je Agent: die Laufzeit vergibt Jobs an
// Rollen, und mehrere Agenten einer Rolle teilen sich die Arbeit.
function jobsByRole(jobs = []) {
  const map = new Map()
  for (const job of jobs) {
    const role = String(job.role || '')
    if (!role) continue
    const entry = map.get(role) || { running: 0, queued: 0, last: null, lastFailedAt: 0, lastDoneAt: 0 }
    if (job.state === 'running') entry.running += 1
    if (job.state === 'queued') entry.queued += 1
    const finished = job.finishedAt ? Date.parse(job.finishedAt) : 0
    if (Number.isFinite(finished) && finished > (entry.last?.at || 0)) {
      entry.last = { at: finished, exit: job.exit, id: job.id }
      if (job.exit !== undefined && job.exit !== null && Number(job.exit) !== 0) entry.lastFailedAt = finished
      else if (job.exit === 0) entry.lastDoneAt = finished
    }
    map.set(role, entry)
  }
  return map
}

// Wer mit wem spricht: die letzten Kommentare im Forum nennen Autor und
// Adressaten. Zwei echte Rollen, kein erfundenes Paar.
function talkPairs(board, now) {
  const pairs = []
  for (const thread of board?.threads || []) {
    const comments = Array.isArray(thread?.comments) ? thread.comments : []
    const last = comments.at(-1)
    if (!last) continue
    const at = Date.parse(last.at || last.createdAt || thread?.updatedAt || '')
    if (Number.isFinite(at) && now - at > TALK_TTL_MS) continue
    const from = String(last.author || last.role || '')
    const to = String(thread?.role || '')
    if (from && to && from !== to) pairs.push({ from, to, at: Number.isFinite(at) ? at : now })
  }
  return pairs
}

function activityFor({ role, jobInfo, now, talk }) {
  if (talk) return { activity: 'talk', withRole: talk }
  if (jobInfo?.running > 1) return { activity: 'overload' }
  if (jobInfo?.running === 1) return { activity: 'work' }
  if (jobInfo?.queued > 0) return { activity: 'think' }
  if (jobInfo?.lastFailedAt && now - jobInfo.lastFailedAt < FAIL_HOLD_MS) return { activity: 'failed' }
  if (jobInfo?.lastDoneAt && now - jobInfo.lastDoneAt < CHEER_HOLD_MS) return { activity: 'cheer' }
  return { activity: 'idle' }
}

export function buildActors({ agents = [], jobs = [], board = null, profiles = null, now = Date.now() }) {
  const stations = assignStations(agents)
  const roles = jobsByRole(jobs)
  const pairs = talkPairs(board, now)

  // Ein Platz, eine Figur. Doppelte Rollen (etwa nach mehreren Ziehungen)
  // wuerden als Klone auf der Buehne stehen; gezeigt wird der Agent, der
  // gerade arbeitet, sonst der aelteste. Das ist die Buero-Wahrheit, nicht
  // eine Auswahl nach Geschmack.
  const priority = (agent) => {
    const info = roles.get(String(agent.role || ''))
    if (info?.running) return 0
    if (info?.queued) return 1
    if (info?.lastFailedAt && now - info.lastFailedAt < FAIL_HOLD_MS) return 2
    return 3
  }
  const chosen = new Map()
  let front = 0
  for (const agent of [...agents].sort((a, b) => priority(a) - priority(b) || String(a.createdAt || '').localeCompare(String(b.createdAt || '')))) {
    const role = String(agent.role || '')
    if (!role || chosen.has(role)) continue
    const station = stations.get(String(agent.id))
    if (!station) continue
    // Die vordere Reihe ist die Nähe zur Kamera, nicht der Rest. Drei Figuren
    // dort reichen; mehr stehen der Sprechblase im Weg.
    if (station.layer === 'front') {
      if (front >= 3) continue
      front += 1
    }
    chosen.set(role, agent)
    if (chosen.size >= 7) break
  }

  return [...chosen.values()].map((agent, index) => {
    const role = String(agent.role || '')
    const profile = profiles?.get?.(role) || null
    const createdAt = Date.parse(agent.createdAt || '')
    const isNew = Number.isFinite(createdAt) && now - createdAt < 5 * 60_000
    const station = stations.get(String(agent.id)) || null
    const pair = pairs.find((entry) => entry.from === role || entry.to === role) || null
    const state = activityFor({ role, jobInfo: roles.get(role), now, talk: pair ? (pair.from === role ? pair.to : pair.from) : '' })
    // Ein Gespräch trifft sich im Gang; alles andere bleibt am eigenen Platz.
    const room = station ? roomById(station.room) : null
    // `id` gehoert dazu: die Buehne ordnet Tischlicht ueber den Platz zu, nicht
    // ueber die Koordinate. Ohne id leuchtet kein Monitor.
    const home = station ? { id: station.id, x: station.x, y: station.y, room: station.room, layer: station.layer } : null
    const talkPoint = room ? { x: room.talk[0], y: room.talk[1] } : null
    const target = state.activity === 'talk' && talkPoint ? talkPoint : home
    return {
      id: String(agent.id),
      role,
      name: agent.name || role,
      level: Number(profile?.level) || Number(agent.level) || 1,
      roleLabel: profile?.roleLabel || agent.roleLabel || '',
      progressPct: Math.max(0, Math.min(1, Number(profile?.progressPct) || 0)),
      isNew,
      station: home,
      scale: station?.scale || 0.8,
      layer: station?.layer || 'back',
      activity: state.activity,
      talkWith: state.withRole || '',
      phase: index * 0.83,
      home,
      target,
      x: home?.x ?? 40 + index * 40,
      y: home?.y ?? 520,
      facing: 1,
      // Wie lange die Figur schon unterwegs ist; die Bühne nutzt das für die
      // Schrittfrequenz, nicht für eine neue Wahrheit.
      traveled: 0,
      path: null,
      pathIndex: 0,
    }
  })
}

// Laufweg: erst in den Gang, dann zum Ziel. Ein Sprung ist kein Laufweg.
export function routeFor(from, to) {
  if (!to) return []
  if (!from) return [{ x: to.x, y: to.y }]
  if (Math.abs(from.x - to.x) < 1 && Math.abs(from.y - to.y) < 1) return []
  const aisleY = Math.min(500, Math.max(from.y, to.y))
  const points = []
  if (from.y !== aisleY) points.push({ x: from.x, y: aisleY })
  if (to.x !== from.x) points.push({ x: to.x, y: aisleY })
  points.push({ x: to.x, y: to.y })
  return points
}

// Bewegung pro Frame. Gibt dieselbe Liste zurück, damit der Renderer keine
// Kopien pro Bild braucht.
export function stepActors(actors = [], dtMs = 16) {
  const step = (WALK_SPEED * Math.min(64, dtMs)) / 1000
  for (const actor of actors) {
    const goal = actor.target
    if (!goal) continue
    const same = Math.abs(actor.x - goal.x) < 1.5 && Math.abs(actor.y - goal.y) < 1.5
    if (same) {
      actor.path = null
      actor.traveled = Math.max(0, actor.traveled - step * 2)
      continue
    }
    if (!actor.path || !actor.path.length) actor.path = routeFor({ x: actor.x, y: actor.y }, goal)
    let budget = step
    while (budget > 0 && actor.path.length) {
      const next = actor.path[0]
      const dx = next.x - actor.x
      const dy = next.y - actor.y
      const dist = Math.hypot(dx, dy)
      if (dist < 0.5) { actor.path.shift(); continue }
      const take = Math.min(budget, dist)
      const move = take / dist
      actor.x += dx * move
      actor.y += dy * move
      if (Math.abs(dx) > 0.5) actor.facing = dx > 0 ? 1 : -1
      actor.traveled += take
      budget -= take
      if (take >= dist) actor.path.shift()
    }
  }
  return actors
}

// Pose fürs Zeichnen. Der Laufweg kennt nur „unterwegs“; der Grund bleibt.
export function poseOf(actor) {
  const moving = Boolean(actor.path && actor.path.length)
  if (moving) return { pose: 'walk', seated: false }
  switch (actor.activity) {
    case 'work': return { pose: 'work', seated: true }
    case 'think': return { pose: 'think', seated: true }
    case 'overload': return { pose: 'overload', seated: true }
    case 'failed': return { pose: 'failed', seated: true }
    case 'cheer': return { pose: 'cheer', seated: false }
    case 'talk': return { pose: 'talk', seated: false }
    default: return { pose: 'idle', seated: false }
  }
}

export function moodOf(actor) {
  if (actor.activity === 'failed') return 'alarm'
  if (actor.activity === 'overload') return 'hot'
  if (actor.activity === 'work') return 'focus'
  if (actor.activity === 'cheer') return 'warm'
  if (actor.activity === 'think') return 'cool'
  return 'calm'
}

export const ACTOR_CONSTANTS = Object.freeze({ WALK_SPEED, FAIL_HOLD_MS, CHEER_HOLD_MS })
