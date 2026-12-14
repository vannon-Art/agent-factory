// Agentenstatus ist eine eigene Persistenzschicht, kein Nebenprodukt der Queue.
import { all, get, run, withGlobal } from './db.mjs'
import { nowIso } from './store.mjs'
import { agentStatusFromRow } from './records.mjs'

export function agentStatuses() {
  return withGlobal(() => all('SELECT * FROM agent_status ORDER BY updated_at DESC, rowid DESC').map(agentStatusFromRow))
}

export function statusForContract(contract, fallbackState, fallbackSummary) {
  const board = contract?.board || {}
  return {
    state: board.state || fallbackState,
    summary: board.summary || fallbackSummary || '',
    openTasks: JSON.stringify(Array.isArray(board.openTasks) ? board.openTasks : []),
    knownIssues: JSON.stringify(Array.isArray(board.knownIssues) ? board.knownIssues : []),
    checked: JSON.stringify(Array.isArray(board.checked) ? board.checked : []),
    handoff: String(board.handoff || ''),
  }
}

export function saveAgentStatus(agent, status, jobId = null) {
  // Agenten und ihr Status sind globaler Bestand — nie im Workspace-Store
  // des gerade laufenden Jobs.
  return withGlobal(() => saveAgentStatusInStore(agent, status, jobId))
}

function saveAgentStatusInStore(agent, status, jobId = null) {
  if (!agent?.id) return null
  // Ein laufender Job darf eine bereits pensionierte Instanz nicht wieder
  // auf idle/working zurueckschreiben. Sonst steht der Orchestrator doppelt
  // auf dem Board, obwohl nur eine persistente Instanz aktiv sein soll.
  const current = get('SELECT state FROM agents WHERE id = ?', agent.id)
  if (current?.state === 'retired' && status?.state !== 'retired') {
    return agentStatusFromRow(get('SELECT * FROM agent_status WHERE agent_id = ?', agent.id))
  }
  const at = nowIso()
  run(
    `INSERT INTO agent_status(agent_id, role, state, summary, open_tasks, known_issues, checked_roles, handoff, job_id, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(agent_id) DO UPDATE SET
       role = excluded.role, state = excluded.state, summary = excluded.summary,
       open_tasks = excluded.open_tasks, known_issues = excluded.known_issues,
       checked_roles = excluded.checked_roles, handoff = excluded.handoff,
       job_id = excluded.job_id, updated_at = excluded.updated_at`,
    agent.id,
    agent.role,
    status.state,
    status.summary,
    status.openTasks,
    status.knownIssues,
    status.checked,
    status.handoff,
    jobId,
    at,
  )
  return agentStatusFromRow(get('SELECT * FROM agent_status WHERE agent_id = ?', agent.id))
}

export function statusForJobError(job, error) {
  const row = get('SELECT * FROM jobs WHERE id = ?', job.id)
  const agent = row?.agent_id ? withGlobal(() => get('SELECT * FROM agents WHERE id = ?', row.agent_id)) : null
  if (!agent) return null
  return saveAgentStatus(agent, {
    state: 'blocked',
    summary: `Job ${job.id} fehlgeschlagen: ${error.message}`,
    openTasks: '[]',
    knownIssues: JSON.stringify([error.message]),
    checked: '[]',
    handoff: 'Fehlerzustand fuer den naechsten Agenten sichtbar.',
  }, job.id)
}
