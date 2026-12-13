import React, { useEffect, useRef, useState } from 'react'
import { SITUATION_META, STAGE_PROPS, normalizeSituation, propSrc, roomFullSrc, roomSrc } from '../assets.js'

const WIPE_MS = 1150

// Der Raum ist eine eigene Ebene unter allem, was gezeichnet wird. Er traegt
// keine Daten und keine Knoepfe: nur Licht, Moebel und die Requisiten, die sich
// bewegen duerfen. Faellt eine Buehnenfassung aus, bleibt die 16:9-Fassung
// sichtbar; faellt auch die aus, bleibt die Flaeche leer statt falsch.
export function RoomStage({ situation = 'morning', reducedMotion = false }) {
  const current = normalizeSituation(situation)
  const [broken, setBroken] = useState(() => new Set())
  const [wipeKey, setWipeKey] = useState(0)
  const previous = useRef(current)

  useEffect(() => {
    if (previous.current === current) return undefined
    previous.current = current
    if (reducedMotion) return undefined
    setWipeKey((key) => key + 1)
    return undefined
  }, [current, reducedMotion])

  const candidates = [roomSrc(current), roomFullSrc(current)]
  const source = candidates.find((src) => !broken.has(src)) || null
  const meta = SITUATION_META[current]
  const markBroken = (src) => setBroken((set) => {
    const next = new Set(set)
    next.add(src)
    return next
  })

  return (
    <div
      className={'pn-room' + (wipeKey && !reducedMotion ? ' has-wipe' : '')}
      data-situation={current}
      data-room={source ? 'live' : 'empty'}
    >
      {source ? (
        <img
          className="pn-room-img"
          src={source}
          alt=""
          aria-hidden="true"
          draggable="false"
          style={{ filter: meta?.filter || 'none' }}
          onError={() => markBroken(source)}
        />
      ) : null}
      <div className="pn-room-props" aria-hidden="true">
        {STAGE_PROPS.map((prop) => (
          <img
            key={prop.id}
            className={prop.className}
            src={propSrc(prop.id)}
            alt=""
            draggable="false"
            style={{ height: prop.height }}
            onError={(event) => { event.currentTarget.style.display = 'none' }}
          />
        ))}
      </div>
      {wipeKey && !reducedMotion ? <div className="pn-room-wipe" key={wipeKey} /> : null}
      <div className="pn-room-veil" aria-hidden="true" />
    </div>
  )
}

export { WIPE_MS }
