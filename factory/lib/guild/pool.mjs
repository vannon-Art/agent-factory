// pool.mjs — aus guild.mjs gezogen (Basis 4776aa5).
// Bloecke sind zeilengleich verschoben; nur Importe und Exportliste sind neu.

import { GUILD_ICON_NAMES } from '../../shared/guild-icons.mjs'
import { all, get, run, tx } from '../db.mjs'
import { composeStage } from '../identities.mjs'
import { providers } from '../providers.mjs'
import { nowIso } from '../store.mjs'
import { GUILD_CAP, GUILD_TARGET } from './base.mjs'
import { SEAT_ROLES, composeIdleFor, iconForHash, identityIdFor, identityKey, nextName, profileFor, roleForHash, skillDefsFor, toneForHash, toneKey } from './cast.mjs'
import { ensureGuildTables, insertGuildLine, seedGuildLines } from './lines.mjs'

/**
 * Sitzplan: jedes Pool-Modell bekommt Sitz 1 (der alte, stabile Key), danach
 * werden reihum weitere Sitze bis GUILD_TARGET angelegt. Der Plan ist rein
 * aus Pool und Bestand abgeleitet; vorhandene Sitze behalten Key, Name und
 * Rolle, auch wenn das Modell kurz aus dem Pool fiel.
 */
function seatPlan(existingRows = []) {
  const poolModels = []
  for (const provider of providers().filter((entry) => !entry.retired)) {
    for (const model of provider.models || []) {
      if (model.pool === true) poolModels.push({ provider, model })
    }
  }
  if (!poolModels.length) return []
  const maxSeat = new Map()
  for (const row of existingRows) {
    const base = `${row.provider}\u0000${row.model}`
    maxSeat.set(base, Math.max(Number(row.seat) || 1, maxSeat.get(base) || 1))
  }
  const seats = []
  // Bestehende Sitze zuerst uebernehmen: ein zweiter Sync darf keine neuen
  // Sitznummern erfinden, sonst waechst die Gilde bei jedem Poll.
  for (const { provider, model } of poolModels) {
    const base = `${provider.id}\u0000${model.id}`
    const highest = Math.max(1, maxSeat.get(base) || 1)
    for (let seat = 1; seat <= highest; seat += 1) {
      seats.push({
        provider, model, seat,
        seatRole: SEAT_ROLES[Math.max(0, seat - 2) % SEAT_ROLES.length],
      })
    }
  }
  let additions = 0
  while (seats.length < GUILD_TARGET && additions < GUILD_CAP) {
    const modelIndex = additions % poolModels.length
    const { provider, model } = poolModels[modelIndex]
    const base = `${provider.id}\u0000${model.id}`
    const seat = (maxSeat.get(base) || 1) + 1
    maxSeat.set(base, seat)
    seats.push({
      provider, model, seat,
      seatRole: SEAT_ROLES[Math.max(0, seat - 2) % SEAT_ROLES.length],
    })
    additions += 1
  }
  return seats
}

function dominantRoles() {
  const out = new Map()
  const rows = all(
    `SELECT provider, model, role, COUNT(*) AS n
     FROM jobs
     WHERE provider IS NOT NULL AND model IS NOT NULL AND role IS NOT NULL
       AND COALESCE(job_kind, 'work') != 'skill_outjob'
     GROUP BY provider, model, role
     ORDER BY n DESC, role ASC`,
  )
  for (const row of rows) {
    const key = identityKey(row.provider, row.model)
    if (key && !out.has(key)) out.set(key, row.role)
  }
  return out
}

/**
 * Liest den aktuellen Model-Pool und legt fuer jedes ausgewaehlte Modell eine
 * Identitaet an. Entfernte Modelle werden deaktiviert, nicht geloescht: Name,
 * Linien und Historie bleiben fuer ein spaeteres Re-Add erhalten.
 */
