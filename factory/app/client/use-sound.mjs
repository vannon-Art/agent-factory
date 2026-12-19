// Kleiner Hook: Ton-Schalter mit localStorage und einem Sound-Player.
// Standard ist aus; der Nutzer schaltet den Ton bewusst ein.
import { useEffect, useRef, useState } from 'react'
import { createSoundPlayer } from './sound-player.mjs'

const SOUND_KEY = 'factory.sound'
function readSoundOn() {
  try { return window.localStorage.getItem(SOUND_KEY) === 'on' } catch { return false }
}

export function useSound() {
  const [soundOn, setSoundOn] = useState(readSoundOn)
  const ref = useRef(null)
  if (!ref.current) ref.current = createSoundPlayer({ enabled: readSoundOn() })
  useEffect(() => {
    ref.current.setEnabled(soundOn)
    try { window.localStorage.setItem(SOUND_KEY, soundOn ? 'on' : 'off') } catch { /* Speicher gesperrt */ }
  }, [soundOn])
  return { soundOn, toggleSound: () => setSoundOn((prev) => !prev), sound: ref.current }
}
