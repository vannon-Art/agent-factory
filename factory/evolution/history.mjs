// History-Pipeline: Archivierte Chats bleiben 30 Tage liegen und werden dann
// als Material gelesen, bevor sie geloescht werden. Die Learnings landen als
// Prompt-Bausteine mit source "history" in der einen Skill-Engine und damit in
// den naechsten Prompts und Routine-Dossiers. Ein Chat wird nur geloescht,
// wenn sein Lauf sauber gelesen wurde; sonst bleibt er fuer den naechsten Lauf.
import { extractJson } from './routine.mjs'

export const HISTORY_RETENTION_DAYS = 30
export const HISTORY_RETENTION_MS = HISTORY_RETENTION_DAYS * 24 * 60 * 60 * 1000
export const HISTORY_MAX_THREADS = 5
export const HISTORY_MAX_LEARNINGS = 4

export const HISTORY_SYSTEM = [
  'Du bist die History-Pipeline der Factory: du liest einen archivierten Chat und destillierst daraus brauchbare Learnings fuer spaetere Laeufe.',
  'Keine erfundenen Fakten, keine Keys, keine Geheimnisse. Formuliere kurze, pruefbare Lehren.',
  'Antworte mit genau einem JSON-Objekt und sonst nichts: {"learnings":[{"title":"...","lesson":"...","role":"*","weight":1}]}',
  'title kurz (hoechstens 80 Zeichen), lesson ein bis zwei Saetze, role ist ein Rollenname oder "*" fuer alle, weight 1 bis 3.',
  'Hoechstens vier Learnings; gibt der Chat nichts Brauchbares her, antworte mit {"learnings":[]}.',
].join('\n')

const clean = (value) => (typeof value === 'string' ? value.trim() : '')
const stamp = (value) => (Number.isInteger(value) ? value : Date.now())

export function historyDue(thread, now = Date.now()) {
  const at = Number.isInteger(thread?.archivedAt) && thread.archivedAt > 0 ? thread.archivedAt : null
  if (!at) return false
  return at + HISTORY_RETENTION_MS <= stamp(now)
}

export function dueThreads(store, now = Date.now()) {
  const list = store && typeof store.listThreads === 'function' ? store.listThreads() : []
  return list.filter((thread) => historyDue(thread, now)).sort((a, b) => a.archivedAt - b.archivedAt)
}

export function historyMaterial(thread, messages = []) {
  const lines = [`Chat: ${clean(thread?.title) || 'ohne Titel'} (Rolle ${clean(thread?.role) || 'unbekannt'})`]
  for (const message of Array.isArray(messages) ? messages : []) {
    const text = clean(message?.text)
    if (!text) continue
    const author = clean(message?.author) === 'user' ? 'Nutzer' : `Agent ${clean(message?.role) || 'unbekannt'}`
    lines.push(`${author}: ${text.slice(0, 600)}`)
  }
  return lines.join('\n').slice(0, 4000)
}

// null heisst: keine verwertbare Antwort (Chat bleibt liegen); [] heisst:
// gelesen, aber nichts Brauchbares gefunden (Chat darf danach gehen).
export function parseHistoryLearnings(text) {
  const parsed = extractJson(text, ['learnings'], (block) => Array.isArray(block.learnings))
  if (!parsed || !Array.isArray(parsed.learnings)) return null
  const out = []
  for (const entry of parsed.learnings.slice(0, HISTORY_MAX_LEARNINGS)) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue
    const title = clean(entry.title).slice(0, 80)
    const lesson = clean(entry.lesson).slice(0, 1200)
    if (!title || !lesson) continue
    const weight = Number.isInteger(entry.weight) && entry.weight >= 1 && entry.weight <= 3 ? entry.weight : 1
    out.push({ title, lesson, role: clean(entry.role) || '*', weight })
  }
  return out
}

// Jeder faellige Chat wird gelesen, seine Learnings werden als Prompt-Bausteine
// gespeichert und erst danach wird der Chat geloescht. Fehler lassen den Chat
// stehen (failed) statt still Daten zu verlieren.
export async function runHistoryPipeline({
  store, eventLog = null, llm, route, apiKey = null, now = Date.now, runId = null, maxThreads = HISTORY_MAX_THREADS,
} = {}) {
  const clock = typeof now === 'function' ? now : () => now
  const due = dueThreads(store, clock()).slice(0, Number.isInteger(maxThreads) && maxThreads > 0 ? maxThreads : HISTORY_MAX_THREADS)
  const summary = { due: due.length, processed: 0, purged: 0, learnings: 0, failed: 0, threadIds: [] }
  if (due.length === 0) return summary
  if (!route?.provider?.baseUrl || !route?.model || typeof llm?.chat !== 'function') {
    summary.failed = due.length
    return summary
  }
  for (const thread of due) {
    const messages = typeof store.listMessages === 'function' ? store.listMessages(thread.id) : []
    try {
      const reply = await llm.chat({
        baseUrl: route.provider.baseUrl, apiKey, model: route.model,
        messages: [
          { role: 'system', content: HISTORY_SYSTEM },
          { role: 'user', content: historyMaterial(thread, messages) },
        ],
        timeoutMs: 120000,
      })
      const learnings = parseHistoryLearnings(reply?.content)
      if (!learnings) throw new Error('history_invalid: Antwort ohne Learnings')
      const created = []
      for (const learning of learnings) {
        // Rolle normalisieren und pruefen: der Assembler matcht nur saubere
        // Kebab-Rollen; alles andere wuerde als nie passender Block liegen.
        const role = String(learning.role || '').trim().toLowerCase()
        if (!/^[a-z0-9-]+$/.test(role)) continue
        if (!clean(learning.title) || !clean(learning.lesson)) continue
        const block = store.createPromptBlock({
          role, part: 'guidance', title: `Training: ${clean(learning.title)}`,
          body: clean(learning.lesson), weight: learning.weight, source: 'history',
          evidence: `Chat: ${clean(thread.title) || thread.id}`, now: clock(),
        })
        created.push(block)
        if (eventLog) {
          eventLog.append({
            type: 'evolution.block.generated',
            payload: { runId: runId || 'history', kind: 'prompt', blockId: block.id },
          })
        }
      }
      if (typeof store.addRoutineNote === 'function') {
        store.addRoutineNote({
          runId: runId || null, kind: 'history', now: clock(),
          content: JSON.stringify({ threadId: thread.id, title: thread.title, learnings: created.map((block) => block.title), purged: true }),
        })
      }
      store.deleteThread(thread.id)
      if (eventLog) {
        eventLog.append({ type: 'thread.deleted', payload: { threadId: thread.id } })
      }
      summary.processed += 1
      summary.purged += 1
      summary.learnings += created.length
      summary.threadIds.push(thread.id)
    } catch {
      summary.failed += 1
    }
  }
  return summary
}
