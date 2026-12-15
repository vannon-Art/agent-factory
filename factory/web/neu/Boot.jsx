import React from 'react'
import { CORE, portraitSrc } from '../../ui/cast.js'

// Boot-Screen: Kernfiguren und Daemon-Status, bis die App bereit ist.
// Die Schriften werden im Boot der App mit abgewartet (document.fonts),
// damit die Bühne nicht beim Font-Swap flackert.
export function Boot({ health, onRetry }) {
  const caption = health.error
    ? 'Daemon antwortet nicht: ' + health.error
    : health.data
      ? `Daemon verbunden · Port ${health.data.port ?? 'unbekannt'} · Datenbank ${health.data.db ? 'geöffnet' : 'unbekannt'}`
      : 'Daemon wird geprüft …'
  return (
    <div className="n-boot" role="status" aria-live="polite">
      <div className="n-boot-stage">
        {CORE.map((entry, index) => (
          <div key={entry.id} className="n-boot-figure" style={{ animationDelay: 90 * index + 'ms' }}>
            <img src={portraitSrc(entry.role)} alt="" width={67} height={67} />
            <span>{entry.name}</span>
          </div>
        ))}
      </div>
      <div className="n-boot-caption">
        <strong>Werkstatt</strong>
        <p>{caption}</p>
        {health.error ? <button type="button" className="n-primary" onClick={onRetry}>Erneut versuchen</button> : null}
      </div>
    </div>
  )
}
