import React, { useEffect, useRef, useState } from 'react'
import { enqueueJob, getJob, shortTime, stateOf, taskOf } from './api.js'
import { nameFor, portraitSrc } from '/ui/cast.js'

// Chat: der einzige Eingang. Jeder Auftrag, jede Korrektur und jede Freigabe
// laufen hier. Ein Vorschlag wird erst nach Freigabe zur Quest. Fortschritt
// kommt aus echten Job-Zuständen, nicht aus einer erfundenen Erzählung.
const STORE = 'af-chat-v2'
const STATES = 'af-chat-jobstates-v2'
const TERMINAL = ['complete', 'done', 'complete_with_warnings', 'complete_with_errors', 'blocked', 'failed', 'cancelled']

function load(key, fallback, valid) {
  try {
    const value = JSON.parse(localStorage.getItem(key))
    return valid(value) ? value : fallback
  } catch { return fallback }
}

function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* privater Modus */ }
}

function uid() {
  return (globalThis.crypto?.randomUUID?.() || String(Date.now() + Math.random())).slice(0, 18)
}

// Die Rolle kommt aus einer lokalen Regel, nicht aus einem Modellaufruf. Der
// Vorschlag ist sichtbar und vor der Freigabe änderbar; niemand behauptet,
// die Runtime habe ihn erzeugt.
function pickRole(text) {
  const value = String(text).toLowerCase()
  if (/test|prüf|pruef|abnahme/.test(value)) return 'test-agent'
  if (/review|gegen|kritik|risiko/.test(value)) return 'red-team'
  if (/such|finde|recherch|quelle|archiv/.test(value)) return 'code-searcher'
  if (/härte|haerte|sicher|harden/.test(value)) return 'harden'
  return 'editor'
}

function greeting(status, error) {
  const provider = status?.provider
  const where = provider?.name ? provider.name + ' · ' + (provider.model || 'Modell unbekannt') : 'Provider unbekannt'
  return {
    id: 'greet',
    from: 'factory',
    at: new Date().toISOString(),
    text: error
      ? 'Ich erreiche die Runtime gerade nicht: ' + error + '. Kein Auftrag wird erfunden.'
      : 'Schreib deinen Auftrag als Satz. Die Oberfläche schlägt eine Rolle vor. Erst deine Freigabe startet die Arbeit.',
    meta: where,
  }
}

function EventLine({ message }) {
  const state = stateOf(message.jobState)
  return (
    <li className={'x-event x-tone-' + state.tone}>
      <span className="x-event-icon" aria-hidden="true">{state.icon}</span>
      <span>{message.text}</span>
      <time>{shortTime(message.at)}</time>
    </li>
  )
}

function Bubble({ message, onApprove, onRevise, roles, busy }) {
  if (message.from === 'event') return <EventLine message={message} />
  const mine = message.from === 'user'
  const proposal = message.proposal
  const options = proposal && !roles.includes(proposal.role) ? [proposal.role, ...roles] : roles
  return (
    <li className={'x-msg ' + (mine ? 'is-user' : 'is-factory')}>
      {!mine ? <img className="x-msg-face" src={portraitSrc('orchestrator')} alt="" width={36} height={36} /> : null}
      <div className="x-bubble">
        <div className="x-bubble-top">
          <b>{mine ? 'Du' : 'Shinon'}</b>
          <time>{shortTime(message.at)}</time>
        </div>
        <p>{message.text}</p>
        {message.meta ? <small className="x-bubble-meta">{message.meta}</small> : null}
        {proposal && message.state !== 'approved' && message.state !== 'revised' ? (
          <div className="x-proposal">
            <div className="x-proposal-row">
              <label htmlFor={'role-' + message.id}>Rolle</label>
              <select
                id={'role-' + message.id}
                value={proposal.role}
                disabled={busy}
                onChange={(event) => onRevise(message, null, event.target.value)}
              >
                {options.map((role) => <option key={role} value={role}>{nameFor(role)} · {role}</option>)}
              </select>
            </div>
            <p className="x-proposal-task">{proposal.task}</p>
            <div className="x-proposal-actions">
              <button type="button" className="x-primary" disabled={busy} onClick={() => onApprove(message)}>
                {busy ? 'Startet …' : 'Freigeben und starten'}
              </button>
              <button type="button" className="x-ghost" disabled={busy} onClick={() => onRevise(message, proposal.task)}>
                Überarbeiten
              </button>
            </div>
          </div>
        ) : null}
        {message.state === 'approved' ? <small className="x-approved">✓ Freigegeben</small> : null}
        {message.state === 'revised' ? <small className="x-muted">Zur Überarbeitung im Feld.</small> : null}
      </div>
    </li>
  )
}

