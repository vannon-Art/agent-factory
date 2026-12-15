import React, { useEffect, useRef } from 'react'

// Einstellungen: Bewegung, Sound, Haptik. Jede Einstellung wirkt sofort und
// wird gespeichert. Technik (Rohdaten) bleibt getrennt dahinter.
export function Settings({ open, onClose, settings, onChange, onRestartOnboarding }) {
  const closeRef = useRef(null)
  useEffect(() => {
    if (open) closeRef.current?.focus()
    const onKey = (event) => { if (event.key === 'Escape' && open) onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null
  return (
    <div className="n-tech" role="dialog" aria-modal="true" aria-label="Einstellungen">
      <div className="n-tech-head">
        <strong>Einstellungen</strong>
        <button ref={closeRef} type="button" className="n-primary" onClick={onClose}>Schließen</button>
      </div>
      <div className="n-settings">
        <section className="n-card">
          <h3>Bewegung</h3>
          <p className="n-empty">Systemwunsch oder eigene Wahl. Reduziert schaltet Schleifen und Partikel ab.</p>
          <div className="n-chips" role="radiogroup" aria-label="Bewegung">
            {[['auto', 'Automatisch'], ['reduced', 'Reduziert'], ['full', 'Voll']].map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={settings.motion === value}
                className={'n-ghost' + (settings.motion === value ? ' is-on' : '')}
                onClick={() => onChange({ motion: value })}
              >{label}</button>
            ))}
          </div>
        </section>
        <section className="n-card">
          <h3>Sound</h3>
          <p className="n-empty">Töne nur nach deiner Geste, nie automatisch. Jede Sound-Info steht auch sichtbar in der UI.</p>
          <button
            type="button"
            className={'n-ghost' + (settings.sound ? ' is-on' : '')}
            aria-pressed={settings.sound}
            onClick={() => onChange({ sound: !settings.sound })}
          >{settings.sound ? 'Sound an' : 'Sound aus'}</button>
        </section>
        <section className="n-card">
          <h3>Haptik</h3>
          <p className="n-empty">Kurzes Vibrieren bei Ereignissen. Standard: aus.</p>
          <button
            type="button"
            className={'n-ghost' + (settings.haptik ? ' is-on' : '')}
            aria-pressed={settings.haptik}
            onClick={() => onChange({ haptik: !settings.haptik })}
          >{settings.haptik ? 'Haptik an' : 'Haptik aus'}</button>
        </section>
        <section className="n-card">
          <h3>Einführung</h3>
          <p className="n-empty">Die Figuren stellen sich vor, die erste Quest ist geführt. Jederzeit wiederholbar.</p>
          <button type="button" className="n-ghost" onClick={onRestartOnboarding}>Einführung erneut zeigen</button>
        </section>
      </div>
    </div>
  )
}
