// Die einzige Schreibnaht fuer Events. Jede Zeile in `events` traegt
// `dedupe_key` und `correlation_id`; Producer rufen `emitEvent`, nicht `run`.
//
// Identitaet statt Zeitstempel: derselbe fachliche Vorgang ergibt denselben
// Schluessel (Replay ist idempotent), zwei verschiedene Vorgaenge ergeben
// verschiedene Schluessel. Der Zeitstempel `at` ist bewusst NICHT Teil des
// Schluessels — sonst waere jeder Replay ein neues Event.
import { createHash } from 'node:crypto'
import { run, withGlobal } from '../db.mjs'
import { nowIso } from '../store.mjs'
import { bus, eventEnvelope } from './bus.mjs'
import { sha256Hex } from '../domain/integrity.mjs'

// Fachliche Identitaetstraeger, in fester Reihenfolge. Nur vorhandene und
// nicht-leere Felder gehen ein; die Reihenfolge ist die Kanonisierung.
const IDENTITY_FIELDS = [
  'missionId', 'revision', 'jobId', 'agentId', 'role', 'threadId', 'sessionId',
  'stage', 'step', 'commentId', 'postId', 'grund', 'automatisch', 'author', 'von',
  // Ergebnis eines Jobs gehoert zur Identitaet: zwei Enden desselben Jobs mit
  // verschiedenem Status sind zwei Vorgaenge, nicht einer.
  'status', 'exit',
  // Zwei Eskalationen derselben Mission (nach resolve erneut) sind zwei
  // Vorgaenge. Ohne die ID kollidiert die zweite mit der ersten.
  'escalationId',
  // Audit-Aktionen derselben Session (archive/restore/delete) sind eigene
  // Vorgaenge; ohne diese ID wuerde ein zweiter Restore am Dedupe-Key
  // verschwinden und die Spur waere nicht nachvollziehbar.
  'auditId',
]
const TEXT_FIELDS = ['body', 'text', 'content']

const KEEP = 50000
let written = 0

function stable(value) {
  if (Array.isArray(value)) return value.map(stable)
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stable(value[key])]))
  }
  return value
}

function digest(value) {
  return createHash('sha1').update(JSON.stringify(stable(value))).digest('hex').slice(0, 20)
}

export function identityParts(data = {}) {
  const parts = {}
  for (const field of IDENTITY_FIELDS) {
    const value = data[field]
    if (value === undefined || value === null || value === '') continue
    parts[field] = value
  }
  // Text ist Identitaet, kein Rauschen: zwei Kommentare im selben Thread mit
  // verschiedenem Inhalt sind zwei Vorgaenge, nicht einer.
  for (const field of TEXT_FIELDS) {
    const value = data[field]
    if (typeof value === 'string' && value.trim()) {
      parts.text = digest(value)
      break
    }
  }
  return parts
}

export function dedupeKeyFor(type, data = {}) {
  const name = String(type || '').trim()
  if (!name) {
    throw Object.assign(new Error('event: type fehlt'), { code: 'event_identity_missing', feld: 'type' })
  }
  const parts = identityParts(data)
  if (!Object.keys(parts).length) {
    throw Object.assign(new Error(`event ${name}: keine Identitaetsfelder`), {
      code: 'event_identity_missing',
      feld: 'data',
    })
  }
  return `evt:${name}:${digest(parts)}`
}

// Mission -> Job -> Event: die Kette wird komponiert, nicht auf den ersten
// Treffer gekuerzt. Nur `mission:` zu setzen verliert den Job, nur `job:`
// verliert die Mission — beides ist keine lueckenlose Kette.
export function correlationFor(data = {}) {
  const parts = []
  if (data.missionId) parts.push(`mission:${data.missionId}`)
  if (data.jobId) parts.push(`job:${data.jobId}`)
  if (parts.length) return parts.join('/')
  if (data.agentId) return `agent:${data.agentId}`
  if (data.threadId) return `thread:${data.threadId}`
  if (data.sessionId) return `session:${data.sessionId}`
  return 'system'
}

