// Freigaben und Grants liegen im Store ihrer Session. Diese Datei loest den
// Store auf und liest; die Werkzeugfassade bleibt unter der Zeilengrenze.
import { all, withWorkspace } from './db.mjs'
import { getSession } from './session-repo.mjs'

export function view(row) {
  if (!row) return null
  return {
    id: row.id, sessionId: row.session_id, jobId: row.job_id, workspace: row.workspace,
    tool: row.tool, action: row.action, command: row.command, commandKey: row.command_key,
    reason: row.reason, status: row.status, decision: row.decision,
    decidedAt: row.decided_at, createdAt: row.created_at,
  }
}

export function withSessionStore(sessionId, fn) {
  const id = String(sessionId || '').trim()
  const session = id ? getSession(id) : null
  return withWorkspace(session?.workspace || '', fn)
}

export function listPermissions({ sessionId = '', status = '', limit = 100 } = {}) {
  return withSessionStore(sessionId, () => {
    const where = []
    const params = []
    if (sessionId) { where.push('session_id = ?'); params.push(String(sessionId)) }
    if (status) { where.push('status = ?'); params.push(String(status)) }
    return all(`SELECT * FROM permission_requests ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY created_at DESC LIMIT ?`, ...params, Math.max(1, Math.min(200, Number(limit) || 100))).map(view)
  })
}

export function listGrants({ sessionId = '' } = {}) {
  return withSessionStore(sessionId, () => {
    const rows = sessionId
      ? all('SELECT * FROM tool_grants WHERE session_id = ? ORDER BY created_at DESC LIMIT 100', String(sessionId))
      : all('SELECT * FROM tool_grants ORDER BY created_at DESC LIMIT 100')
    return rows.map((row) => ({
      id: row.id, sessionId: row.session_id, workspace: row.workspace, tool: row.tool,
      commandKey: row.command_key, commandExact: row.command_exact || null,
      scope: row.scope, uses: Number(row.uses) || 0,
      maxUses: row.max_uses === null ? null : Number(row.max_uses),
      createdAt: row.created_at, expiresAt: row.expires_at || null,
    }))
  })
}
