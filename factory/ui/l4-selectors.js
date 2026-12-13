// Reine Ableitungen fuer die Buehne: Briefe aus Board/Delegationen und echte
// Level-Aufstiege. Kein DOM, kein React, kein Timer — damit testbar.
import { identity } from './characters.js'
import { spokenSentence } from '/ui/domain.js'

export function nameFor(role) {
  if (!role) return 'Bühne'
  try {
    return identity(role)?.name || role
  } catch {
    return role
  }
}

export function hashOf(value) {
  let hash = 0
  const text = String(value || '')
  for (let i = 0; i < text.length; i += 1) hash = ((hash << 5) - hash + text.charCodeAt(i)) | 0
  return Math.abs(hash).toString(36)
}

export function shortText(value, max = 110) {
  const text = String(value || '').replace(/\s+/g, ' ').trim()
  return text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text
}

// --------------------------------------------------------------------------
// Buehnen-Dialog. Die Saetze kommen aus echten Quellen (Board-Kommentare,
// Board-/Delegations-Events, Gilden-Status, Idle-Dialog). Es wird kein Satz
// erfunden: jeder Turn traegt den Text der Quelle — technischer Schutt
// darin wird in der gemeinsamen Sprachstelle auf seine Fakten verdichtet.
// --------------------------------------------------------------------------

// Ein Zeitfenster ist die Grenze, ab der zwei Saetze kein Wechsel mehr sind,
// sondern zwei getrennte Auftritte. 90 s deckt Antworten ab, die waehrend
// eines Polls eintreffen, und trennt alte Threads sauber ab.
export const DIALOGUE_WINDOW_MS = 90_000
// Turns, die aelter sind, sagen nichts mehr ueber den aktuellen Lauf. Sie
// werden verworfen, damit die Buehne nicht minutenlang nachholt.
export const DIALOGUE_TTL_MS = 180_000
// Obergrenze der Warteschlange. Der Spieler holt immer auf: neue Saetze
// verdraengen die aeltesten, statt sich hinter ihnen zu stapeln.
export const DIALOGUE_MAX_TURNS = 6
// Einblenddauer: Grundzeit plus Zeit pro Zeichen, hart geklemmt.
export const DIALOGUE_BASE_MS = 2000
export const DIALOGUE_PER_CHAR_MS = 60
export const DIALOGUE_MIN_MS = 4000
export const DIALOGUE_MAX_MS = 12_000

// Lesedauer einer Zeile. Reine Funktion, damit die Formel ohne Browser und
// ohne Timer pruefbar ist.
export function readingMs(text) {
  const chars = Array.from(String(text ?? '')).length
  const raw = DIALOGUE_BASE_MS + DIALOGUE_PER_CHAR_MS * chars
  return Math.min(DIALOGUE_MAX_MS, Math.max(DIALOGUE_MIN_MS, raw))
}

