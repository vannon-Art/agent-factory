import React, { useEffect, useRef, useState } from 'react'
import { EXPERIMENTAL, GATE_SENTENCE } from '/ui/gate-policy.js'
import { getProviders, req, getGithubStatus, startGithubOauth, importGithubGh, logoutGithub } from './api.js'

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

// Arbeitsmuster (Habit Skills): Kandidaten bleiben unverifiziert, bis
// echte Bestaetigungen und eine Evidenz-Notiz vorliegen. Die
// Skillset-Erstellung fragt vorher ausdruecklich und zeigt die
// Kostenwarnung; die lokale Quellenanalyse loest hier keinen
// Modellaufruf aus.
function HabitsSection() {
  const [patterns, setPatterns] = useState([])
  const [warning, setWarning] = useState('')
  const [scope, setScope] = useState('fast')
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const load = async () => {
    try {
      const data = await req('/api/habits')
      setPatterns(data.patterns || [])
      setWarning(data.warning || '')
      setError(null)
    } catch (failure) { setError(failure.message) }
  }
  useEffect(() => { void load() }, [])

  const act = async (path, body) => {
    setBusy(true); setError(null)
    try { await req(path, { method: 'POST', body: JSON.stringify(body) }); await load() }
    catch (failure) { setError(failure.message) } finally { setBusy(false) }
  }

  return (
    <section className="n-tech-policy" aria-label="Arbeitsmuster">
      <p><b>Arbeitsmuster.</b> {patterns.length ? `${patterns.length} Muster · ${patterns.filter((p) => p.verified).length} verifiziert — Kandidaten sind unverifiziert, bis echte Bestätigungen vorliegen.` : 'Noch keine Muster erkannt.'}</p>
      <div className="n-row">
        <button type="button" className="n-ghost" disabled={busy} onClick={() => act('/api/habits/precalibrate', {})}>Precalibration</button>
        <label className="n-check">
          <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
          Skillset erlaubt
        </label>
        <select aria-label="Analyseumfang" value={scope} onChange={(event) => setScope(event.target.value)}>
          <option value="fast">Fast</option>
          <option value="deep">Deep</option>
          <option value="full">Full</option>
        </select>
        <button type="button" className="n-primary" disabled={busy || !consent} onClick={() => act('/api/habits/skillset', { scope, consent: true })}>Skillset anlegen</button>
      </div>
      {warning ? <p className="n-note">{warning}</p> : null}
      {error ? <p className="n-note n-note-bad" role="status">{error}</p> : null}
      {patterns.length ? (
        <ul className="n-ws-list">
          {patterns.slice(0, 10).map((pattern) => (
            <li key={pattern.id}>
              <div>
                <b>{pattern.name}</b>
                <span>{pattern.verified ? 'verifiziert' : 'Kandidat'} · {pattern.source} · {pattern.ticker.occurrences}× gesehen · Schwelle {pattern.ticker.effectiveThreshold} · Herkunft {pattern.provenance?.kind || 'unbekannt'}</span>
              </div>
              {!pattern.verified ? (
                <button type="button" className="n-ghost" disabled={busy} onClick={() => act('/api/habits/' + encodeURIComponent(pattern.id) + '/verify', { note: 'manuell aus der Technik-Ansicht geprüft' })}>Verifizieren</button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}

// GitHub-Verbindung: Das Backend haelt OAuth-Start/Callback, gh-Import und
// Disconnect in lib/github (Routen /api/github/*). Diese Flaeche zeigt nur
// den ehrlichen Verbindungsstand: nicht konfiguriert heisst fehlende
// Client-Credentials in der Server-Umgebung, nie ein stiller Ersatz.
function GithubSection() {
  const [status, setStatus] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [note, setNote] = useState('')

  const load = async () => {
    try { setStatus(await getGithubStatus()); setError(null) }
    catch (failure) { setError(failure.message) }
  }
  useEffect(() => { void load() }, [])

  const act = async (run) => {
    setBusy(true); setError(null); setNote('')
    try { return await run() }
    catch (failure) { setError(failure.message); return null }
    finally { setBusy(false) }
  }
  const connectOauth = async () => {
    const started = await act(startGithubOauth)
    if (started?.url) {
      window.open(started.url, '_blank', 'noopener')
      setNote('Im neuen Fenster GitHub freigeben, danach hier den Status neu laden.')
    }
  }
  const importGh = async () => {
    if (await act(importGithubGh)) { setNote('gh-Sitzung wurde übernommen.'); await load() }
  }
  const disconnect = async () => {
    if (await act(logoutGithub)) { setNote('GitHub-Verbindung getrennt.'); await load() }
  }

  const repos = Array.isArray(status?.repos) ? status.repos : []
  return (
    <section className="n-tech-policy" aria-label="GitHub-Verbindung">
      <p>
        <b>GitHub.</b>{' '}
        {!status && !error ? 'Verbindungsstand wird gelesen …'
          : status?.connected ? `Verbunden als ${status.login || 'unbekannt'} · ${repos.length} verbundene${repos.length === 1 ? 's Repo' : ' Repos'}.`
          : status?.configured ? 'Nicht verbunden.'
          : 'OAuth nicht konfiguriert.'}
      </p>
      {status && !status.connected && !status.configured ? (
        <p className="n-note">
          GITHUB_CLIENT_ID und GITHUB_CLIENT_SECRET fehlen in der Server-Umgebung (factory/.env).
          OAuth-App unter github.com/settings/developers mit Callback
          {' '}<code>{status.redirectUri}</code> anlegen und beide Werte eintragen.
        </p>
      ) : null}
      {status && !status.connected && status.gh && !status.gh.available ? (
        <p className="n-note">gh ist auf dem Server nicht angemeldet — Import braucht ein <code>gh auth login</code> im Terminal.</p>
      ) : null}
      <div className="n-row">
        <button type="button" className="n-ghost" disabled={busy} onClick={() => void load()}>Status neu laden</button>
        {status?.connected ? (
          <button type="button" className="n-ghost" disabled={busy} onClick={() => void disconnect()}>Verbindung trennen</button>
        ) : (
          <>
            <button type="button" className="n-primary" disabled={busy || !status?.configured} onClick={() => void connectOauth()}>Mit GitHub verbinden</button>
            <button type="button" className="n-ghost" disabled={busy || !status?.gh?.available} onClick={() => void importGh()}>gh-Sitzung übernehmen</button>
          </>
        )}
      </div>
      {note ? <p className="n-note">{note}</p> : null}
      {error ? <p className="n-note n-note-bad" role="status">{error}</p> : null}
    </section>
  )
}

// Atomisierung (Kern 1): Research und mechanische Vorpruefung laufen
// deterministisch ohne Modell; die Pakete zeigen Scope, Rechte und
// Vorpruefungs-Status je Datei. Unbekannt bleibt unbekannt.
function AtomizerSection() {
  const [goal, setGoal] = useState('')
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const run = async () => {
    setBusy(true); setError(null)
    try { setResult(await req('/api/atomize', { method: 'POST', body: JSON.stringify({ goal }) })) }
    catch (failure) { setError(failure.message) } finally { setBusy(false) }
  }
  return (
    <section className="n-tech-policy" aria-label="Atomisierung">
      <p><b>Atomisierung.</b> Research, Arbeitspakete und mechanische Vorprüfung ohne Modelllauf.</p>
      <div className="n-row">
        <input aria-label="Auftragsziel für die Atomisierung" placeholder="Ziel, z. B. Skill-Runtime erweitern" value={goal} onChange={(event) => setGoal(event.target.value)} />
        <button type="button" className="n-primary" disabled={busy} onClick={run}>{busy ? 'Prüft …' : 'Atomisieren + Vorprüfung'}</button>
      </div>
      {error ? <p className="n-note n-note-bad" role="status">{error}</p> : null}
      {result ? (
        <>
          <p className="n-note" role="status">
            {result.id}: {result.summary.packages} Pakete · Vorprüfung {result.summary.precheckPassed}× ok, {result.summary.precheckFailed}× nicht ok · Research {result.research.filesScanned} Dateien, {result.research.hitCount} Treffer{result.research.unknown ? ' · Research unbekannt' : ''}
          </p>
          <ul className="n-ws-list">
            {result.packages.slice(0, 10).map((pkg) => (
              <li key={pkg.id}>
                <div>
                  <b>{pkg.scope[0]}</b>
                  <span>{pkg.precheck.ok ? 'Vorprüfung ok' : 'Vorprüfung nicht ok'} · Rechte {pkg.rights.join(', ')} · Kontext {pkg.contextRefs.length} Referenzen</span>
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </section>
  )
}

// Schluessel-Uebersicht: wo ein Key fehlt, steht der direkte Link zur
// Key-Seite des Anbieters daneben — kein Suchen auf fremden Konsolen.
// Gezeigt wird nur, was /api/providers liefert (Status, Modelle, Links);
// was die API nicht kennt, bleibt "unbekannt" statt erfunden.
function KeysSection() {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  useEffect(() => {
    let alive = true
    getProviders()
      .then((antwort) => { if (alive) setData(antwort) })
      .catch((failure) => { if (alive) setError(failure.message) })
    return () => { alive = false }
  }, [])
  const providers = Array.isArray(data?.providers) ? data.providers : []
  const withKey = providers.filter((p) => p.availability === 'key' || p.availability === 'keyless').length
  const statusWord = (p) => {
    if (p.availability === 'key') return `${p.keyCount} Key${p.keyCount === 1 ? '' : 's'} hinterlegt`
    if (p.availability === 'keyless') return 'kein Key nötig (lokal)'
    if (p.availability === 'retired') return 'abgeschaltet'
    return 'kein Key hinterlegt'
  }
  return (
    <section className="n-tech-policy" aria-label="Schlüssel und Modelle">
      <p><b>Schlüssel &amp; Modelle.</b>{' '}
        {data ? `${providers.length} Anbieter · ${withKey} einsatzbereit — „Key holen“ öffnet die Key-Seite des Anbieters.` : error ? 'Übersicht nicht lesbar' : 'Lade Übersicht …'}
      </p>
      {error ? <p className="n-note n-note-bad" role="status">Schlüssel-Übersicht: {error}</p> : null}
      {providers.length ? (
        <ul className="n-ws-list">
          {providers.map((p) => (
            <li key={p.id} className={data?.active === p.id ? 'is-current' : undefined}>
              <div>
                <b>{p.name}</b>
                <span>
                  {statusWord(p)} · {p.free ? 'Free-Tier' : 'kostenpflichtig'} · {p.models?.length ? `${p.models.length} Modelle: ${p.models.slice(0, 3).map((m) => m.id).join(', ')}${p.models.length > 3 ? ' …' : ''}` : 'Modelle unbekannt'}
                </span>
              </div>
              <span className="n-row">
                {p.keyUrl ? <a className="n-ghost" href={p.keyUrl} target="_blank" rel="noreferrer">Key holen</a> : null}
                {p.docs ? <a className="n-ghost" href={p.docs} target="_blank" rel="noreferrer">Doku</a> : null}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}

export function Tech({ open, onClose, view, status, progression, board, forum, agents, health, schedulerStats }) {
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
      <section className="n-tech-policy" aria-label="Bühnen-Takt">
        <p><b>Bühnen-Takt.</b> gespielt <b>{schedulerStats?.played ?? 'unbekannt'}</b> · zusammengefasst <b>{schedulerStats?.coalesced ?? 'unbekannt'}</b> · verworfen <b>{schedulerStats?.dropped ?? 'unbekannt'}</b></p>
        <p>Jedes Runtime-Ereignis wird einmal gespielt; Dubletten, Verdrängtes und an Priorität Gescheitertes zählen hier offen, statt auf der Bühne still zu verschwinden.</p>
      </section>
      <KeysSection />
      <ProjectSection />
      <HabitsSection />
      <GithubSection />
      <AtomizerSection />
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
