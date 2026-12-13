import React, { useEffect, useMemo, useState } from 'react'
import { accentFor, avatarPersonaFor, poolIdFor } from '/ui/cast.js'
import { portraitArtSrc } from '/ui/agent-visuals.js'
import {
  AVATAR_AGENT_ID, agentById, avatarFallbackSrc, avatarStateSrc, stateById,
} from '/ui/avatar-manifest.js'

// Die Runtime kennt fuenf Health-Zustaende, das Manifest sechs Bildzustaende.
// Diese Tabelle ist die einzige Uebersetzung; ein unbekannter Zustand faellt
// auf `idle`, nicht auf ein erfundenes Bild.
const STATE_ALIASES = Object.freeze({
  running: 'active',
  verifying: 'review',
  healthy: 'done',
  blocked: 'failed',
  queued: 'waiting',
})

function normalizeState(state) {
  const id = String(state || 'idle')
  return STATE_ALIASES[id] || id
}

// P9: Avatar ist Asset, keine zweite Identitaet. Genau eine Figur (Shinon)
// hat einen Zustandsbranch; alle anderen Rollen bleiben beim Portraet. Der
// Zustandsbranch faellt bei jedem Fehler auf das Portraet und dann auf das
// Rollenbild zurueck. Es gibt keinen Fetch und keinen Rollen-Call.
export function Avatar({ role, state = 'idle', size = 22 }) {
  const key = String(role ?? '')
  const persona = avatarPersonaFor(key)
  const figure = persona?.id === AVATAR_AGENT_ID ? agentById(persona.id) : null
  const stateId = figure ? normalizeState(state) : null

  // Nur importierte Portraets anfordern. Ein fehlendes Pool-Bild ist ein
  // Zeichen, kein 404 im Netzwerk und kein geliehenes Gesicht.
  const ownPortrait = portraitArtSrc(poolIdFor(key))
  const candidates = useMemo(() => {
    const list = []
    if (figure) {
      const stateImage = avatarStateSrc(figure.id, stateId)
      if (stateImage) list.push(stateImage)
      list.push(avatarFallbackSrc(figure.id))
    }
    if (ownPortrait) list.push(ownPortrait)
    return [...new Set(list)]
  }, [key, figure, stateId, ownPortrait])

  const [attempt, setAttempt] = useState(0)
  const [failed, setFailed] = useState(!candidates.length)
  useEffect(() => {
    setAttempt(0)
    setFailed(!candidates.length)
  }, [candidates])

  const src = candidates[Math.min(attempt, candidates.length - 1)] || null
  const label = figure ? `${figure.name} · ${stateById(stateId).label}` : key
  const initials = String(figure?.name || key || '?').slice(0, 2).toUpperCase()
  const ring = accentFor(key)

  return (
    <span
      className={'avatar' + (size < 22 ? ' sm' : '')}
      style={{ '--ring': ring, width: `${size}px`, height: `${size}px` }}
      title={label}
      data-persona={figure?.name || undefined}
      data-state={stateId || undefined}
      data-fallback={attempt > 0 ? 'portrait' : undefined}
    >
      {failed || !src ? (
        <span className="avatar-glyph" aria-hidden="true">{initials}</span>
      ) : (
        <img
          src={src}
          alt=""
          width={size}
          height={size}
          loading="lazy"
          decoding="async"
          onError={() => {
            // Erst das naechste Bild, dann der Buchstaben-Fallback. Ein fehlendes
            // Asset ist kein Grund, ein kaputtes Bild zu zeigen.
            if (attempt < candidates.length - 1) setAttempt((current) => current + 1)
            else setFailed(true)
          }}
        />
      )}
    </span>
  )
}
