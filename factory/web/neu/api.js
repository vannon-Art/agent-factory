// Datenschicht der Oberfläche. Keine erfundenen Werte: was die API nicht
// liefert, bleibt `null` und wird als "unbekannt" angezeigt.
// Ein Polling je Quelle; die Szene entscheidet, was sie zeigt.
import { useEffect, useRef, useState } from 'react'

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

// Live-Ticks aus dem Event-Strom (/api/events, SSE der Runtime): jeder
// echte Frame loest einen sofortigen Neu-Ladeversuch aller Polls aus;
// das Polling selbst bleibt als Fallback bestehen, falls der Strom
// reisst. Replay-Frames nach Reconnect werden ignoriert (kein Sturm),
// und enge Ereignisfolgen werden auf einen Tick je 800 ms gebuendelt.
let tickVersion = 0
let lastTickAt = 0
let eventSource = null
const tickListeners = new Set()

function ensureEventSource() {
  if (eventSource || typeof EventSource === 'undefined') return
  try {
    eventSource = new EventSource('/api/events')
    eventSource.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data)
        if (payload?.replay) return
      } catch { /* kein JSON-Frame: trotzdem als Lebenszeichen werten */ }
      const now = Date.now()
      if (now - lastTickAt < 800) return
      lastTickAt = now
      tickVersion += 1
      try { window.__factoryEventTicks = tickVersion } catch { /* kein Fenster */ }
      for (const listener of tickListeners) listener(tickVersion)
    }
  } catch {
    eventSource = null
  }
}

export function useEventTick() {
  const [version, setVersion] = useState(tickVersion)
  useEffect(() => {
    ensureEventSource()
    const listener = (value) => setVersion(value)
    tickListeners.add(listener)
    return () => { tickListeners.delete(listener) }
  }, [])
  return version
}

function usePoll(path, intervalMs = 3000, enabled = true) {
  const tick = useEventTick()
  const [state, setState] = useState({ data: null, error: null, loading: true })
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    let timer = null
    if (!enabled || !path) { setState((prev) => ({ ...prev, loading: false })); return () => { alive.current = false } }
    const load = async () => {
      try {
        const data = await req(path)
        if (alive.current) setState({ data, error: null, loading: false })
      } catch (error) {
        if (alive.current) setState((prev) => ({ data: prev.data, error: error.message, loading: false }))
      }
      if (alive.current) timer = setTimeout(load, intervalMs)
    }
    load()
    return () => { alive.current = false; clearTimeout(timer) }
  }, [path, intervalMs, enabled, tick])
  return state
}

const withSession = (path, sessionId) =>
  sessionId ? `${path}${path.includes('?') ? '&' : '?'}sessionId=${encodeURIComponent(sessionId)}` : path

export const useHealth = () => usePoll('/api/health', 8000)
export const useStatus = (sessionId) => usePoll(withSession('/api/status', sessionId), 2500)
// Globaler Bestand ohne Session-Filter: die Bühne spricht auch in einer
// frischen Sitzung aus dem, was wirklich da ist (Jobs/Agenten global).
export const useGlobalStatus = () => usePoll('/api/status', 8000)
export const useProgression = () => usePoll('/api/progression', 5000)
export const useCoins = () => usePoll('/api/coins?limit=20', 15000)
export const useBoard = (sessionId) => usePoll(withSession('/api/board', sessionId), 5000)
export const useForum = () => usePoll('/api/forum?limit=12', 9000)
export const useAgents = () => usePoll('/api/agents', 9000)
export const useEscalations = () => usePoll('/api/escalations?state=open', 6000)

export const jobDetail = (id) => req('/api/jobs/' + encodeURIComponent(id))
export const createSession = (name) => req('/api/sessions', { method: 'POST', body: JSON.stringify({ name, project: 'factory' }) })
export const enqueueJob = (body) => req('/api/jobs', { method: 'POST', body: JSON.stringify(body) })
export const startSwarm = (sessionId, body) =>
  req('/api/sessions/' + encodeURIComponent(sessionId) + '/swarm', { method: 'POST', body: JSON.stringify(body) })
export const setPriority = (id, priority) =>
  req('/api/jobs/' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify({ priority }) })
export const setTask = (id, task) =>
  req('/api/jobs/' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify({ task }) })
export const messageJob = (id, body) =>
  req('/api/jobs/' + encodeURIComponent(id) + '/message', { method: 'POST', body: JSON.stringify({ body, kind: 'answer' }) })
export const cancelJob = (id, reason) =>
  req('/api/jobs/' + encodeURIComponent(id) + '/cancel', { method: 'POST', body: JSON.stringify({ reason }) })
export const fuseSkills = (agentId, skillIds) =>
  req('/api/agents/' + encodeURIComponent(agentId) + '/skills/fuse', { method: 'POST', body: JSON.stringify({ skillIds }) })
export const postThread = (payload) => req('/api/board', { method: 'POST', body: JSON.stringify(payload) })

// Missionen und Battle: ein Datenweg über den Adapter, keine Direktaufrufe
// in Panels. Leere Liste bleibt ehrlich leer (keine erfundene Mission).
export const loadMissions = (limit = 12) => req('/api/missions?limit=' + encodeURIComponent(limit))
export const loadMission = (id) => req('/api/missions/' + encodeURIComponent(id))
export const resumeMission = (id, note) =>
  req('/api/missions/' + encodeURIComponent(id) + '/resume', { method: 'POST', body: JSON.stringify(note ? { note } : {}) })
export const loadBattle = (missionId) => req('/api/missions/' + encodeURIComponent(missionId) + '/battle')
export const decideBattle = (battleId, action, reason) =>
  req('/api/battles/' + encodeURIComponent(battleId) + '/' + action, {
    method: 'POST',
    body: JSON.stringify(action === 'veto' ? { reason: reason || 'Im Battle-Panel vetoiert' } : {}),
  })

// Die Job-Zustaende der Runtime, in der Reihenfolge, in der sie auf dem
// Bildschirm eine Rolle spielen. Alles andere bleibt "sonstig".
export const ACTIVE = new Set(['running', 'claimed'])
export const WAITING = new Set(['queued', 'waiting'])
export const TERMINAL = new Set(['complete', 'done', 'failed', 'blocked', 'cancelled'])

// Die Runtime spricht Englisch, der Bildschirm nicht. Rohe Zustaende wie
// `queued` gehoeren in den Technik-Schrank, nicht in die Liste.
const STATE_WORDS = Object.freeze({
  queued: 'wartet',
  waiting: 'wartet auf Antwort',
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
