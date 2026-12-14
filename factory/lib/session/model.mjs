// Gemeinsame Bausteine der Session-Persistenz: Grenzen, Zeitrechnung und die
// Zeilenform, die jede Leseansicht traegt. Diese Datei schreibt nichts.
import { get } from '../db.mjs'
import { config, newId } from '../store.mjs'
import { trace } from '../trace.mjs'

export const DEFAULT_BUDGET = Number(config.optimization.context.sessionBudgetBytes)
export const MAX_NOTE_BYTES = Number(config.optimization.context.sessionNoteMaxBytes)
export const MAX_DIGEST_BYTES = Number(config.optimization.context.sessionDigestMaxBytes)
export const ARCHIVE_RETENTION_DAYS = Number(config.optimization.context.archiveRetentionDays)
const ARCHIVE_RETENTION_MS = ARCHIVE_RETENTION_DAYS * 24 * 60 * 60 * 1000

export function archiveDeadline(now = new Date()) {
  return new Date(now.getTime() + ARCHIVE_RETENTION_MS).toISOString()
}

export function validIso(value) {
  const ms = Date.parse(String(value || ''))
  return Number.isFinite(ms) ? new Date(ms).toISOString() : ''
}

export function auditSession(type, data) {
  // trace() schreibt synchron in die Event-Tabelle; das Promise nur fuer den
  // Live-Bus. Ein Auditfehler darf den Lifecycle nicht blockieren.
  void trace(type, { ...data, auditId: newId('session-audit') })
}

export const statusWeight = (status) => {
  if (status === 'complete') return 1
  if (status === 'complete_with_warnings') return 0.8
  if (status === 'partial') return 0.55
  if (status === 'blocked') return 0.4
  return 0.2
}

export function normalizeBudget(value) {
  const requested = Number(value ?? DEFAULT_BUDGET)
  return Math.max(512, Math.min(Number(config.optimization.context.sessionBudgetMaxBytes), Number.isFinite(requested) ? requested : DEFAULT_BUDGET))
}

export function sessionFromRow(row) {
  if (!row) return null
  const notes = get(
    'SELECT COUNT(*) AS n, COALESCE(SUM(bytes), 0) AS bytes FROM session_notes WHERE session_id = ? AND archived_at IS NULL',
    row.id,
  )
  const jobs = get("SELECT COUNT(*) AS n FROM jobs WHERE session_id = ? AND COALESCE(job_kind, 'work') != 'skill_outjob'", row.id)
  return {
    id: row.id,
    name: row.name,
    project: row.project,
    workspace: row.workspace || '',
    state: row.state,
    archivedAt: row.archived_at || null,
    // `purge_after` ist die DB-Wahrheit; `expiresAt` ist der stabile API-Name
    // fuer dieselbe Frist. Keine zweite Spalte, keine zweite Wahrheit.
    purgeAfter: row.purge_after || null,
    expiresAt: row.purge_after || null,
    retentionDays: ARCHIVE_RETENTION_DAYS,
    // Nur eine Anzeige, keine Loeschwahrheit: geloescht wird beim Purge-Lauf
    // anhand purge_after, nicht anhand dieser gerundeten Zahl.
    daysLeft: row.purge_after && Number.isFinite(Date.parse(row.purge_after))
      ? Math.max(0, Math.ceil((Date.parse(row.purge_after) - Date.now()) / (24 * 60 * 60 * 1000)))
      : null,
    budgetBytes: Number(row.budget_bytes),
    skillOutjob: Number(row.skill_outjob || 0) === 1,
    compression: {
      enabled: Number(row.compress_enabled ?? 1) !== 0,
      status: Number(row.compress_enabled ?? 1) !== 0 ? 1 : 0,
      budgetBytes: Number(row.compress_budget_bytes) || Number(row.budget_bytes) || 64000,
    },
    bytes: Number(notes?.bytes || 0),
    notes: Number(notes?.n || 0),
    jobs: Number(jobs?.n || 0),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}
