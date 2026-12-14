import React, { useEffect, useMemo, useState } from 'react'
import { portraitArtSrc } from '/ui/agent-visuals.js'
import { AgentIcon } from '../../AgentIcon.jsx'

// Eine Büste für jede Rolle, dieselbe Größe, derselbe Bodenkontakt.
//
// Die Bühne mischt keine Ganzkörper-Cutouts mit kleinen Zeichen. Die 30
// Store-Porträts tragen die Figur; Zustand und Bewegung kommen aus CSS.
// Das Fokuspanel zeigt für die vier Kernfiguren zusätzlich die echten
// Zustands-Cutouts. Fehlt ein Porträt, bleibt das Rollenzeichen als ehrlicher
// letzter Fallback.
export function AgentSprite({ role, pool, state = 'idle', alt = '', forceIcon = false, silhouette = false }) {
  const portrait = useMemo(() => portraitArtSrc(pool), [pool])
  const [failed, setFailed] = useState(false)
  useEffect(() => { setFailed(false) }, [portrait])

  // Jenova hat keinen Lock. Wenn das Prototyp-Portraet ausfaellt, bleibt
  // eine neutrale Silhouette statt eines geliehenen Gesichts.
  if (failed && silhouette && !forceIcon) {
    return <span className="bureau-silhouette" data-role={role} aria-hidden="true" />
  }

  if (forceIcon || !portrait || failed) {
    return (
      <span className="bureau-icon-figure" data-role={role}>
        <AgentIcon role={role} state={state} title={alt || undefined} />
      </span>
    )
  }

  return (
    <img
      className="bureau-sprite is-bust"
      data-state={state}
      src={portrait}
      alt={alt}
      draggable="false"
      decoding="async"
      onError={() => setFailed(true)}
    />
  )
}
