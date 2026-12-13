// Runtime-Event-Pipeline-Tests (P2): Event-Envelope v1, /api/events SSE-Stream
// mit id:/retry:/Last-Event-ID/?since= Replay, /api/trace?since= Recovery
// sowie Client-Deduplizierung, Sortierung, Backoff-Reconnect und Statuswechsel.
import http from 'node:http'
import { EventEmitter } from 'node:events'
import os from 'node:os'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { mkdir, rm } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { assureOwnDaemon } from './lib/daemon-identity.mjs'
import { register } from 'node:module'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.events-pipeline')
const PORT = 7827
// Der Testprozess schreibt fuer den Replay-Test selbst Events. Ohne eigene DB
// landeten die in der Projekt-Datenbank; der Kindprozess bekommt seine DB
// explizit und ist davon nicht betroffen.
const UNIT_DB = path.join(os.tmpdir(), `events-pipeline-${process.pid}.db`)
process.env.FACTORY_DB = UNIT_DB
process.env.FACTORY_DATA_DIR = path.dirname(UNIT_DB)
const BASE = `http://127.0.0.1:${PORT}`

let failed = 0
const ok = (name, cond, detail = '') => {
  if (cond) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

register(new URL('./ui-app-loader.mjs', import.meta.url))
const { normalizeEventEnvelope, createEventsClient, EVENT_SCHEMA_VERSION: CLIENT_SCHEMA_VERSION } = await import('../ui/events-client.js')
const { eventEnvelope, EVENT_SCHEMA_VERSION, trace, stream } = await import('../lib/trace.mjs')
const { get } = await import('../lib/db.mjs')
const { dispatchPending } = await import('../lib/events/dispatcher.mjs')
const { dedupeKeyFor } = await import('../lib/events/emit.mjs')
// Der echte Handler ist der Beweis: nicht ein Test-Handler, sondern der Pfad,
// den der Daemon nach einem Neustart faehrt.
await import('../lib/events/handlers.mjs')

// Server und Client fuehren die Version getrennt (der Client kann das lib-Modul
// im Browser nicht importieren). Auseinanderlaufen faellt hier auf.
ok('events.schema_version_matches_client',
  CLIENT_SCHEMA_VERSION === EVENT_SCHEMA_VERSION,
  `client=${CLIENT_SCHEMA_VERSION}, server=${EVENT_SCHEMA_VERSION}`)

// --- 1. Event Envelope Schema v1 --------------------------------------------
const env = eventEnvelope({
  id: 42,
  t: '2026-12-06T12:00:00.000Z',
  type: 'job.finish',
  data: { jobId: 'job-9', parentId: 'job-1', role: 'editor', status: 'complete' },
})
ok('events.envelope_v1',
  env.id === 42 &&
  env.type === 'job.finish' &&
  env.jobId === 'job-9' &&
  env.parentId === 'job-1' &&
  env.role === 'editor' &&
  env.status === 'complete' &&
  // Eine Form, keine Kopien: `payload`/`refs` sind bewusst nicht Teil des
  // Ereignisses, `schemaVersion` steht im ready-Frame der Verbindung.
  env.payload === undefined &&
  env.refs === undefined &&
  env.schemaVersion === undefined,
  'flach, ohne Kopien')

const clientEnv = normalizeEventEnvelope({ id: '7', t: '2026-12-06T12:00:01Z', type: 'routing.done', provider: 'openai' })
ok('events.client_envelope_normalize',
  clientEnv?.id === 7 && clientEnv?.type === 'routing.done' && clientEnv?.provider === 'openai' && clientEnv?.t === '2026-12-06T12:00:01Z',
  'id normalisiert, Form bleibt flach')

// --- 2. Live Server SSE (/api/events) + /api/trace?since= -------------------
await rm(TMP, { recursive: true, force: true })
await mkdir(TMP, { recursive: true })
const server = spawn(process.execPath, [path.join(ROOT, 'factory', 'server.mjs')], {
  cwd: ROOT,
  env: {
    ...process.env,
    FACTORY_PORT: String(PORT),
    FACTORY_DATA_DIR: TMP,
    FACTORY_DB: path.join(TMP, 'factory.db'),
    FACTORY_WORKERS: '0',
  },
  stdio: 'ignore',
})

const stopServer = async () => {
  server.kill()
  await new Promise((r) => { server.once('exit', r); setTimeout(r, 2000) })
  // Testaufbau: Fehler absichtlich ignoriert
  if (server.exitCode === null) { try { server.kill('SIGKILL') } catch {} }
  await rm(TMP, { recursive: true, force: true })
}

let up = false
for (let i = 0; i < 60 && !up; i += 1) {
  // Testaufbau: Fehler absichtlich ignoriert
  try { up = (await fetch(`${BASE}/api/health`)).ok } catch {}
  if (!up) await new Promise((r) => setTimeout(r, 150))
}
ok('events.server_ready', up)
try {
  // `up` sagt nur, dass jemand antwortet. Der Server auf dem festen Port muss
  // das gestartete Kind sein, sonst laeuft die Pipeline gegen eine fremde DB.
  // Der Wurf steht INNERHALB des Blocks: nur so laeuft `stopServer()` im
  // `finally` und die Zeile ist ein `FAIL` statt eines Stacktrace.
  if (up) {
    const own = await assureOwnDaemon(BASE, server.pid)
    if (!own.ok) throw new Error(own.reason)
  }

  // Echte Trace-Eintraege ueber /api/board + /api/jobs erzeugen.
  const bRes = await fetch(`${BASE}/api/board`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'Pipeline Test Thread', body: 'Prueft SSE + Trace', pings: ['editor'] }),
  })
  const bData = await bRes.json()
  ok('events.seed_board_event', bRes.ok && Boolean(bData.id))

  const bRes2 = await fetch(`${BASE}/api/board`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: 'Zweiter Pipeline Thread', body: 'Fuer Replay', pings: ['thinker'] }),
  })
  ok('events.seed_second_event', bRes2.ok)

  const fullTrace = await (await fetch(`${BASE}/api/trace?limit=50`)).json()
  const allEvents = fullTrace.events || []
  const firstId = allEvents[0]?.id || 0
  const sinceTrace = await (await fetch(`${BASE}/api/trace?since=${firstId}&limit=50`)).json()
  ok('events.trace_since_recovery',
    allEvents.length >= 2 &&
    sinceTrace.events.length === allEvents.length - 1 &&
    sinceTrace.events.every((e) => e.id > firstId && typeof e.type === 'string' && e.payload === undefined),
    `total=${allEvents.length}, after=${sinceTrace.events.length}`)

  // SSE /api/events mit Last-Event-ID Replay pruefen
  const sseText = await new Promise((resolve, reject) => {
    const req = http.request(`${BASE}/api/events`, {
      headers: { 'Last-Event-ID': String(firstId) },
    }, (res) => {
      let buf = ''
      res.on('data', (chunk) => {
        buf += chunk.toString('utf8')
        if (buf.includes(`id: ${allEvents[allEvents.length - 1].id}\n`)) {
          req.destroy()
          resolve(buf)
        }
      })
    })
    req.on('error', reject)
    setTimeout(() => { req.destroy(); resolve('') }, 3000)
    req.end()
  })
  ok('events.sse_ready_retry_and_replay',
    sseText.includes('retry: 3000') &&
    sseText.includes('event: ready') &&
    sseText.includes(`"schemaVersion":${EVENT_SCHEMA_VERSION}`) &&
    sseText.includes(`id: ${allEvents[allEvents.length - 1].id}`) &&
    !sseText.includes(`id: ${firstId}\n`))


} catch (error) {
  failed += 1
  console.error(`FAIL  events.lauf — ${error.message}`)
} finally {
  await stopServer()
}

