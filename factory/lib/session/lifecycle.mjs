// Session-Lebenszyklus: anlegen, lesen, sperren, archivieren, wiederherstellen,
// loeschen und die abgelaufene Frist raeumen. `purge_after` ist die einzige
// Loeschwahrheit; die Frist wird aus `archived_at` repariert, nie erfunden.
import { all, get, mapStores, run, tx, withWorkspace } from '../db.mjs'
import { newId, nowIso } from '../store.mjs'
import { getWorkspace } from '../workspaces.mjs'
import { archiveDeadline, auditSession, normalizeBudget, sessionFromRow, validIso } from './model.mjs'
import { forgetSessionWorkspace, rememberSessionWorkspace, withSessionStore } from './store-resolve.mjs'

// Eine Session ist die einzige Bindung. Job-API und Orchestrator benutzen
// dieselbe Regel; ein leerer Session-Workspace ist /project und darf nicht
// nachtraeglich per Job-Request auf einen anderen Workspace zeigen.
export function boundWorkspace(session, requested = '') {
  const bound = session?.workspace || ''
  const wanted = String(requested || '').trim()
  if (wanted && wanted !== bound) {
    throw Object.assign(
      new Error(`Workspace ${wanted} widerspricht der Session-Bindung ${bound || '/project'}`),
      { code: 'bad_request' },
    )
  }
  return bound
}

export function createSession({ name, project = '', workspace = '', budgetBytes = null, skillOutjob = false } = {}) {
  const cleanName = String(name || '').trim()
  if (!cleanName || cleanName.length > 80) {
    throw Object.assign(new Error('Session-Name: 1-80 Zeichen'), { code: 'bad_request' })
  }
  const cleanProject = String(project || '').trim().slice(0, 240)
  // Der Request liefert nur einen Namen. Der Pfad kommt aus der Registry,
  // nicht aus dem Body; damit ist ein Pfad-Escape hier strukturell unmoeglich.
  const bound = workspace ? getWorkspace(workspace) : null
  const cleanWorkspace = bound?.id || ''
  const id = newId('session')
  const at = nowIso()
  // Die Session lebt in ihrem eigenen Store: gebundener Workspace oder
  // global (`/project`). Erstellen und Lesen laufen in derselben Verbindung.
  const created = withWorkspace(cleanWorkspace, () => {
    run(
      'INSERT INTO sessions(id, name, project, workspace, state, budget_bytes, skill_outjob, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      id,
      cleanName,
      cleanProject,
      cleanWorkspace,
      'active',
      normalizeBudget(budgetBytes),
      skillOutjob ? 1 : 0,
      at,
      at,
    )
    return sessionFromRow(get('SELECT * FROM sessions WHERE id = ?', id))
  })
  rememberSessionWorkspace(id, cleanWorkspace)
  return created
}

export function listSessions() {
  // Lesen bleibt lesen. Die Retention laeuft im Daemon-Sweep und im Heartbeat;
  // eine Liste darf keine Zeilen loeschen, die ein anderer Aufrufer gerade
  // noch als Zustand haelt. Ueber alle Stores: jede Session lebt in ihrem
  // eigenen Store, die Liste ist die Summe in gleicher Ordnung.
  const rows = []
  for (const { value } of mapStores(() => all('SELECT * FROM sessions'))) rows.push(...value)
  rows.sort((a, b) =>
    String(b.updated_at).localeCompare(String(a.updated_at))
    || String(b.created_at).localeCompare(String(a.created_at)))
  return rows.map((row) => withWorkspace(row.workspace || '', () => sessionFromRow(row)))
}

export function getSession(id) {
  return withSessionStore(id, () => sessionFromRow(get('SELECT * FROM sessions WHERE id = ?', id)))
}

// Eine Stelle fuer die Arbeitsgrenze. Jeder Job-, Mission- und Scope-Pfad
// fragt hier, statt den Zustandsvergleich sechsmal unterschiedlich zu
// formulieren; die Aufrufer behalten nur ihre API-spezifischen Codes.
export function assertSessionActive(id, {
  missingCode = 'session_required',
  missingMessage = 'Session unbekannt',
  inactiveCode = 'session_closed',
  closedMessage = 'Session ist geschlossen',
  archivedMessage = 'Session ist archiviert',
} = {}) {
  return assertSessionObjectActive(getSession(String(id || '').trim()), {
    missingCode, missingMessage, inactiveCode, closedMessage, archivedMessage,
  })
}

