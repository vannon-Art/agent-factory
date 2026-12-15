import React, { useEffect, useRef } from 'react'
import { EXPERIMENTAL, GATE_SENTENCE } from '/ui/gate-policy.js'

// Der Technik-Schrank: Rohdaten der aktiven Ansicht, erst nach einem Klick.
// Kein zweiter Datenweg — er zeigt genau die Antworten, die die Ansicht liest.
const SOURCES = {
  chat: ['/api/status', '/api/progression'],
  quests: ['/api/status'],
  figures: ['/api/progression', '/api/agents'],
  fusion: ['/api/progression'],
  forum: ['/api/board', '/api/forum'],
}

export function Tech({ open, onClose, view, status, progression, board, forum, agents, health }) {
  const closeRef = useRef(null)
  useEffect(() => {
    if (open) closeRef.current?.focus()
    const onKey = (event) => { if (event.key === 'Escape' && open) onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null
  const answer = (path) => {
    if (path === '/api/status') return { antwort: status?.data || null, fehler: status?.error || null }
    if (path === '/api/progression') return { antwort: progression?.data || null, fehler: progression?.error || null }
    if (path === '/api/board') return { antwort: board?.data || null, fehler: board?.error || null }
    if (path === '/api/forum') return { antwort: forum?.data || null, fehler: forum?.error || null }
    if (path === '/api/agents') return { antwort: agents?.data || null, fehler: agents?.error || null }
    return { antwort: null, fehler: 'unbekannte Quelle' }
  }
  const payload = {
    ansicht: view,
    quellen: (SOURCES[view] || []).map((path) => ({ pfad: path, ...answer(path) })),
    gesundheit: health?.data || null,
  }

  return (
    <div className="n-tech" role="dialog" aria-modal="true" aria-label="Technik">
      <div className="n-tech-head">
        <strong>Technik · {view}</strong>
        <button ref={closeRef} type="button" className="n-primary" onClick={onClose}>Schließen</button>
      </div>
      <section className="n-tech-policy" aria-label="Prüfpolitik">
        <p><b>Prüfpolitik.</b> {GATE_SENTENCE}</p>
        <ul>
          {EXPERIMENTAL.map((entry) => (
            <li key={entry.id}><span className="n-exp-badge">Experimentell</span> <b>{entry.label}</b> — {entry.why}</li>
          ))}
        </ul>
        <p className="n-note">Alles andere ist fail-closed: rot heißt rot, auch auf <code>main</code>.</p>
      </section>
      <pre>{JSON.stringify(payload, null, 2).slice(0, 60000)}</pre>
    </div>
  )
}