// --- 2b. Replay groesser als ein Block --------------------------------------
// Der Stream replayt in 500er-Bloecken bis zum Ende, statt bei 500 still
// abzuschneiden. Geprueft wird die Funktion selbst (dieselbe `stream`-Quelle wie
// im Daemon), nicht 520 HTTP-Anfragen.
{
  const { tx } = await import('../lib/db.mjs')
  const collect = (since) => {
    const out = []
    let done = () => {}
    stream({
      writeHead() {},
      write(chunk) { out.push(String(chunk)) },
      on(event, cb) { if (event === 'close') done = cb },
    }, { since })
    done()
    return out
  }
  // Eine Transaktion: 520 einzelne Commits auf einer Sync-Platte waeren der
  // teuerste Teil des Tests, nicht der Replay.
  tx(() => {
    for (let i = 0; i < 520; i += 1) trace('test.bulk_replay', { seq: i })
  })
  const frames = collect(1)
  const replayed = frames.filter((chunk) => chunk.startsWith('id: ')).length
  // Das Ereignis mit id 1 ist durch `since: 1` ausgeschlossen, 519 bleiben.
  ok('events.replay_beyond_one_batch',
    replayed > 500 && replayed >= 519,
    `frames=${replayed}`)

  // Ueber den Deckel hinaus: der Schnitt wird als eigener Frame gemeldet,
  // kein stilles Abschneiden und kein Feld an jedem Ereignis.
  const bulk = 4700
  tx(() => {
    for (let i = 0; i < bulk; i += 1) trace('test.bulk_replay', { seq: 520 + i })
  })
  const cappedFrames = collect(1)
  const truncFrame = cappedFrames.find((chunk) => chunk.startsWith('event: truncated'))
  const truncInfo = truncFrame ? JSON.parse(truncFrame.split('\n')[1].replace(/^data: /, '')) : null
  const lastIdAtCap = truncInfo?.lastId || 0
  const tailFrames = collect(lastIdAtCap)
  // Genau am Deckel und nichts mehr dahinter: kein Signal, kein Fehlalarm.
  const exactFrames = collect(220)
  ok('events.replay_reports_truncation',
    cappedFrames.filter((chunk) => chunk.startsWith('id: ')).length === 5000 &&
    truncInfo?.limit === 5000 && truncInfo?.lastId > 0 &&
    !tailFrames.some((chunk) => chunk.startsWith('event: truncated')) &&
    !exactFrames.some((chunk) => chunk.startsWith('event: truncated')) &&
    exactFrames.filter((chunk) => chunk.startsWith('id: ')).length === 5000,
    `frames=${cappedFrames.length}, ids=${cappedFrames.filter((chunk) => chunk.startsWith('id: ')).length}, limit=${truncInfo?.limit}, lastId=${lastIdAtCap}, rest=${tailFrames.filter((chunk) => chunk.startsWith('id: ')).length}, tailTrunc=${tailFrames.some((chunk) => chunk.startsWith('event: truncated'))}, exakt=${exactFrames.filter((chunk) => chunk.startsWith('id: ')).length}, exactTrunc=${exactFrames.some((chunk) => chunk.startsWith('event: truncated'))}`)
}

