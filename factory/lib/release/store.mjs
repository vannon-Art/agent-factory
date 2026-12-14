// Persistenz des Release-Gates: Konfiguration, Zeilen-Mapping und die
// Zustandswechsel in `releases`. Kein git, kein Prozess, keine Stufen.
import { all, get, run, withGlobal } from '../db.mjs'
import { config, nowIso } from '../store.mjs'
import { trace } from '../trace.mjs'
import { DEFAULT_RELEASE_CONFIG, normalizeTone } from '../domain/release.mjs'
import { CONFIG_KEY, SNAPSHOT_BUDGET_MS, jsonArray, jsonObject } from './common.mjs'

export function releaseConfig() {
  return withGlobal(() => releaseConfigInStore())
}

function releaseConfigInStore() {
  let saved = {}
  // Bestand: eine kaputte Meta-Zeile faellt auf die Datei-Defaults.
  try { saved = JSON.parse(get(`SELECT value FROM meta WHERE key = ?`, CONFIG_KEY)?.value || '{}') } catch {}
  const fileDefaults = config.release && typeof config.release === 'object' ? config.release : {}
  const merged = { ...DEFAULT_RELEASE_CONFIG, ...fileDefaults, ...saved }
  return {
    mode: merged.mode === 'autonomous' ? 'autonomous' : 'manual',
    tone: normalizeTone(merged.tone),
    remote: String(merged.remote || 'origin'),
    base: String(merged.base || 'main'),
    identityName: String(merged.identityName || DEFAULT_RELEASE_CONFIG.identityName),
    identityEmail: String(merged.identityEmail || DEFAULT_RELEASE_CONFIG.identityEmail),
    cleanupTmp: Boolean(merged.cleanupTmp),
    snapshotMs: Number(merged.snapshotMs) > 0 ? Number(merged.snapshotMs) : SNAPSHOT_BUDGET_MS,
  }
}

export async function saveReleaseConfig(input = {}) {
  return withGlobal(() => saveReleaseConfigInStore(input))
}

async function saveReleaseConfigInStore(input = {}) {
  const current = releaseConfig()
  const next = {
    ...current,
    mode: input.mode === undefined ? current.mode : input.mode === 'autonomous' ? 'autonomous' : 'manual',
    tone: input.tone === undefined ? current.tone : normalizeTone(input.tone),
    remote: input.remote === undefined ? current.remote : String(input.remote || '').trim() || current.remote,
    base: input.base === undefined ? current.base : String(input.base || '').trim() || current.base,
    cleanupTmp: input.cleanupTmp === undefined ? current.cleanupTmp : Boolean(input.cleanupTmp),
    // Leer ist ein gueltiger Wert: dann nutzt der Commit die Git-Konfiguration
    // des Repos, statt eine im Paket eingebaute Identity zu erben.
    identityName: input.identityName === undefined ? current.identityName : String(input.identityName || '').trim(),
    identityEmail: input.identityEmail === undefined ? current.identityEmail : String(input.identityEmail || '').trim(),
  }
  run(
    `INSERT INTO meta(key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    CONFIG_KEY,
    JSON.stringify(next),
  )
  await trace('release.config', next)
  return next
}

export function releaseFromRow(row) {
  if (!row) return null
  return {
    id: row.id,
    scopeType: row.scope_type,
    scopeId: row.scope_id,
    sessionId: row.session_id || null,
    missionId: row.mission_id || null,
    state: row.state,
    mode: row.mode,
    tone: row.tone,
    evidence: row.evidence || '',
    diff: row.diff || '',
    diffStat: row.diff_stat || '',
    jobCount: Number(row.job_count) || 0,
    fileCount: Number(row.file_count) || 0,
    branch: row.branch || null,
    remote: row.remote || null,
    base: row.base || null,
    headSha: row.head_sha || null,
    snapshotHash: row.snapshot_hash || null,
    diffTruncated: Boolean(row.diff_truncated),
    commitMessage: row.commit_message || null,
    commitSha: row.commit_sha || null,
    prUrl: row.pr_url || null,
    operations: jsonArray(row.operations).flat(),
    background: jsonObject(row.background),
    error: row.error || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    completedAt: row.completed_at || null,
  }
}

function insertRelease(payload) {
  try {
    const result = run(
      `INSERT INTO releases(id, scope_type, scope_id, session_id, mission_id, state, mode, tone, evidence, diff, diff_stat,
         job_count, file_count, branch, remote, base, head_sha, snapshot_hash, diff_truncated, operations, background, error, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      payload.id, payload.scope_type, payload.scope_id, payload.session_id, payload.mission_id, payload.state, payload.mode,
      payload.tone, payload.evidence, payload.diff, payload.diff_stat, payload.job_count, payload.file_count, payload.branch,
      payload.remote, payload.base, payload.head_sha, payload.snapshot_hash, payload.diff_truncated, payload.operations, payload.background, payload.error, payload.created_at, payload.updated_at,
    )
    return Number(result?.changes || 0) > 0
  } catch (error) {
    // Der Snapshot laeuft ausserhalb der Transaktion und dauert Sekunden. Zwei
    // Heartbeats koennen deshalb beide "kein Release" gesehen haben; nur einer
    // gewinnt den Insert (UNIQUE(scope_type, scope_id)). Der Verlierer wirft
    // nicht, er liest den Gewinner.
    if (/UNIQUE constraint failed/i.test(String(error?.message || ''))) return false
    throw error
  }
}

