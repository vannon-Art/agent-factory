// Sitzungs-Hook: einmal anlegen, merken, bei Bedarf erneuern. Aus NeuApp
// ausgelagert (eine Verantwortung, LOC-Grenze). Die ID liegt im
// localStorage und wird an Status/Board durchgereicht (session-scharf).
import { useEffect, useState } from 'react'
import { createSession } from './api.js'

const SESSION_KEY = 'factory.ui.session'

export function readSessionId() {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null') } catch { return null }
}

export function useSession(ready, onError) {
  const [sessionId, setSessionId] = useState(() => readSessionId())
  useEffect(() => {
    if (!ready || sessionId) return undefined
    let alive = true
    createSession('Chat ' + new Date().toLocaleDateString('de-DE'))
      .then((session) => {
        if (!alive || !session?.id) return
        setSessionId(session.id)
        try { localStorage.setItem(SESSION_KEY, JSON.stringify(session.id)) } catch { /* privater Modus */ }
      })
      .catch((error) => { if (alive) onError?.(error) })
    return () => { alive = false }
  }, [ready, sessionId, onError])
  return sessionId
}
