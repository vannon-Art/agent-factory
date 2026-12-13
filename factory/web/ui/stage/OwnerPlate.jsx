import React from 'react'
import { identity } from '/ui/characters.js'
import { AgentFace } from '../agent/AgentFace.jsx'

// Der Besitzer ist eine Figur wie jede andere: gleiche Bildkette, gleicher
// Fallback. Kein direktes <img>, das bei fehlendem Asset als 404 endet.
export function OwnerPlate({ left, top, state = 'idle', busy = false, variant = 'auto' }) {
  const ident = identity('orchestrator')
  return (
    <div className="pn-owner" style={{ left, top }}>
      <span className="pn-owner-face" aria-hidden="true">
        <AgentFace role="orchestrator" state={state} variant={variant} />
      </span>
      <span className="pn-owner-copy">
        <b>{ident.name}</b>
        <i>Orchestrator</i>
        <em>{busy ? 'fuehrt den Lauf' : 'bereit'}</em>
      </span>
    </div>
  )
}
