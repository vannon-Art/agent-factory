// Reine Chat-Logik der UI: Eingaben pruefen, Fehler ehrlich benennen,
// Thread-Start und Nachricht abwickeln, Buehnen-Zustaende aus echten Jobs
// ableiten. Kein DOM, kein React, keine erfundenen Zustaende.
import { workspaceErrorMessage } from './workspaces.mjs'
import { roleName } from '../cast.mjs'

export const MESSAGE_TEXT_MAX = 4000
export const THREAD_TITLE_MAX = 120

const cleanText = (value) => (typeof value === 'string' ? value.trim() : '')
const errorCode = (error) => (error && typeof error === 'object' && typeof error.code === 'string' ? error.code.trim() : '')
const errorStatus = (error) => (error && typeof error === 'object' && Number.isInteger(error.status) ? error.status : null)
const errorText = (error) => {
  const raw = error && typeof error === 'object' ? error.message : typeof error === 'string' ? error : ''
  return cleanText(raw).slice(0, 300)
}

export function validateMessageText(raw) {
  if (typeof raw !== 'string') {
    return { ok: false, code: 'message_missing', error: 'Nachricht fehlt: Bitte einen Text eingeben.' }
  }
  const text = raw.trim()
  if (!text) {
    return { ok: false, code: 'message_missing', error: 'Nachricht fehlt: Bitte einen Text eingeben.' }
  }
  if (text.length > MESSAGE_TEXT_MAX) {
    return { ok: false, code: 'message_too_long', error: `Nachricht ist zu lang (max. ${MESSAGE_TEXT_MAX} Zeichen).` }
  }
  return { ok: true, text }
}

export function validateThreadInput({ title, role } = {}) {
  const cleanRole = cleanText(role)
  if (!cleanRole) {
    return { ok: false, code: 'thread_invalid', error: 'Rolle fehlt: Bitte eine Rolle waehlen.' }
  }
  if (title !== undefined && title !== null && typeof title !== 'string') {
    return { ok: false, code: 'thread_invalid', error: 'Titel ungueltig: Bitte einen Text eingeben.' }
  }
  const rawTitle = typeof title === 'string' ? title.trim() : ''
  if (rawTitle.length > THREAD_TITLE_MAX) {
    return { ok: false, code: 'thread_invalid', error: `Titel ist zu lang (max. ${THREAD_TITLE_MAX} Zeichen).` }
  }
  return { ok: true, title: rawTitle || `Thread mit ${cleanRole}`, role: cleanRole }
}

// Fehlermeldungen nennen Code und Status, behaupten nie einen Erfolg und
// geben niemals Header, Tokens oder Key-Werte wieder.
export function chatErrorMessage(error) {
  const code = errorCode(error)
  const status = errorStatus(error)
  const detail = errorText(error)
  if (code === 'unknown_workspace' || code.startsWith('workspace_') || code === 'workspaces_unavailable' || code === 'confirm_writable_required') {
    return workspaceErrorMessage(error)
  }
  if (code === 'invalid_response') {
    return 'Ungueltige Serverantwort (invalid_response): keine gueltige Thread-Antwort erhalten.'
  }
  if (code === 'unauthorized' || status === 401) {
    return 'Nicht autorisiert (401 unauthorized): Token fehlt oder ist ungueltig.'
  }
  if (code === 'message_invalid') {
    return `Ungueltige Nachricht (422 message_invalid)${detail ? `: ${detail}` : '.'}`
  }
  if (code === 'thread_invalid') {
    return `Ungueltiger Thread (422 thread_invalid)${detail ? `: ${detail}` : '.'}`
  }
  if (status === 422) {
    return `Ungueltige Eingabe (422 ${code || 'unprocessable'})${detail ? `: ${detail}` : '.'}`
  }
  if (code === 'bad_request' || status === 400) {
    return `Ungueltige Eingabe (400 bad_request)${detail ? `: ${detail}` : '.'}`
  }
  if (code === 'thread_missing' || status === 404) {
    return `Thread nicht gefunden (404 ${code || 'not_found'})${detail ? `: ${detail}` : '.'}`
  }
  if (code === 'thread_exists' || code === 'message_exists' || status === 409) {
    return `Eintrag existiert bereits (409 ${code || 'conflict'})${detail ? `: ${detail}` : '.'}`
  }
  if (code === 'payload_too_large' || status === 413) {
    return 'Eingabe zu gross (413 payload_too_large).'
  }
  if (status === 405) {
    return 'Methode nicht erlaubt (405 method_not_allowed).'
  }
  if (status >= 500 || code === 'internal_error' || code.startsWith('http_5')) {
    const shownStatus = status ?? 500
    const shownCode = code || 'internal_error'
    return `Serverfehler (${shownStatus} ${shownCode})${detail ? `: ${detail}` : '.'}`
  }
  if (!code && status === null) {
    return `Netzwerkfehler: ${detail || 'Server nicht erreichbar.'}`
  }
  const shownStatus = status === null ? 'unbekannt' : String(status)
  const shownCode = code || 'unbekannt'
  return `Fehler (${shownStatus} ${shownCode})${detail ? `: ${detail}` : '.'}`
}

