// Dialog-Ableitung für Bühne und VN-Leiste (Muster aus dem Original
// l4-selectors.js deriveDialogues). Sätze kommen nur aus echten Quellen:
// Board-Kommentare, frische Events (über ereignis-sprache verdichtet) und
// Status-Zeilen der Figuren. Kein erfundener Satz, kein Rohtext des Modells.
// Reine Funktion ohne DOM/React — testbar ohne Browser.
import { spokenSentence, narrateTraceEvent } from '/ui/domain.js'
import { nameFor, accentFor } from '/ui/cast.js'

export const DIALOGUE_WINDOW_MS = 90_000
export const DIALOGUE_TTL_MS = 180_000
export const DIALOGUE_MAX_TURNS = 6
export const DIALOGUE_BASE_MS = 2000
export const DIALOGUE_PER_CHAR_MS = 60
export const DIALOGUE_MIN_MS = 4000
export const DIALOGUE_MAX_MS = 12_000

export function readingMs(text) {
  const length = String(text || '').length
  return Math.max(DIALOGUE_MIN_MS, Math.min(DIALOGUE_MAX_MS, DIALOGUE_BASE_MS + length * DIALOGUE_PER_CHAR_MS))
}

function hashOf(value) {
  const text = String(value ?? '')
  let hash = 0
  for (const char of text) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return hash
}

const DIALOGUE_EVENT_TYPES = new Set(['board.comment', 'board.post', 'board.answered', 'job.delegated'])

function dialogueText(source) {
  for (const field of ['body', 'text', 'content', 'summary', 'stage', 'task', 'status']) {
    const value = source?.[field]
    if (typeof value !== 'string' || !value.trim()) continue
    const spoken = spokenSentence(value.trim(), '')
    if (spoken) return spoken
  }
  return ''
}

function linesFromBoard(board) {
  const out = []
  const threads = Array.isArray(board?.threads) ? board.threads : []
  for (const thread of threads) {
    const comments = Array.isArray(thread?.comments) ? thread.comments : []
    comments.forEach((comment, index) => {
      const text = dialogueText(comment)
      if (!text) return
      const at = Date.parse(comment?.at || comment?.createdAt || thread?.updatedAt || '')
      out.push({
        key: 'board:' + (thread?.id || '') + ':' + (comment?.id || index) + ':' + hashOf(text),
        role: String(comment?.author || comment?.role || ''),
        to: String(thread?.role || ''),
        text,
        at: Number.isFinite(at) ? at : null,
      })
    })
  }
  return out
}

function linesFromEvents(recentEvents) {
  const out = []
  for (const event of recentEvents || []) {
    const type = String(event?.type || '')
    if (!DIALOGUE_EVENT_TYPES.has(type)) continue
    const payload = event?.data || event?.payload || event || {}
    // Technische Sprache wird hier in einen Satz übersetzt (ereignis-sprache),
    // nie als Rohtext gezeigt.
    const text = narrateTraceEvent({ type, payload }) || dialogueText(payload)
    if (!text) continue
    const at = Date.parse(event?.t || payload?.at || '')
    out.push({
      key: 'event:' + (event?.id ?? hashOf(type + '|' + text)),
      role: String(payload?.role || payload?.author || event?.role || ''),
      to: String(payload?.to || ''),
      text,
      at: Number.isFinite(at) ? at : null,
    })
  }
  return out
}

function linesFromStatus(status) {
  const out = []
  // Echte Felder aus /api/status: agents[] (agentFromRow: state/role) und
  // statuses[] (agentStatusFromRow: summary/state). agent.status/stage gibt
  // es nicht — der alte Pfad war tot. Nur die gemeldete Zusammenfassung
  // wird gesprochen, nie ein erfundener Zustandssatz.
  for (const row of status?.statuses || []) {
    const text = dialogueText({ summary: row?.summary, text: row?.summary })
    if (!text) continue
    out.push({ key: 'status:' + (row.agentId || row.role || '') + ':' + hashOf(text), role: String(row.role || ''), to: '', text, at: null })
  }
  if (out.length) return out
  for (const agent of status?.agents || []) {
    const text = dialogueText({ summary: agent?.summary, text: agent?.summary })
    if (!text) continue
    out.push({ key: 'status:' + (agent.id || agent.role || '') + ':' + hashOf(text), role: String(agent.role || ''), to: '', text, at: null })
  }
  return out
}

