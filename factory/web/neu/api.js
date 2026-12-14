// Datenschicht der neuen Oberflaeche. Keine erfundenen Werte: was die API
// nicht liefert, bleibt `null` und wird als "unbekannt" angezeigt.
// Ein Polling fuer Status und Progression; die Ansicht entscheidet, was sie
// zeigt. Kein zweiter Store, keine Kopie der Runtime.
import { useEffect, useState } from 'react'

export async function req(path, options = {}) {
  const response = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  })
  const text = await response.text()
  let data = null
  try { data = text ? JSON.parse(text) : null } catch { data = { error: text.slice(0, 300) } }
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
  useEffect(() => {
    let alive = true
    let timer = null
    const load = async () => {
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
  }, [path, intervalMs])
  return state
}

export const useStatus = () => usePoll('/api/status', 3000)
export const useProgression = () => usePoll('/api/progression', 6000)
// Das Forum ist der Board-Bestand (Fäden mit Kommentaren), nicht der
// Ereignisstrom. Zwei Quellen, zwei Ansichten — nicht eine als Ersatz.
export const useBoard = () => usePoll('/api/board', 5000)

export const enqueueJob = (body) => req('/api/jobs', { method: 'POST', body: JSON.stringify(body) })
export const setPriority = (id, priority) => req('/api/jobs/' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify({ priority }) })
export const setTask = (id, task) => req('/api/jobs/' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify({ task }) })
export const fuseSkills = (agentId, skillIds) => req('/api/agents/' + encodeURIComponent(agentId) + '/skills/fuse', { method: 'POST', body: JSON.stringify({ skillIds }) })

// Die Job-Zustaende der Runtime, in der Reihenfolge, in der sie auf dem
// Bildschirm eine Rolle spielen. Alles andere bleibt "sonstig".
export const ACTIVE = new Set(['running', 'claimed'])
export const WAITING = new Set(['queued', 'waiting'])
export const WARTET = 'Wartet'
export const LAEUFT = 'Arbeitet'
export const FERTIG = 'Fertig'
export const BLOCKIERT = 'Blockiert'

// Die Runtime spricht Englisch, der Bildschirm nicht. Rohe Zustaende wie
// `queued` oder `failed` gehoeren in den Technik-Schrank, nicht in die Liste.
const STATE_WORDS = Object.freeze({
  queued: 'wartet',
  waiting: 'wartet',
  claimed: 'beansprucht',
  running: 'arbeitet',
  complete: 'fertig',
  done: 'fertig',
  blocked: 'blockiert',
  failed: 'gescheitert',
  cancelled: 'abgebrochen',
})

export function stateLabel(state) {
  const key = String(state || '')
  return STATE_WORDS[key] || (key ? 'unbekannt (' + key + ')' : 'unbekannt')
}

export function jobGroup(state) {
  const value = String(state || '')
  if (ACTIVE.has(value)) return 'laeuft'
  if (WAITING.has(value)) return 'wartet'
  if (value === 'blocked') return 'blockiert'
  if (value === 'complete' || value === 'done') return 'fertig'
  if (value === 'failed' || value === 'cancelled') return 'fehler'
  return 'sonstig'
}

export function shortTime(value) {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
}