// Schreibt genau eine Event-Zeile. `dedupeKey`/`correlationId` sind optional;
// fehlt die fachliche Identitaet, bleibt der Schluessel ein Hash der Nutzdaten
// (Log-Events wie `release.advance_error` haben keine Entitaet) — der
// Quelltext-Scan in `test/outbox.mjs` verhindert, dass ein Producer die Naht
// umgeht.
export function emitEvent(type, data = {}, options = {}) {
  // Events sind der globale Strom: geschrieben wird immer im globalen
  // Store, auch wenn der Aufrufer in einem Workspace-Kontext laeuft.
  return withGlobal(() => emitEventInStore(type, data, options))
}

function emitEventInStore(type, data = {}, options = {}) {
  const at = options.at || nowIso()
  let dedupeKey = options.dedupeKey || null
  if (!dedupeKey) {
    try {
      dedupeKey = dedupeKeyFor(type, data)
    } catch {
      dedupeKey = `evt:${type}:${digest(data)}`
    }
  }
  const correlationId = options.correlationId || correlationFor(data)
  // Der Hash entsteht an derselben Naht wie die Zeile: wer ihn spaeter prueft,
  // prueft gegen den Schreibzeitpunkt, nicht gegen eine zweite Rechnung.
  const payloadHash = sha256Hex(data)
  const info = run(
    'INSERT INTO events(at, type, data, dedupe_key, correlation_id, payload_hash) VALUES (?, ?, ?, ?, ?, ?)',
    at,
    type,
    JSON.stringify(data),
    dedupeKey,
    correlationId,
    payloadHash,
  )
  const id = Number(info.lastInsertRowid)
  written += 1
  if (written % 200 === 0) {
    try {
      pruneEvents(id - KEEP)
    // Aufraeumen: die Retention ist best-effort; ein Prune-Fehler darf das Event nicht verlieren.
    } catch {}
  }
  // Jedes persistierte Event ist auch ein Live-Event. Ein Bus-Listener darf
  // die bereits geschriebene Zeile nicht rueckgaengig machen; deshalb bleibt
  // der Broadcast best-effort und die Schreibnaht liefert weiter die Row.
  try {
    bus.emit('event', eventEnvelope({ id, t: at, type, data }))
  // Aufraeumen: der Broadcast ist best-effort; die Zeile ist bereits geschrieben.
  } catch {}
  return { id, at, type, data, dedupeKey, correlationId, payloadHash }
}

// Retention loescht nur, was zugestellt oder bewusst ignoriert wurde. Eine
// `new`-Zeile ist eine offene Zustellung; sie zu loeschen waere genau der
// stille Verlust, den die Outbox verhindern soll.
export function pruneEvents(upToSeq) {
  return withGlobal(() => pruneEventsInStore(upToSeq))
}

function pruneEventsInStore(upToSeq) {
  const cutoff = Number(upToSeq)
  if (!Number.isFinite(cutoff)) return 0
  const info = run(
    `DELETE FROM events WHERE seq <= ? AND status IN ('done', 'ignored')`,
    cutoff,
  )
  return Number(info?.changes || 0)
}

// Stufen-Zeitmessung: eine Form fuer alle Stufen, dieselbe events-Tabelle und
// dieselbe Korrelation wie job.*/routing.*. Kein zweites Messsystem.
export function emitStage(stage, ms, context = {}) {
  const data = {
    stage,
    ms: Math.round(Number(ms) * 100) / 100,
    jobId: context.jobId || null,
    sessionId: context.sessionId || null,
    role: context.role || null,
    ...(context.extra || {}),
  }
  emitEvent('stage.timing', data, { correlationId: data.sessionId || data.jobId || `stage:${stage}` })
  return data
}