// Jobs als Dialog: der frischeste echte Auftrag wird zum Satz der Figur
// (über ereignis-sprache verdichtet, nie Rohtext). So spricht die Bühne
// auch ohne Board — aus dem, was wirklich läuft oder zuletzt lief.
// Die Runtime-Zustände (running/queued/complete/failed/...) sind keine
// Ereignistypen der Sprachregel; sie werden hier auf die Typen der
// Aufzeichnung abgebildet, sonst bleibt jeder Satz leer.
const JOB_EVENT_TYPE = Object.freeze({
  running: 'job.start', claimed: 'job.start',
  queued: 'job.queued', waiting: 'job.waiting',
  complete: 'job.end', done: 'job.end',
  failed: 'job.end', blocked: 'job.end', cancelled: 'job.end',
})

function linesFromJobs(status) {
  const out = []
  const jobs = Array.isArray(status?.jobs) ? status.jobs : []
  const sorted = [...jobs].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
  for (const job of sorted.slice(0, 3)) {
    const type = JOB_EVENT_TYPE[String(job.state || '')] || ''
    if (!type) continue
    const text = narrateTraceEvent({ type, payload: { role: job.role, status: job.state, exit: job.exit, task: job.task } })
    if (!text || text.includes('ohne Beschreibung')) continue
    // Die Bühne spricht über den letzten echten Stand, nicht nur über die
    // letzten 3 Minuten: abgeschlossene Jobs behalten ihren Satz (ohne
    // Zeitstempel kein TTL-Ausschluss), laufende ohnehin. Frische Board-
    // Sätze verglühen weiter nach TTL — das ist die ehrliche Grenze.
    const at = null
    out.push({
      key: 'job:' + (job.id || '') + ':' + hashOf(text),
      role: String(job.role || ''),
      to: '',
      text,
      at: Number.isFinite(at) ? at : null,
    })
  }
  return out
}

function lineSpeaker(line) {
  return String(line.role || line.name || '')
}

function nextDifferentSpeaker(lines, index) {
  for (let step = 1; step <= lines.length; step += 1) {
    const candidate = lines[(index + step) % lines.length]
    if (lineSpeaker(candidate) && lineSpeaker(candidate) !== lineSpeaker(lines[index])) return candidate
  }
  return null
}

function turnFor(line, group, index) {
  const role = String(line.role || '')
  const next = nextDifferentSpeaker(group, index)
  const targetRole = next?.role || (line.to && line.to !== role ? line.to : '')
  const speaker = role ? nameFor(role) : 'Bühne'
  return {
    id: 'line:' + hashOf(role + '|' + line.text),
    at: line.at,
    role,
    speaker,
    castName: speaker,
    castAccent: role ? accentFor(role) : '',
    text: line.text,
    toRole: targetRole,
    toName: targetRole ? nameFor(targetRole) : '',
    durationMs: readingMs(line.text),
  }
}

export function deriveDialogues({ board = null, recentEvents = [], status = null, globalStatus = null, idleDialog = null, now = Date.now() } = {}) {
  const lines = linesFromBoard(board)
  lines.push(...linesFromEvents(recentEvents))
  // Session-scharfer Status kann leer sein (neue Sitzung ohne Jobs); dann
  // spricht die Bühne aus dem globalen Bestand — dieselbe Wahrheit, nur
  // ohne Session-Filter. Keine Erfindung, nur der breitere echte Stand.
  if (!lines.length) lines.push(...linesFromJobs(status))
  if (!lines.length) lines.push(...linesFromJobs(globalStatus))
  if (!lines.length) lines.push(...linesFromStatus(status))
  if (!lines.length) lines.push(...linesFromStatus(globalStatus))
  if (!lines.length && idleDialog?.text) {
    lines.push({ key: 'idle:' + (idleDialog.key || hashOf(idleDialog.text)), role: '', name: idleDialog.speaker, to: '', text: String(idleDialog.text), at: null })
  }

  const fresh = []
  const spoken = new Set()
  for (const line of lines) {
    if (line.at && now - line.at > DIALOGUE_TTL_MS) continue
    const key = line.role + '|' + line.text
    if (spoken.has(key)) continue
    spoken.add(key)
    fresh.push(line)
  }
  if (!fresh.length) return []
  if (fresh.every((line) => line.at)) fresh.sort((left, right) => left.at - right.at)

  const groups = []
  for (const line of fresh) {
    const group = groups[groups.length - 1]
    const last = group?.[group.length - 1]
    const apart = line.at && last?.at ? line.at - last.at : null
    if (!group || apart === null || apart > DIALOGUE_WINDOW_MS) groups.push([line])
    else group.push(line)
  }

  const turns = []
  for (const group of groups) {
    const window = group.slice(-DIALOGUE_MAX_TURNS)
    window.forEach((line, index) => {
      const turn = turnFor(line, window, index)
      if (turns.some((entry) => entry.id === turn.id)) return
      turns.push(turn)
    })
  }
  return turns
}