function failure(error, fallbackCode = 'unknown_error') {
  const code = errorCode(error) || fallbackCode
  const result = { ok: false, code, error: chatErrorMessage(error) }
  const status = errorStatus(error)
  if (status !== null) result.status = status
  return result
}

export async function startThread(api, input = {}) {
  const check = validateThreadInput(input)
  if (!check.ok) return { ok: false, code: check.code, error: check.error }
  const ws = cleanText(input?.workspace)
  let out
  try {
    out = await api.createThread(ws ? { title: check.title, role: check.role, workspace: ws } : { title: check.title, role: check.role })
  } catch (error) {
    return failure(error)
  }
  const id = cleanText(out?.thread?.id)
  if (!id) return failure({ code: 'invalid_response', status: 201 })
  return { ok: true, thread: out.thread, message: `Thread ${id} eroeffnet.` }
}

export async function sendMessage(api, threadId, rawText, { workspace } = {}) {
  const id = cleanText(threadId)
  if (!id) return { ok: false, code: 'thread_missing', error: 'Thread fehlt: Bitte zuerst einen Thread waehlen.' }
  const check = validateMessageText(rawText)
  if (!check.ok) return { ok: false, code: check.code, error: check.error }
  const ws = cleanText(workspace)
  let out
  try {
    out = await api.postMessage(id, ws ? { text: check.text, workspace: ws } : { text: check.text })
  } catch (error) {
    return failure(error)
  }
  const thread = out?.thread
  if (!cleanText(thread?.id)) return failure({ code: 'invalid_response', status: 201 })
  return {
    ok: true,
    thread,
    userMessage: out.userMessage ?? null,
    assistantMessage: out.assistantMessage ?? null,
    job: out.job ?? null,
    message: 'Nachricht gesendet.',
  }
}

const FIGURE_STATE_BY_JOB = Object.freeze({
  queued: 'waiting',
  running: 'active',
  complete: 'done',
  complete_with_warnings: 'done',
  blocked: 'blocked',
  failed: 'failed',
  partial: 'failed',
})

export function figureStateForRole(jobs, role) {
  const wanted = cleanText(role)
  if (!wanted) return 'idle'
  const list = Array.isArray(jobs) ? jobs : jobs && typeof jobs === 'object' ? Object.values(jobs) : []
  let latest = null
  for (const job of list) {
    if (job && typeof job === 'object' && cleanText(job.role) === wanted) latest = job
  }
  if (!latest) return 'idle'
  const state = cleanText(latest.state)
  return Object.prototype.hasOwnProperty.call(FIGURE_STATE_BY_JOB, state) ? FIGURE_STATE_BY_JOB[state] : 'idle'
}

// Was die Rolle aus einer Nutzernachricht verstanden hat, sobald eine
// Antwort desselben Threads vorliegt: echte Daten, gekuerzter Wortlaut.
export function understandingFor(messages = [], index = -1, roleLabel = '') {
  const list = Array.isArray(messages) ? messages : []
  const message = list[index]
  if (!message || cleanText(message.author) !== 'user') return null
  const next = list.slice(index + 1).find((entry) => entry && cleanText(entry.author) === 'assistant')
  if (!next) return null
  const goal = cleanText(message.text)
  if (!goal) return null
  const nextRole = cleanText(next.role)
  const who = cleanText(roleLabel) || (nextRole ? roleName(nextRole) : '') || 'Die Werkstatt'
  return { who, goal: goal.length > 90 ? `${goal.slice(0, 89)}…` : goal }
}

// Ein Fehlschlag, nach dem der Thread weitergelaufen ist (spaetere Nachricht),
// ist Geschichte und keine aktuelle Stoerung mehr.
export function supersededErrorIds(messages = []) {
  const list = Array.isArray(messages) ? messages : []
  const out = new Set()
  list.forEach((message, index) => {
    if (cleanText(message?.status) !== 'error') return
    if (list.slice(index + 1).some((entry) => entry && cleanText(entry.id) !== cleanText(message.id))) out.add(message.id)
  })
  return out
}

export function messageAuthorLabel(message, roleName) {
  const author = cleanText(message?.author)
  if (author === 'user') return 'Du'
  if (author === 'assistant') return cleanText(roleName) || 'Assistent'
  return 'Unbekannt'
}

export function threadPreview(thread) {
  const messages = Array.isArray(thread?.messages) ? thread.messages : []
  const last = messages.length > 0 ? messages[messages.length - 1] : null
  const text = cleanText(last?.text)
  if (!text) return 'Noch keine Nachricht.'
  return text.length > 80 ? `${text.slice(0, 77)}...` : text
}
