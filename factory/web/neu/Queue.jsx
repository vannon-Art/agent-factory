import React, { useEffect, useMemo, useState } from 'react'
import { cancelJob, enqueueJob, jobDetail, jobGroup, setPriority, setTask, stateLabel, shortTime } from './api.js'
import { jobStatusTaxonomy } from './status-taxonomy.mjs'
import { nameFor } from '/ui/cast.js'

// Warteschlange als Quest-Liste. Wartende Zeilen sind im Text bedienbar;
// laufende sind abbrechbar, gescheiterte/blockierte erneut versuchbar —
// aber kein Text-Edit an fremder Arbeit. Die Prioritaet wirkt: der
// Scheduler claimt mit `ORDER BY priority DESC`.
function QuestRow({ job, rank, selected = false, onSelect = null }) {
  // Die Status-Liste liefert nur eine 90-Zeichen-Vorschau (taskTruncated).
  // Editieren startet deshalb nie aus der Vorschau: Bei gekuerztem Text
  // wird zuerst der Volltext per Job-Detail geladen, bis dahin bleibt
  // das Feld gesperrt (fail-closed statt Datenverlust durch Rueckschreiben).
  const truncated = job.taskTruncated === true
  const tax = jobStatusTaxonomy(job)
  const [text, setText] = useState(truncated ? '' : String(job.task || ''))
  const [fullText, setFullText] = useState(truncated ? null : String(job.task || ''))
  const [loadingText, setLoadingText] = useState(truncated)
  const [priority, setPriorityValue] = useState(Number(job.priority || 0))
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState(null)
  const [armCancel, setArmCancel] = useState(false)

  useEffect(() => {
    if (!truncated) return undefined
    let alive = true
    jobDetail(job.id)
      .then((detail) => {
        if (!alive) return
        const full = String(detail?.job?.task ?? detail?.task ?? '')
        setFullText(full)
        setText(full)
        setLoadingText(false)
      })
      .catch((failure) => {
        if (!alive) return
        setLoadingText(false)
        setNote({ tone: 'bad', text: 'Vollen Auftrag nicht geladen (' + failure.message + ') — Text-Edit bleibt gesperrt.' })
      })
    return () => { alive = false }
  }, [job.id, truncated])

  const run = async (action, success) => {
    setBusy(true)
    setNote(null)
    try { await action(); setNote({ tone: 'ok', text: success }) } catch (error) { setNote({ tone: 'bad', text: error.message }) }
    setBusy(false)
  }

  const bump = (delta) => {
    const next = Math.max(-100, Math.min(100, priority + delta))
    setPriorityValue(next)
    run(() => setPriority(job.id, next), 'Priorität ' + next + ' gespeichert — der Scheduler liest sie beim nächsten Claim.')
  }

  return (
    <li className={'n-quest-row' + (selected ? ' is-selected' : '')}>
      <div className="n-quest-head" onClick={() => onSelect?.(selected ? null : job.id)} title="Auftrag in der Bühne hervorheben">
        <span className="n-rank-badge">#{rank}</span>
        <b>{nameFor(job.role)}</b>
        <span className={'n-tone' + (tax.tone ? ' n-tone-' + tax.tone : '')}>{tax.symbol} {tax.label}</span>
        <span className="n-prio">Priorität {priority} · seit {shortTime(job.createdAt) || 'unbekannt'}</span>
      </div>
      <label className="n-sr" htmlFor={'n-text-' + job.id}>Auftragstext</label>
      <textarea
        id={'n-text-' + job.id}
        value={text}
        rows={2}
        maxLength={8000}
        disabled={fullText === null}
        onChange={(event) => setText(event.target.value)}
      />
      {truncated && loadingText ? <small>Lade vollen Auftrag …</small> : null}
      {truncated && !loadingText && fullText !== null ? <small>Volle Länge {fullText.length} Zeichen — die Listen-Vorschau war gekürzt.</small> : null}
      <div className="n-row">
        <button
          type="button"
          className="n-primary"
          disabled={busy || loadingText || fullText === null || text.trim().length < 3 || text.trim() === String(fullText || '').trim()}
          onClick={() => run(() => setTask(job.id, text.trim()), 'Text gespeichert — der Agent liest ihn beim Start.')}
        >
          Text speichern
        </button>
        <div className="n-chips">
          <button type="button" className="n-ghost" disabled={busy} onClick={() => bump(10)}>▲ wichtiger</button>
          <button type="button" className="n-ghost" disabled={busy} onClick={() => bump(-10)}>▼ später</button>
          <button
            type="button"
            className="n-ghost"
            disabled={busy}
            onClick={() => {
              if (!armCancel) { setArmCancel(true); return }
              setArmCancel(false)
              run(() => cancelJob(job.id, 'In der Übersicht abgebrochen'), 'Abbruch gesendet — der Lauf stoppt an der Runtime.')
            }}
          >{armCancel ? 'Wirklich abbrechen?' : 'Abbrechen'}</button>
        </div>
      </div>
      {note ? <p className={'n-note n-note-' + note.tone} role="status">{note.text}</p> : null}
    </li>
  )
}

