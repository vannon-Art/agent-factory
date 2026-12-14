import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CORE, nameFor, portraitSrc } from '/ui/cast.js'
import {
  createSession, useHealth, useStatus, useProgression, useBoard, useForum, useAgents, useEscalations,
  jobDetail, enqueueJob, messageJob, cancelJob, jobGroup, stateLabel,
} from './api.js'
import { buildMessages, needsQuestion, planIntent, roleFromHint, situationLine } from './chat-model.mjs'
import { useReducedMotion, usePerformanceGuard } from './motion.js'
import { jobEvents, levelEvent } from './events.mjs'
import { playSound, unlockSound } from './sound.mjs'
import { readSettings, writeSettings, effectiveReduced, vibrate } from './settings.mjs'
import { Chat } from './Chat.jsx'
import { Scene } from './Scene.jsx'
import { Queue } from './Queue.jsx'
import { Missions } from './Missions.jsx'
import { Figures } from './Figures.jsx'
import { Fusion } from './Fusion.jsx'
import { Forum } from './Forum.jsx'
import { Tech } from './Tech.jsx'
import { Settings } from './Settings.jsx'
import { Onboarding, onboardingDone, setOnboardingDone } from './Onboarding.jsx'
import './tokens.css'
import './neu.css'
import './stage.css'

// Die Oberfläche: Chat ist der Eingang, die Bühne ist der Zustand.
// Genau ein Eingabeweg (das Chatfeld). Alles andere ist Anzeige oder Technik
// hinter einem Knopf. Sechs Ziele, je ein Tipp.
const VIEWS = [
  { id: 'chat', label: 'Chat' },
  { id: 'quests', label: 'Quests' },
  { id: 'missions', label: 'Missionen' },
  { id: 'figures', label: 'Figuren' },
  { id: 'fusion', label: 'Fusion' },
  { id: 'forum', label: 'Forum' },
]
const STORE = { session: 'factory.ui.session', messages: 'factory.ui.messages' }
const readStore = (key, fallback) => {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback } catch { return fallback }
}
const writeStore = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* privater Modus: Verlauf bleibt lokal im Speicher */ }
}

function Boot({ health, onRetry }) {
  const caption = health.error
    ? 'Daemon antwortet nicht: ' + health.error
    : health.data
      ? `Daemon verbunden · Port ${health.data.port ?? 'unbekannt'} · Datenbank ${health.data.db ? 'geöffnet' : 'unbekannt'}`
      : 'Daemon wird geprüft …'
  return (
    <div className="n-boot" role="status" aria-live="polite">
      <div className="n-boot-stage">
        {CORE.map((entry, index) => (
          <div key={entry.id} className="n-boot-figure" style={{ animationDelay: 90 * index + 'ms' }}>
            <img src={portraitSrc(entry.role)} alt="" width={67} height={67} />
            <span>{entry.name}</span>
          </div>
        ))}
      </div>
      <div className="n-boot-caption">
        <strong>Werkstatt</strong>
        <p>{caption}</p>
        {health.error ? <button type="button" className="n-primary" onClick={onRetry}>Erneut versuchen</button> : null}
      </div>
    </div>
  )
}

