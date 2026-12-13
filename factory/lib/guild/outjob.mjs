// outjob.mjs — aus guild.mjs gezogen (Basis 4776aa5).
// Bloecke sind zeilengleich verschoben; nur Importe und Exportliste sind neu.

import { all, run, tx } from '../db.mjs'
import { emitEvent } from '../events/emit.mjs'
import { parseIdentityOutjobResponse } from '../identities.mjs'
import { config, newId, nowIso } from '../store.mjs'
import { GUILD_CAP, GUILD_LINE_KINDS, digest, normalized } from './base.mjs'
import { ensureGuildTables, guildIdentityFor, syncGuildCsv } from './lines.mjs'

export function guildOutjobMessages(idOrKey) {
  ensureGuildTables()
  const identity = guildIdentityFor(idOrKey)
  if (!identity) throw Object.assign(new Error(`Gilden-Identitaet unbekannt: ${idOrKey}`), { code: 'not_found' })
  const lines = all(
    'SELECT kind, text FROM guild_lines WHERE identity_id = ? ORDER BY created_at ASC, rowid ASC LIMIT ?',
    identity.id, GUILD_CAP,
  )
  const system = [
    'Du bist der Stimmen-Kompressor der Gilde.',
    'Aufgabe: Verdichte den Textpool einer Modell-/Provider-Identitaet.',
    'Minimiere Redundanz, maximiere Variation, behalte Ton und Rolle der Identitaet.',
    'Behalte hoechstens 100 Zeilen, verteilt auf status, idle und stage.',
    'Keine neuen Fakten, keine Namen erfinden, keine Erklaerung.',
    'Antworte NUR mit JSON: {"lines":[{"kind":"status|idle|stage","text":"..."}]}',
  ].join(' ')
  return {
    messages: [
      { role: 'system', content: system },
      {
        role: 'user',
        content: JSON.stringify({
          id: identity.id,
          key: identity.identity_key,
          name: identity.name,
          role: identity.role,
          tone: identity.tone,
          provider: identity.provider,
          model: identity.model,
          cap: GUILD_CAP,
          lines,
        }),
      },
    ],
    count: lines.length,
    identity,
  }
}

export function applyGuildOutjob(idOrKey, raw = '') {
  ensureGuildTables()
  const identity = guildIdentityFor(idOrKey)
  if (!identity) throw new Error(`Gilden-Identitaet unbekannt: ${idOrKey}`)
  const lines = parseIdentityOutjobResponse(raw)
  const kinds = new Set(lines.map((line) => line.kind))
  tx(() => {
    // Nur die Arten ersetzen, die der Outjob wirklich liefert. Sonst loescht
    // ein gueltiger Outjob ohne status-Zeile den letzten Status.
    for (const kind of GUILD_LINE_KINDS) {
      if (kinds.has(kind)) run('DELETE FROM guild_lines WHERE identity_id = ? AND kind = ?', identity.id, kind)
    }
    for (const line of lines) {
      const key = digest(`${identity.id}\u0000${line.kind}\u0000${normalized(line.text)}`)
      run(
        `INSERT OR IGNORE INTO guild_lines(id, identity_id, kind, text, source, job_id, dedupe_key, created_at)
         VALUES (?, ?, ?, ?, 'outjob', NULL, ?, ?)`,
        newId('gln'), identity.id, line.kind, line.text, key, nowIso(),
      )
    }
    const latestStage = lines.filter((line) => line.kind === 'stage').at(-1)
    const latestIdle = lines.filter((line) => line.kind === 'idle').at(-1)
    run(
      'UPDATE guild_identities SET stage_text = COALESCE(?, stage_text), idle_line = COALESCE(?, idle_line), updated_at = ? WHERE id = ?',
      latestStage?.text || null, latestIdle?.text || null, nowIso(), identity.id,
    )
  })
  syncGuildCsv()
  emitEvent('guild.outjob.applied', { id: identity.id, key: identity.identity_key, lines: lines.length }, {
    dedupeKey: `evt:guild.outjob.applied:${identity.id}:${digest(lines.map((line) => line.text).join('|'))}`,
    correlationId: `guild:${identity.id}`,
  })
  return { id: identity.id, key: identity.identity_key, lines: lines.length, cap: GUILD_CAP }
}

// Ein Outjob, kein Dauerlaeufer. Ohne Route gibt es einen klaren Fehler statt
// eines stillen Fallbacks auf einen anderen Provider.
async function loadLlmDeps() {
  const [{ chat }, { chooseRoute }, { badRequest }] = await Promise.all([
    import('../llm.mjs'),
    import('../model-router.mjs'),
    import('../domain/errors.mjs'),
  ])
  return { chat, chooseRoute, badRequest }
}

export async function runGuildOutjob(idOrKey, deps = {}) {
  const { messages, count, identity } = guildOutjobMessages(idOrKey)
  if (count < 2) throw Object.assign(new Error('Pool ist zu klein fuer einen Outjob'), { code: 'bad_request' })
  const { chat, chooseRoute, badRequest } = (deps.chat && deps.chooseRoute)
    ? { chat: deps.chat, chooseRoute: deps.chooseRoute, badRequest: deps.badRequest || (await import('../domain/errors.mjs')).badRequest }
    : await loadLlmDeps()
  const selection = chooseRoute({
    role: 'orchestrator',
    task: `Gilden-Identitaet ${identity.name} komprimieren`,
    config,
  })
  const routes = selection?.routes || []
  if (!routes.length) throw badRequest('Kein Modell mit Key fuer den Gilden-Outjob')
  const response = await chat({
    config,
    messages,
    routes,
    role: 'orchestrator',
    maxSteps: 0,
    limitRpm: Number(config.rpmLimit || 40),
  })
  const applied = applyGuildOutjob(identity.id, String(response.content || ''))
  return { ...applied, model: response.model || null, provider: response.provider || null }
}

// Der einzige geplante Aufrufer (Audit: `runGuildOutjob` hatte keinen): der
// Heartbeat komprimiert Identitaeten, deren Zeilenpool an der Kappe klebt.
// Pro Sweep hoechstens `limit` Laeufe; ein Fehler je Identitaet ist ein
// Ereignis, kein Sweep-Abbruch.
export async function runOverdueGuildOutjobs({ limit = 2, deps = {} } = {}) {
  const ran = []
  const identities = all('SELECT id FROM guild_identities WHERE active = 1 ORDER BY updated_at ASC')
  for (const identity of identities) {
    if (ran.length >= limit) break
    const count = Number(all('SELECT COUNT(*) AS n FROM guild_lines WHERE identity_id = ?', identity.id)[0]?.n || 0)
    if (count <= Math.floor(GUILD_CAP * 0.9)) continue
    try {
      const applied = await runGuildOutjob(identity.id, deps)
      ran.push({ id: identity.id, lines: applied.lines })
    } catch (error) {
      // Fehler sichtbar machen, aber den Sweep nie kippen.
      try { await emitEvent('guild.outjob_error', { identityId: identity.id, fehler: error.message }) } catch {}
    }
  }
  return ran
}


