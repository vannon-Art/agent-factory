// Rechte als Zustand: der Preflight wird gespeichert, eine Freigabe wird zur
// Erlaubnis, eine Ablehnung zur Sperre, beides widerrufbar.
//
// Die Tabelle `mission_rights` traegt je Werkzeug und Pfadbereich genau eine
// Zeile. `missions.rights` ist der daraus abgeleitete Prompt-Block; beide
// werden zusammen aktualisiert, damit ein Lauf nie eine Erlaubnis im Prompt
// zeigt, die in der Ablage fehlt.
import { all, get, run, tx } from '../db.mjs'
import { newId, nowIso } from '../store.mjs'
import { trace } from '../trace.mjs'
import { matchIntent } from '../chat/intent.mjs'
import { parsePreflight } from './preflight.mjs'
import { decisiveRight } from './tool-rights.mjs'
import { getSession } from '../session-repo.mjs'
import { getWorkspace } from '../workspaces.mjs'

// Ist der Workspace der Session ausdruecklich beschreibbar? Der Preflight
// braucht die Antwort, bevor er ein Schreibziel ableitet: ein Greenfield-
// Auftrag nennt keine Datei. Lesefehler und unbekannte Workspaces zaehlen als
// nicht beschreibbar — fail-closed.
export function workspaceWritableFor(sessionId) {
  try {
    const session = sessionId ? getSession(sessionId) : null
    const workspace = session?.workspace ? getWorkspace(session.workspace) : null
    return workspace ? workspace.readOnly === false : false
  } catch { return false }
}

// Muster dieses Werkzeugs. Ablehnung vor Aufschub vor Zustimmung; "widerruf"
// ist eine eigene Absicht und keine Ablehnung einer offenen Frage.
export const RIGHTS_CHAT_PATTERNS = Object.freeze({
  deny: /\b(nein|nicht erlaubt|nicht freigeben|nie|sperr\w*|verboten|abgelehnt|verweigert)\b/,
  defer: /\b(spaeter|nachher|warte|moment|pause)\b/,
  revoke: /\b(widerruf\w*|zuruecknehmen|entzieh\w*)\b/,
  approve: /\b(ja|ok|erlaubt|freigabe|freigegeben|darfst|genehmigt)\b/,
  start: /\b(mach|los|weiter|bau|implementier\w*|editier\w*)\b/,
})

export function rightsIntentFromChat(text) {
  return matchIntent(text, RIGHTS_CHAT_PATTERNS)
}

