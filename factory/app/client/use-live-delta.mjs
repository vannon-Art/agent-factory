// Hebt geaenderte Karten kurz hervor (Mikro-Delta) und laesst identische
// Folge-Zustaende still: der erste Snapshot pulsiert nie, nur echte Wechsel.
import { useEffect, useRef, useState } from 'react'
import { LIVE_DELTA_MS, changedIds, signaturesOf } from './live-deltas.mjs'

export function useLiveDelta(items, signatureOf) {
  const previous = useRef(null)
  const [flash, setFlash] = useState(() => new Set())
  useEffect(() => {
    const next = signaturesOf(items, signatureOf)
    const before = previous.current
    previous.current = next
    if (!before) return undefined
    const changed = changedIds(before, items, signatureOf)
    if (changed.length === 0) return undefined
    setFlash(new Set(changed))
    const timer = setTimeout(() => setFlash(new Set()), LIVE_DELTA_MS)
    return () => clearTimeout(timer)
  }, [items, signatureOf])
  return flash
}