export function NeuApp() {
  const [ready, setReady] = useState(false)
  const [view, setView] = useState('chat')
  const [techOpen, setTechOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settings, setSettings] = useState(() => readSettings())
  const [onboardOpen, setOnboardOpen] = useState(() => !onboardingDone())
  const [sessionId, setSessionId] = useState(() => readStore(STORE.session, null))
  const [userMessages, setUserMessages] = useState(() => readStore(STORE.messages, []))
  const [localMessages, setLocalMessages] = useState([])
  const [notice, setNotice] = useState(null)
  const [sending, setSending] = useState(false)
  const [details, setDetails] = useState({})
  const [fx, setFx] = useState(null)
  const [stageEnter, setStageEnter] = useState(false)
  const [prefill, setPrefill] = useState('')
  const systemReduced = useReducedMotion()
  const reduced = effectiveReduced(settings, systemReduced)

  const changeSettings = useCallback((patch) => {
    setSettings((prev) => writeSettings({ ...prev, ...patch }))
  }, [])

  const health = useHealth()
  const status = useStatus(sessionId)
  const progression = useProgression()
  const board = useBoard(sessionId)
  const forum = useForum()
  const agents = useAgents()
  const escalations = useEscalations()

  const s = status.data
  const jobs = useMemo(() => (Array.isArray(s?.jobs) ? s.jobs : []), [s])
  const running = jobs.filter((job) => jobGroup(job.state) === 'laeuft')
  const waiting = jobs.filter((job) => jobGroup(job.state) === 'wartet')
  const waitingForAnswer = jobs.find((job) => String(job.state) === 'waiting') || null
  const lowPower = usePerformanceGuard(running.length > 0)

  // Sitzung: einmal anlegen, merken, bei Bedarf erneuern.
  useEffect(() => {
    if (!ready) return
    if (sessionId) return
    let alive = true
    createSession('Chat ' + new Date().toLocaleDateString('de-DE'))
      .then((session) => { if (alive && session?.id) { setSessionId(session.id); writeStore(STORE.session, session.id) } })
      .catch((error) => { if (alive) setNotice({ tone: 'bad', text: 'Sitzung nicht angelegt: ' + error.message }) })
    return () => { alive = false }
  }, [ready, sessionId])

  // Deutschland: Boot mindestens 700 ms, damit der Übergang kein Zucken ist.
  useEffect(() => {
    if (health.data || health.error) {
      const timer = setTimeout(() => setReady(true), 700)
      return () => clearTimeout(timer)
    }
    return undefined
  }, [health.data, health.error])

  useEffect(() => { writeStore(STORE.messages, userMessages.slice(-200)) }, [userMessages])

  // Akten der abgeschlossenen Aufträge: Vertrag und Beleg für die Chat-Karte.
  const terminalKey = jobs.filter((job) => jobGroup(job.state) === 'fertig' || jobGroup(job.state) === 'blockiert' || jobGroup(job.state) === 'fehler')
    .map((job) => job.id + ':' + job.state).slice(-4).join(',')
  useEffect(() => {
    const ids = terminalKey ? terminalKey.split(',').map((entry) => entry.split(':')[0]) : []
    const missing = ids.filter((id) => !details[id])
    if (!missing.length) return undefined
    let alive = true
    Promise.all(missing.map((id) => jobDetail(id).then((data) => [id, data]).catch(() => [id, null])))
      .then((rows) => { if (alive) setDetails((prev) => ({ ...prev, ...Object.fromEntries(rows) })) })
    return () => { alive = false }
  }, [terminalKey]) // eslint-disable-line react-hooks/exhaustive-deps

  // Ereignisse: nur echte Zustandswechsel erzeugen Effekte (Katalog in
  // events.mjs). Sound und Haptik folgen demselben Ereignis, nie allein.
  const previous = useRef({ jobs: [], level: null })
  const level = progression.data?.swarm ? Number(progression.data.swarm.avgLevel) : null
  useEffect(() => {
    const events = [
      ...jobEvents(previous.current.jobs, jobs),
      levelEvent(previous.current.level, level),
    ].filter(Boolean)
    previous.current = { jobs, level }
    if (!events.length) return
    const first = events[0]
    setFx({ kind: first.kind, key: first.jobId || 'level-' + (first.level || '') + '-' + jobs.length, at: Date.now() })
    playSound(first.kind, { enabled: settings.sound, reduced })
    vibrate(first.kind, settings)
    const timer = setTimeout(() => setFx(null), 1200)
    return () => clearTimeout(timer)
  }, [jobs, level, settings, reduced])

  // Verwandlung: Arbeit läuft -> Bühne tritt ein. Danach bleibt sie ruhig.
  const isStage = running.length > 0
  useEffect(() => {
    if (!isStage) return undefined
    setStageEnter(true)
    // Die Bühne ist die Hauptfläche: beim Eintritt nach oben, ohne Sprung.
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' })
    const timer = setTimeout(() => setStageEnter(false), 900)
    return () => clearTimeout(timer)
  }, [isStage, reduced])

  const messages = useMemo(() => {
    const rows = buildMessages({
      jobs,
      details,
      impulses: progression.data?.recentImpulses || [],
      escalations: escalations.data?.escalations || [],
      userMessages,
    })
    return [...rows, ...localMessages].sort((a, b) => String(a.at || '').localeCompare(String(b.at || ''))).slice(-80)
  }, [jobs, details, progression.data, escalations.data, userMessages, localMessages])

  const pushUser = useCallback((text) => {
    setUserMessages((rows) => [...rows, { id: 'u-' + Date.now(), at: new Date().toISOString(), text }])
  }, [])

  const say = useCallback((text, tone = 'info') => {
    setLocalMessages((rows) => [...rows, { key: 'local-' + Date.now(), at: new Date().toISOString(), who: 'Shinon', role: 'orchestrator', tone, text }])
  }, [])

  const onSend = useCallback(async (text) => {
    unlockSound()
    playSound('send', { enabled: settings.sound, reduced })
    pushUser(text)
    setNotice(null)
    if (needsQuestion(text)) {
      say('Das ist mir zu knapp für einen Auftrag. Sag mir bitte, was das Ergebnis sein soll und woran ich es erkenne — dann plane ich es.', 'wait')
      return
    }
    const intent = planIntent(text, jobs)
    setSending(true)
    try {
      if (intent.kind === 'cancel') {
        if (!intent.jobId) throw new Error('Kein laufender Auftrag zum Abbrechen')
        await cancelJob(intent.jobId, 'Im Chat abgebrochen')
        setNotice({ tone: 'ok', text: 'Abgebrochen: ' + intent.jobId })
      } else if (intent.kind === 'reply') {
        await messageJob(intent.jobId, text)
        setNotice({ tone: 'ok', text: 'Antwort an ' + intent.jobId + ' gesendet' })
      } else {
        const role = roleFromHint(text)
        const created = await enqueueJob({ role, task: text, sessionId: sessionId || undefined })
        setNotice({ tone: 'ok', text: 'Angenommen als ' + nameFor(role) + ' · ' + (created?.id || 'ohne Kennung') })
      }
    } catch (error) {
      setNotice({ tone: 'bad', text: 'Nicht angenommen: ' + error.message })
      say('Das ging nicht: ' + error.message, 'bad')
    }
    setSending(false)
  }, [jobs, sessionId, pushUser, say, settings.sound, reduced])

  const onCancel = useCallback(async (id) => {
    try {
      await cancelJob(id, 'Im Chat abgebrochen')
      setNotice({ tone: 'ok', text: 'Abgebrochen: ' + id })
    } catch (error) {
      setNotice({ tone: 'bad', text: 'Abbruch nicht möglich: ' + error.message })
    }
  }, [])

  const connection = status.error ? 'offline' : s ? 'live' : 'stumm'
  const blocked = Number(s?.blockedJobs) || 0

  return (
    <div className={'n-app' + (isStage ? ' is-stage' : '') + (lowPower ? ' is-low-power' : '')}>
      {!ready ? <Boot health={health} onRetry={() => window.location.reload()} /> : null}

      <header className="n-head">
        <div className="n-brand">
          <span className="n-mark">Werkstatt</span>
          <span className={'n-live n-live-' + connection}><i aria-hidden="true" />{connection === 'live' ? 'live' : connection === 'offline' ? 'offline' : 'prüft'}</span>
        </div>
        <div className="n-situation" aria-label="Lage">
          <span><b>{running.length}</b> in Arbeit</span>
          <span><b>{waiting.length + (Number(s?.queue) || 0)}</b> wartend</span>
          <span className={blocked ? 'is-bad' : ''}><b>{blocked}</b> blockiert</span>
        </div>
        <div className="n-head-actions">
          <button
            type="button"
            className={'n-tech-toggle' + (settingsOpen ? ' is-on' : '')}
            aria-expanded={settingsOpen}
            onClick={() => { unlockSound(); setSettingsOpen((open) => !open) }}
          >
            Einstellungen
          </button>
          <button
            type="button"
            className={'n-tech-toggle' + (techOpen ? ' is-on' : '')}
            aria-expanded={techOpen}
            onClick={() => setTechOpen((open) => !open)}
          >
            Technik
          </button>
        </div>
      </header>

      <main className={'n-main' + (view === 'chat' ? ' is-scene' : '')}>
        <div className="n-scene-col">
          {view === 'chat'
            ? (
              <Scene
                status={s}
                fx={fx}
                enter={stageEnter && !reduced}
                reduced={reduced}
                lowPower={lowPower}
                progression={progression.data}
                onMessage={(id, text) => messageJob(id, text)}
                onPrefill={(value) => { setPrefill(value); setView('chat') }}
              />
            )
            : null}
          {view === 'quests' ? <Queue status={s} /> : null}
          {view === 'missions' ? <Missions /> : null}
          {view === 'figures' ? <Figures status={s} progression={progression.data} /> : null}
          {view === 'fusion' ? <Fusion progression={progression.data} loading={progression.loading} error={progression.error} /> : null}
          {view === 'forum' ? <Forum board={board} forum={forum} sessionId={sessionId} /> : null}
        </div>

        {view === 'chat' ? (
          <div className="n-panel-col">
            {status.error ? <p className="n-card n-note-bad" role="status">Verbindung gestört: {status.error}</p> : null}
            <Chat
              messages={messages}
              onSend={onSend}
              onCancel={onCancel}
              busy={sending}
              notice={notice}
              waitingJob={waitingForAnswer}
              status={s}
              prefill={prefill}
              onPrefillUsed={() => setPrefill('')}
            />
          </div>
        ) : null}
      </main>

      <nav className="n-nav" aria-label="Ansichten">
        {VIEWS.map((entry) => (
          <button
            key={entry.id}
            type="button"
            className={'n-tab' + (view === entry.id ? ' is-on' : '')}
            aria-current={view === entry.id ? 'page' : undefined}
            onClick={() => setView(entry.id)}
          >
            {entry.label}
            {entry.id === 'quests' && waiting.length ? <em>{waiting.length}</em> : null}
            {entry.id === 'chat' && running.length ? <em>{running.length}</em> : null}
          </button>
        ))}
      </nav>

      <Tech
        open={techOpen}
        onClose={() => setTechOpen(false)}
        view={view}
        status={status}
        progression={progression}
        board={board}
        forum={forum}
        agents={agents}
        health={health}
      />
      <Settings
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onChange={changeSettings}
        onRestartOnboarding={() => { setSettingsOpen(false); setOnboardingDone(false); setOnboardOpen(true) }}
      />
      {onboardOpen && ready ? (
        <Onboarding
          onPrefill={(value) => { setPrefill(value); setView('chat') }}
          onClose={() => setOnboardOpen(false)}
        />
      ) : null}
    </div>
  )
}