// Objekt-Variante fuer Services, die eine bereits geladene Session injiziert
// bekommen (z. B. der Schwarm). Sie liest nicht erneut aus der DB, setzt aber
// dieselbe Guard-Marke, damit die HTTP-Schicht nur Session-Fehler uebersetzt.
export function assertSessionObjectActive(session, {
  missingCode = 'session_required',
  missingMessage = 'Session unbekannt',
  inactiveCode = 'session_closed',
  closedMessage = 'Session ist geschlossen',
  archivedMessage = 'Session ist archiviert',
} = {}) {
  const guardError = (message, code) => {
    const error = Object.assign(new Error(message), { code })
    // Nicht enumerierbar: der Marker steuert nur den HTTP-Catch und darf nicht
    // in versehentlichen JSON-/Spread-Kopien des Fehlers landen.
    Object.defineProperty(error, 'sessionGuard', { value: true })
    return error
  }
  if (!session) throw guardError(missingMessage, missingCode)
  if (session.state !== 'active') {
    throw guardError(session.state === 'closed' ? closedMessage : archivedMessage, inactiveCode)
  }
  return session
}

// Schliessen ist seit dem Archiv-Lifecycle dasselbe wie Archivieren. Der alte
// Zustand 'closed' bleibt lesbar, wird aber nicht mehr neu geschrieben.
export function closeSession(id) {
  return archiveSession(id)
}

export function archiveSession(id) {
  return withSessionStore(id, () => archiveSessionInStore(id))
}

function archiveSessionInStore(id) {
  const row = get('SELECT * FROM sessions WHERE id = ?', id)
  if (!row) throw Object.assign(new Error('Session unbekannt'), { code: 'not_found' })
  // Der Guard gilt auch fuer Altbestand. Sonst koennte ein laufender Job in
  // einer halb reparierten 'closed'-Zeile weiterarbeiten, obwohl die Session
  // bereits als Archiv markiert wird.
  const activeJob = get(
    `SELECT id FROM jobs WHERE session_id = ? AND state IN ('queued', 'waiting', 'running') LIMIT 1`,
    id,
  )
  if (activeJob) {
    throw Object.assign(
      new Error('Session hat noch aktive Auftraege; erst abbrechen oder abschliessen'),
      { code: 'conflict' },
    )
  }
  const wasArchived = ['archived', 'closed'].includes(row.state)
  // Altbestand aus der Zeit vor dem Lifecycle hatte `closed` ohne Frist.
  // Ein erneutes Archivieren repariert diesen Zustand, statt ihn als
  // bereits erledigt zu behandeln und unbegrenzt stehen zu lassen.
  if (wasArchived && validIso(row.archived_at) && validIso(row.purge_after)) return getSession(id)
  const at = wasArchived ? (validIso(row.archived_at) || nowIso()) : nowIso()
  const purgeAfter = wasArchived ? (validIso(row.purge_after) || archiveDeadline(new Date(at))) : archiveDeadline(new Date(at))
  run(
    "UPDATE sessions SET state = 'archived', archived_at = ?, purge_after = ?, updated_at = ? WHERE id = ?",
    at, purgeAfter, nowIso(), id,
  )
  auditSession('session.archive', { sessionId: id, archivedAt: at, expiresAt: purgeAfter, repaired: wasArchived })
  return getSession(id)
}

export function restoreSession(id) {
  return withSessionStore(id, () => restoreSessionInStore(id))
}

function restoreSessionInStore(id) {
  const row = get('SELECT * FROM sessions WHERE id = ?', id)
  if (!row) throw Object.assign(new Error('Session unbekannt'), { code: 'not_found' })
  if (!['archived', 'closed'].includes(row.state)) return getSession(id)
  run(
    "UPDATE sessions SET state = 'active', archived_at = NULL, purge_after = NULL, updated_at = ? WHERE id = ?",
    nowIso(), id,
  )
  auditSession('session.restore', { sessionId: id, previousState: row.state })
  return getSession(id)
}

// Loeschen von Gespraech und Arbeit einer Session. Der Workspace wird
// ausschliesslich aus der Registry gelesen; hier wird kein Pfad angefasst und
// keine Projektdatei entfernt. Releases und Events bleiben als Projekt- bzw.
// Betriebs-Audit bestehen. Telemetrie, Progressions-Ledger und Skill-Impulse
// bleiben ebenfalls: ein Ledger darf nur anhaengen, und eine geloeschte Session
// darf XP und Kennzahlen nicht rueckwirkend verschieben.
//
// Die Job-Zeilen werden ARCHIVIERT, nicht geloescht (Entscheid des Eigentuemers,
// 12.12.2026). Damit bleiben `ref_id`, `job_id` und die Kosten-/Ergebnis-Historie
// aufloesbar. Die aktive Lesemenge ist `jobs_active` (Sicht in migrate.mjs);
// Punktabfragen nach id sehen die Archivzeile weiter.
export function deleteSession(id, { force = false } = {}) {
  const out = withSessionStore(id, () => deleteSessionInStore(id, { force }))
  if (out?.deleted) forgetSessionWorkspace(id)
  return out
}

