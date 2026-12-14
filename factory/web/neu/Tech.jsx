import React, { useEffect, useRef } from 'react'

// Der Technik-Schrank: Rohdaten der vier gelesenen Endpunkte, erst nach einem
// Klick. Er zeigt die Antworten, die die Ansichten lesen, und nie Schlüssel.
export function Tech({ open, onClose, view, status, progression, board, guild }) {
  const closeRef = useRef(null)
  const panelRef = useRef(null)
  const openedAt = useRef(new Date().toISOString())
  const returnTo = useRef(null)
  const closeHandler = useRef(onClose)
  closeHandler.current = onClose

  useEffect(() => {
    if (!open) return undefined
    openedAt.current = new Date().toISOString()
    returnTo.current = document.activeElement
    closeRef.current?.focus()
    const onKey = (event) => {
      if (event.key === 'Escape') { event.preventDefault(); closeHandler.current?.() }
      if (event.key !== 'Tab') return
      // Ein aria-modal-Dialog, der den Fokus nicht hält, ist eine Behauptung.
      const nodes = [...(panelRef.current?.querySelectorAll('button, [href], input, select, textarea, pre[tabindex], [tabindex]:not([tabindex="-1"])') || [])]
        .filter((node) => !node.disabled && node.getClientRects().length > 0)
      if (!nodes.length) return
      const first = nodes[0]
      const last = nodes[nodes.length - 1]
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      if (returnTo.current?.isConnected) returnTo.current.focus()
    }
  }, [open])

  if (!open) return null
  const payload = {
    ansicht: view,
    gelesen: openedAt.current,
    status: { quelle: '/api/status', antwort: status?.data || null, fehler: status?.error || null },
    progression: { quelle: '/api/progression', antwort: progression?.data || null, fehler: progression?.error || null },
    forum: { quelle: '/api/board', antwort: board?.data || null, fehler: board?.error || null },
    gilde: { quelle: '/api/guild', antwort: guild?.data || null, fehler: guild?.error || null },
  }
  const text = JSON.stringify(payload, null, 2)
  const cut = text.length > 60000

  return (
    <div className="x-tech" id="x-tech" ref={panelRef} role="dialog" aria-modal="true" aria-label="Technik">
      <div className="x-tech-head">
        <strong>Technik · {view}</strong>
        <button ref={closeRef} type="button" onClick={onClose}>Schließen</button>
      </div>
      <p className="x-tech-note">
        Rohdaten von Status, Progression, Forum und Gilde. Keine Schlüsselwerte, keine erfundenen Zahlen.
        {cut ? ' Die Anzeige ist bei 60.000 Zeichen gekürzt.' : ''}
      </p>
      <pre tabIndex={0}>{cut ? text.slice(0, 60000) : text}</pre>
    </div>
  )
}
