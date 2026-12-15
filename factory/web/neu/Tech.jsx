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

// Lesbare Zusammenfassung je Quelle, bevor das rohe JSON kommt: Die
// Wand aus 60k Zeichen war korrekt, aber ohne Einstieg wertlos. Gezeigt
// werden nur Zahlen, die in der Antwort selbst stehen.
function sourceSummary(entry) {
  const answer = entry?.antwort
  if (!answer) return entry?.fehler ? `Fehler: ${entry.fehler}` : 'keine Antwort'
  if (Array.isArray(answer)) return `${answer.length} Einträge`
  const bits = []
  if (Array.isArray(answer.jobs)) bits.push(`${answer.jobs.length} Jobs`)
  if (Array.isArray(answer.agents)) bits.push(`${answer.agents.length} Agenten`)
  if (answer.swarm) bits.push(`${answer.swarm.totalXp ?? 0} XP gesamt`)
  const roleCount = answer.roles && !Array.isArray(answer.roles) ? Object.keys(answer.roles).length : 0
  if (roleCount) bits.push(`${roleCount} Rolle${roleCount === 1 ? '' : 'n'} mit Fortschritt`)
  return bits.join(' · ') || 'Antwort vorhanden'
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
      <ul className="n-tech-sources" aria-label="Quellen-Zusammenfassung">
        {payload.quellen.map((entry) => (
          <li key={entry.pfad}><code>{entry.pfad}</code><span>{sourceSummary(entry)}</span></li>
        ))}
      </ul>
      <details className="n-tech-raw">
        <summary>Rohdaten als JSON</summary>
        <pre>{JSON.stringify(payload, null, 2).slice(0, 60000)}</pre>
      </details>
    </div>
  )
}
