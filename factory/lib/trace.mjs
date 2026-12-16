// Ereignisstrom: Events liegen in SQLite, Live-Broadcast fuer SSE bleibt im Prozess.
// Die Schreibnaht ist `events/emit.mjs` — hier bleibt der Bus und die
// Fehlertoleranz, damit ein kaputter DB-Pfad keinen Job oder Daemon reisst.
//
// Ein Ereignis hat genau eine Form, egal ob live, aus `tail` oder aus dem
// SSE-Replay: `{ id, t, type, ...data }`. Keine Kopie in `payload`, keine
// abgeleiteten `refs`, kein pro Ereignis wiederholtes `schemaVersion` — der
// Producer schreibt die Felder, der Client liest sie. Replay ist Teil des
// Vertrags (`sinceId`/`since`); Replay und Live duerfen sich ueberschneiden,
// deshalb dedupliziert der Client ueber `id`.
import { all, withGlobal } from './db.mjs'
import { emitEvent, pruneEvents } from './events/emit.mjs'
import { bus, eventEnvelope } from './events/bus.mjs'

export { bus }

// Steht im `ready`-Frame des Streams, nicht in jedem Ereignis: der Client
// erfaehrt beim Verbindungsaufbau, welchen Vertrag der Server spricht.
export const EVENT_SCHEMA_VERSION = 1

// Rueckstand beim Replay: in 500er-Bloecken bis zum Ende. Ein einzelnes
// LIMIT 500 liesse einen groesseren Rueckstand still abgeschnitten zurueck.
const REPLAY_BATCH = 500
const REPLAY_MAX = 5000

let writeFailed = false

// Die eine Form, die `trace`, `tail` und `stream` teilen.
export { eventEnvelope }

export async function trace(type, data = {}) {
  let ev
  try {
    ev = emitEvent(type, data)
  } catch (error) {
    // Der Trace ist ein Log, kein Zustand. Ein Schreibfehler darf keinen Job und
    // keinen Daemon reissen: mehrere Aufrufer awaiten nicht einmal. Einmal laut
    // auf stderr, danach still weiter — sonst spammt ein kaputter DB-Pfad das Log.
    if (!writeFailed) {
      writeFailed = true
      console.error(`factory: Trace nicht schreibbar (${error.message}) — Events gehen verloren, der Betrieb laeuft weiter`)
    }
    // Der Recorder haengt am Bus und sieht nur persistierte Events. Ohne
    // diesen Envelope waere er genau im Fehlerfall blind — dem Fall, fuer
    // den Debug existiert. `id: 0` markiert "nicht persistiert".
    try {
      bus.emit('event', eventEnvelope({ id: 0, t: new Date().toISOString(), type, data: { ...data, persistError: String(error?.message || error) } }))
    } catch { /* Bus-Fehler darf den Aufrufer nicht reissen */ }
    return null
  }
  // Nach einem Erfolg darf die Warnung beim naechsten Fehler wieder laut
  // sein: `writeFailed` latcht sonst fuer die Prozesslaufzeit.
  writeFailed = false
  return eventEnvelope({ id: ev.id, t: ev.at, type, data })
}

export { pruneEvents }

function parseRowData(text) {
  try {
    return JSON.parse(text)
  } catch {
    return {}
  }
}

const eventFromRow = (row) => eventEnvelope({ id: row.seq, t: row.at, type: row.type, data: parseRowData(row.data) })

// Eine Stelle fuer "Zeilen lesen": `tail` (Abfrage) und `stream` (Replay)
// teilen Query und Mapping. Zwei Kopien waeren zwei Formen, die auseinanderlaufen.
function readEvents(limit, sinceId = 0) {
  return withGlobal(() => readEventsInStore(limit, sinceId))
}

function readEventsInStore(limit, sinceId = 0) {
  const n = Math.max(1, Math.min(Number(limit) || 100, 2000))
  const since = Math.max(0, Number(sinceId) || 0)
  const rows = since > 0
    ? all('SELECT seq, at, type, data FROM events WHERE seq > ? ORDER BY seq ASC LIMIT ?', since, n)
    : all('SELECT seq, at, type, data FROM events ORDER BY seq DESC LIMIT ?', n).reverse()
  return rows.map(eventFromRow)
}

export async function tail(limit = 100, sinceId = 0) {
  return readEvents(limit, sinceId)
}

export function stream(res, { since = 0 } = {}) {
  const startSince = Math.max(0, Number(since) || 0)
  let lastSentId = startSince
  let closed = false
  // Replay und Live sind derselbe Envelope, aber nicht dieselbe Animation:
  // der Client darf historische Frames nicht erneut abspielen. Das additive
  // Feld `replay` markiert nur den Zustellweg, nicht das fachliche Ereignis.
  const writeEvent = (ev, replay = false) => {
    const id = Number(ev?.id || 0)
    if (id > 0 && id <= lastSentId) return
    if (id > 0) lastSentId = id
    const payload = replay ? { ...ev, replay: true } : ev
    if (!closed) res.write(`${id > 0 ? `id: ${id}\n` : ''}data: ${JSON.stringify(payload)}\n\n`)
  }
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
  })
  // Der `ready`-Frame traegt nur den Vertrag. `latestId`/`since` waeren eine
  // zweite Zustellwahrheit neben dem Replay weiter unten; der Client holt
  // Luecken selbst ueber `/api/trace?since=` nach.
  res.write(`retry: 3000\nevent: ready\ndata: ${JSON.stringify({ ok: true, schemaVersion: EVENT_SCHEMA_VERSION })}\n\n`)
  let truncated = null
  if (startSince > 0) {
    try {
      let cursor = startSince
      let sent = 0
      while (sent < REPLAY_MAX) {
        const batch = readEvents(REPLAY_BATCH, cursor)
        if (!batch.length) break
        for (const ev of batch) writeEvent(ev, true)
        cursor = Number(batch[batch.length - 1].id)
        sent += batch.length
        if (batch.length < REPLAY_BATCH) break
      }
      // Deckel erreicht und noch Rest in der Datenbank: das gehoert gesagt,
      // nicht still abgeschnitten. Eigener Frame statt Feld pro Ereignis.
      if (sent >= REPLAY_MAX && readEvents(1, cursor).length > 0) {
        truncated = { limit: REPLAY_MAX, lastId: cursor }
      }
    // Aufraeumen: ein Replay-Fehler beendet den Stream; der Client holt Luecken ueber `since` nach.
    } catch {}
  }
  if (truncated && !closed) {
    res.write(`event: truncated\ndata: ${JSON.stringify(truncated)}\n\n`)
  }
  // Live-Ereignisse erst nach dem Replay registrieren: `stream` laeuft
  // vollstaendig synchron, zwischen Replay und `bus.on` kann nichts emittiert
  // werden. Ein Puffer fuer "waehrend des Replays" waere toter Code.
  // Die benannte Funktion ist Pflicht: `bus.off` muss dieselbe Referenz
  // finden, sonst bleibt jeder geschlossene Stream als Listener im Bus.
  const onLive = (ev) => writeEvent(ev, false)
  bus.on('event', onLive)
  // Herzschlag als benannter Frame, nicht als SSE-Kommentar: `: ping` sieht
  // EventSource nie, ein offener, aber ruhiger Stream wuerde im Client
  // faelschlich "veraltet" — und ohne neues Ereignis nie wieder "live".
  const beat = setInterval(() => {
    if (!closed) res.write('event: heartbeat\ndata: {}\n\n')
  }, 15000)
  res.on('close', () => {
    closed = true
    clearInterval(beat)
    bus.off('event', onLive)
  })
}