// --- 2c. Replay-Marker: Replay animiert nicht, Live bleibt unmarkiert ------
{
  const replayBefore = await trace('board.post', {
    threadId: 'replay-marker-thread', author: 'tester', body: 'Vor dem Replay',
  })
  const replaySeed = await trace('board.post', {
    threadId: 'replay-marker-thread', author: 'tester', body: 'Replay-Marker',
  })
  const frames = []
  const fake = new EventEmitter()
  fake.writeHead = () => {}
  fake.write = (chunk) => { frames.push(String(chunk)); return true }
  stream(fake, { since: replayBefore.id })
  const liveEvent = await trace('board.post', {
    threadId: 'replay-marker-thread', author: 'tester', body: 'Live-Marker',
  })
  fake.emit('close')
  const payload = frames
    .join('')
    .split('\n')
    .filter((line) => line.startsWith('data: '))
    .map((line) => { try { return JSON.parse(line.slice(6)) } catch { return null } })
    .filter(Boolean)
  const replayed = payload.find((ev) => ev.id === replaySeed.id)
  const live = payload.find((ev) => ev.id === liveEvent.id)
  ok('events.sse_replay_is_marked', replayed?.replay === true, `replay=${replayed?.replay}`)
  ok('events.sse_live_is_not_marked', live !== undefined && live.replay === undefined, `live=${live?.replay}`)
  const { run } = await import('../lib/db.mjs')
  run('DELETE FROM events WHERE seq IN (?, ?, ?)', replayBefore.id, replaySeed.id, liveEvent.id)
}