function view(row) {
  if (!row) return null
  let paths = []
  try {
    const parsed = JSON.parse(String(row.paths || '[]'))
    paths = Array.isArray(parsed) ? parsed : []
  } catch { paths = [] }
  return {
    id: row.id,
    missionId: row.mission_id || null,
    sessionId: row.session_id,
    tool: row.tool,
    paths,
    status: row.status,
    source: row.source,
    reason: row.reason || '',
    decidedBy: row.decided_by || null,
    decidedAt: row.decided_at || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

export function listRights({ missionId = '', sessionId = '', status = '' } = {}) {
  const where = []
  const params = []
  if (missionId) { where.push('mission_id = ?'); params.push(String(missionId)) }
  if (sessionId) { where.push('session_id = ?'); params.push(String(sessionId)) }
  if (status) { where.push('status = ?'); params.push(String(status)) }
  return all(
    `SELECT * FROM mission_rights ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
     ORDER BY created_at ASC, rowid ASC LIMIT 200`,
    ...params,
  ).map(view)
}

export function getRight(id) {
  return view(get('SELECT * FROM mission_rights WHERE id = ?', String(id || '')))
}

/** Der gespeicherte Prompt-Block eines Laufs (fuer den Bericht und die UI). */
export function preflightOf(missionId) {
  const row = get('SELECT rights FROM missions WHERE id = ?', String(missionId || ''))
  return parsePreflight(row?.rights)
}

function insertRow({ missionId, sessionId, entry, status, source, reason }) {
  const at = nowIso()
  const id = newId('right')
  run(
    `INSERT INTO mission_rights(id, mission_id, session_id, tool, paths, status, source, reason, decided_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id, missionId || null, sessionId, entry.tool, JSON.stringify(entry.paths || []),
    status, source || 'preflight', String(reason || '').slice(0, 500),
    status === 'granted' ? at : null, at, at,
  )
  return getRight(id)
}

/**
 * Baut den Prompt-Block aus den gespeicherten Zeilen. `allowed` kommt aus dem
 * Preflight, `pending`/`denied` aus den Zeilen: eine Freigabe wird zur
 * Erlaubnis, eine Ablehnung zur Sperre — und beides bleibt sichtbar.
 */
function rebuildPrompt(missionId) {
  const mission = get('SELECT rights FROM missions WHERE id = ?', String(missionId || ''))
  if (!mission) return null
  const preflight = parsePreflight(mission.rights) || {
    version: 1, decided: true, source: 'runtime', at: nowIso(),
    allowed: [], denied: [], pending: [], questions: [],
  }
  const rows = all('SELECT * FROM mission_rights WHERE mission_id = ? ORDER BY created_at ASC', String(missionId))
  // Ein Werkzeug hat genau eine gueltige Entscheidung. Die Rangfolge steht in
  // `tool-rights.mjs` und wird auch vom Werkzeug-Guard gelesen: ein Widerruf
  // schlaegt eine alte Freigabe. Zwei Rangfolgen waeren zwei Wahrheiten — hier
  // galt vorher die freundlichste Zeile, und ein widerrufenes Recht stand im
  // Prompt wieder als erlaubt, sobald eine neue Preflight-Zeile dazukam.
  const byTool = new Map()
  for (const tool of new Set(rows.map((row) => row.tool))) {
    const row = decisiveRight(rows, tool)
    if (row) byTool.set(tool, row)
  }
  const decidedTools = new Set(byTool.keys())
  const allowed = (preflight.allowed || []).filter((entry) => !decidedTools.has(entry.tool))
  const denied = (preflight.denied || []).filter((entry) => !decidedTools.has(entry.tool))
  const pending = []
  const questions = []
  for (const row of byTool.values()) {
    const entry = { tool: row.tool, tools: entryTools(preflight, row.tool), paths: view(row).paths, source: row.source }
    if (row.status === 'granted') allowed.push({ ...entry, source: row.source === 'preflight' ? entry.source : 'freigabe' })
    else if (row.status === 'pending') {
      pending.push({ ...entry, reason: row.reason || 'Freigabe fehlt' })
      questions.push(questionFor(row))
    } else denied.push({ ...entry, paths: [], reason: row.reason || 'gesperrt' })
  }
  const next = {
    ...preflight,
    allowed,
    denied,
    pending,
    questions: [...new Set(questions.filter(Boolean))],
    summary: {
      granted: allowed.map((entry) => entry.tool),
      pending: pending.map((entry) => entry.tool),
      denied: denied.map((entry) => entry.tool),
    },
  }
  run('UPDATE missions SET rights = ?, updated_at = ? WHERE id = ?', JSON.stringify(next), nowIso(), String(missionId))
  return next
}

function entryTools(preflight, tool) {
  const source = [...(preflight.allowed || []), ...(preflight.pending || []), ...(preflight.denied || [])]
    .find((entry) => entry?.tool === tool)
  return Array.isArray(source?.tools) ? source.tools : [tool]
}

function questionFor(row) {
  let paths = []
  try {
    const parsed = JSON.parse(String(row.paths || '[]'))
    paths = Array.isArray(parsed) ? parsed : []
  } catch { paths = [] }
  const where = paths.length ? ` in ${paths.join(', ')}` : ''
  return `Darf ich ${entryTools({}, row.tool).join(', ')}${where} benutzen? Antwort im Chat: ja, nein oder spaeter.`
}

/**
 * Schreibt den Preflight eines Starts in die Ablage. Idempotent: vorhandene
 * Zeilen desselben Werkzeugs werden nicht verdoppelt.
 */
export function applyPreflight({ missionId, sessionId, preflight } = {}) {
  if (!missionId || !sessionId || !preflight) return []
  const existing = new Set(listRights({ missionId }).map((entry) => `${entry.tool}:${entry.status}`))
  // Ein Widerruf ist eine Entscheidung des Nutzers, keine Heuristik. Ein neuer
  // Preflight (resume, Scope-Revision) darf ihn nicht zuruecknehmen, sonst war
  // der Widerruf nur eine Pause.
  const revokedTools = new Set(listRights({ missionId, status: 'revoked' }).map((entry) => entry.tool))
  const created = []
  tx(() => {
    for (const entry of preflight.allowed || []) {
      if (existing.has(`${entry.tool}:granted`)) continue
      if (revokedTools.has(entry.tool)) continue
      created.push(insertRow({ missionId, sessionId, entry, status: 'granted', source: entry.source || 'preflight' }))
    }
    for (const entry of preflight.pending || []) {
      if (existing.has(`${entry.tool}:pending`)) continue
      if (revokedTools.has(entry.tool)) continue
      created.push(insertRow({ missionId, sessionId, entry, status: 'pending', source: 'preflight', reason: entry.reason || 'Freigabe fehlt' }))
    }
    for (const entry of preflight.denied || []) {
      if (existing.has(`${entry.tool}:denied`)) continue
      // Eine Sperre ist ein Fakt des Auftrags, keine offene Frage: sie wird
      // gespeichert, aber mit eigener Quelle, damit sie nicht wie ein Veto
      // des Nutzers aussieht.
      created.push(insertRow({ missionId, sessionId, entry, status: 'denied', source: 'runtime', reason: entry.reason || '' }))
    }
    run('UPDATE missions SET rights = ?, updated_at = ? WHERE id = ?', JSON.stringify(preflight), nowIso(), String(missionId))
  })
  // Der Prompt wird aus den Zeilen gerendert, nicht aus dem Rohobjekt: eine
  // Freigabe aus der Ablage muss im Prompt genauso stehen wie im Datensatz.
  rebuildPrompt(missionId)
  return created
}

/** Prompt-Block neu rendern, ohne eine Entscheidung zu treffen. */
export function refreshRightsPrompt(missionId) {
  return rebuildPrompt(missionId)
}

/**
 * Entscheidet alle offenen Rechte einer Mission. `allow` macht aus einer
 * Rueckfrage eine Erlaubnis, `deny` eine Sperre. Ein Aufschub aendert nichts.
 */
export async function decidePendingRights({ missionId, decision = 'allow', by = 'user', paths = null } = {}) {
  const pending = listRights({ missionId, status: 'pending' })
  if (!pending.length) return { decided: [], preflight: preflightOf(missionId) }
  if (!['allow', 'deny'].includes(decision)) throw Object.assign(new Error('decision muss allow oder deny sein'), { code: 'bad_request' })
  const at = nowIso()
  const decided = []
  tx(() => {
    for (const entry of pending) {
      const grantedPaths = Array.isArray(paths) && paths.length ? paths : entry.paths
      run(
        `UPDATE mission_rights SET status = ?, paths = ?, source = ?, decided_by = ?, decided_at = ?, updated_at = ? WHERE id = ?`,
        decision === 'allow' ? 'granted' : 'denied',
        JSON.stringify(grantedPaths || []),
        by,
        by,
        at,
        at,
        entry.id,
      )
      decided.push(getRight(entry.id))
    }
  })
  const preflight = rebuildPrompt(missionId)
  await trace('mission.rights_decided', { missionId, decision, tools: decided.map((entry) => entry.tool), by })
  return { decided, preflight }
}

/** Widerruf: die Erlaubnis verschwindet, die Sperre bleibt sichtbar. */
export async function revokeRight(id, { by = 'user', reason = '' } = {}) {
  const right = getRight(id)
  if (!right) throw Object.assign(new Error('Recht unbekannt'), { code: 'not_found' })
  if (right.status === 'revoked') return right
  const at = nowIso()
  run(
    `UPDATE mission_rights SET status = 'revoked', decided_by = ?, decided_at = ?, updated_at = ?, reason = ? WHERE id = ?`,
    by, at, at, String(reason || right.reason || 'widerrufen').slice(0, 500), right.id,
  )
  if (right.missionId) rebuildPrompt(right.missionId)
  await trace('mission.rights_revoked', { missionId: right.missionId, tool: right.tool, by })
  return getRight(right.id)
}

/** Chat: "ja" gibt frei, "nein" sperrt, "spaeter" laesst offen. */
export async function decideRightsFromChat({ missionId, text, by = 'user' } = {}) {
  const intent = rightsIntentFromChat(text)
  if (intent.kind === 'allow' || intent.kind === 'approve' || intent.kind === 'start') {
    const result = await decidePendingRights({ missionId, decision: 'allow', by })
    const tools = result.decided.map((entry) => `${entry.tool}${entry.paths.length ? ` in ${entry.paths.join(', ')}` : ''}`)
    return {
      kind: 'allow',
      ...result,
      reply: result.decided.length
        ? `Freigegeben: ${tools.join('; ')}. Das gilt fuer diesen Lauf.`
        : 'Es war nichts offen; die Rechte des Laufs bleiben unveraendert.',
    }
  }
  if (intent.kind === 'deny') {
    const result = await decidePendingRights({ missionId, decision: 'deny', by })
    return {
      kind: 'deny',
      ...result,
      reply: result.decided.length
        ? `Gesperrt: ${result.decided.map((entry) => entry.tool).join(', ')}. Im Lauf nicht verfuegbar.`
        : 'Es war nichts offen; die Rechte des Laufs bleiben unveraendert.',
    }
  }
  if (intent.kind === 'defer') {
    return { kind: 'defer', decided: [], preflight: preflightOf(missionId), reply: 'Bleibt offen. Die Frage steht weiter im Auftrag.' }
  }
  if (intent.kind === 'revoke') {
    return revokeRightsFromChat({ missionId, text, by })
  }
  return null
}

/** Widerruf per Chat nennt das Werkzeug. Ohne Werkzeug wird nichts gesperrt. */
export async function revokeRightsFromChat({ missionId, text, by = 'user' } = {}) {
  const normalized = String(text || '').toLowerCase()
  const wanted = ['write', 'test', 'read', 'delegate', 'artifact']
    .filter((tool) => new RegExp(`\\b${tool}\\b|${tool === 'write' ? 'schreib\\w*' : tool === 'test' ? 'test\\w*' : tool}`).test(normalized))
  const granted = listRights({ missionId, status: 'granted' }).filter((entry) => !wanted.length || wanted.includes(entry.tool))
  if (!granted.length) {
    return {
      kind: 'revoke',
      revoked: [],
      preflight: preflightOf(missionId),
      reply: 'Nichts widerrufen: kein passendes Recht. Nenne das Werkzeug oder den Bereich (write, test, read).',
    }
  }
  const revoked = []
  for (const entry of granted) revoked.push(await revokeRight(entry.id, { by, reason: 'Widerruf im Chat' }))
  return {
    kind: 'revoke',
    revoked,
    preflight: preflightOf(missionId),
    reply: `Widerrufen: ${revoked.map((entry) => entry.tool).join(', ')}. Diese Werkzeuge sind im Lauf gesperrt.`,
  }
}