function deleteSessionInStore(id, { force = false } = {}) {
  const row = get('SELECT * FROM sessions WHERE id = ?', id)
  if (!row) throw Object.assign(new Error('Session unbekannt'), { code: 'not_found' })
  const activeJob = get(
    `SELECT id FROM jobs WHERE session_id = ? AND state IN ('queued', 'waiting', 'running') LIMIT 1`,
    id,
  )
  // Ein explizites Delete soll nicht versehentlich laufende Arbeit zerstoeren.
  // Nur der Ablauf-Sweep darf eine seit 30 Tagen faellige Zeile hart raeumen,
  // selbst wenn ein Legacy-Job nie terminal geworden ist.
  if (activeJob && !force) {
    throw Object.assign(
      new Error('Session hat noch aktive Auftraege; erst abbrechen oder abschliessen'),
      { code: 'conflict' },
    )
  }
  const archivedAt = nowIso()
  const archivedJobs = Number(get(
    'SELECT COUNT(*) AS n FROM jobs WHERE session_id = ? AND archived_at IS NULL',
    id,
  )?.n || 0)
  const deleted = tx(() => {
    run('DELETE FROM session_messages WHERE session_id = ?', id)
    run('DELETE FROM session_notes WHERE session_id = ?', id)
    run('DELETE FROM context_compressions WHERE session_id = ?', id)
    run('DELETE FROM session_reports WHERE session_id = ?', id)
    run('DELETE FROM job_inbox WHERE job_id IN (SELECT id FROM jobs WHERE session_id = ?)', id)
    run('DELETE FROM job_waits WHERE job_id IN (SELECT id FROM jobs WHERE session_id = ?)', id)
    // Job-Zeilen bleiben: XP-Summen (progression.mjs), Telemetrie-Kennzahlen
    // (analytics/risk.mjs, guild/ranking.mjs) und die Kosten-/Ergebnis-Historie
    // behalten ihren Bezug. `ref_id` und `job_id` werden NICHT mehr genullt —
    // genau das erzeugte die Ledger-Waisen. Die Archivmarke nimmt die Zeilen
    // aus der aktiven Menge.
    run('UPDATE jobs SET archived_at = ? WHERE session_id = ? AND archived_at IS NULL', archivedAt, id)
    run('DELETE FROM mission_reports WHERE mission_id IN (SELECT id FROM missions WHERE session_id = ?)', id)
    run('DELETE FROM mission_stages WHERE mission_id IN (SELECT id FROM missions WHERE session_id = ?)', id)
    run('DELETE FROM mission_steps WHERE mission_id IN (SELECT id FROM missions WHERE session_id = ?)', id)
    run('DELETE FROM missions WHERE session_id = ?', id)
    run('DELETE FROM permission_requests WHERE session_id = ?', id)
    run('DELETE FROM tool_grants WHERE session_id = ?', id)
    run('DELETE FROM contract_requests WHERE session_id = ?', id)
    run('DELETE FROM sessions WHERE id = ?', id)
    return true
  })
  if (!deleted) throw Object.assign(new Error('Session konnte nicht geloescht werden'), { code: 'not_found' })
  auditSession('session.delete', {
    sessionId: id,
    workspace: row.workspace || null,
    archivedJobs,
    reason: 'archiviert statt geloescht (Eigentuemer-Entscheid)',
  })
  return { id, deleted: true, workspaceUntouched: row.workspace || null }
}

// Wird beim Start, im Heartbeat und im stuendlichen Daemon-Sweep aufgerufen.
// Die Frist ist die einzige Loeschwahrheit; fehlende oder kaputte Fristen
// werden zuerst aus archived_at rekonstruiert, statt die Zeile als scheinbar
// unsterblich stehen zu lassen.
export function purgeExpiredSessions(now = new Date()) {
  const current = now instanceof Date && Number.isFinite(now.getTime()) ? now : new Date()
  const deleted = []
  for (const { value } of mapStores(() => purgeExpiredInStore(current))) deleted.push(...value)
  if (deleted.length) auditSession('session.purge', { deleted: deleted.length, ids: deleted.slice(0, 20) })
  return deleted
}

function purgeExpiredInStore(current) {
  const at = current.toISOString()
  const rows = all(
    "SELECT id, archived_at, purge_after FROM sessions WHERE state IN ('archived', 'closed')",
  )
  const deleted = []
  for (const row of rows) {
    let archivedAt = validIso(row.archived_at)
    let purgeAfter = validIso(row.purge_after)
    if (!archivedAt || !purgeAfter) {
      archivedAt = archivedAt || at
      purgeAfter = purgeAfter || archiveDeadline(new Date(archivedAt))
      run(
        "UPDATE sessions SET state = 'archived', archived_at = ?, purge_after = ?, updated_at = ? WHERE id = ?",
        archivedAt, purgeAfter, nowIso(), row.id,
      )
    }
    if (Date.parse(purgeAfter) > current.getTime()) continue
    try {
      deleteSession(row.id, { force: true })
      deleted.push(row.id)
    } catch (error) {
      // Ein kaputter Fremdschluessel oder eine offene Arbeit darf den Sweep
      // nicht stillschweigend unendlich wiederholen. Der Fehler bleibt als
      // Audit-Event sichtbar; der naechste Lauf versucht es erneut.
      auditSession('session.purge_error', { sessionId: row.id, error: error.message })
    }
  }
  return deleted
}
