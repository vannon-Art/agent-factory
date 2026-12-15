// Recorder-Hook: Klick-Aufzeichnung nur mit ?record=1 in der URL.
// Aus NeuApp ausgelagert, damit die Shell unter der LOC-Grenze bleibt und der
// Recorder ein eigenes Modul mit einer Verantwortung ist. Kein Autoplay,
// kein Tracking — das Skript entsteht nur lokal im Browser, ohne Eingabewerte.
import { useCallback, useEffect, useRef, useState } from 'react'
import { recorderEnabled, startRecorder, readRecordedScript } from './recorder.mjs'

export function useRecorder() {
  const [recording, setRecording] = useState(() => recorderEnabled(typeof window !== 'undefined' ? window.location.search : ''))
  const [recordCount, setRecordCount] = useState(0)
  const recorderRef = useRef(null)

  useEffect(() => {
    if (!recording) return undefined
    recorderRef.current = startRecorder({ onAction: (_a, rows) => setRecordCount(rows.length) })
    return () => { recorderRef.current?.stop(); recorderRef.current = null }
  }, [recording])

  const toggleRecording = useCallback(() => {
    // Nur stoppen geht per Knopf. Starten geht ausschliesslich ueber
    // ?record=1 — sonst waere die Aktivierung ueber die UI doch erreichbar
    // und die URL-Geste nur Dekoration.
    setRecording((on) => {
      if (!on) return on
      setRecordCount(0)
      return false
    })
  }, [])

  const downloadScript = useCallback(() => {
    const script = recorderRef.current?.script() || readRecordedScript()
    if (!script) return
    const blob = new Blob([script], { type: 'text/javascript' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'ui-markierung.spec.js'
    a.click()
    URL.revokeObjectURL(url)
  }, [])

  return { recording, recordCount, toggleRecording, downloadScript }
}
