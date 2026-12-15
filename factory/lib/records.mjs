// Eine Wahrheit fuer DB-Zeile -> API-Objekt. Orchestrator, Server und UI
// sollen nicht jeweils eigene Feldnamen erfinden.
import { all } from './db.mjs'

const parse = (text, fallback = null) => {
  try {
    return JSON.parse(text)
  } catch {
    return fallback
  }
}

export const parseJson = parse

export const jobFromRow = (row) =>
  row
    ? {
        id: row.id,
        runId: row.run_id,
        role: row.role,
        task: row.task,
        context: row.context,
        model: row.model,
        provider: row.provider,
        approvals: parse(row.approvals, []),
        priority: Number(row.priority || 0),
        sessionId: row.session_id || null,
        workspace: row.workspace || '',
        parentId: row.parent_id || null,
        replacesJobId: row.replaces_job_id || null,
        // Der Team-Meeting-Pfad und der normale Missionsjob lesen die
        // Missionsbindung. Sie darf nicht nur in der DB-Zeile existieren.
        missionId: row.mission_id || null,
        mission_id: row.mission_id || null,
        // Repo-Direktbindung wie die Missionsbindung: lesbar am Job, damit
        // Turn und GitHub-Werkzeuge dieselbe Zeile sehen wie die Queue.
        repoId: row.repo_id || null,
        repo_id: row.repo_id || null,
        revision: row.revision ?? null,
        acceptance: row.acceptance || '',
        jobKind: row.job_kind || 'work',
        targetAgentKey: row.target_agent_key || null,
        guildIdentityId: row.guild_identity_id || null,
        sourceJobId: row.source_job_id || null,
        skillOutjob: Number(row.skill_outjob || 0) === 1,
        activatedSkills: parse(row.activated_skills, []),
        threadId: row.thread_id,
        state: row.state,
        status: row.status,
        exit: row.exit,
        error: row.error,
        agentId: row.agent_id,
        key: row.key_id,
        usage: parse(row.usage),
        contract: parse(row.contract),
        // Immer als Feld liefern: ein fehlender Workspace-Spaltenwert darf
        // nicht als "Feld existiert nicht" im JSON verschwinden.
        contractError: row.contract_error ?? null,
        result: row.result,
        resultPreview: row.result_preview,
        trimmed: Boolean(row.trimmed),
        contextBytes: row.context_bytes,
        contextWindow: row.context_window,
        createdAt: row.created_at,
        startedAt: row.started_at,
        finishedAt: row.finished_at,
      }
    : null

export const agentFromRow = (row) =>
  row
    ? {
        id: row.id,
        agentKey: row.agent_key || null,
        team: row.team || 'project',
        role: row.role,
        owner: row.owner,
        state: row.state,
        createdAt: row.created_at,
        updatedAt: row.updated_at || null,
        retiredAt: row.retired_at,
        jobs: row.jobs,
        tokens: row.tokens,
        model: row.model,
        provider: row.provider,
      }
    : null

export const agentStatusFromRow = (row) =>
  row
    ? {
        agentId: row.agent_id,
        role: row.role,
        state: row.state,
        summary: row.summary,
        openTasks: parse(row.open_tasks, []),
        knownIssues: parse(row.known_issues, []),
        checked: parse(row.checked_roles, []),
        handoff: row.handoff,
        jobId: row.job_id,
        updatedAt: row.updated_at,
      }
    : null

export function threadFromRow(row) {
  if (!row) return null
  const comments = all(
    'SELECT id, author, body, created_at FROM comments WHERE thread_id = ? ORDER BY created_at, rowid',
    row.id,
  ).map((c) => ({ id: c.id, author: c.author, body: c.body, createdAt: c.created_at }))

  const receipts = {}
  const pings = []
  for (const r of all(
    'SELECT role, delivered_at, fetched_at, seen_at, answered_at FROM receipts WHERE thread_id = ? ORDER BY delivered_at, role',
    row.id,
  )) {
    const receipt = {
      deliveredAt: r.delivered_at,
      fetchedAt: r.fetched_at,
      seenAt: r.seen_at,
      answeredAt: r.answered_at,
    }
    receipts[r.role] = receipt
    pings.push({
      role: r.role,
      state: receipt.answeredAt ? 'done' : receipt.seenAt ? 'seen' : receipt.fetchedAt ? 'fetched' : 'open',
      at: receipt.deliveredAt,
      doneAt: receipt.answeredAt,
    })
  }

  return {
    id: row.id,
    title: row.title,
    author: row.author,
    role: row.role,
    sessionId: row.session_id || null,
    mentions: parse(row.mentions, []),
    status: row.status,
    createdAt: row.created_at,
    closedAt: row.closed_at,
    comments,
    pings,
    receipts,
  }
}
