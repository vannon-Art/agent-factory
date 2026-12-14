// Kompression als Buchhaltung: Session-Schalter, Budget, Zeile in
// `context_compressions`. Jede Verdichtung ist nachlesbar; ein ausgeschalteter
// Schalter schreibt nichts.
import { all, get, run } from '../db.mjs'
import { config, newId, nowIso } from '../store.mjs'
import { capabilityInputBytes } from '../model-capabilities.mjs'
import { COMPRESSION_LEVELS, DEFAULT_SESSION_BUDGET } from './levels.mjs'

export function sessionRow(sessionId) {
  return sessionId ? get('SELECT * FROM sessions WHERE id = ?', String(sessionId)) : null
}

export function compressionStatus(sessionId) {
  const row = sessionRow(sessionId)
  if (!row) {
    return { status: 0, enabled: false, sessionId: String(sessionId || ''), budgetBytes: 0, reason: 'keine Session' }
  }
  const enabled = config.optimization.compression.enabled !== false && Number(row.compress_enabled) !== 0
  const budgetBytes = Math.max(
    512,
    Number(row.compress_budget_bytes) || Number(row.budget_bytes) || DEFAULT_SESSION_BUDGET,
  )
  return {
    status: enabled ? 1 : 0,
    enabled,
    sessionId: row.id,
    budgetBytes,
    reason: enabled ? '' : config.optimization.compression.enabled === false ? 'Optimierungsprofil hat Kompression deaktiviert' : 'Session hat Kompression deaktiviert',
  }
}

export function setCompressionEnabled(sessionId, enabled) {
  const row = sessionRow(sessionId)
  if (!row) throw Object.assign(new Error('Session unbekannt'), { code: 'not_found' })
  run('UPDATE sessions SET compress_enabled = ?, updated_at = ? WHERE id = ?', enabled ? 1 : 0, nowIso(), row.id)
  return compressionStatus(row.id)
}

export function inputBytesForModel(model = null) {
  if (!model) return 0
  const capability = model.capability || null
  if (capability) return Math.max(512, capabilityInputBytes(capability))
  return Math.max(0, Number(model.contextWindow || model.context_window || 0) * 4)
}

export function compressionBudget(level, { inputBytes = 0, sessionBudgetBytes = 0 } = {}) {
  const spec = COMPRESSION_LEVELS[level] || COMPRESSION_LEVELS.turn
  const sessionBudget = Number(sessionBudgetBytes) > 0 ? Number(sessionBudgetBytes) : DEFAULT_SESSION_BUDGET
  const modelBudget = Number(inputBytes) > 0 ? Math.floor(Number(inputBytes) * spec.ratio) : sessionBudget
  return Math.max(spec.minBytes, Math.min(sessionBudget, modelBudget))
}

export function recordCompression({
  sessionId, jobId = null, agentId = null, level, method, reason = '',
  beforeBytes, afterBytes, detail = {}, result = '',
}) {
  if (!sessionId) return null
  const id = newId('compress')
  run(
    `INSERT INTO context_compressions
     (id, session_id, job_id, agent_id, level, method, reason, status,
      before_bytes, after_bytes, saved_bytes, detail, result, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?)`,
    id, String(sessionId), jobId || null, agentId || null,
    String(level), String(method), String(reason || '').slice(0, 240),
    Math.max(0, Number(beforeBytes) || 0),
    Math.max(0, Number(afterBytes) || 0),
    Math.max(0, (Number(beforeBytes) || 0) - (Number(afterBytes) || 0)),
    JSON.stringify(detail || {}),
    String(result || ''),
    nowIso(),
  )
  return get('SELECT * FROM context_compressions WHERE id = ?', id)
}

export function latestCompression(sessionId, level = null, jobId = null) {
  if (!sessionId) return null
  const rows = level
    ? all('SELECT * FROM context_compressions WHERE session_id = ? AND level = ? ORDER BY created_at DESC, rowid DESC LIMIT 1', sessionId, level)
    : jobId
      ? all('SELECT * FROM context_compressions WHERE session_id = ? AND job_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1', sessionId, jobId)
      : all('SELECT * FROM context_compressions WHERE session_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1', sessionId)
  return rows[0] || null
}

export function compressionStats(sessionId) {
  if (!sessionId) return { total: 0, savedBytes: 0, byLevel: {}, byMethod: {} }
  const rows = all('SELECT level, method, before_bytes, after_bytes, saved_bytes FROM context_compressions WHERE session_id = ?', sessionId)
  const byLevel = {}
  const byMethod = {}
  let savedBytes = 0
  for (const row of rows) {
    savedBytes += Number(row.saved_bytes) || 0
    byLevel[row.level] = (byLevel[row.level] || 0) + 1
    byMethod[row.method] = (byMethod[row.method] || 0) + 1
  }
  return { total: rows.length, savedBytes, byLevel, byMethod }
}
