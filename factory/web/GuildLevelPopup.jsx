// Level-Popups fuer Gilden-Identitaeten. Verglichen wird nur der Team-Snapshot;
// ein neuer Rang ohne Level-Aufstieg ist kein Popup.
import React, { useEffect, useRef, useState } from 'react'
import { useStoreSelector } from './useStoreSelector.js'

const POPUP_MS = 4600

export function GuildLevelPopup({ store }) {
  const team = useStoreSelector(store, (state) => state.guild?.team || [])
  const levels = useRef(new Map())
  const primed = useRef(false)
  const timers = useRef(new Set())
  const [popups, setPopups] = useState([])

  useEffect(() => {
    if (!team.length) return
    const raised = []
    const next = new Map()
    for (const member of team) {
      const level = Number(member.level) || 1
      next.set(member.key, level)
      const previous = levels.current.get(member.key)
      if (primed.current && previous !== undefined && level > previous) {
        raised.push({ ...member, level })
      }
    }
    levels.current = next
    if (!primed.current) {
      primed.current = true
      return
    }
    if (!raised.length) return
    const enriched = raised.map((member) => ({
      ...member,
      popupId: `${member.id}:${member.level}:${Date.now()}`,
    }))
    setPopups((list) => [...list, ...enriched].slice(-5))
    for (const popup of enriched) {
      const timer = setTimeout(() => {
        timers.current.delete(timer)
        setPopups((list) => list.filter((item) => item.popupId !== popup.popupId))
      }, POPUP_MS)
      timers.current.add(timer)
    }
  }, [team])

  useEffect(() => () => {
    for (const timer of timers.current) clearTimeout(timer)
    timers.current.clear()
  }, [])

  return (
    <div className="l4-level-popups" aria-live="polite">
      {popups.map((popup) => (
        <div className="l4-level-popup is-guild" key={popup.popupId}>
          <span className="l4-lp-copy">
            <b>{popup.name}</b>
            <span>Level {popup.level} · {popup.roleLabel || popup.role}</span>
          </span>
        </div>
      ))}
    </div>
  )
}