// --- 3. Client Dedupe, Ordering, Gap-Recovery & Backoff-Reconnect -----------
class FakeEventSource {
  static instances = []
  constructor(url) {
    this.url = url
    this.listeners = new Map()
    this.closed = false
    FakeEventSource.instances.push(this)
  }
  addEventListener(type, fn) {
    const arr = this.listeners.get(type) || []
    arr.push(fn)
    this.listeners.set(type, arr)
  }
  emit(type, data) {
    const ev = { data: typeof data === 'string' ? data : JSON.stringify(data) }
    if (type === 'message' && typeof this.onmessage === 'function') this.onmessage(ev)
    if (type === 'error' && typeof this.onerror === 'function') this.onerror(ev)
    for (const fn of this.listeners.get(type) || []) fn(ev)
  }
  close() { this.closed = true }
}

const traceLog = [
  { id: 3, t: '2026-12-06T12:00:03Z', type: 'board.post', threadId: 't3' },
  { id: 1, t: '2026-12-06T12:00:01Z', type: 'job.queued', jobId: 'j1' },
  { id: 2, t: '2026-12-06T12:00:02Z', type: 'job.start', jobId: 'j1' },
]
const delivered = []
const states = []
let failRecovery = false
let apiCalls = 0

const client = createEventsClient({
  EventSourceCtor: FakeEventSource,
  api: async (url) => {
    apiCalls += 1
    if (failRecovery) throw new Error('ECONNREFUSED')
    if (url.includes('since=3')) {
      return { events: [{ id: 4, t: '2026-12-06T12:00:04Z', type: 'job.finish', jobId: 'j1' }] }
    }
    return { events: traceLog }
  },
  onEvent: (ev) => delivered.push(ev),
  onConnectionChange: (st) => states.push(st.state),
  staleMs: 500,
  baseBackoffMs: 25,
  maxBackoffMs: 80,
})

await client.start()
const es1 = FakeEventSource.instances[0]
// Ein `ready` mit hoher latestId darf keine zweite Zustellung ausloesen: der
// Server replayt selbst ab `?since=`, der Client holt nur echte Luecken nach.
const callsBeforeReady = apiCalls
es1.emit('ready', { ok: true, schemaVersion: 1, latestId: 999 })
ok('events.ready_does_not_refetch', apiCalls === callsBeforeReady, `calls=${apiCalls}`)
// Duplikat + Out-of-Order + Luecke (id=5 ohne 4 -> Recovery muss 4 zuerst liefern).
es1.emit('message', { id: 2, t: '2026-12-06T12:00:02Z', type: 'job.start', jobId: 'j1' })
es1.emit('message', { id: 5, t: '2026-12-06T12:00:05Z', type: 'board.comment', threadId: 't3' })
await new Promise((r) => setTimeout(r, 30))

const ids = delivered.map((d) => d.id)
ok('events.client_dedupe_order_gap_recovery',
  ids.join(',') === '1,2,3,4,5',
  `ids=${ids.join(',')}`)
ok('events.client_no_duplicates', new Set(ids).size === ids.length && ids.length === 5)

// Fehler -> Backoff Reconnect -> Offline nach 3 Fehlversuchen -> URL traegt ?since=5
es1.emit('error')
await new Promise((r) => setTimeout(r, 40))
// `live` gehoert dem Stream: eine erfolgreiche HTTP-Recovery bei totem
// EventSource darf die Anzeige nicht auf "Live" heben.
await client.recoverSince()
ok('events.recovery_does_not_fake_live',
  client.getState().state !== 'live',
  `state=${client.getState().state}`)
