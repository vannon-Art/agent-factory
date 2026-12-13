// Event-Dispatcher: die vorhandene `events`-Tabelle ist die Outbox.
//
// Kein zweiter Event-Store, keine neue Tabelle. Die Spalten `status`,
// `attempts`, `next_at`, `handler`, `dedupe_key` und `correlation_id` kommen
// aus dem Schema-Freeze. Was hier passiert, ist genau das, was vorher fehlte:
// eine persistente Zustellung mit Wiederaufnahme statt eines Logs, das nur
// gelesen wird, wenn jemand zufaellig hinschaut.
//
// Vertrag:
// - Ein Typ kann mehrere idempotente Handler haben (etwa `job.end`: Wake und
//   Forum-Chronik). Sie laufen in der Reihenfolge ihrer Registrierung; der
//   Dispatcher garantiert nur "mindestens einmal"; die Wirkung darf nicht
//   doppelt passieren.
// - `processing` ist eine Lease, kein Endzustand. Ein Prozess, der zwischen
//   Claim und Erfolg stirbt, hinterlaesst eine abgelaufene Lease, die beim
//   naechsten Lauf wieder `new` wird.
// - Ein Typ ohne Handler wird `ignored`, nicht ewig `new`. Sonst waechst die
//   Outbox mit Ereignissen, die niemand je zustellen wird, und die Retention
//   darf sie nicht loeschen.
import { all, findRowStoreId, get, run, withGlobal, withWorkspace } from '../db.mjs'
import { trace } from '../trace.mjs'
import { hashMatches } from '../domain/integrity.mjs'

const LEASE_MS = 30_000
const MAX_ATTEMPTS = 5
const MAX_BATCH = 200

const handlers = new Map()

export function registerHandler(type, fn) {
  if (typeof type !== 'string' || !type.trim()) throw new Error('Event-Typ fehlt')
  if (typeof fn !== 'function') throw new Error(`Handler fuer ${type} ist keine Funktion`)
  const list = handlers.get(type) || []
  if (!list.includes(fn)) list.push(fn)
  handlers.set(type, list)
  return fn
}

export function resetHandlers() {
  handlers.clear()
}

export function backoffMs(attempts) {
  const n = Math.max(1, Number(attempts) || 1)
  return Math.min(60_000, 500 * 2 ** (n - 1))
}

// Ein kaputtes JSON ist ein Befund, kein leerer Datensatz. Vorher wurde `{}`
// daraus und der Handler lief mit Fantasiedaten weiter — das Event galt als
// erfolgreich zugestellt, obwohl niemand weiss, was drinstand.
function parseData(raw) {
  const text = String(raw ?? '').trim()
  if (!text) return { ok: true, data: {} }
  try {
    const data = JSON.parse(text)
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return { ok: false, problem: 'Nutzdaten sind kein JSON-Objekt' }
    }
    return { ok: true, data }
  } catch (error) {
    return { ok: false, problem: String(error?.message || error).slice(0, 200) }
  }
}

// Markiert Typen ohne Handler als ignoriert. Bewusst nur `new`: eine
// laufende Lease oder ein Retry wird nicht angefasst.
function ignoreUnhandled() {
  const known = [...handlers.keys()]
  if (!known.length) return 0
  const info = run(
    `UPDATE events SET status = 'ignored'
      WHERE status = 'new' AND type NOT IN (${known.map(() => '?').join(',')})`,
    ...known,
  )
  return Number(info?.changes || 0)
}

export async function dispatchPending(input = {}) {
  // Die Outbox selbst ist globaler Bestand (Anspruch, Zustellung, Quittung);
  // nur die Handler-Wirkung gehoert in den Store des betroffenen Jobs.
  return withGlobal(() => dispatchPendingInStore(input))
}

// Der Store eines Events: ueber Job, Session oder Mission des Nutzdatensatzes.
// Faecher ohne Treffer laufen global, wie bisher.
function eventWorkspaceId(data = {}) {
  const jobRef = data.jobId || data.parentId || null
  if (jobRef) {
    const found = findRowStoreId('jobs', 'id', jobRef)
    if (found !== null) return found
  }
  if (data.sessionId) {
    const found = findRowStoreId('sessions', 'id', data.sessionId)
    if (found !== null) return found
  }
  if (data.missionId) {
    const found = findRowStoreId('missions', 'id', data.missionId)
    if (found !== null) return found
  }
  return ''
}

