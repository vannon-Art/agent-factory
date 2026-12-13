// Briefe als Uebertragungs-Visualisierung: neue Board-Kommentare und
// Delegationen fliegen als Papier ueber die Buehne. Der Text kommt aus dem
// Kommentar, nicht aus einer erfundenen Dramaturgie.
import React, { useEffect, useRef, useState } from 'react'
import { deriveLetters } from '/ui/l4-selectors.js'
import { useStoreSelector } from './useStoreSelector.js'

const LETTER_MS = 8200
const MAX_SEEN = 500

export function Letters({ store }) {
  const board = useStoreSelector(store, (state) => state.board)
  const boardLoaded = useStoreSelector(store, (state) => state.boardLoaded)
  const recentEvents = useStoreSelector(store, (state) => state.recentEvents)
  const guild = useStoreSelector(store, (state) => state.guild)
  const seen = useRef(new Set())
  const primed = useRef(false)
  const guildSeen = useRef(new Set())
  const guildPrimed = useRef(false)
  const timers = useRef(new Set())
  const [letters, setLetters] = useState([])

  const fly = (fresh) => {
    if (!fresh.length) return
    for (const letter of fresh) {
      const timer = setTimeout(() => {
        timers.current.delete(timer)
        setLetters((list) => list.filter((item) => item.key !== letter.key))
      }, LETTER_MS)
      timers.current.add(timer)
    }
    setLetters((list) => [...list, ...fresh].slice(-6))
  }

  useEffect(() => {
    // Erst wenn das Board wirklich geladen ist, darf geprimt werden. Kein
    // Timer: ein frueher Kommentar wird nicht mehr geschluckt.
    if (!boardLoaded) return
    const found = deriveLetters(board, recentEvents)

    if (!primed.current) {
      for (const letter of found) seen.current.add(letter.key)
      primed.current = true
      return
    }

    const fresh = found.filter((letter) => !seen.current.has(letter.key))
    for (const letter of fresh) seen.current.add(letter.key)
    if (seen.current.size > MAX_SEEN) {
      seen.current = new Set([...seen.current].slice(-MAX_SEEN))
    }
    fly(fresh)
  }, [board, boardLoaded, recentEvents])

  // Gilden-Briefe haengen nicht am Board: faellt das Board aus, sollen die
  // Status-Dialoge des Teams trotzdem ankommen. Eigenes Priming, damit der
  // erste echte Status nicht als alter Papierstapel durchs Bild fliegt.
  useEffect(() => {
    if (!guild) return
    const found = (guild.team || [])
      .filter((member) => member?.latest?.status)
      .map((member) => ({
        key: `guild:${member.id}:${member.latest.status}`,
        from: member.name,
        to: 'du',
        text: member.latest.status,
        kind: 'note',
      }))

    if (!guildPrimed.current) {
      for (const letter of found) guildSeen.current.add(letter.key)
      guildPrimed.current = true
      return
    }

    const fresh = found.filter((letter) => !guildSeen.current.has(letter.key))
    for (const letter of fresh) guildSeen.current.add(letter.key)
    if (guildSeen.current.size > MAX_SEEN) {
      guildSeen.current = new Set([...guildSeen.current].slice(-MAX_SEEN))
    }
    fly(fresh)
  }, [guild])

  useEffect(() => () => {
    for (const timer of timers.current) clearTimeout(timer)
    timers.current.clear()
  }, [])

  return (
    <div className="l4-letter-layer" aria-hidden="true">
      {letters.map((letter) => (
        <div className={'l4-letter is-' + letter.kind} key={letter.key}>
          <span className="l4-letter-flap" />
          <span className="l4-letter-route">{letter.from} <i>→</i> {letter.to}</span>
          <span className="l4-letter-text">{letter.text}</span>
        </div>
      ))}
    </div>
  )
}
