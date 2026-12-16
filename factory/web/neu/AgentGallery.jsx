import React, { useEffect, useRef, useState } from 'react'

// Bildergalerie der Charakter-Karte: echte Store-Bilder, fehlende Bilder
// bleiben als benannter Platzhalter sichtbar. Eigene Komponente, damit
// AgentCard unter der LOC-Grenze bleibt und die Galerie getrennt pruefbar ist.
export function Gallery({ tiles }) {
  const [index, setIndex] = useState(0)
  const [broken, setBroken] = useState({})
  const swipe = useRef(null)
  const tile = tiles[index]
  const step = (delta) => setIndex((value) => (value + delta + tiles.length) % tiles.length)
  // Bilder vorladen, damit das Wechseln nicht ruckelt. Fehlt eins, bleibt
  // der Platzhalter; ein kaputtes Bild wird nie als Figur gezeigt.
  useEffect(() => {
    for (const entry of tiles) {
      if (!entry.src) continue
      const image = new Image()
      image.decoding = 'async'
      image.src = entry.src
    }
  }, [tiles])
  const onDown = (event) => { swipe.current = { x: event.clientX, y: event.clientY } }
  const onUp = (event) => {
    const start = swipe.current
    swipe.current = null
    if (!start) return
    const dx = event.clientX - start.x
    const dy = event.clientY - start.y
    if (Math.abs(dx) < 36 || Math.abs(dx) < Math.abs(dy)) return
    step(dx < 0 ? 1 : -1)
  }
  return (
    <section className="n-card-gallery" aria-label="Bilder der Figur">
      <div className="n-shot" onPointerDown={onDown} onPointerUp={onUp}>
        {tile.src && !broken[tile.key]
          ? <img key={tile.key} src={tile.src} alt={tile.caption} loading="lazy" decoding="async" onError={() => setBroken((prev) => ({ ...prev, [tile.key]: true }))} />
          : (
            <div className="n-shot-missing" role="img" aria-label={tile.situation + ': kein Bild im Store'}>
              <span className="n-shot-mark" aria-hidden="true">◍</span>
              <b>{tile.situation}</b>
              <p>{tile.missing || tile.caption}</p>
            </div>
          )}
        <span className="n-shot-tag">{tile.situation}</span>
      </div>
      <div className="n-shot-bar">
        <button type="button" className="n-ghost n-shot-step" onClick={() => step(-1)} aria-label="Vorheriges Bild">‹</button>
        <span className="n-shot-note">{tile.caption}</span>
        <button type="button" className="n-ghost n-shot-step" onClick={() => step(1)} aria-label="Nächstes Bild">›</button>
      </div>
      <div className="n-shot-dots" role="tablist" aria-label="Bild wählen">
        {tiles.map((entry, position) => (
          <button
            key={entry.key}
            type="button"
            role="tab"
            aria-selected={position === index}
            className={'n-dot' + (position === index ? ' is-on' : '')}
            onClick={() => setIndex(position)}
          >{entry.situation}</button>
        ))}
      </div>
    </section>
  )
}
