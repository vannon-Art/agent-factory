// Datenschicht der Oberfläche. Keine erfundenen Werte: was die API nicht
// liefert, bleibt `null` und wird als "unbekannt" angezeigt. Ein Polling für
// Status, Progression, Board und Gilde; die Ansicht entscheidet, was sie zeigt.
import { useEffect, useState } from 'react'

export async function req(path, options = {}) {
  const response = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  })
  const text = await response.text()
  const type = String(response.headers.get('content-type') || '')
  let data = null
  if (text) {
    // Ein HTML-Fehler des Proxys ist kein gültiger API-Erfolg. Vorher wurde
    // `{error: "<html>"}` als "live" gelesen und die Ansicht zeigte Nullen.
    if (!type.includes('json')) {
      const error = new Error('Antwort ist kein JSON (HTTP ' + response.status + ').')
      error.code = 'bad_response'
      throw error
    }
    try { data = JSON.parse(text) } catch {
      const error = new Error('Antwort ist kein gültiges JSON (HTTP ' + response.status + ').')
      error.code = 'bad_response'
      throw error
    }
  }
  if (!response.ok) {
    const error = new Error(data?.error || `HTTP ${response.status}`)
    error.code = data?.code || String(response.status)
    error.feld = data?.feld
    throw error
  }
  return data
}

function usePoll(path, intervalMs = 3000) {
  const [state, setState] = useState({ data: null, error: null, loading: true })
  const [tick, setTick] = useState(0)
  useEffect(() => {
    let alive = true
    let timer = null
    const load = async () => {
      // Ein versteckter Tab fragt nicht weiter: die Daten sind beim Zurück-
      // kommen sofort wieder frisch, und der Server sieht keinen Dauerlärm.
      if (typeof document !== 'undefined' && document.hidden) {
        timer = setTimeout(load, intervalMs)
        return
      }
      try {
        const data = await req(path)
        if (alive) setState({ data, error: null, loading: false })
      } catch (error) {
        if (alive) setState((prev) => ({ data: prev.data, error: error.message, loading: false }))
      }
      if (alive) timer = setTimeout(load, intervalMs)
    }
    load()
    return () => { alive = false; clearTimeout(timer) }
  }, [path, intervalMs, tick])
  return { ...state, reload: () => setTick((value) => value + 1) }
}

export const useStatus = () => usePoll('/api/status', 2500)
export const useProgression = () => usePoll('/api/progression', 5000)
export const useBoard = () => usePoll('/api/board', 5000)
export const useGuild = () => usePoll('/api/guild', 12000)

export const enqueueJob = (body) => req('/api/jobs', { method: 'POST', body: JSON.stringify(body) })
export const getJob = (id) => req('/api/jobs/' + encodeURIComponent(id))
export const setPriority = (id, priority) => req('/api/jobs/' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify({ priority }) })
export const setTask = (id, task) => req('/api/jobs/' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify({ task }) })
export const fuseSkills = (agentId, skillIds) => req('/api/agents/' + encodeURIComponent(agentId) + '/skills/fuse', { method: 'POST', body: JSON.stringify({ skillIds }) })
export const postForum = (body) => req('/api/board', { method: 'POST', body: JSON.stringify({ author: 'user', body }) })

const ACTIVE = new Set(['running', 'claimed'])
const WAITING = new Set(['queued', 'waiting'])
const DONE = new Set(['complete', 'done', 'complete_with_warnings', 'retired'])
const BAD = new Set(['blocked', 'failed', 'cancelled', 'complete_with_errors'])

// Ein Zustand, ein Wort, ein Zeichen, ein Ton. Farbe ist nie das einzige
// Merkmal: jede Anzeige trägt Text und Symbol.
const STATE = Object.freeze({
  queued: { label: 'wartet', icon: '◷', tone: 'wait' },
  waiting: { label: 'wartet auf Eingang', icon: '◷', tone: 'wait' },
  claimed: { label: 'beansprucht', icon: '◆', tone: 'run' },
  running: { label: 'arbeitet', icon: '▶', tone: 'run' },
  complete: { label: 'fertig', icon: '✓', tone: 'done' },
  done: { label: 'fertig', icon: '✓', tone: 'done' },
  complete_with_warnings: { label: 'fertig mit Hinweis', icon: '!', tone: 'done' },
  complete_with_errors: { label: 'fertig mit Fehler', icon: '!', tone: 'bad' },
  blocked: { label: 'blockiert', icon: '⛔', tone: 'bad' },
  failed: { label: 'gescheitert', icon: '✕', tone: 'bad' },
  cancelled: { label: 'abgebrochen', icon: '⊘', tone: 'bad' },
  retired: { label: 'stillgelegt', icon: '·', tone: 'idle' },
})

export function stateOf(state) {
  const key = String(state || '')
  return STATE[key] || { label: key ? 'unbekannt (' + key + ')' : 'unbekannt', icon: '?', tone: 'idle' }
}

export function jobGroup(state) {
  const value = String(state || '')
  if (ACTIVE.has(value)) return 'laeuft'
  if (WAITING.has(value)) return 'wartet'
  if (value === 'blocked') return 'blockiert'
  if (DONE.has(value)) return 'fertig'
  if (BAD.has(value)) return 'fehler'
  return 'sonstig'
}

export function shortTime(value) {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
}

export function taskOf(job, max = 120) {
  return String(job?.task || 'Auftragstext fehlt').slice(0, max)
}
