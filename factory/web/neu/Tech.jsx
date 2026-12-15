import React, { useEffect, useRef, useState } from 'react'
import { EXPERIMENTAL, GATE_SENTENCE } from '/ui/gate-policy.js'
import { req } from './api.js'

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

// Projektprofil + Testplan (Project Intelligence): das Profil entsteht
// deterministisch aus dem Dateisystem (kein Modellaufruf), der Plan aus
// den Arbeitskopie-Aenderungen, der Lauf ohne Shell mit strukturiertem
// Ergebnis. Fehler werden als Fehler gezeigt, nie als leere Flaeche.
function ProjectSection() {
  const [profile, setProfile] = useState(null)
  const [plan, setPlan] = useState(null)
  const [run, setRun] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    let alive = true
    req('/api/projects/profile')
      .then((data) => { if (alive) setProfile(data) })
      .catch((failure) => { if (alive) setError(failure.message) })
    return () => { alive = false }
  }, [])

  const makePlan = async () => {
    setBusy(true); setError(null); setRun(null)
    try { setPlan(await req('/api/projects/test-plan', { method: 'POST', body: JSON.stringify({}) })) }
    catch (failure) { setError(failure.message) } finally { setBusy(false) }
  }
  const execute = async () => {
    if (!plan?.id) return
    setBusy(true); setError(null)
    try { setRun(await req('/api/projects/test-plans/' + encodeURIComponent(plan.id) + '/run', { method: 'POST', body: JSON.stringify({}) })) }
    catch (failure) { setError(failure.message) } finally { setBusy(false) }
  }

  return (
    <section className="n-tech-policy" aria-label="Projektprofil und Testplan">
      <p><b>Projektprofil.</b>{' '}
        {profile ? `${profile.language} · ${profile.frameworks?.length ? profile.frameworks.join(', ') : 'kein Testframework erkannt'} · Testbefehl: ${profile.scripts?.test || 'keiner'} · ${profile.testFileCount ?? 0} Testdateien · ${profile.ciFiles?.length ?? 0} CI-Dateien` : error ? 'Profil nicht lesbar' : 'Lade Profil …'}
      </p>
      {error ? <p className="n-note n-note-bad" role="status">Projektprofil: {error}</p> : null}
      <div className="n-row">
        <button type="button" className="n-ghost" disabled={busy} onClick={makePlan}>Testplan aus Änderungen</button>
        <button type="button" className="n-primary" disabled={busy || !plan?.id} onClick={execute}>{busy ? 'Läuft …' : 'Plan ausführen'}</button>
      </div>
      {plan ? (
        <p className="n-note">
          Plan {plan.id}: Abdeckung <b>{plan.coverage}</b> · {plan.affectedTests?.length ?? 0} betroffene Tests · {plan.unmapped?.length ?? 0} ungemappt · Snapshot <code>{plan.snapshotHash}</code>
          {plan.unmapped?.length ? <> · ungemappt: {plan.unmapped.slice(0, 6).join(', ')}</> : null}
        </p>
      ) : null}
      {run ? (
        <p className="n-note" role="status">
          Lauf {run.runId}: <b>{run.status}</b> · {(run.results || []).map((entry) => entry.exitCode === null ? 'Fehler' : 'Exit ' + entry.exitCode).join(' · ') || 'keine Kommandos'}
        </p>
      ) : null}
      {run?.results?.[0]?.stderrTail ? <pre className="n-tech-raw-pre">{String(run.results[0].stderrTail).slice(-1200)}</pre> : null}
    </section>
  )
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
      <ProjectSection />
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