export function syncGuild() {
  ensureGuildTables()
  const existingRows = all('SELECT * FROM guild_identities ORDER BY created_at ASC, rowid ASC')
  const existing = new Map(existingRows.map((row) => [row.identity_key, row]))
  const taken = new Set(existingRows.map((row) => row.name))
  const dominant = dominantRoles()
  const seats = seatPlan(existingRows)
  const seen = new Set()
  let created = 0
  let updated = 0
  let archived = 0

  // Eine Transaktion fuer den ganzen Sync. Eine frische Gilde legt bis zu
  // GUILD_TARGET Identitaeten mit je drei Seed-Zeilen an. Jede Zeile einzeln
  // committet heisst mit `synchronous = FULL`: ein fsync pro Zeile, alles auf
  // dem Event-Loop des Daemons. Gemessen auf diesem Host: ~6 s Blockade, in
  // der kein HTTP-Client bedient wird — Node schliesst dabei sogar die
  // keep-alive-Verbindung eines wartenden Lesers. Ein Commit statt neunzig.
  tx(() => {
  for (const { provider, model, seat, seatRole } of seats) {
      const baseKey = identityKey(provider.id, model.id)
      const key = identityKey(provider.id, model.id, seat)
      if (!key) continue
      seen.add(key)
      const current = existing.get(key)
      const role = seat === 1
        ? (dominant.get(baseKey) || current?.role || roleForHash(baseKey))
        : (current?.role || seatRole || roleForHash(key))
      const name = current?.name || nextName(key, taken)
      taken.add(name)
      const icon = current && GUILD_ICON_NAMES.includes(current.icon) ? current.icon : iconForHash(key)
      const tone = toneKey(current?.tone || toneForHash(key))
      const skills = JSON.stringify(skillDefsFor(role, provider.id, model))
      const at = nowIso()

      if (!current) {
        const row = {
          id: identityIdFor(provider.id, model.id, seat),
          identity_key: key,
          provider: provider.id,
          model: model.id,
          name,
          icon,
          role,
          tone,
          seat,
          idle_line: '',
          stage_text: '',
          skills,
          active: 1,
          created_at: at,
          updated_at: at,
        }
        run(
          `INSERT INTO guild_identities(id, identity_key, provider, model, name, icon, role, tone, seat, idle_line, stage_text, skills, active, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', '', ?, 1, ?, ?)`,
          row.id, row.identity_key, row.provider, row.model, row.name, row.icon,
          row.role, row.tone, row.seat, row.skills, row.created_at, row.updated_at,
        )
        seedGuildLines(row)
        created += 1
        continue
      }

      const roleChanged = current.role !== role || current.tone !== tone
      let nextIdle = current.idle_line || composeIdleFor(name, tone)
      let nextStage = current.stage_text || composeStage({
        name,
        tone,
        summary: `${profileFor(role).label} ist bereit.`,
      })
      if (roleChanged) {
        // Seed-Zeilen duerfen nicht die alte Rolle weitererzaehlen. Autoren-
        // Zeilen (turn/outjob) bleiben unangetastet.
        run("DELETE FROM guild_lines WHERE identity_id = ? AND source = 'seed' AND kind IN ('idle','stage')", current.id)
        nextIdle = composeIdleFor(name, tone)
        nextStage = composeStage({
          name,
          tone,
          summary: `${profileFor(role).label} ist bereit.`,
        })
        insertGuildLine({ identityId: current.id, kind: 'idle', text: nextIdle, source: 'seed' })
        const authoredStage = get(
          "SELECT id FROM guild_lines WHERE identity_id = ? AND kind = 'stage' AND source IN ('turn','outjob') LIMIT 1",
          current.id,
        )
        if (!authoredStage) insertGuildLine({ identityId: current.id, kind: 'stage', text: nextStage, source: 'seed' })
      }
      // Alte Seed-Texte duerfen nicht weiterleben, wenn Rolle, Ton oder
      // Vorlagen sich geaendert haben. Autoren-Zeilen (turn/outjob) bleiben
      // die sichtbare Wahrheit; Seeds daneben sind nur tote Historie.
      const expectedIdle = composeIdleFor(name, tone)
      const expectedStage = composeStage({
        name,
        tone,
        summary: `${profileFor(role).label} ist bereit.`,
      })
      const latestSeedIdle = get(
        "SELECT text FROM guild_lines WHERE identity_id = ? AND kind = 'idle' AND source = 'seed' ORDER BY created_at DESC, rowid DESC LIMIT 1",
        current.id,
      )
      if (!latestSeedIdle || latestSeedIdle.text !== expectedIdle) {
        run("DELETE FROM guild_lines WHERE identity_id = ? AND kind = 'idle' AND source = 'seed'", current.id)
        insertGuildLine({ identityId: current.id, kind: 'idle', text: expectedIdle, source: 'seed' })
        nextIdle = expectedIdle
      }
      const authoredStage = get(
        "SELECT id FROM guild_lines WHERE identity_id = ? AND kind = 'stage' AND source IN ('turn','outjob') LIMIT 1",
        current.id,
      )
      if (authoredStage) {
        run("DELETE FROM guild_lines WHERE identity_id = ? AND kind = 'stage' AND source = 'seed'", current.id)
      } else {
        const latestSeedStage = get(
          "SELECT text FROM guild_lines WHERE identity_id = ? AND kind = 'stage' AND source = 'seed' ORDER BY created_at DESC, rowid DESC LIMIT 1",
          current.id,
        )
        if (!latestSeedStage || latestSeedStage.text !== expectedStage) {
          run("DELETE FROM guild_lines WHERE identity_id = ? AND kind = 'stage' AND source = 'seed'", current.id)
          insertGuildLine({ identityId: current.id, kind: 'stage', text: expectedStage, source: 'seed' })
          nextStage = expectedStage
        }
      }
      const changed = current.active !== 1 ||
        current.icon !== icon ||
        current.role !== role ||
        current.tone !== tone ||
        current.skills !== skills ||
        current.name !== name ||
        current.idle_line !== nextIdle ||
        current.stage_text !== nextStage
      if (changed) {
        run(
          `UPDATE guild_identities
           SET name = ?, icon = ?, role = ?, tone = ?, idle_line = ?, stage_text = ?, skills = ?, active = 1, updated_at = ?
           WHERE id = ?`,
          name, icon, role, tone, nextIdle, nextStage, skills, at, current.id,
        )
        updated += 1
      }
      if (!get('SELECT id FROM guild_lines WHERE identity_id = ? LIMIT 1', current.id)) {
        seedGuildLines({ ...current, role, tone, name, idle_line: nextIdle, stage_text: nextStage })
        updated += 1
      } else {
        const authoredStatus = get(
          "SELECT id FROM guild_lines WHERE identity_id = ? AND kind = 'status' AND source IN ('turn','outjob') LIMIT 1",
          current.id,
        )
        if (authoredStatus) {
          run("DELETE FROM guild_lines WHERE identity_id = ? AND kind = 'status' AND source = 'seed'", current.id)
        } else {
          const expectedStatus = `${name} ist als ${profileFor(role).label} bereit.`
          const latestSeedStatus = get(
            "SELECT text FROM guild_lines WHERE identity_id = ? AND kind = 'status' AND source = 'seed' ORDER BY created_at DESC, rowid DESC LIMIT 1",
            current.id,
          )
          if (!latestSeedStatus || latestSeedStatus.text !== expectedStatus) {
            run("DELETE FROM guild_lines WHERE identity_id = ? AND kind = 'status' AND source = 'seed'", current.id)
            insertGuildLine({ identityId: current.id, kind: 'status', text: expectedStatus, source: 'seed' })
            updated += 1
          }
        }
      }
  }

  for (const row of existingRows) {
    if (row.active !== 1 || seen.has(row.identity_key)) continue
    run('UPDATE guild_identities SET active = 0, updated_at = ? WHERE id = ?', nowIso(), row.id)
    archived += 1
  }
  })
  return { created, updated, archived, active: seen.size, total: existingRows.length + created }
}
