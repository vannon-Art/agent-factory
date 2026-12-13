import React from 'react'
import { iconForRole } from '/ui/agent-icons.js'

// Ein Rollenzeichen, kein Gesicht. Der Zustand faerbt den Ring, das Zeichen
// bleibt ruhig. Wer kein Portraet-Asset hat, verliert dadurch keine Identitaet
// und bekommt auch kein fremdes Gesicht geliehen.
export function AgentIcon({ role, state = 'idle', className = '', title = '' }) {
  const icon = iconForRole(role)
  const classes = ['agent-icon', className].filter(Boolean).join(' ')
  return (
    <svg
      className={classes}
      viewBox="0 0 24 24"
      role={title ? 'img' : undefined}
      aria-label={title || undefined}
      aria-hidden={title ? undefined : 'true'}
      data-icon={icon.id}
      data-state={state}
      data-fallback={icon.fallback ? '1' : undefined}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {icon.paths.map((d, index) => <path key={index} d={d} />)}
    </svg>
  )
}