function scrollBehavior() {
  try { return matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' } catch { return 'auto' }
}

export function Chat({ status, error, roles, onStarted, hidden = false }) {
  const [messages, setMessages] = useState(() => load(STORE, [], Array.isArray))
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const jobStates = useRef(load(STATES, {}, (value) => Boolean(value && typeof value === 'object' && !Array.isArray(value))))
  const listRef = useRef(null)
  const fieldRef = useRef(null)
  const approveRef = useRef(false)

  useEffect(() => { save(STORE, messages.slice(-80)) }, [messages])

  useEffect(() => {
    if (!listRef.current) return
    listRef.current.scrollTo({ top: listRef.current.scrollHeight, behavior: scrollBehavior() })
  }, [messages.length])

  // Fortschritt aus echten Job-Zuständen. Beim ersten Laden werden bekannte
  // Zustände still übernommen; danach erzeugt nur eine echte Änderung eine
  // Nachricht. Ein Neustart der Seite wiederholt keine alten Erfolge.
  useEffect(() => {
    const jobs = Array.isArray(status?.jobs) ? status.jobs : []
    if (!jobs.length) return
    const map = jobStates.current
    const fresh = []
    for (const job of jobs) {
      const previous = map[job.id]
      if (previous === job.state) continue
      map[job.id] = job.state
      if (previous === undefined) continue
      const state = stateOf(job.state)
      const who = nameFor(job.role)
      const reason = job.error ? ' — ' + String(job.error).slice(0, 160) : ''
      const text = state.label + ': ' + who + ' · ' + taskOf(job, 70) + reason
      fresh.push({ id: uid(), from: 'event', jobState: job.state, text, at: new Date().toISOString() })
      // Ergebnis und Belege stehen nur im Job-Detail, nicht im Status-Payload.
      // Deshalb wird das Detail genau einmal beim echten Zustandswechsel geholt.
      if (TERMINAL.includes(job.state)) {
        getJob(job.id).then((detail) => {
          const summary = detail?.contract?.summary || ''
          const evidence = Array.isArray(detail?.contract?.evidence) ? detail.contract.evidence.length : 0
          if (!summary) return
          setMessages((prev) => [...prev, {
            id: uid(), from: 'event', jobState: job.state,
            text: 'Ergebnis: ' + summary + (evidence ? ' · ' + evidence + (evidence === 1 ? ' Beleg' : ' Belege') : ' · keine Belege'),
            at: new Date().toISOString(),
          }])
        }).catch(() => { /* Detail nicht erreichbar: die Zustandsmeldung bleibt ehrlich */ })
      }
    }
    save(STATES, map)
    if (fresh.length) setMessages((prev) => [...prev, ...fresh])
  }, [status])

  const list = messages.length ? messages : [greeting(status, error)]
  const last = list[list.length - 1]

  const push = (message) => setMessages((prev) => [...prev, { id: uid(), at: new Date().toISOString(), ...message }])

  const submit = (event) => {
    event.preventDefault()
    const text = draft.trim()
    if (!text || busy) return
    push({ from: 'user', text })
    setDraft('')
    push({
      from: 'factory',
      text: 'Vorschlag, bevor ich starte: ein Auftrag, eine Rolle, ein Weg. Prüf ihn und gib ihn frei.',
      proposal: { task: text, role: pickRole(text) },
      state: 'open',
    })
    fieldRef.current?.focus()
  }

  const approve = async (message) => {
    // Zwei schnelle Klicks dürfen keinen zweiten Job anlegen. `busy` allein
    // reicht nicht: React setzt den Zustand erst nach dem Handler.
    if (approveRef.current) return
    approveRef.current = true
    setBusy(true)
    try {
      const created = await enqueueJob({ role: message.proposal.role, task: message.proposal.task })
      setMessages((prev) => prev.map((row) => row.id === message.id ? { ...row, state: 'approved' } : row))
      push({ from: 'event', jobState: 'queued', text: 'Freigabe erteilt. Quest ' + (created?.id || 'ohne Kennung') + ' ist eingeplant.', at: new Date().toISOString(), id: 'approve-' + message.id })
      onStarted?.(created)
    } catch (failure) {
      push({ from: 'factory', text: 'Nicht gestartet: ' + failure.message + '. Der Auftrag bleibt hier, nichts wurde erfunden.', meta: 'Fehler ' + (failure.code || 'unbekannt') })
    }
    approveRef.current = false
    setBusy(false)
  }

  const revise = (message, text, role) => {
    if (role) {
      setMessages((prev) => prev.map((row) => row.id === message.id
        ? { ...row, proposal: { ...row.proposal, role } } : row))
      return
    }
    setMessages((prev) => prev.map((row) => row.id === message.id ? { ...row, state: 'revised' } : row))
    if (text) setDraft(text)
    requestAnimationFrame(() => fieldRef.current?.focus())
  }

  const running = (status?.runningJobs || []).length
  const waiting = (status?.waitingJobs || []).length

  return (
    <section className={'x-chat' + (hidden ? ' is-hidden' : '')} aria-label="Chat mit der Factory">
      <div className="x-chat-head">
        <div>
          <strong>Werkstatt-Chat</strong>
          <span className="x-sub">{running} in Arbeit · {waiting} wartend</span>
        </div>
        {running || waiting ? <span className="x-live-dot" role="status">Arbeit läuft</span> : <span className="x-muted">keine Arbeit</span>}
      </div>

      <p className="x-sr" aria-live="polite">{last ? (last.from === 'user' ? 'Du: ' : '') + last.text : ''}</p>

      <ol className="x-chat-list" ref={listRef}>
        {list.map((message) => (
          <Bubble
            key={message.id}
            message={message}
            roles={roles}
            busy={busy}
            onApprove={approve}
            onRevise={revise}
          />
        ))}
      </ol>

      <form className="x-composer" onSubmit={submit}>
        <label className="x-sr" htmlFor="x-draft">Auftrag, Korrektur oder Freigabe</label>
        <textarea
          id="x-draft"
          ref={fieldRef}
          rows={2}
          value={draft}
          maxLength={8000}
          placeholder="Was soll die Factory tun?"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.shiftKey) return
            // Während einer IME-Eingabe ist Enter ein Bestätigen, kein Senden.
            if (event.nativeEvent?.isComposing) return
            event.preventDefault()
            submit(event)
          }}
        />
        <button type="submit" className="x-send" disabled={!draft.trim() || busy} aria-label="Auftrag senden">
          {busy ? '…' : 'Senden'}
        </button>
      </form>
    </section>
  )
}
