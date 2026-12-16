// Wer darf den Manager wecken und welche Aktivitaet zaehlt: die Regel liegt
// hier, nicht im Heartbeat. Ohne sie weckt sich der Schwarm selbst.
import { readdirSync } from 'node:fs'
import { all, get } from '../../db.mjs'
import { HIERARCHY, MANAGER_ROLES } from '../../domain/hierarchy.mjs'
import { managerHooks } from './hooks.mjs'

export function boardWakeText(event, payload = {}) {
  return [
    `Board-Aktivitaet (${event.type}) im Thread ${payload.threadId || 'unbekannt'}.`,
    'Lies den Thread und den offenen Punkt. Aendert er den Auftrag, passe Scope und Delegation an und delegiere neu; sonst melde blocked mit Grund.',
    'Kein blosser Statusbericht, keine erfundene Erledigung.',
  ].join('\n')
}

// Der Heartbeat ist der Keepalive des Managers, kein zweiter LLM-Loop. Er
// haelt den persistenten Orchestrator aktiv, setzt wartende Manager auf idle
// und weckt sie, sobald seit dem letzten Beat eine relevante Aktivitaet
// stattgefunden hat. Der schnelle Pfad ruft wakeParent direkt nach dem letzten
// Kind-Ende; dieser Beat ist das Sicherheitsnetz und die Zustandsanzeige.
// Die Rollenmenge ist offen: role_extra legt neue Rollen zur Laufzeit an.
// Deshalb kommt sie aus dem Rollenverzeichnis plus Hierarchie plus dem
// dynamischen Register, nicht aus einer zweiten gepflegten Liste.
const AGENT_AUTHORS = new Set([
  ...MANAGER_ROLES,
  ...Object.keys(HIERARCHY),
  ...Object.values(HIERARCHY).flat(),
  ...(() => {
    try {
      return readdirSync(new URL('../../roles/', import.meta.url)).map((file) => file.replace(/\.txt$/, ''))
    } catch { return [] }
  })(),
])

export function isAgentAuthor(author) {
  if (!author) return false
  if (AGENT_AUTHORS.has(author)) return true
  return Object.prototype.hasOwnProperty.call(managerHooks().dynamicRoles() || {}, author)
}
export const WAKE_TYPES = new Set(['board.post', 'board.comment', 'board.answered', 'board.delivered'])

// Wer darf einen wartenden Manager wecken? Ein Mensch in irgendeinem Thread —
// auch im Thread eines Kindes, denn genau dort antwortet er. Ein Agent nur,
// wenn er den Manager adressiert: jeder Job kommentiert beim eigenen Ende in
// seinen eigenen Thread, und ohne diese Trennung weckt sich der Schwarm selbst.
export function wakesManager(row) {
  let data = {}
  try { data = JSON.parse(row.data || '{}') } catch { return false }
  if (row.type === 'board.delivered') return data.role === 'orchestrator'
  if (row.type === 'board.comment') {
    const author = String(data.author || '')
    if (author && !isAgentAuthor(author)) return true
  }
  if (data.threadId) {
    const thread = get('SELECT role, mentions FROM threads WHERE id = ?', data.threadId)
    if (thread) {
      if (String(thread.role || '') === 'orchestrator') return true
      try {
        if (JSON.parse(thread.mentions || '[]').includes('orchestrator')) return true
      // Bestand: eine kaputte mentions-Liste faellt auf "keine"; der Thread bleibt lesbar.
      } catch {}
    }
  }
  const mentions = Array.isArray(data.mentions) ? data.mentions : String(data.mentions || '').split(',')
  return mentions.map((entry) => String(entry).trim()).includes('orchestrator')
}

const MANAGER_ACTIVITY_TYPES = [
  'job.queued', 'job.end', 'job.waiting', 'manager.wake',
  'mission.stage', 'mission.complete', 'mission.blocked',
  'board.post', 'board.comment', 'board.delivered', 'board.answered',
]

export function recentManagerActivity() {
  const cursor = Number(get(`SELECT value FROM meta WHERE key = 'manager_activity_cursor'`)?.value) || 0
  const rows = all(
    `SELECT seq, at, type, data FROM events WHERE seq > ? AND type IN (${MANAGER_ACTIVITY_TYPES.map(() => '?').join(',')}) ORDER BY seq ASC LIMIT 80`,
    cursor,
    ...MANAGER_ACTIVITY_TYPES,
  )
  return { cursor, rows, newest: rows.at(-1)?.seq || cursor }
}
