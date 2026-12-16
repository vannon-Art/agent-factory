// Datenschicht der Oberfläche. Keine erfundenen Werte: was die API nicht
// liefert, bleibt `null` und wird als "unbekannt" angezeigt.
// Kein Polling: Jede Quelle laedt beim Mount und bei jedem echten
// SSE-Ereignis neu; Unveraendertes behaelt seine Identitaet.
import { useEffect, useRef, useState } from 'react'

// Gleiche GET zur gleichen Zeit teilen sich einen Flug: ein Tick darf
// nicht neun identische Requests desselben Pfades ausloesen.
const inflight = new Map()

export function req(path, options = {}) {
  const method = String(options.method || 'GET').toUpperCase()
  if (method === 'GET' && !options.body) {
    const pending = inflight.get(path)
    if (pending) return pending
    const flight = reqFetch(path, options).finally(() => inflight.delete(path))
    inflight.set(path, flight)
    return flight
  }
  return reqFetch(path, options)
}

async function reqFetch(path, options = {}) {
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
// echte Frame loest einen sofortigen Neu-Ladeversuch aller Quellen aus.
// Es gibt kein Polling mehr: Kein Timer fragt dieselbe Wahrheit immer
// wieder ab, nur das Ereignis tut es — und nach einem Reconnect laedt
// der open-Frame einmal frisch, statt die Luecke zu ueberspringen.
// Replay-Frames nach Reconnect werden ignoriert (kein Sturm),
// enge Ereignisfolgen werden auf einen Tick je 800 ms gebuendelt —
// mit Nachlauf: was im Fenster faellt, loest am Fensterende genau
// einen Tick aus, statt verworfen zu werden. Sonst fehlt der
// Endzustand einer schnellen Folge, wenn danach kein Ereignis mehr
// kommt (Zwischenzustaende bleiben der Animation trotzdem erhalten,
// weil der Scheduler sie aus den Polls davor ableitet).
let tickVersion = 0
let lastTickAt = 0
let trailTimer = null
let eventSource = null
const tickListeners = new Set()

function ensureEventSource() {
  if (eventSource || typeof EventSource === 'undefined') return
  try {
    eventSource = new EventSource('/api/events')
    const bump = (force = false) => {
      const now = Date.now()
      if (!force && now - lastTickAt < 800) {
        if (!trailTimer) {
          trailTimer = setTimeout(() => { trailTimer = null; bump(true) }, 800 - (now - lastTickAt))
        }
        return
      }
      if (trailTimer) { clearTimeout(trailTimer); trailTimer = null }
      lastTickAt = now
      tickVersion += 1
      try { window.__factoryEventTicks = tickVersion } catch { /* kein Fenster */ }
      for (const listener of tickListeners) listener(tickVersion)
    }
    // Nach (Wieder-)Verbindung einmal frisch laden: Replay-Frames selbst
    // animieren nichts, aber die Luecke seit dem Abriss muss abgeholt werden.
    eventSource.onopen = () => bump(true)
    eventSource.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data)
        if (payload?.replay) return
      } catch { /* kein JSON-Frame: trotzdem als Lebenszeichen werten */ }
      bump()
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

function useSource(path, enabled = true) {
  // Kein Timer fragt die Quelle ab: geladen wird beim Mount und bei
  // jedem echten SSE-Tick (siehe oben). Der fruehere Interval-Parameter
  // war nur noch Signatur ohne Wirkung — Name und Signatur sagen jetzt,
  // was geschieht.
  const tick = useEventTick()
  const [state, setState] = useState({ data: null, error: null, loading: true })
  const alive = useRef(true)
  const loadRef = useRef(null)
  const lastJson = useRef(null)
  useEffect(() => {
    alive.current = true
    if (!enabled || !path) { setState((prev) => ({ ...prev, loading: false })); return () => { alive.current = false } }
    const load = async () => {
      try {
        const data = await req(path)
        // Gleiche Daten, gleiche Identitaet: Ohne diesen Guard erzeugt jeder
        // Tick-Refetch ein neues Objekt, die ganze Anzeige rendert neu und
        // die Buehne flackert, auch wenn sich nichts geaendert hat.
        const serialized = JSON.stringify(data)
        if (alive.current && serialized !== lastJson.current) {
          lastJson.current = serialized
          setState({ data, error: null, loading: false })
        } else if (alive.current) {
          setState((prev) => (prev.error ? { data, error: null, loading: false } : prev))
        }
      } catch (error) {
        if (alive.current) setState((prev) => ({ data: prev.data, error: error.message, loading: false }))
      }
    }
    loadRef.current = load
    load()
    return () => { alive.current = false; loadRef.current = null }
  }, [path, enabled])
  // Der Tick loest nur einen Ladeversuch aus, statt den Effekt
  // abzurueissen: Zustand und Identitaet bleiben stabil, wenn die
  // Quelle unveraendert zurueckkommt.
  const lastTick = useRef(tick)
  useEffect(() => {
    if (tick === lastTick.current) return
    lastTick.current = tick
    loadRef.current?.()
  }, [tick])
  return state
}

const withSession = (path, sessionId) =>
  sessionId ? `${path}${path.includes('?') ? '&' : '?'}sessionId=${encodeURIComponent(sessionId)}` : path

export const useHealth = () => useSource('/api/health')
export const useStatus = (sessionId) => useSource(withSession('/api/status', sessionId))
// Globaler Bestand ohne Session-Filter: die Bühne spricht auch in einer
// frischen Sitzung aus dem, was wirklich da ist (Jobs/Agenten global).
export const useGlobalStatus = () => useSource('/api/status')
export const useProgression = () => useSource('/api/progression')
export const useCoins = () => useSource('/api/coins?limit=20')
export const useBoard = (sessionId) => useSource(withSession('/api/board', sessionId))
export const useForum = () => useSource('/api/forum?limit=12')
export const useAgents = () => useSource('/api/agents')
export const useEscalations = () => useSource('/api/escalations?state=open')

// Chat-Aufrufe gehoeren in den Adapter statt direkt in die Komponente:
// eine Fehlerform, ein Dedup-Verhalten, eine Stelle fuer Pfade.
export const getConfig = () => req('/api/config')
export const getGithubStatus = () => req('/api/github/status')
export const startGithubOauth = () => req('/api/github/oauth/start', { method: 'POST', body: JSON.stringify({}) })
export const importGithubGh = () => req('/api/github/connect/gh', { method: 'POST', body: JSON.stringify({}) })
export const logoutGithub = () => req('/api/github/logout', { method: 'POST', body: JSON.stringify({}) })
export const previewIntake = (task) => req('/api/intake/preview', { method: 'POST', body: JSON.stringify({ task }) })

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
  if (value === 'failed' || value === 'cancelled' || value === 'complete_with_errors') return 'fehler'
  return 'sonstig'
}

export function shortTime(value) {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
}