// FNV-1a, 32 Bit. Kein Math.random: derselbe Schluessel ergibt in jedem
// Browser und nach jedem Reload denselben Farbwert.
function hash32(value) {
  let hash = 0x811c9dc5
  for (const char of String(value ?? '')) {
    hash ^= char.codePointAt(0)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash
}

// Der stabile Schluessel einer Identitaet: Gilden-Key (provider/model[/seat]),
// sonst Id, Name oder Rolle. Die Array-Reihenfolge geht nicht ein.
export function identityKeyOf(identity) {
  if (!identity) return ''
  return String(identity.key || identity.identityKey || identity.id || identity.name || identity.role || '')
}

// Farbe je Identitaet. Blase und Namensstreifen lesen dieselben Werte, damit
// Sprecher und Saetze ohne Sucharbeit zusammenfinden.
export function colorForIdentity(identity) {
  const key = identityKeyOf(identity) || 'buehne'
  const hue = hash32(key) % 360
  return Object.freeze({
    key,
    hue,
    accent: `hsl(${hue} 68% 62%)`,
    strip: `hsl(${hue} 55% 26%)`,
    paper: `hsl(${hue} 40% 93%)`,
    ink: `hsl(${hue} 45% 14%)`,
  })
}

// Ereignisse, die einen echten Satz tragen koennen. Board-Ereignisse haben
// Text; Delegationen tragen den Auftrag, keine erfundene Antwort.
const DIALOGUE_EVENT_TYPES = new Set([
  'board.comment', 'board.post', 'board.answered', 'job.delegated',
])

function dialogueText(source) {
  for (const field of ['body', 'text', 'content', 'summary', 'stage', 'task', 'status']) {
    const value = source?.[field]
    if (typeof value !== 'string' || !value.trim()) continue
    // Saubere Saetze bleiben woertlich; Schutt wird zur ruhigen Zeile aus
    // den Fakten verdichtet oder faellt ehrlich weg (kein erfundener Satz).
    const spoken = spokenSentence(value.trim(), '')
    if (spoken) return spoken
  }
  return ''
}

function guildMemberFor(guild, role, name) {
  const members = [...(Array.isArray(guild?.team) ? guild.team : []),
    ...(Array.isArray(guild?.identities) ? guild.identities : [])]
  const roleKey = String(role || '').toLowerCase()
  const nameKey = String(name || '').toLowerCase()
  return members.find((member) => roleKey && String(member?.role || '').toLowerCase() === roleKey)
    || members.find((member) => nameKey && String(member?.name || '').toLowerCase() === nameKey)
    || null
}

function lineSpeaker(line) {
  return String(line.role || line.name || '')
}

// Naechster Sprecher im Fenster, der eine andere Stimme hat. Der Wechsel
// entsteht aus der Reihenfolge der echten Saetze, nicht aus einer Regieanweisung.
function nextDifferentSpeaker(lines, index) {
  for (let step = 1; step <= lines.length; step += 1) {
    const candidate = lines[(index + step) % lines.length]
    if (lineSpeaker(candidate) && lineSpeaker(candidate) !== lineSpeaker(lines[index])) return candidate
  }
  return null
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
    const text = dialogueText(payload)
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

function linesFromGuild(guild) {
  const out = []
  for (const member of guild?.team || []) {
    const text = dialogueText({ status: member?.latest?.status, stage: member?.latest?.stage || member?.stage })
    if (!text) continue
    out.push({ key: 'guild:' + (member.id || member.key || '') + ':' + hashOf(text), role: String(member.role || ''), to: '', text, at: null })
  }
  return out
}

function linesFromFallback(fallback) {
  const out = []
  for (const entry of fallback || []) {
    const text = dialogueText({ stage: entry?.latest?.stage || entry?.stageText || entry?.stage })
    if (!text) continue
    out.push({ key: 'fallback:' + (entry.id || entry.role || '') + ':' + hashOf(text), role: String(entry.role || ''), to: '', text, at: null })
  }
  return out
}

// Turn aus einer Zeile. `speaker` ist die Gilden-Identitaet (die Stimme),
// `castName` die Figur auf der Buehne. Beide bleiben sichtbar.
function turnFor(line, group, index, guild) {
  const role = String(line.role || '')
  const cast = identity(role)
  const member = guildMemberFor(guild, role, line.name)
  const next = nextDifferentSpeaker(group, index)
  const nextMember = next ? guildMemberFor(guild, next.role, next.name) : null
  // Der naechste Sprecher im Fenster ist der Empfaenger; ohne Wechsel bleibt
  // die im Thread genannte Rolle. Eine Antwort erfindet keinen Adressaten.
  const targetRole = next?.role || (line.to && line.to !== role ? line.to : '')
  const targetName = targetRole
    ? (guildMemberFor(guild, targetRole)?.name || identity(targetRole).name || targetRole)
    : ''
  const speaker = member?.name || cast.name || line.name || 'Bühne'
  return {
    // Der Schluessel haengt an Sprecher und Satz, nicht an der Quelle. Board
    // und Board-Event tragen denselben Satz; mit der Event-Id wuerde er
    // zweimal in die Schlange gehen und doppelt sprechen.
    id: 'line:' + hashOf(role + '|' + line.text),
    at: line.at,
    role,
    speaker,
    castName: cast.name || speaker,
    castAccent: cast.accent || '',
    identityKey: identityKeyOf(member) || role || speaker,
    roleLabel: member?.roleLabel || '',
    level: Number(member?.level) || 0,
    model: member?.model || '',
    provider: member?.provider || '',
    color: colorForIdentity(member || { role: role || speaker }),
    text: line.text,
    toRole: targetRole,
    toName: targetName,
    repliesTo: nextMember?.name || '',
    durationMs: readingMs(line.text),
  }
}

export function deriveDialogues({ board = null, recentEvents = [], guild = null, fallback = [], idleDialog = null, now = Date.now() } = {}) {
  const lines = linesFromBoard(board)
  lines.push(...linesFromEvents(recentEvents))
  if (!lines.length) lines.push(...linesFromGuild(guild))
  if (!lines.length) lines.push(...linesFromFallback(fallback))
  if (!lines.length && idleDialog?.text) {
    lines.push({ key: 'idle:' + (idleDialog.key || hashOf(idleDialog.text)), role: '', name: idleDialog.speaker, to: '', text: String(idleDialog.text), at: null })
  }

  const fresh = []
  const spoken = new Set()
  for (const line of lines) {
    if (line.at && now - line.at > DIALOGUE_TTL_MS) continue
    // Board und Board-Event tragen denselben Satz. Er wird einmal gesprochen,
    // nicht zweimal: der Schluessel ist Rolle plus Text, nicht die Event-Id.
    const key = line.role + '|' + line.text
    if (spoken.has(key)) continue
    spoken.add(key)
    fresh.push(line)
  }
  if (!fresh.length) return []
  // Nur sortieren, wenn jeder Satz einen Zeitstempel traegt. Sonst bleibt die
  // Reihenfolge der Quelle erhalten — sie ist die einzige Ordnung, die es gibt.
  if (fresh.every((line) => line.at)) fresh.sort((left, right) => left.at - right.at)

  const groups = []
  for (const line of fresh) {
    const group = groups[groups.length - 1]
    const last = group?.[group.length - 1]
    // Ohne Zeitstempel gibt es kein gemeinsames Fenster. Eine Statuszeile ist
    // dann ein eigener Satz, keine erfundene Antwort auf die naechste Zeile.
    const apart = line.at && last?.at ? line.at - last.at : null
    if (!group || apart === null || apart > DIALOGUE_WINDOW_MS) groups.push([line])
    else group.push(line)
  }

  const turns = []
  for (const group of groups) {
    const window = group.slice(-DIALOGUE_MAX_TURNS)
    window.forEach((line, index) => {
      const turn = turnFor(line, window, index, guild)
      // Gleiche Zeile im selben Turn nie zweimal.
      if (turns.some((entry) => entry.id === turn.id)) return
      turns.push(turn)
    })
  }
  return turns
}

export function deriveLetters(board, recentEvents = []) {
  const found = []
  const threads = Array.isArray(board?.threads) ? board.threads : []

  for (const thread of threads) {
    const comments = Array.isArray(thread?.comments) ? thread.comments : []
    const last = comments.at(-1)
    const body = last?.body || last?.text || last?.content || ''
    if (!body) continue
    const author = last?.author || last?.role || ''
    const recipient = thread?.role && thread.role !== author ? thread.role : 'Bühne'
    found.push({
      key: 'board:' + (thread.id || '') + ':' + comments.length + ':' + hashOf(body),
      from: nameFor(author),
      to: nameFor(recipient),
      text: shortText(body),
      kind: 'note',
    })
  }

  for (const event of recentEvents || []) {
    if (String(event?.type || '') !== 'job.delegated') continue
    found.push({
      key: 'delegated:' + (event.id || hashOf(event.role + (event.task || ''))),
      from: 'Orchestrator',
      to: nameFor(event.role),
      text: shortText(spokenSentence(event.task || event.summary || '', 'Ein neuer Auftrag liegt bereit.'), 90),
      kind: 'order',
    })
  }

  return found
}

// previousLevels: Map(role -> level). Liefert den naechsten Stand und nur
// Aufstiege, die gegen den vorherigen Stand wirklich neu sind.
export function deriveLevelUps(previousLevels, progression) {
  const known = new Map(previousLevels || [])
  const roles = progression?.roles && typeof progression.roles === 'object' ? progression.roles : {}
  const raised = []
  for (const [role, profile] of Object.entries(roles)) {
    const level = Number(profile?.level || 0)
    if (!level) continue
    const previous = known.get(role)
    if (previous !== undefined && level > previous) raised.push({ role, level })
    known.set(role, level)
  }
  return { levels: known, raised }
}
