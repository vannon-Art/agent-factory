// Event-Parser: alte DB-Zeilen und Live-Envelopes bekommen dieselbe
// normierte Form. Der Parser ist cursor-faehig (seq monoton), idempotent
// ueber den Cursor und fehlerisoliert: ein kaputtes Event wird ein
// debug.parse_error-Eintrag statt ein Abbruch (Muster wie dispatcher).
import { dimensionForType, phaseForType } from './config.mjs'

function pick(data, ...keys) {
  for (const key of keys) {
    if (data && data[key] !== undefined && data[key] !== null) return data[key]
  }
  return null
}

function offsetFor(ts, runStartMs) {
  if (runStartMs === null || runStartMs === undefined) return null
  const parsed = Date.parse(ts || '')
  return Number.isFinite(parsed) ? parsed - runStartMs : null
}

// Die Debug-Oberflaeche bekommt Arbeitsfelder, keine Vollobjekte: ein
// Event-`data` kann `body`, `result` oder Schluessel mit Geheimnis im Namen
// tragen. Dieselbe Redaktion gilt fuer History (DB) und Live (Bus) —
// `normalizeEvent` ist die eine Naht, an der beide Formen entstehen.
const SECRET_KEY = /key|token|secret|password|passwd|credential|authorization/i

function redactData(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return {}
  const safe = {}
  for (const [key, value] of Object.entries(data)) {
    if (SECRET_KEY.test(key)) continue
    if (value && typeof value === 'object') continue
    safe[key] = value
  }
  return safe
}

export function normalizeEvent(raw, { runStartMs = null } = {}) {
  const isDbRow = raw && typeof raw === 'object' && 'seq' in raw && 'at' in raw && 'type' in raw
  const seq = Number(isDbRow ? raw.seq : raw?.id) || 0
  const ts = (isDbRow ? raw.at : raw?.t) || null
  const originalType = String(raw?.type || 'unknown')

  let data = {}
  let parseError = null
  if (isDbRow) {
    if (typeof raw.data === 'string') {
      try { data = JSON.parse(raw.data) } catch { parseError = 'invalid-json' }
    } else if (raw.data && typeof raw.data === 'object') {
      data = raw.data
    }
  } else if (raw && typeof raw === 'object') {
    const { id, t, type, producer, ...rest } = raw
    data = producer ? { ...rest, producer } : rest
  }

  const type = parseError ? 'debug.parse_error' : originalType
  return {
    seq,
    ts,
    tsOffsetMs: offsetFor(ts, runStartMs),
    type,
    originalType: parseError ? originalType : undefined,
    parseError,
    phase: phaseForType(originalType),
    // Parsefehler haben keinen Datenbeweis, aber den Typ; Dimension und
    // Phase muessen fuer denselben Event zusammenpassen.
    dimension: dimensionForType(originalType),
    jobId: pick(data, 'jobId'),
    sessionId: pick(data, 'sessionId'),
    role: pick(data, 'role'),
    tool: pick(data, 'werkzeug', 'tool', 'name'),
    model: pick(data, 'modell', 'model'),
    provider: pick(data, 'provider'),
    durMs: pick(data, 'ms', 'dauerMs'),
    tokens: pick(data, 'tokens', 'usageTokens'),
    status: pick(data, 'status'),
    exit: pick(data, 'exit'),
    data: parseError ? {} : redactData(data),
  }
}

// Cursor-Pumpe ueber eine injizierte Batch-Quelle (DB in Produktion,
// Arrays in Tests). fetchBatch(since, limit) -> Zeilen/Envelopes.
export function createParser({ fetchBatch, since = 0, limit = 500, runStartMs = null, onEvent } = {}) {
  if (typeof fetchBatch !== 'function') {
    throw new TypeError('createParser braucht fetchBatch(since, limit)')
  }
  let cursor = Math.max(0, Number(since) || 0)
  const events = []
  return {
    get seq() { return cursor },
    events,
    async pumpOnce() {
      const rows = await fetchBatch(cursor, limit)
      if (!Array.isArray(rows) || rows.length === 0) return 0
      let count = 0
      for (const row of rows) {
        const envelope = normalizeEvent(row, { runStartMs })
        if (envelope.seq > cursor) cursor = envelope.seq
        events.push(envelope)
        onEvent?.(envelope)
        count += 1
      }
      return count
    },
  }
}