function LockedRow({ job, reason, selected = false, onSelect = null }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState(null)
  const [armCancel, setArmCancel] = useState(false)
  const taskText = String(job.task || 'Auftragstext fehlt')
  const tax = jobStatusTaxonomy(job)
  const group = jobGroup(job.state)
  const run = async (action, success) => {
    setBusy(true)
    setNote(null)
    try { await action(); setNote({ tone: 'ok', text: success }) } catch (error) { setNote({ tone: 'bad', text: error.message }) }
    setBusy(false)
  }
  // Wartegrund und naechster Schritt nur aus echten Feldern: Fehlertext
  // des Jobs, sonst der Zustand selbst. Kein erfundener Fortschritt.
  const reasonLine = job.error ? 'Grund: ' + String(job.error).slice(0, 160) : null
  const nextStep = job.state === 'complete_with_errors'
    ? 'Fehlerhaft abgeschlossen — die Fortsetzung der Fabrik übernimmt offene Arbeit.'
    : {
      laeuft: 'Nächster Schritt: Antwort des Agenten abwarten.',
      fertig: 'Abgeschlossen — kein weiterer Schritt.',
      blockiert: 'Wartet auf Antwort oder Eingriff.',
      fehler: 'Gescheitert — ein erneuter Versuch ist möglich.',
    }[group] || 'Kein nächster Schritt bekannt.'
  // Arbeit verfolgbar machen: ohne Laufzeit war "arbeitet" nicht von
  // "haengt seit 10 Minuten" zu unterscheiden. Der Status-Poll liefert
  // startedAt mit; die Anzeige rechnet daraus bei jedem Render neu.
  const sinceMs = Date.parse(job.startedAt || job.createdAt || '')
  const elapsedSec = Number.isFinite(sinceMs) ? Math.max(0, Math.floor((Date.now() - sinceMs) / 1000)) : null
  const elapsedText = (group === 'laeuft' || group === 'blockiert') && elapsedSec !== null
    ? (group === 'laeuft' ? 'läuft' : 'blockiert') + ' seit ' + Math.floor(elapsedSec / 60) + ':' + String(elapsedSec % 60).padStart(2, '0') + ' · gestartet ' + (shortTime(job.startedAt || job.createdAt) || 'unbekannt')
    : null
  const durMs = Date.parse(job.finishedAt || '') - Date.parse(job.startedAt || '')
  const durSec = Number.isFinite(durMs) && durMs >= 0 && job.finishedAt ? Math.round(durMs / 1000) : null
  const durText = durSec === null ? null
    : durSec < 60 ? `Dauer ${durSec} s`
      : `Dauer ${Math.floor(durSec / 60)} Min${durSec % 60 ? ' ' + (durSec % 60) + ' s' : ''}`
  const metaText = [durText, job.replacesJobId ? 'Fortsetzung eines Jobs' : null].filter(Boolean).join(' · ') || null
  return (
    <li className={'n-quest-row is-locked' + (selected ? ' is-selected' : '')}>
      <div className="n-quest-head" onClick={() => onSelect?.(selected ? null : job.id)} title="Auftrag in der Bühne hervorheben">
        <span className="n-tone" aria-hidden="true">🔒</span>
        <b>{nameFor(job.role)}</b>
        <span className={'n-tone' + (tax.tone ? ' n-tone-' + tax.tone : '')}>{tax.symbol} {tax.label}</span>
      </div>
      <p className="n-locked-text">{taskText.length > 200 ? taskText.slice(0, 200).trimEnd() + '…' : taskText}</p>
      <small>{reason} — der Text bleibt unveränderlich; Steuern läuft über die Knöpfe.</small>
      {elapsedText ? <small className="n-run-elapsed">{elapsedText}</small> : null}
      {metaText ? <small className="n-run-elapsed">{metaText}</small> : null}
      {reasonLine ? <small className="n-run-reason">{reasonLine}</small> : null}
      <small>{nextStep}</small>
      <div className="n-row">
        <button type="button" className="n-ghost" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
          {open ? 'Details schließen' : 'Job-Details'}
        </button>
        {group === 'laeuft' ? (
          <button
            type="button"
            className="n-ghost"
            disabled={busy}
            onClick={() => {
              if (!armCancel) { setArmCancel(true); return }
              setArmCancel(false)
              run(() => cancelJob(job.id, 'In der Übersicht abgebrochen'), 'Abbruch gesendet — der Lauf stoppt an der Runtime.')
            }}
          >{armCancel ? 'Wirklich abbrechen?' : 'Abbrechen'}</button>
        ) : null}
        {(group === 'fehler' && job.state !== 'complete_with_errors') || group === 'blockiert' ? (
          <button
            type="button"
            className="n-ghost"
            disabled={busy}
            onClick={() => run(async () => {
              // Retry nur mit dem vollen Auftrag aus dem Detailobjekt: Die
              // Listen-Vorschau (90 Zeichen) wuerde Kontext, Abnahme und
              // Bindungen verlieren und den Auftrag auf ein Fragment kuerzen.
              const detail = await jobDetail(job.id)
              const full = detail?.job || detail || {}
              return enqueueJob({
                role: full.role || job.role,
                task: String(full.task || ''),
                ...(full.context ? { context: full.context } : {}),
                ...(full.acceptance ? { acceptance: full.acceptance } : {}),
                ...(full.sessionId ? { sessionId: full.sessionId } : (job.sessionId ? { sessionId: job.sessionId } : {})),
                ...(full.workspace ? { workspace: full.workspace } : {}),
                ...(full.missionId ? { missionId: full.missionId, revision: full.revision } : {}),
                ...(full.repoId ? { repoId: full.repoId } : {}),
                ...(full.model ? { model: full.model } : (job.model ? { model: job.model } : {})),
                ...(Number.isFinite(Number(full.priority)) ? { priority: Number(full.priority) } : {}),
                replacesJobId: job.id,
              })
            }, 'Erneuter Versuch eingereiht — er erscheint oben unter Wartend.')}
          >Erneut versuchen</button>
        ) : null}
      </div>
      {note ? <p className={'n-note n-note-' + note.tone} role="status">{note.text}</p> : null}
      {open ? <JobDetailPanel jobId={job.id} /> : null}
    </li>
  )
}

