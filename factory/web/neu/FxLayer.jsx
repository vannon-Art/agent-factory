import React, { useState } from 'react'
import { fxAsset } from './assets.js'

// Effekte: PNGs aus factory-assets, zentral geladen und wiederverwendet. Nur
// aktive Scheduler-Records mit fx, nie ein Effekt pro Renderframe. Fehlt das
// Bild, zeichnet der zulaessige CSS-Punkte-Fallback mit derselben Dauer.
export function FxLayer({ animations = [], reduced = false, lowPower = false }) {
  const [failed, setFailed] = useState(null)
  if (reduced || lowPower) return null
  const active = animations.filter((entry) => entry.fx && !entry.cancelledAt && entry.motion !== 'static')
  if (!active.length) return null
  return (
    <div className="n-fx" aria-hidden="true">
      {active.map((entry) => {
        const asset = fxAsset(entry.fx.kind)
        if (!asset) return null
        const duration = Number.isFinite(entry.durationMs) && entry.durationMs > 0 ? entry.durationMs : 620
        if (failed === asset.src) {
          const spots = [-32, -18, -6, 8, 20, 34]
          return (
            <React.Fragment key={entry.eventId}>
              {spots.map((x, index) => (
                <i
                  key={entry.eventId + index}
                  style={{
                    left: `calc(50% + ${x}%)`,
                    '--fx-color': entry.fx.color,
                    '--fx-x': x + 'px',
                    animationDelay: index * 60 + 'ms',
                    animationDuration: duration + 'ms',
                  }}
                />
              ))}
            </React.Fragment>
          )
        }
        return (
          <img
            key={entry.eventId}
            className={'n-fx-img n-fx-' + entry.fx.kind}
            src={asset.src}
            alt=""
            draggable={false}
            style={{ '--fx-color': entry.fx.color, '--fx-duration': duration + 'ms' }}
            onError={() => setFailed(asset.src)}
          />
        )
      })}
    </div>
  )
}
