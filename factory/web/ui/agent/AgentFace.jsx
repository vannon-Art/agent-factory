import React, { useEffect, useMemo, useState } from 'react'
import { resolveAgentVisual } from '/ui/agent-visuals.js'
import { stateCutForPool } from '../assets.js'
import { AgentIcon } from '../../AgentIcon.jsx'

// Gesicht oder Zeichen: die Kette Zustandsbild -> Portraet -> Zeichen verliert
// kein Bild, wenn eine Datei fehlt, und zeigt nie das Gesicht einer anderen
// Rolle. Die Komponente kennt nur ihre vier Eingaben; Position und Klick
// bleiben Sache der Buehne.
export function AgentFace({ role, pool = null, state = 'idle', variant = 'auto' }) {
  const visual = useMemo(() => resolveAgentVisual(role, pool, variant), [role, pool, variant])
  const candidates = useMemo(() => {
    if (visual.variant !== 'auto') return visual.face ? [visual.face] : []
    return [stateCutForPool(pool, state), visual.face].filter(Boolean)
  }, [pool, state, visual])
  const [attempt, setAttempt] = useState(0)
  const key = candidates.join('|')
  useEffect(() => { setAttempt(0) }, [key])
  const src = candidates[attempt]
  return (
    <span className="pn-face" data-face={src ? 'art' : 'icon'} data-variant={visual.variant}>
      {src
        ? <img src={src} alt="" draggable="false" onError={() => setAttempt((value) => value + 1)} />
        : <AgentIcon role={role} state={state} className="pn-face-icon" />}
      <span className={'pn-state-dot is-' + state} aria-hidden="true" />
    </span>
  )
}