// Aufklappbares Job-Detail aus der Runtime (/api/jobs/:id): Kind-Jobs als
// Workflow-Schritte, aktivierte Skills, Ergebnis-Auszug und Vertragszustand.
// Alles nur Anzeige aus dem Detailobjekt — unbekannte Felder bleiben
// unbekannt, der Ergebnis-Auszug wird als Text gerendert, nie als HTML.
function JobDetailPanel({ jobId }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  useEffect(() => {
    let alive = true
    jobDetail(jobId)
      .then((detail) => { if (alive) setData(detail?.job || detail) })
      .catch((failure) => { if (alive) setError(failure.message) })
    return () => { alive = false }
  }, [jobId])
  if (error) return <p className="n-note n-note-bad" role="status">Details nicht ladbar: {error}</p>
  if (!data) return <p className="n-empty">Lade Job-Details …</p>
  const skills = Array.isArray(data.activatedSkills) ? data.activatedSkills : []
  const steps = Array.isArray(data.steps) ? data.steps : []
  const attempts = data.attempts && typeof data.attempts === 'object' ? data.attempts : null
  const children = Array.isArray(data.children) ? data.children : []
  const started = data.startedAt ? Date.parse(data.startedAt) : NaN
  const finished = data.finishedAt ? Date.parse(data.finishedAt) : NaN
  const seconds = Number.isFinite(started) && Number.isFinite(finished) && finished >= started ? Math.round((finished - started) / 1000) : null
  const tokens = typeof data.usage?.totalTokens === 'number' ? data.usage.totalTokens
    : typeof data.usage?.tokens === 'number' ? data.usage.tokens
    : typeof data.tokens === 'number' ? data.tokens : null
  return (
    <div className="n-job-detail" aria-label={'Job-Details ' + String(jobId).slice(-10)}>
      <dl>
        <div><dt>Status</dt><dd>{stateLabel(data.state)}{data.exit !== null && data.exit !== undefined ? ' · Exit ' + data.exit : ''}</dd></div>
        <div><dt>Agent</dt><dd>{nameFor(data.role)}{data.agentId ? <span title={String(data.agentId)}> · {String(data.agentId).slice(-6)}</span> : ''}</dd></div>
        <div><dt>Provider / Modell</dt><dd>{[data.provider, data.model].filter(Boolean).join(' · ') || 'unbekannt'}</dd></div>
        <div><dt>Zeitraum</dt><dd>{shortTime(data.startedAt) || data.startedAt || 'unbekannt'} → {shortTime(data.finishedAt) || data.finishedAt || 'läuft noch'}{seconds !== null ? ' · ' + seconds + ' s' : ''}</dd></div>
        <div><dt>Tokens</dt><dd>{tokens !== null ? tokens : 'unbekannt'}</dd></div>
        {data.parentId ? <div><dt>Eltern-Job</dt><dd>{String(data.parentId).slice(-10)}</dd></div> : null}
      </dl>
      <p><b>Zeitleiste</b> <small>Werkzeugschritte der Runtime (Lesen, Ändern, Shell)</small></p>
      {steps.length ? (
        <ul className="n-card-evidence n-timeline">
          {steps.map((step, index) => (
            <li key={index}>{step.kind} · {step.tool || 'Werkzeug'}{step.ziel ? ' → ' + step.ziel : ''} · {step.ok ? 'ok' : 'fehlerhaft'}{step.count > 1 ? ' ×' + step.count : ''} · {shortTime(step.at) || 'Zeit unbekannt'}</li>
          ))}
        </ul>
      ) : <p className="n-card-note">Keine Werkzeugschritte für diesen Job aufgezeichnet (reine Modellantwort oder älterer Bestand).</p>}
      {attempts && (attempts.replaces || attempts.continuations) ? (
        <p>Versuche: {attempts.replaces ? 'Fortsetzung von …' + String(attempts.replaces).slice(-6) : 'Erstversuch'}{attempts.continuations ? ' · ' + attempts.continuations + ' Fortsetzung(en)' : ''}</p>
      ) : null}
      <p><b>Auftrag</b> <small>voller Text aus dem Detail</small></p>
      <p className="n-locked-text">{data.task || 'Auftragstext fehlt'}</p>
      {data.contractError ? <p className="n-note n-note-bad" role="status">Vertrag: {String(data.contractError).slice(0, 200)}</p> : null}
      {data.error ? <p className="n-note n-note-bad" role="status">Fehler: {String(data.error).slice(0, 200)}</p> : null}
      <p><b>Kind-Jobs</b> <small>Workflow-Schritte</small></p>
      {children.length ? (
        <ul className="n-card-evidence">
          {children.map((child) => (
            <li key={child.id}>{nameFor(child.role)} · {stateLabel(child.state)} · Exit {child.exit ?? 'unbekannt'} · {String(child.id || '').slice(-10)}</li>
          ))}
        </ul>
      ) : <p className="n-card-note">Keine Kind-Jobs gemeldet.</p>}
      <p><b>Aktivierte Skills</b></p>
      {skills.length ? (
        <ul className="n-card-evidence">
          {skills.map((skill, index) => (
            <li key={skill.id || index}>{skill.icon ? skill.icon + ' ' : ''}{skill.skillName || 'Skill unbekannt'} · Stufe {skill.level ?? 'unbekannt'}{skill.domainLabel ? ' · ' + skill.domainLabel : ''}</li>
          ))}
        </ul>
      ) : <p className="n-card-note">Keine Skills für diesen Job aktiviert gemeldet.</p>}
      {typeof data.resultPreview === 'string' && data.resultPreview.trim() ? (
        <>
          <p><b>Ergebnis-Auszug</b> <small>aus der Runtime</small></p>
          <pre>{data.resultPreview.slice(0, 900)}</pre>
        </>
      ) : null}
      {data.diff ? (
        <>
          <p><b>Diff</b> <small>gegen HEAD im gebundenen Arbeitsbaum</small></p>
          {data.diff.stat ? <pre>{data.diff.stat}</pre> : null}
          {Array.isArray(data.diff.untracked) && data.diff.untracked.length ? (
            <p className="n-card-note">Neue Dateien (nicht im Diff): {data.diff.untracked.join(', ')}</p>
          ) : null}
          {data.diff.text ? <pre>{data.diff.text.slice(0, 6000)}</pre> : <p className="n-card-note">Keine getrackten Änderungen gegen HEAD.</p>}
        </>
      ) : null}
    </div>
  )
}