const es2 = FakeEventSource.instances[1]
ok('events.client_reconnect_since', Boolean(es2 && es2.url.includes('since=5')), es2?.url || '')
es2?.emit('error')
await new Promise((r) => setTimeout(r, 60))
const es3 = FakeEventSource.instances[2]
es3?.emit('error')
await new Promise((r) => setTimeout(r, 90))
ok('events.client_states_reconnecting_offline',
  states.includes('reconnecting') && states.includes('live') && states.includes('offline'),
  states.join(' -> '))
client.stop()

// Ein neuerer Server-Vertrag wird gemeldet, nicht geraten — und bleibt gemeldet.
const futureStates = []
const futureDelivered = []
const futureClient = createEventsClient({
  EventSourceCtor: FakeEventSource,
  api: async () => ({ events: [{ id: 5, t: '2026-12-06T12:00:05Z', type: 'board.post', threadId: 't8' }] }),
  onEvent: (ev) => futureDelivered.push(ev),
  onConnectionChange: (st) => futureStates.push(st),
  baseBackoffMs: 20,
})
await futureClient.start()
const esFuture = FakeEventSource.instances[FakeEventSource.instances.length - 1]
esFuture.emit('ready', { ok: true, schemaVersion: 2 })
ok('events.ready_rejects_newer_contract',
  futureClient.getState().state === 'stale' && /v2/.test(futureClient.getState().error || ''),
  `${futureClient.getState().state}: ${futureClient.getState().error}`)
// Ein spaeterer Frame darf den Befund nicht still aufheben und kein Ereignis
// aus einem Vertrag zustellen, dem der Client gerade widersprochen hat.
esFuture.emit('message', { id: 1, t: '2026-12-06T12:00:09Z', type: 'board.post', threadId: 't9' })
// Das Ereignis aus dem Stream (id 1) darf nicht ankommen; die id 5 kam schon
// beim Startnachladen, bevor der Vertrag bekannt war.
ok('events.contract_mismatch_sticky',
  futureClient.getState().state === 'stale' && !futureDelivered.some((ev) => ev.id === 1),
  `state=${futureClient.getState().state}, delivered=${futureDelivered.map((ev) => ev.id).join(',')}`)
// Auch das Nachladen ueber HTTP darf den abgelehnten Vertrag nicht liefern.
const deliveredBefore = futureDelivered.length
const futureRecovered = await futureClient.recoverSince(0)
ok('events.recovery_respects_contract',
  futureRecovered.length === 0 && futureDelivered.length === deliveredBefore,
  `recovered=${futureRecovered.length}, delivered=${futureDelivered.length}`)
// Eine Replay-Meldung darf den Vertragswiderspruch nicht ueberdecken.
esFuture.emit('truncated', { limit: 5000, lastId: 5000 })
ok('events.truncated_respects_contract',
  futureClient.getState().truncated === null && /v2/.test(futureClient.getState().error || ''),
  `truncated=${futureClient.getState().truncated}, error=${futureClient.getState().error}`)
futureClient.stop()

// Eine beendete Verbindung ist kein Live-Beweis — auch nicht ihr Herzschlag.
const stopStates = []
const stopClient = createEventsClient({
  EventSourceCtor: FakeEventSource,
  api: async () => ({ events: [] }),
  onEvent: () => {},
  onConnectionChange: (st) => stopStates.push(st),
  baseBackoffMs: 20,
})
await stopClient.start()
const esStop = FakeEventSource.instances[FakeEventSource.instances.length - 1]
esStop.emit('ready', { ok: true, schemaVersion: 1 })
stopClient.stop()
esStop.emit('heartbeat', {})
ok('events.stopped_stream_stays_stopped',
  stopClient.getState().state !== 'live',
  stopStates.map((st) => st?.state || st).join(' -> '))
stopClient.stop()

