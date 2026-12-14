// Eskalationen persistieren: ein offener Fall pro Mission oder Job und Ursache.
//
// Die Tabelle `escalations` existierte seit dem Schema-Freeze, hatte aber
// keinen Schreiber — die Akte zeigte immer `null`. `escalate` ist der einzige
// Schreibpfad; er validiert ueber `domain/escalation.mjs`, damit kein Fall
// ohne Owner oder naechste Aktion entsteht.
import { all, findRowStoreId, get, mapStores, run, tx, withWorkspace } from './db.mjs'
import { newId, nowIso } from './store.mjs'
import { emitEvent } from './events/emit.mjs'
import { DEFAULT_OWNER, escalationProblem, escalationSeverity } from './domain/escalation.mjs'

function rowToEscalation(row) {
  if (!row) return null
  return {
    id: row.id,
    missionId: row.mission_id || null,
    jobId: row.job_id || null,
    cause: row.cause,
    evidence: row.evidence || '',
    severity: row.severity,
    owner: row.owner,
    nextAction: row.next_action,
    state: row.state,
    createdAt: row.created_at,
    resolvedAt: row.resolved_at || null,
  }
}

export function openEscalationFor(missionId, cause) {
  const ws = findRowStoreId('missions', 'id', missionId)
  return withWorkspace(ws === null ? '' : ws, () => openEscalationForInStore(missionId, cause))
}

function openEscalationForInStore(missionId, cause) {
  return rowToEscalation(get(
    `SELECT * FROM escalations WHERE mission_id = ? AND cause = ? AND state = 'open'
     ORDER BY created_at DESC LIMIT 1`,
    missionId,
    cause,
  ))
}

export function openEscalationForJob(jobId, cause) {
  const ws = findRowStoreId('jobs', 'id', jobId)
  return withWorkspace(ws === null ? '' : ws, () => openEscalationForJobInStore(jobId, cause))
}

function openEscalationForJobInStore(jobId, cause) {
  return rowToEscalation(get(
    `SELECT * FROM escalations WHERE job_id = ? AND cause = ? AND state = 'open'
     ORDER BY created_at DESC LIMIT 1`,
    jobId,
    cause,
  ))
}

export function getEscalation(id) {
  const ws = findRowStoreId('escalations', 'id', id)
  return withWorkspace(ws === null ? '' : ws, () => getEscalationInStore(id))
}

function getEscalationInStore(id) {
  return rowToEscalation(get('SELECT * FROM escalations WHERE id = ?', id))
}

// Lesesicht fuer `GET /api/escalations`. Der Export kam mit der Route zurueck:
// vorher gab es keinen Leser ausserhalb von Tests.
export function listEscalations({ state = 'open', limit = 50 } = {}) {
  const capped = Math.max(1, Math.min(200, Number(limit) || 50))
  const merged = []
  for (const { value } of mapStores(() => listEscalationsInStore({ state, limit: capped }))) merged.push(...value)
  merged.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
  return merged.slice(0, capped)
}

function listEscalationsInStore({ state = 'open', limit = 50 } = {}) {
  const capped = Math.max(1, Math.min(200, Number(limit) || 50))
  const rows = state === 'all'
    ? all('SELECT * FROM escalations ORDER BY created_at DESC LIMIT ?', capped)
    : all('SELECT * FROM escalations WHERE state = ? ORDER BY created_at DESC LIMIT ?', state, capped)
  return rows.map(rowToEscalation)
}

// `escalate` ist der einzige Schreiber. Idempotent ist derselbe offene Fall
// (Mission + Ursache, sonst Job + Ursache); die Identitaet wird hier entschieden,
// nicht in jedem Aufrufer mit einer zweiten SELECT-Abfrage. `created` sagt dem
// Aufrufer, ob er den Board-Eintrag schreiben darf — sonst entstuende bei
// jedem erneuten Block ein zweiter Thread.
export function escalate(input = {}) {
  // Ein Fall gehoert zur Mission oder zum Job — und damit in deren Store.
  const missionRef = input?.missionId || null
  const ws = missionRef
    ? findRowStoreId('missions', 'id', missionRef)
    : input?.jobId ? findRowStoreId('jobs', 'id', input.jobId) : null
  return withWorkspace(ws === null ? '' : ws, () => escalateInStore(input))
}

function escalateInStore({
  missionId = null,
  jobId = null,
  cause,
  evidence = '',
  severity = 'normal',
  owner = DEFAULT_OWNER,
  nextAction,
  next_action,
  at = nowIso(),
} = {}) {
  // Snake_case ist der gespeicherte Vertrag, camelCase bleibt Eingabe-Alias.
  const action = next_action ?? nextAction
  const problem = escalationProblem({ cause, evidence, owner, nextAction: action, severity })
  if (problem) {
    throw Object.assign(new Error(`escalation: ${problem} fehlt`), {
      code: 'escalation_invalid',
      feld: problem,
    })
  }
  const key = cause
  const existing = missionId
    ? openEscalationFor(missionId, key)
    : jobId
      ? openEscalationForJob(jobId, key)
      : null
  if (existing) return { escalation: existing, created: false }
  const id = newId('esc')
  const cleanSeverity = escalationSeverity(severity)
  tx(() => {
    run(
      `INSERT INTO escalations(id, mission_id, job_id, cause, evidence, severity, owner, next_action, state, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)`,
      id,
      missionId || null,
      jobId || null,
      key,
      String(evidence || '').slice(0, 2000),
      cleanSeverity,
      String(owner).trim(),
      String(action).trim(),
      at,
    )
    // Ein Fall ist ein Zustand, das Event ist die Zustellung an den Rest des
    // Systems. Beides in derselben Transaktion, damit kein Fall ohne Event
    // und kein Event ohne Fall existiert.
    emitEvent('escalation.open', {
      escalationId: id,
      missionId: missionId || undefined,
      jobId: jobId || undefined,
      cause: key,
      owner: String(owner).trim(),
    }, { correlationId: missionId ? `mission:${missionId}` : undefined })
  })
  return { escalation: getEscalation(id), created: true }
}

// Aufloesen ist ein CAS auf `open`: ein bereits geschlossener Fall bleibt
// geschlossen, und der Aufrufer erfaehrt, ob er derjenige war. Der Pfad ist
// ueber `POST /api/escalations/:id/resolve` erreichbar; ohne ihn konnten
// Eskalationen im Betrieb nie geschlossen werden.
export function resolveEscalation(id, options = {}) {
  const ws = findRowStoreId('escalations', 'id', id)
  return withWorkspace(ws === null ? '' : ws, () => resolveEscalationInStore(id, options))
}

function resolveEscalationInStore(id, { resolvedAt = nowIso() } = {}) {
  const info = run(
    `UPDATE escalations SET state = 'resolved', resolved_at = ? WHERE id = ? AND state = 'open'`,
    resolvedAt,
    id,
  )
  return { escalation: getEscalation(id), changed: Number(info.changes) === 1 }
}