export function Queue({ status, selectedJobId = null, onSelectJob = null, onNavigate = null }) {
  const jobs = useMemo(() => (Array.isArray(status?.jobs) ? status.jobs : []), [status])
  const groups = useMemo(() => {
    const result = { wartet: [], laeuft: [], fertig: [], blockiert: [], fehler: [] }
    for (const job of jobs) result[jobGroup(job.state)]?.push(job)
    result.wartet.sort((a, b) => (Number(b.priority || 0) - Number(a.priority || 0)) || String(a.createdAt).localeCompare(String(b.createdAt)))
    return result
  }, [jobs])

  return (
    <div className="n-view">
      <section className="n-card">
        <h2>Quests <small>{groups.wartet.length} wartend, bedienbar</small></h2>
        {status?.jobsCapped ? (
          <p className="n-note">Liste gekappt: neueste {status.jobs?.length ?? 0} von {status.jobsTotal ?? 'unbekannt'} Jobs — ältere Arbeit kann laufen, ist hier aber nicht sichtbar.</p>
        ) : null}
        {groups.wartet.length
          ? <ul className="n-queue">{groups.wartet.map((job, index) => <QuestRow key={job.id} job={job} rank={index + 1} selected={job.id === selectedJobId} onSelect={onSelectJob} />)}</ul>
          : <p className="n-empty">Nichts wartet. {onNavigate ? <button type="button" className="n-ghost" onClick={() => onNavigate('chat')}>Zum Chat — dort entstehen neue Aufträge</button> : 'Neue Aufträge entstehen im Chat.'}</p>}
      </section>

      {groups.laeuft.length ? (
        <section className="n-card">
          <h2>In Arbeit <small>beobachtbar · abbrechbar</small></h2>
          <ul className="n-queue">{groups.laeuft.map((job) => <LockedRow key={job.id} job={job} reason="läuft gerade" selected={job.id === selectedJobId} onSelect={onSelectJob} />)}</ul>
        </section>
      ) : null}

      {(groups.blockiert.length + groups.fehler.length) ? (
        <section className="n-card">
          <h2>Blockiert &amp; gescheitert <small>erneut versuchbar — zuerst hier schauen</small></h2>
          <ul className="n-queue">
            {groups.blockiert.map((job) => <LockedRow key={job.id} job={job} reason="blockiert" selected={job.id === selectedJobId} onSelect={onSelectJob} />)}
            {groups.fehler.map((job) => <LockedRow key={job.id} job={job} reason="gescheitert" selected={job.id === selectedJobId} onSelect={onSelectJob} />)}
          </ul>
        </section>
      ) : null}

      {groups.fertig.length ? (
        <section className="n-card">
          <h2>Fertig <small>abgeschlossen</small></h2>
          <ul className="n-queue">{groups.fertig.map((job) => <LockedRow key={job.id} job={job} reason="fertig" selected={job.id === selectedJobId} onSelect={onSelectJob} />)}</ul>
        </section>
      ) : null}
    </div>
  )
}