// Ein ruhiger, offener Stream bleibt live: der Herzschlag ist der Beweis, nicht
// die Abwesenheit von Ereignissen.
const hbStates = []
const hbClient = createEventsClient({
  EventSourceCtor: FakeEventSource,
  api: async () => ({ events: [] }),
  onEvent: () => {},
  onConnectionChange: (st) => hbStates.push(st),
  staleMs: 1200,
  baseBackoffMs: 20,
})
await hbClient.start()
const esHb = FakeEventSource.instances[FakeEventSource.instances.length - 1]
esHb.emit('ready', { ok: true, schemaVersion: 1 })
await new Promise((r) => setTimeout(r, 2200))
const idleWasStale = hbClient.getState().state === 'stale'
esHb.emit('heartbeat', {})
ok('events.heartbeat_keeps_idle_stream_live',
  idleWasStale && hbClient.getState().state === 'live',
  `ruhig=${idleWasStale ? 'stale' : hbClient.getState().state}, nach Herzschlag=${hbClient.getState().state}`)
hbClient.stop()

// Ein gekappter Replay-Rueckstand ist sichtbar, bis das Nachladen am Ende ist.
let apiPayload = [{ id: 6, t: '2026-12-06T12:00:06Z', type: 'board.post', threadId: 't7' }]
const truncClient = createEventsClient({
  EventSourceCtor: FakeEventSource,
  api: async () => ({ events: apiPayload }),
  onEvent: () => {},
  baseBackoffMs: 20,
})
await truncClient.start()
const esTrunc = FakeEventSource.instances[FakeEventSource.instances.length - 1]
esTrunc.emit('ready', { ok: true, schemaVersion: 1 })
esTrunc.emit('truncated', { limit: 5000, lastId: 5000 })
const capState = truncClient.getState()
esTrunc.emit('message', { id: 7, t: '2026-12-06T12:00:07Z', type: 'board.post', threadId: 't7' })
const liveWhileGap = truncClient.getState().state
// Ein voller 2000er-Batch beweist das Ende nicht; erst ein leerer Batch tut es.
apiPayload = Array.from({ length: 2000 }, (_, i) => ({
  id: 100 + i, t: '2026-12-06T12:00:08Z', type: 'board.post', threadId: 't7',
}))
// Absichtlich mit limit 5000 bei 2000 gelieferten Events: die alte
// `< limit`-Regel haette hier faelschlich geschlossen (der reale Fall, weil der
// Server jede Abfrage bei 2000 kappt).
await truncClient.recoverSince(5000, 5000)
const afterFull = truncClient.getState()
apiPayload = []
await truncClient.recoverSince(5000, 200)
const recoveredState = truncClient.getState()
ok('events.truncated_gap_is_reported',
  capState.truncated?.limit === 5000 && capState.state === 'stale' &&
  liveWhileGap === 'stale' && afterFull.truncated?.limit === 5000 &&
  recoveredState.truncated === null,
  `signal=${capState.state}/${capState.truncated?.limit}, live-Frame=${liveWhileGap}, voll=${afterFull.truncated?.limit}, leer=${recoveredState.truncated}`)
// Ein Reconnect mit vollstaendigem Replay laesst keinen alten Befund stehen.
esTrunc.emit('truncated', { limit: 5000, lastId: 5000 })
apiPayload = [{ id: 9000, t: '2026-12-06T12:00:09Z', type: 'board.post', threadId: 't7' }]
await truncClient.start()
const esNew = FakeEventSource.instances[FakeEventSource.instances.length - 1]
const gapBeforeReady = truncClient.getState().truncated?.limit
esNew.emit('ready', { ok: true, schemaVersion: 1 })
const afterReady = truncClient.getState()
ok('events.reconnect_ready_clears_gap',
  gapBeforeReady === 5000 && afterReady.truncated === null && afterReady.state === 'live',
  `vor ready=${gapBeforeReady}, nach ready=${afterReady.truncated}/${afterReady.state}`)
truncClient.stop()

