// Level-Popups: vergleicht den Progression-Snapshot mit dem letzten Stand und
// zeigt nur echte Aufstiege. Kein erfundener Fortschritt, keine Dauerfeier.
import React, { useEffect, useRef, useState } from 'react'
import { identity } from '/ui/characters.js'
import { deriveLevelUps } from '/ui/l4-selectors.js'
import { useStoreSelector } from './useStoreSelector.js'

const POPUP_MS = 4600

export function LevelPopup({ store }) {
  const progression = useStoreSelector(store, (state) => state.progression)
  const levels = useRef(new Map())
  const timers = useRef(new Set())
  const [popups, setPopups] = useState([])

  useEffect(() => {
    const { levels: nextLevels, raised } = deriveLevelUps(levels.current, progression)
    levels.current = nextLevels
    if (!raised.length) return
    const enriched = raised.map((item) => ({
      ...item,
      id: item.role + ':' + item.level + ':' + Date.now(),
    }))
    setPopups((list) => [...list, ...enriched].slice(-5))
    for (const popup of enriched) {
      const timer = setTimeout(() => {
        timers.current.delete(timer)
        setPopups((list) => list.filter((item) => item.id !== popup.id))
      }, POPUP_MS)
      timers.current.add(timer)
    }
  }, [progression])

  useEffect(() => () => {
    for (const timer of timers.current) clearTimeout(timer)
    timers.current.clear()
  }, [])

  return (
    <div className="l4-level-popups" aria-live="polite">
      {popups.map((popup) => {
        const info = identity(popup.role)
        return (
          <div className="l4-level-popup" key={popup.id}>
            <span className="l4-lp-glyph" aria-hidden="true">{info?.glyph || '◆'}</span>
            <span className="l4-lp-copy">
              <b>{info?.name || popup.role}</b>
              <span>Level {popup.level}</span>
            </span>
          </div>
        )
      })}
    </div>
  )
}
