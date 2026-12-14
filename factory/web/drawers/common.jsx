import React from 'react'
import { nameFor } from '/ui/cast.js'
import { customFxShapePath, normalizeAnimSpec } from '/ui/progression.js'
import { Avatar } from '../Avatar.jsx'
export function SkillAnimPreview({ spec, craftedBy }) {
  const anim = normalizeAnimSpec(spec)
  const shapeD = customFxShapePath(anim.auraShape, 12, 12, 8.5)
  return (
    <div
      className={`skill-fx-preview preset-${anim.preset}`}
      style={{ '--fx-c1': anim.primaryColor, '--fx-c2': anim.secondaryColor, '--fx-dur': `${anim.durationMs}ms` }}
    >
      <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" style={{ flex: 'none' }}>
        {shapeD ? (
          <path d={shapeD} fill="none" stroke={anim.primaryColor} strokeWidth="2" />
        ) : (
          <circle cx="12" cy="12" r="8" fill="none" stroke={anim.primaryColor} strokeWidth="2" />
        )}
        <circle cx="12" cy="12" r="3" fill={anim.secondaryColor} />
      </svg>
      <span>{anim.label} ({anim.preset})</span>
      {craftedBy === 'outjob_model' ? <span className="skill-outjob-tag">Outjob</span> : null}
    </div>
  )
}
export function DossierHead({ role, owner }) {
  return (
    <div className="dossier">
      <Avatar role={role} size={46} />
      <div>
        <span className="dossier-name">{nameFor(role)}</span>
        {owner ? <span className="dossier-role">Geführt von {nameFor(owner)}</span> : null}
      </div>
    </div>
  )
}