// --- 3. Crash-Restart: Kind endet, Prozess stirbt, Outbox weckt einmal -----
// Der Kindprozess schreibt Parent, Kind und `job.end` und beendet sich. Der
// Testprozess hat die DB nie im selben Prozess geschrieben; er liest nur den
// persistierten Stand. Das ist der Neustart, nicht ein zweiter Aufruf im
// selben Speicher.
const crashScript = path.join(os.tmpdir(), `wake-crash-child-${process.pid}.mjs`)
const crashParent = 'wake-parent'
const crashChild = 'wake-child'
writeFileSync(crashScript, `
import { run, closeDb } from ${JSON.stringify(pathToFileURL(path.join(ROOT, 'factory/lib/db.mjs')).href)}
import { emitEvent } from ${JSON.stringify(pathToFileURL(path.join(ROOT, 'factory/lib/events/emit.mjs')).href)}
const now = new Date().toISOString()
run('INSERT INTO jobs(id, role, task, state, created_at, started_at) VALUES (?, ?, ?, ?, ?, ?)', '${crashParent}', 'department-manager', 'Crash-Parent', 'waiting', now, now)
run('INSERT INTO jobs(id, role, task, state, created_at, started_at, finished_at, parent_id, exit) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', '${crashChild}', 'team-lead', 'Crash-Kind', 'complete', now, now, now, '${crashParent}', 0)
emitEvent('job.end', { jobId: '${crashChild}', role: 'team-lead', status: 'complete', exit: 0 })
closeDb()
`)
const crash = spawnSync(process.execPath, [crashScript], {
  cwd: ROOT,
  env: { ...process.env, FACTORY_DB: UNIT_DB },
  encoding: 'utf8',
})
const wakeCount = () => Number(get(
  `SELECT COUNT(*) AS n FROM events WHERE type = 'manager.wake' AND json_extract(data, '$.jobId') = ?`,
  crashParent,
)?.n || 0)
const before = get('SELECT state FROM jobs WHERE id = ?', crashParent)?.state
const firstEvent = get(
  `SELECT seq, dedupe_key, status FROM events
    WHERE type = 'job.end' AND json_extract(data, '$.jobId') = ? ORDER BY seq ASC LIMIT 1`,
  crashChild,
)
await dispatchPending({ limit: 50 })
const firstAfter = get('SELECT status FROM events WHERE seq = ?', firstEvent.seq)
const after = get('SELECT state FROM jobs WHERE id = ?', crashParent)?.state
ok('events.crash_restart_wakes_once',
  crash.status === 0 && before === 'waiting' && after === 'queued' && wakeCount() === 1,
  `${crash.status} ${before}->${after} wakes=${wakeCount()} ${String(crash.stderr || '').slice(0, 80)}`)
await dispatchPending({ limit: 50 })
ok('events.crash_second_dispatch_no_wake', wakeCount() === 1 && get('SELECT state FROM jobs WHERE id = ?', crashParent)?.state === 'queued',
  `wakes=${wakeCount()}`)
// Ein Replay schreibt dieselbe fachliche Identitaet. Der Dispatcher schliesst
// die zweite Zeile als Duplikat; der Handler wird nicht erneut aufgerufen.
const replay = await trace('job.end', { jobId: crashChild, role: 'team-lead', status: 'complete', exit: 0 })
const replayRow = get('SELECT seq, status FROM events WHERE type = ? AND seq = ?', 'job.end', replay.id)
await dispatchPending({ limit: 50 })
const replayAfter = get('SELECT status FROM events WHERE seq = ?', replayRow.seq)
ok('events.crash_dedupe_blocks_second_wake',
  firstAfter?.status === 'done' && replayRow?.status === 'new' && replayAfter?.status === 'ignored' && wakeCount() === 1 &&
  firstEvent?.dedupe_key === dedupeKeyFor('job.end', { jobId: crashChild, role: 'team-lead', status: 'complete', exit: 0 }),
  `first=${firstAfter?.status}/${firstEvent?.dedupe_key || '-'} replay=${replayAfter?.status || '-'} wakes=${wakeCount()}`)
await rm(crashScript, { force: true }).catch(() => {})

for (const suffix of ['', '-wal', '-shm']) {
  await rm(`${UNIT_DB}${suffix}`, { force: true }).catch(() => {})
}

if (failed) {
  console.log(`Event-Pipeline-Pruefungen rot: ${failed} FAIL`)
  process.exitCode = 1
} else {
  console.log('Event-Pipeline-Pruefungen gruen')
}
