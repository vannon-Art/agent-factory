// selection.mjs — aus guild.mjs gezogen (Basis 4776aa5).
// Bloecke sind zeilengleich verschoben; nur Importe und Exportliste sind neu.

import { get, run } from '../db.mjs'
import { nowIso } from '../store.mjs'
import { hashInt } from './base.mjs'
import { activeGuildRows, ensureGuildTables } from './lines.mjs'
import { measureIdentities, metricsForIdentities, rankGuild } from './ranking.mjs'

function selectableIdentity(entry, reason) {
  return {
    id: entry.id,
    key: entry.key,
    name: entry.name,
    provider: entry.provider,
    model: entry.model,
    role: entry.role,
    seat: Number(entry.seat) || 1,
    score: entry.score,
    reason: `${reason} · ${entry.reason}`,
  }
}

/**
 * Auto- oder Handwahl fuer einen Job. Ein Pin schlaegt alles; sonst wird die
 * beste Rollen-Persona aus den naechsten vier Kandidaten deterministisch
 * rotiert. Die Rotation ist die Exploration: ohne sie bekaeme Sitz 1 jeder
 * Rolle jede Messung und der Rest des Pools bliebe ungeschult.
 */
export function selectGuildIdentityForRole(role, { taskDomain = '', jobId = '' } = {}) {
  ensureGuildTables()
  const wanted = String(role || '').trim()
  if (!wanted) return null
  const pin = get('SELECT identity_id FROM guild_pins WHERE role = ?', wanted)
  const rows = activeGuildRows()
  const metrics = metricsForIdentities(rows)
  const identities = measureIdentities(rows, metrics)
  if (pin?.identity_id) {
    const pinned = identities.find((entry) => entry.id === pin.identity_id)
    if (pinned) return selectableIdentity(pinned, 'manuell gepinnt')
  }
  const ranked = rankGuild(identities, { role: wanted, taskDomain })
  const matching = ranked.filter((entry) => entry.role === wanted)
  const pool = matching.length ? matching : ranked
  if (!pool.length) return null
  const best = Number(pool[0].score) || 0
  const near = pool.filter((entry) => Number(entry.score) >= best - 0.12).slice(0, 4)
  const picked = near[hashInt(`${jobId}:${wanted}:${taskDomain}`) % near.length]
  return selectableIdentity(picked, matching.length ? 'beste Rolle' : 'bester Ersatz')
}

export function bindJobIdentity(jobId, identityId) {
  const id = String(identityId || '').trim()
  if (!jobId || !id) return null
  run('UPDATE jobs SET guild_identity_id = ? WHERE id = ?', id, String(jobId))
  return id
}

/**
 * Handwahl: `identityId` setzt den Pin, `null` gibt die Rolle an die Automatik
 * zurueck. Eine fremde Rolle wird abgelehnt statt still umgebogen.
 */
export function setGuildSelection({ role, identityId = null } = {}) {
  ensureGuildTables()
  const cleanRole = String(role || '').trim()
  if (!cleanRole) throw Object.assign(new Error('role fehlt'), { code: 'bad_request', feld: 'role' })
  const id = String(identityId || '').trim()
  if (!id) {
    run('DELETE FROM guild_pins WHERE role = ?', cleanRole)
    return { role: cleanRole, identityId: null, mode: 'auto' }
  }
  const row = get('SELECT * FROM guild_identities WHERE id = ? AND active = 1', id)
  if (!row) throw Object.assign(new Error(`Gilden-Identitaet unbekannt: ${id}`), { code: 'not_found', feld: 'identityId' })
  if (row.role !== cleanRole) {
    throw Object.assign(
      new Error(`Identitaet ${row.name} ist ${row.role}, nicht ${cleanRole}`),
      { code: 'bad_request', feld: 'identityId' },
    )
  }
  run(
    `INSERT INTO guild_pins(role, identity_id, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(role) DO UPDATE SET identity_id = excluded.identity_id, updated_at = excluded.updated_at`,
    cleanRole, id, nowIso(),
  )
  return {
    role: cleanRole,
    identityId: id,
    mode: 'manual',
    identity: { id: row.id, name: row.name, role: row.role, seat: Number(row.seat) || 1 },
  }
}
