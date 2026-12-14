// lines.mjs — aus guild.mjs gezogen (Basis 4776aa5).
// Bloecke sind zeilengleich verschoben; nur Importe und Exportliste sind neu.

import path from 'node:path'
import { mkdirSync, writeFileSync } from 'node:fs'
import { all, get, run, tx } from '../db.mjs'
import { emitEvent } from '../events/emit.mjs'
import { composeStage } from '../identities.mjs'
import { spokenSentence } from '../../shared/ereignis-sprache.mjs'
import { newId, nowIso } from '../store.mjs'
import { GUILD_CAP, GUILD_CSV, GUILD_CSV_HEADER, GUILD_LINE_KINDS, cleanText, digest, normalized, similarity } from './base.mjs'
import { composeIdleFor, profileFor } from './cast.mjs'

function csvCell(value) {
  const text = String(value ?? '')
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

export function ensureGuildTables() {
  // Eine Schema-Wahrheit: db/schema.mjs. Diese Funktion prueft nur, dass
  // applySchema gelaufen ist, statt die DDL ein zweites Mal zu pflegen.
  const row = get("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'guild_identities'")
  if (!row) throw new Error('guild_identities fehlt: applySchema wurde nicht ausgefuehrt')
}

function latestGuildLine(identityId, kind) {
  return get(
    'SELECT text FROM guild_lines WHERE identity_id = ? AND kind = ? ORDER BY created_at DESC, rowid DESC LIMIT 1',
    identityId, kind,
  )?.text || ''
}

function guildLineCounts(identityId) {
  const out = { total: 0, status: 0, idle: 0, stage: 0 }
  for (const row of all('SELECT kind, COUNT(*) AS n FROM guild_lines WHERE identity_id = ? GROUP BY kind', identityId)) {
    const n = Number(row.n) || 0
    out.total += n
    if (out[row.kind] !== undefined) out[row.kind] = n
  }
  return out
}

export function guildCsvPath() {
  return GUILD_CSV
}

export function syncGuildCsv() {
  ensureGuildTables()
  const rows = all('SELECT * FROM guild_identities ORDER BY active DESC, provider ASC, model ASC')
  const body = rows.map((row) => {
    const statusLine = latestGuildLine(row.id, 'status')
    const idleLine = latestGuildLine(row.id, 'idle') || row.idle_line
    const stageLine = latestGuildLine(row.id, 'stage') || row.stage_text
    return [
      row.id, row.identity_key, row.provider, row.model, row.name, row.icon,
      row.role, row.tone, row.skills, statusLine, idleLine, stageLine, row.active, row.updated_at,
    ].map(csvCell).join(',')
  }).join('\n')
  try {
    mkdirSync(path.dirname(GUILD_CSV), { recursive: true })
    writeFileSync(GUILD_CSV, `${GUILD_CSV_HEADER}\n${body}${body ? '\n' : ''}`, 'utf8')
  } catch {
    // Der Export ist eine Sicht. Ein schreibgeschuetzter Datenordner darf den
    // Turn nicht kippen; die SQLite-Zeile bleibt die Wahrheit.
  }
  return GUILD_CSV
}

function insertGuildLine({ identityId, kind, text, source = 'runtime', jobId = null }) {
  const cleanKind = String(kind || '')
  const clean = cleanText(text)
  if (!identityId || !GUILD_LINE_KINDS.includes(cleanKind) || !clean) return null
  const total = get('SELECT COUNT(*) AS n FROM guild_lines WHERE identity_id = ?', identityId)?.n || 0
  if (total >= GUILD_CAP) compressGuildPool(identityId)
  const after = get('SELECT COUNT(*) AS n FROM guild_lines WHERE identity_id = ?', identityId)?.n || 0
  if (after >= GUILD_CAP) {
    const oldest = get(
      'SELECT id FROM guild_lines WHERE identity_id = ? AND kind = ? ORDER BY created_at ASC, rowid ASC LIMIT 1',
      identityId, cleanKind,
    )
    if (oldest?.id) run('DELETE FROM guild_lines WHERE id = ?', oldest.id)
  }
  const key = digest(`${identityId}\u0000${cleanKind}\u0000${normalized(clean)}`)
  run(
    `INSERT OR IGNORE INTO guild_lines(id, identity_id, kind, text, source, job_id, dedupe_key, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    newId('gln'), identityId, cleanKind, clean, cleanText(source), jobId, key, nowIso(),
  )
  return get('SELECT * FROM guild_lines WHERE dedupe_key = ?', key) || null
}

function seedGuildLines(row) {
  const idle = row.idle_line || composeIdleFor(row.name, row.tone)
  // Altzeilen aus der Zeit vor der Sprachstelle werden verdichtet; die
  // Buehne zeigt nie den Rohtext, auch nicht aus dem Bestand.
  const stage = spokenSentence(row.stage_text, '') || composeStage({
    name: row.name,
    tone: row.tone,
    summary: `${profileFor(row.role).label} ist bereit.`,
  })
  const status = `${row.name} ist als ${profileFor(row.role).label} bereit.`
  insertGuildLine({ identityId: row.id, kind: 'status', text: status, source: 'seed' })
  insertGuildLine({ identityId: row.id, kind: 'idle', text: idle, source: 'seed' })
  insertGuildLine({ identityId: row.id, kind: 'stage', text: stage, source: 'seed' })
  run(
    'UPDATE guild_identities SET idle_line = ?, stage_text = ?, updated_at = ? WHERE id = ?',
    idle, stage, nowIso(), row.id,
  )
}

/**
 * Die eine Lese-Schnittstelle fuer UI und API. Sie synchronisiert den Pool,
 * ergaenzt Job-/Router-Fakten und waehlt genau sechs aktive Mitglieder.
 */
function activeGuildRows() {
  return all('SELECT * FROM guild_identities WHERE active = 1 ORDER BY provider ASC, model ASC, seat ASC')
}

export function guildIdentityFor(idOrKey) {
  ensureGuildTables()
  const wanted = String(idOrKey || '').trim()
  if (!wanted) return null
  return get('SELECT * FROM guild_identities WHERE id = ? OR identity_key = ?', wanted, wanted) || null
}

export function guildLinesFor(idOrKey) {
  ensureGuildTables()
  const identity = guildIdentityFor(idOrKey)
  if (!identity) return { identity: null, lines: [] }
  let skills = []
  try {
    const parsed = JSON.parse(identity.skills || '[]')
    if (Array.isArray(parsed)) skills = parsed
  // Bestand: eine kaputte skills-Spalte faellt auf die leere Liste.
  } catch {}
  return {
    identity: { ...identity, skills },
    lines: all(
      'SELECT id, identity_id, kind, text, source, job_id, created_at FROM guild_lines WHERE identity_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?',
      identity.id, GUILD_CAP,
    ),
  }
}

/**
 * Deterministische Kompression: gleiche Art plus hohe Wortueberlappung fliegt
 * raus. Der optionale Outjob darf danach formulieren, aber der Deckel haengt
 * nie an einem Netzaufruf.
 */
export function compressGuildPool(identityId = null) {
  ensureGuildTables()
  const resolved = identityId ? guildIdentityFor(identityId) : null
  if (identityId && !resolved) {
    throw Object.assign(new Error(`Gilden-Identitaet unbekannt: ${identityId}`), { code: 'not_found' })
  }
  const identities = resolved
    ? [resolved.id]
    : all('SELECT id FROM guild_identities ORDER BY provider ASC, model ASC').map((row) => row.id)
  const report = []
  for (const current of identities) {
    const rows = all('SELECT * FROM guild_lines WHERE identity_id = ? ORDER BY created_at ASC, rowid ASC', current)
    const kept = []
    const removed = []
    for (const row of rows) {
      const duplicate = kept.some((entry) => entry.kind === row.kind && similarity(entry.text, row.text) >= 0.82)
      if (duplicate || kept.length >= GUILD_CAP) removed.push(row)
      else kept.push(row)
    }
    if (removed.length) {
      tx(() => {
        for (const row of removed) run('DELETE FROM guild_lines WHERE id = ?', row.id)
      })
    }
    report.push({ id: current, before: rows.length, after: kept.length, removed: removed.length })
  }
  const totalRemoved = report.reduce((sum, entry) => sum + entry.removed, 0)
  if (totalRemoved) {
    emitEvent('guild.pool.compressed', { identities: report }, {
      dedupeKey: `evt:guild.pool.compressed:${digest(JSON.stringify(report))}`,
      correlationId: 'guild:pool',
    })
  }
  return { cap: GUILD_CAP, totalRemoved, identities: report }
}

export { latestGuildLine, guildLineCounts, insertGuildLine, seedGuildLines, activeGuildRows }
