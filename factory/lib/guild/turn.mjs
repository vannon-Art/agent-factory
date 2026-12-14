// turn.mjs — aus guild.mjs gezogen (Basis 4776aa5).
// Bloecke sind zeilengleich verschoben; nur Importe und Exportliste sind neu.

import { get, run, withGlobal } from '../db.mjs'
import { emitEvent } from '../events/emit.mjs'
import { composeStatus, stageLineFrom } from '../identities.mjs'
import { nowIso } from '../store.mjs'
import { digest } from './base.mjs'
import { composeIdleFor, identityKey } from './cast.mjs'
import { ensureGuildTables, insertGuildLine, latestGuildLine, syncGuildCsv } from './lines.mjs'
import { syncGuild } from './pool.mjs'

function guildRowForTurn({ provider, model, role, identityId }) {
  const explicit = String(identityId || '').trim()
  if (explicit) {
    const pinned = get('SELECT * FROM guild_identities WHERE id = ? AND active = 1', explicit)
    if (pinned) return pinned
  }
  const key = identityKey(provider, model)
  if (!key) return null
  return get('SELECT * FROM guild_identities WHERE identity_key = ? AND active = 1 AND role = ?', key, String(role || '')) ||
    get('SELECT * FROM guild_identities WHERE identity_key = ? AND active = 1 ORDER BY seat ASC LIMIT 1', key)
}

export function recordGuildTurn(input = {}) {
  // Die Gilde ist globaler Bestand: ein Turn aus einem Workspace-Job schreibt
  // seine Zeilen nie in den Workspace-Store.
  return withGlobal(() => recordGuildTurnInStore(input))
}

function recordGuildTurnInStore({ provider, model, role, identityId = null, result, followUp = '', stageText = '', jobId = null } = {}) {
  ensureGuildTables()
  const key = identityKey(provider, model)
  if (!key) return null
  let row = guildRowForTurn({ provider, model, role, identityId })
  if (!row) {
    // Headless-Turn vor dem ersten UI-Poll: Identitaet jetzt anlegen, statt
    // den Turn still zu verwerfen.
    syncGuild()
    row = guildRowForTurn({ provider, model, role, identityId })
  }
  if (!row) return null
  const status = composeStatus({ name: row.name, tone: row.tone, result, followUp })
  const idle = latestGuildLine(row.id, 'idle') || row.idle_line || composeIdleFor(row.name, row.tone)
  const stage = stageLineFrom({
    name: row.name,
    tone: row.tone,
    summary: result || `${role || row.role} hat den Turn abgeschlossen.`,
    stageText,
  })
  insertGuildLine({ identityId: row.id, kind: 'status', text: status, source: 'turn', jobId })
  insertGuildLine({ identityId: row.id, kind: 'idle', text: idle, source: 'seed', jobId })
  insertGuildLine({ identityId: row.id, kind: 'stage', text: stage, source: 'turn', jobId })
  run(
    'UPDATE guild_identities SET idle_line = ?, stage_text = ?, updated_at = ? WHERE id = ?',
    idle, stage, nowIso(), row.id,
  )
  syncGuildCsv()
  const turnKey = row.identity_key || key
  emitEvent('guild.turn', {
    id: row.id,
    key: turnKey,
    provider: row.provider,
    model: row.model,
    role: row.role,
    name: row.name,
    status,
    stage,
    jobId,
  }, {
    dedupeKey: `evt:guild.turn:${digest(`${turnKey}:${jobId || status}`)}`,
    correlationId: `guild:${row.id}`,
  })
  return { id: row.id, key: turnKey, status, idle, stage }
}