async function dispatchPendingInStore({ limit = 20, ctx = {} } = {}) {
  const at = Date.now()
  // Abgelaufene Lease zurueck in die Zustellung. Kein Datenverlust, keine
  // Doppelwirkung: der Handler muss idempotent sein, der Versuch zaehlt.
  run(
    `UPDATE events SET status = 'new', next_at = NULL
      WHERE status = 'processing' AND next_at IS NOT NULL AND next_at <= ?`,
    at,
  )
  const ignored = ignoreUnhandled()

  const rows = all(
    `SELECT seq, at, type, data, attempts, dedupe_key, payload_hash FROM events
      WHERE status IN ('new', 'retry') AND (next_at IS NULL OR next_at <= ?)
      ORDER BY seq ASC LIMIT ?`,
    at,
    Math.max(1, Math.min(Number(limit) || 20, MAX_BATCH)),
  )

  const result = { claimed: 0, done: 0, retry: 0, failed: 0, skipped: 0, deduped: 0, ignored }

  for (const row of rows) {
    // Doppelte Zustellung desselben Vorgangs: wenn dieselbe dedupe_key schon
    // erfolgreich verarbeitet wurde, wird diese Zeile nicht ein zweites Mal
    // ausgefuehrt — sie wird als Duplikat geschlossen.
    if (row.dedupe_key) {
      const done = get(
        `SELECT seq FROM events WHERE dedupe_key = ? AND status = 'done' AND seq <> ? LIMIT 1`,
        row.dedupe_key,
        row.seq,
      )
      if (done) {
        run(`UPDATE events SET status = 'ignored', handler = ? WHERE seq = ? AND status IN ('new', 'retry')`, row.type, row.seq)
        result.deduped += 1
        continue
      }
    }

    const claim = run(
      `UPDATE events SET status = 'processing', attempts = attempts + 1, next_at = ?
        WHERE seq = ? AND status IN ('new', 'retry')`,
      at + LEASE_MS,
      row.seq,
    )
    if (!claim?.changes) {
      result.skipped += 1
      continue
    }
    result.claimed += 1

    const list = handlers.get(row.type)
    if (!list || !list.length) {
      run(`UPDATE events SET status = 'ignored', next_at = NULL WHERE seq = ?`, row.seq)
      result.ignored += 1
      continue
    }

    const attempts = Number(row.attempts || 0) + 1
    const parsed = parseData(row.data)
    // Nicht zustellbar heisst `failed`, nicht `done`. Ein Retry wuerde den
    // Fehler nur wiederholen; die Zeile bleibt als Befund stehen.
    if (!parsed.ok) {
      run(`UPDATE events SET status = 'failed', handler = ?, next_at = NULL WHERE seq = ?`, row.type, row.seq)
      await trace('event.corrupt', { seq: Number(row.seq), type: row.type, grund: parsed.problem })
      result.failed += 1
      continue
    }
    // Bestandszeilen ohne Hash (vor der Einfuehrung) bleiben pruefbar-zustellbar;
    // eine Zeile MIT Hash muss ihn treffen, sonst ist der Inhalt veraendert.
    if (row.payload_hash && !hashMatches(parsed.data, row.payload_hash)) {
      run(`UPDATE events SET status = 'failed', handler = ?, next_at = NULL WHERE seq = ?`, row.type, row.seq)
      await trace('event.integrity', { seq: Number(row.seq), type: row.type, grund: 'payload_hash passt nicht' })
      result.failed += 1
      continue
    }
    const event = {
      seq: Number(row.seq),
      at: String(row.at || ''),
      type: row.type,
      data: parsed.data,
      attempts,
      dedupeKey: row.dedupe_key || null,
    }
    try {
      const eventStore = eventWorkspaceId(event.data)
      for (const handler of list) await withWorkspace(eventStore, () => handler(event, ctx))
      run(`UPDATE events SET status = 'done', handler = ?, next_at = NULL WHERE seq = ?`, row.type, row.seq)
      result.done += 1
    } catch (error) {
      if (attempts >= MAX_ATTEMPTS) {
        run(`UPDATE events SET status = 'failed', handler = ?, next_at = NULL WHERE seq = ?`, row.type, row.seq)
        await trace('event.failed', { seq: Number(row.seq), type: row.type, attempts, fehler: error.message })
        result.failed += 1
      } else {
        run(`UPDATE events SET status = 'retry', next_at = ? WHERE seq = ?`, at + backoffMs(attempts), row.seq)
        result.retry += 1
      }
    }
  }

  if (result.claimed) {
    await trace('event.dispatch', {
      claimed: result.claimed,
      done: result.done,
      retry: result.retry,
      failed: result.failed,
      deduped: result.deduped,
      ignored: result.ignored,
    })
  }
  return result
}
