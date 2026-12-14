// Projektion der Buerobuehne: deterministisch, ehrlich, ohne erfundene
// Agenten. Geprueft werden Zonen, Zustaende, Sitze, Fallbacks und die
// Trennung von wirklichen Signalen.
import { register } from 'node:module'

register(new URL('./ui-app-loader.mjs', import.meta.url))

const { BUREAU_STATES, BUREAU_ZONES, CONNECTION_STATES, projectBureau } = await import('../ui/bureau-projection.js')

let failed = 0
let checks = 0
const ok = (name, condition, detail = '') => {
  checks += 1
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

const NOW = Date.parse('2026-12-13T22:00:00.000Z')
const base = { status: {}, routing: {}, board: {}, connection: {}, now: NOW }

ok('zones.seven', BUREAU_ZONES.length === 7, BUREAU_ZONES.map((z) => z.id).join(','))
ok('states.nine', BUREAU_STATES.length === 9 && BUREAU_STATES.includes('cheer'), BUREAU_STATES.join(','))

const empty = projectBureau(base)
ok('empty.no_agents', empty.empty === true && empty.agents.length === 0)
ok('empty.honest', Boolean(empty.missing))

const baseAgents = [
  { id: 'a1', role: 'orchestrator', state: 'active' },
  { id: 'a2', role: 'main', state: 'active' },
  { id: 'a3', role: 'editor', state: 'active' },
  { id: 'a4', role: 'evil-twin', state: 'active' },
  { id: 'a5', role: 'crosscheck', state: 'active' },
  { id: 'a6', role: 'code-searcher', state: 'active' },
]
const idle = projectBureau({ ...base, status: { agents: baseAgents } })
ok('idle.count', idle.agents.length === 6)
ok('idle.state', idle.agents.every((agent) => agent.state === 'idle'), idle.agents.map((a) => a.state).join(','))
ok('idle.zones', idle.agents.every((agent) => BUREAU_ZONES.some((zone) => zone.id === agent.zone)))
ok('idle.unique_ids', new Set(idle.agents.map((agent) => agent.id)).size === 6)
const jenova = idle.agents.find((agent) => agent.role === 'crosscheck')
ok('idle.jenova_lock', jenova?.lockMissing === true && jenova?.hasPortrait === true, 'Porträt ohne Lock')
ok('idle.portraits', idle.agents.every((agent) => agent.hasPortrait === true) && idle.agents.filter((agent) => agent.lockMissing).length === 1, '30er-Pool, nur Jenova ohne Lock')
ok('connection.states', CONNECTION_STATES.join(',') === 'live,stale,reconnecting,offline,replay,truncated,missing', CONNECTION_STATES.join(','))
for (const state of CONNECTION_STATES) {
  const signal = projectBureau({ ...base, connection: { state } }).signals
  ok(`connection.${state}`, signal.connection === state && (state === 'live' || signal[state] === true), state)
}
ok('idle.station', idle.agents.every((agent) => Boolean(agent.stationId) && Boolean(agent.roomLabel)))
ok('idle.path', idle.agents.every((agent) => Array.isArray(agent.path) && agent.path.length >= 1))
ok('idle.target_home', idle.agents.every((agent) => agent.target.x === agent.home.x && agent.target.y === agent.home.y))

const running = {
  agents: [{ id: 'r1', role: 'editor', state: 'active' }],
  jobs: [{ id: 'j1', role: 'editor', agentId: 'r1', state: 'running', startedAt: new Date(NOW - 5000).toISOString(), task: 'Schneide die Szene' }],
}
ok('state.work', projectBureau({ ...base, status: running }).agents[0].state === 'work')

const waiting = {
  agents: [{ id: 'w1', role: 'editor', state: 'active' }],
  jobs: [{ id: 'j2', role: 'editor', agentId: 'w1', state: 'waiting', createdAt: new Date(NOW - 5000).toISOString() }],
}
ok('state.waiting', projectBureau({ ...base, status: waiting }).agents[0].state === 'waiting')

const failedJob = {
  agents: [{ id: 'f1', role: 'editor', state: 'active' }],
  jobs: [{ id: 'j3', role: 'editor', agentId: 'f1', state: 'failed', exit: 1, finishedAt: new Date(NOW - 1000).toISOString() }],
}
ok('state.failed', projectBureau({ ...base, status: failedJob }).agents[0].state === 'failed')

const doneJob = {
  agents: [{ id: 'd1', role: 'editor', state: 'active' }],
  jobs: [{ id: 'j4', role: 'editor', agentId: 'd1', state: 'complete', exit: 0, finishedAt: new Date(NOW - 1000).toISOString() }],
}
ok('state.cheer', projectBureau({ ...base, status: doneJob }).agents[0].state === 'cheer')

const oldDone = {
  agents: [{ id: 'd2', role: 'editor', state: 'active' }],
  jobs: [{ id: 'j5', role: 'editor', agentId: 'd2', state: 'complete', exit: 0, finishedAt: new Date(NOW - 600000).toISOString() }],
}
ok('state.done', projectBureau({ ...base, status: oldDone }).agents[0].state === 'done')

const pinged = {
  agents: [{ id: 'p1', role: 'editor', state: 'active' }],
}
const pingBoard = { threads: [{ id: 't1', pings: [{ role: 'editor', state: 'open' }] }] }
ok('state.talk', projectBureau({ ...base, status: pinged, board: pingBoard }).agents[0].state === 'talk')
const staleBoard = { threads: [{ id: 't2', pings: [{ role: 'editor', state: 'answered' }] }] }
ok('state.talk.needs_open_ping', projectBureau({ ...base, status: pinged, board: staleBoard }).agents[0].state !== 'talk')

const queued = {
  agents: [{ id: 'q1', role: 'editor', state: 'active' }],
  jobs: [{ id: 'j6', role: 'editor', state: 'queued', createdAt: new Date(NOW - 1000).toISOString() }],
}
const walked = projectBureau({ ...base, status: queued }).agents[0]
ok('state.walk', walked.state === 'walk')
ok('state.walk.path', walked.path.length >= 3 && (walked.target.x !== walked.home.x || walked.target.y !== walked.home.y), `${walked.path.length} Punkte`)

const twice = projectBureau({ ...base, status: { agents: baseAgents, jobs: running.jobs } })
const again = projectBureau({ ...base, status: { agents: baseAgents, jobs: running.jobs } })
ok('deterministic', JSON.stringify(twice) === JSON.stringify(again))

const manyAgents = Array.from({ length: 30 }, (_, index) => ({ id: 'm' + index, role: 'runner', state: 'active' }))
const many = projectBureau({ ...base, status: { agents: manyAgents } })
ok('many.count', many.agents.length === 30)
ok('many.unique', new Set(many.agents.map((agent) => agent.id)).size === 30)
const seats = new Map()
for (const agent of many.agents) {
  const key = `${agent.x}:${agent.y}`
  seats.set(key, (seats.get(key) || 0) + 1)
}
ok('many.seats_unique', [...seats.values()].every((count) => count === 1), `${seats.size} Plaetze`)

const focused = projectBureau({ ...base, status: { agents: baseAgents }, focusZone: 'forge' })
ok('focus.zone', focused.focus?.id === 'forge')
ok('focus.dims', focused.agents.filter((agent) => agent.zone !== 'forge').every((agent) => agent.dimmed))
ok('focus.keeps_all', focused.agents.length === 6)

console.log(failed ? `\n${failed} von ${checks} Pruefungen fehlgeschlagen` : `\n${checks} Pruefungen bestanden`)
process.exit(failed ? 1 : 0)
