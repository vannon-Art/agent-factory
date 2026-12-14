// Messhistorie je Key. Die Zustandszeile in `routing` sagt, was der Router
// JETZT glaubt; diese Tabelle sagt, wie er dahin kam. Sie ist global, weil
// Keys und Limits providerweit gelten und nicht zu einem Workspace gehoeren.
import { all, run } from '../db.mjs'
import { nowIso } from '../store.mjs'

const MAX_ROWS_PER_KEY = 200

export function recordKeyEvent({ keyId, provider, kind, state = {}, status = null, detail = null, at = null }) {
  if (process.env.FACTORY_ROUTING_TIMELINE === '0') return null
  if (!keyId || !provider || !kind) return null
  try {
    const info = run(
      `INSERT INTO routing_key_events
       (key_id, provider, at, kind, rpm, brake_rpm, safe_rpm, margin, latency_ms, status, detail)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      String(keyId),
      String(provider),
      at || nowIso(),
      String(kind),
      Math.max(0, Number(state.rpm?.length || 0)),
      state.brakeRpm === null || state.brakeRpm === undefined ? null : Math.max(0, Math.floor(Number(state.brakeRpm))),
      state.safeRpm === null || state.safeRpm === undefined ? null : Math.max(0, Math.floor(Number(state.safeRpm))),
      state.margin === null || state.margin === undefined ? null : Math.max(0, Math.floor(Number(state.margin))),
      Number.isFinite(Number(state.latency)) ? Math.round(Number(state.latency)) : null,
      status === null || status === undefined ? null : Number(status),
      detail ? String(detail).slice(0, 300) : null,
    )
    const id = Number(info.lastInsertRowid)
    // Begrenzen, ohne die juengsten Zeilen zu verlieren. Loeschen ist hier
    // Buchhaltung, kein Ergebnisverlust: die Entscheidung steht im Zustand.
    run(
      `DELETE FROM routing_key_events
       WHERE key_id = ? AND id NOT IN (
         SELECT id FROM routing_key_events WHERE key_id = ? ORDER BY id DESC LIMIT ?
       )`,
      String(keyId), String(keyId), MAX_ROWS_PER_KEY,
    )
    return id
  // Aufraeumen: eine kaputte Historie darf keinen Modellaufruf kippen.
  } catch {
    return null
  }
}

export function keyTimeline(keyId, limit = 12) {
  if (!keyId) return []
  const n = Math.max(1, Math.min(50, Number(limit) || 12))
  return all(
    `SELECT id, at, kind, rpm, brake_rpm, safe_rpm, margin, latency_ms, status, detail
     FROM routing_key_events WHERE key_id = ? ORDER BY id DESC LIMIT ?`,
    String(keyId), n,
  ).map((row) => ({
    id: Number(row.id),
    at: row.at,
    kind: row.kind,
    rpm: Number(row.rpm) || 0,
    brakeRpm: row.brake_rpm === null ? null : Number(row.brake_rpm),
    safeRpm: row.safe_rpm === null ? null : Number(row.safe_rpm),
    margin: row.margin === null ? null : Number(row.margin),
    latencyMs: row.latency_ms === null ? null : Number(row.latency_ms),
    status: row.status === null ? null : Number(row.status),
    detail: row.detail || null,
  }))
}

export function clearKeyTimeline(providerId) {
  if (!providerId) return 0
  return Number(run('DELETE FROM routing_key_events WHERE provider = ?', String(providerId))?.changes || 0)
}
