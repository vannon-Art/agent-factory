import React, { useEffect, useRef } from 'react'

// Der Technik-Schrank: Rohdaten der aktiven Ansicht, erst nach einem Klick.
// Kein zweiter Datenweg — er zeigt genau die Antworten, die die Ansicht liest.
export function Tech({ open, onClose, view, status, progression, board }) {
  const closeRef = useRef(null)
  useEffect(() => {
    if (open) closeRef.current?.focus()
    const onKey = (event) => { if (event.key === 'Escape' && open) onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null
  const payload = view === 'fusion'
    ? { quelle: '/api/progression', antwort: progression?.data || null, fehler: progression?.error || null }
    : view === 'forum'
      ? { quelle: '/api/board', antwort: board?.data || null, fehler: board?.error || null }
      : { quelle: '/api/status', antwort: status?.data || null, fehler: status?.error || null }

  return (
    <div className="n-tech" role="dialog" aria-modal="true" aria-label="Technik">
      <div className="n-tech-head">
        <strong>Technik · {view}</strong>
        <button ref={closeRef} type="button" onClick={onClose}>Schließen</button>
      </div>
      <pre>{JSON.stringify(payload, null, 2).slice(0, 40000)}</pre>
    </div>
  )
}
