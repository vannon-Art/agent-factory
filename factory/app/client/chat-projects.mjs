// Chats je Projekt: Threads in aktiv und archiviert trennen, echte Aktivitaet
// aus den verlinkten Jobs ableiten und die 30-Tage-Frist des Archivs benennen.
// Kein DOM, keine erfundenen Zustaende; fehlende Werte bleiben leer.
export const ARCHIVE_RETENTION_DAYS = 30
const DAY_MS = 24 * 60 * 60 * 1000
export const ARCHIVE_RETENTION_MS = ARCHIVE_RETENTION_DAYS * DAY_MS

const cleanText = (value) => (typeof value === 'string' ? value.trim() : '')
const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const jobList = (jobs) => (Array.isArray(jobs) ? jobs : isRecord(jobs) ? Object.values(jobs) : [])
const BUSY = new Set(['queued', 'running'])

export function archivedAtOf(thread) {
  const at = thread?.archivedAt
  return Number.isInteger(at) && at > 0 ? at : null
}

// Aktive und archivierte Chats, jeweils der zuletzt bewegte zuerst.
export function splitThreads(threads = []) {
  const active = []
  const archived = []
  for (const thread of Array.isArray(threads) ? threads : []) {
    if (!isRecord(thread) || !cleanText(thread.id)) continue
    if (archivedAtOf(thread)) archived.push(thread)
    else active.push(thread)
  }
  const latest = (a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0)
  return { active: active.sort(latest), archived: archived.sort(latest) }
}

// Aktivitaet eines Chats aus echten Daten: der letzte verlinkte Job entscheidet,
// ob gerade gearbeitet wird; ein Fehler in der letzten Nachricht braucht einen
// Blick; sonst ist der Chat ruhig.
export function threadActivity(thread, jobs = []) {
  const messages = Array.isArray(thread?.messages) ? thread.messages : []
  const pool = jobList(jobs).filter(isRecord)
  let latestJob = null
  for (const message of messages) {
    const id = cleanText(message?.jobId)
    if (!id) continue
    const job = pool.find((entry) => cleanText(entry.id) === id)
    if (job) latestJob = job
  }
  const last = messages.length > 0 ? messages[messages.length - 1] : null
  const updatedAt = Number.isInteger(thread?.updatedAt) ? thread.updatedAt : null
  const state = cleanText(latestJob?.state)
  if (latestJob && BUSY.has(state)) {
    return { key: 'busy', label: state === 'queued' ? 'wartet auf Einsatz' : 'laeuft', at: updatedAt }
  }
  if (cleanText(last?.status) === 'error') return { key: 'attention', label: 'braucht einen Blick', at: updatedAt }
  if (state === 'blocked') return { key: 'attention', label: 'stockt', at: updatedAt }
  if (state === 'failed') return { key: 'attention', label: 'gescheitert', at: updatedAt }
  if (messages.length === 0) return { key: 'quiet', label: 'noch kein Wort', at: updatedAt }
  return { key: 'quiet', label: 'ruhig', at: updatedAt }
}

export function archiveRemainingDays(archivedAt, now = Date.now()) {
  const at = archivedAtOf({ archivedAt })
  if (!at) return null
  const stamp = Number.isInteger(now) ? now : Date.now()
  return Math.ceil((at + ARCHIVE_RETENTION_MS - stamp) / DAY_MS)
}

export function archiveRetentionLabel(archivedAt, now = Date.now()) {
  const days = archiveRemainingDays(archivedAt, now)
  if (days === null) return ''
  if (days <= 0) return 'geht in die History'
  return days === 1 ? 'noch 1 Tag bis zur History' : `noch ${days} Tage bis zur History`
}

// Ein Projektblock fuer die Chat-Spalte: Label aus der Workspace-Liste, aktive
// und archivierte Chats mit ihrer Aktivitaet.
export function projectChats({ workspace = null, workspaceId = 'default', threads = [], jobs = [] } = {}) {
  const { active, archived } = splitThreads(threads)
  const id = cleanText(workspace?.id) || cleanText(workspaceId) || 'default'
  return {
    id,
    label: cleanText(workspace?.label) || id,
    active: active.map((thread) => ({ thread, activity: threadActivity(thread, jobs) })),
    archived: archived.map((thread) => ({ thread, activity: threadActivity(thread, jobs) })),
  }
}