export function claimRelease(payload) {
  return withGlobal(() => claimReleaseInStore(payload))
}

function claimReleaseInStore(payload) {
  const inserted = insertRelease(payload)
  const release = inserted ? getRelease(payload.id) : releaseForScope(payload.scope_type, payload.scope_id)
  return { inserted, release }
}

export function refreshRelease(existing, payload) {
  return withGlobal(() => refreshReleaseInStore(existing, payload))
}

function refreshReleaseInStore(existing, payload) {
  setRelease(existing.id, {
    state: payload.state,
    mode: payload.mode,
    tone: payload.tone,
    evidence: payload.evidence,
    diff: payload.diff,
    diff_stat: payload.diff_stat,
    job_count: payload.job_count,
    file_count: payload.file_count,
    branch: payload.branch,
    remote: payload.remote,
    base: payload.base,
    head_sha: payload.head_sha,
    snapshot_hash: payload.snapshot_hash,
    diff_truncated: payload.diff_truncated,
    error: payload.error,
    operations: JSON.stringify([]),
    background: payload.background,
    commit_sha: null,
    commit_message: null,
    pr_url: null,
    completed_at: null,
  })
  return getRelease(existing.id)
}

export function setRelease(id, fields) {
  return withGlobal(() => setReleaseInStore(id, fields))
}

function setReleaseInStore(id, fields) {
  const keys = Object.keys(fields)
  if (!keys.length) return
  run(`UPDATE releases SET ${keys.map((key) => `${key} = ?`).join(', ')}, updated_at = ? WHERE id = ?`, ...keys.map((key) => fields[key]), nowIso(), id)
}

export function getRelease(id) {
  return withGlobal(() => getReleaseInStore(id))
}

function getReleaseInStore(id) {
  return releaseFromRow(get('SELECT * FROM releases WHERE id = ?', id))
}

export function releaseForScope(scopeType, scopeId) {
  return withGlobal(() => releaseForScopeInStore(scopeType, scopeId))
}

function releaseForScopeInStore(scopeType, scopeId) {
  return releaseFromRow(get('SELECT * FROM releases WHERE scope_type = ? AND scope_id = ?', scopeType, scopeId))
}

export function listReleases(limit = 20, state = '') {
  return withGlobal(() => listReleasesInStore(limit, state))
}

function listReleasesInStore(limit = 20, state = '') {
  const n = Math.max(1, Math.min(100, Number(limit) || 20))
  const rows = state
    ? all('SELECT * FROM releases WHERE state = ? ORDER BY created_at DESC LIMIT ?', state, n)
    : all('SELECT * FROM releases ORDER BY created_at DESC LIMIT ?', n)
  // Listenansicht ohne 120k-Diff pro Eintrag; Details kommen ueber GET /:id.
  return rows.map((row) => ({ ...releaseFromRow(row), diff: '' }))
}

export function releaseSummary() {
  return withGlobal(() => releaseSummaryInStore())
}

function releaseSummaryInStore() {
  const row = get(
    `SELECT id, scope_type, scope_id, session_id, mission_id, state, mode, tone, evidence, diff_stat,
       job_count, file_count, branch, remote, base, head_sha, snapshot_hash, diff_truncated, commit_message, commit_sha, pr_url,
       operations, background, error, created_at, updated_at, completed_at
     FROM releases WHERE state IN ('ready', 'awaiting_pr', 'running', 'blocked', 'failed')
     ORDER BY created_at DESC LIMIT 1`,
  )
  if (!row) return null
  // Status wird jede Sekunde gepollt; der Diff wird erst beim Oeffnen geladen.
  return { ...releaseFromRow(row), diff: '' }
}

export function armSessionRelease(sessionId) {
  // Releases sind globaler Bestand: die Freigabe gehoert nicht in den
  // Workspace-Store der Session, auch wenn der Aufrufer dort laeuft.
  return withGlobal(() => armSessionReleaseInStore(sessionId))
}

function armSessionReleaseInStore(sessionId) {
  if (!sessionId) return
  run('UPDATE sessions SET release_armed = 1, updated_at = ? WHERE id = ?', nowIso(), sessionId)
}
