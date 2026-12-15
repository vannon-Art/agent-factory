import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { nameFor } from '/ui/cast.js'
import {
  useHealth, useStatus, useGlobalStatus, useProgression, useCoins, useBoard, useForum, useAgents, useEscalations,
  jobDetail, enqueueJob, startSwarm, messageJob, cancelJob, jobGroup, stateLabel,
} from './api.js'
import { useSession } from './use-session.mjs'
import { buildMessages, needsQuestion, planIntent, roleFromHint, situationLine } from './chat-model.mjs'
import { useReducedMotion, usePerformanceGuard } from './motion.js'
import { jobEvents, levelEvent } from './events.mjs'
import { playSound, unlockSound } from './sound.mjs'
import { readSettings, writeSettings, effectiveReduced, vibrate } from './settings.mjs'
import { Chat } from './Chat.jsx'
import { WorkspaceMenu } from './WorkspaceMenu.jsx'
import { Scene } from './Scene.jsx'
import { Queue } from './Queue.jsx'
import { Missions } from './Missions.jsx'
import { Figures } from './Figures.jsx'
import { Fusion } from './Fusion.jsx'
import { Forum } from './Forum.jsx'
import { Tech } from './Tech.jsx'
import { Settings } from './Settings.jsx'
import { AgentCard } from './AgentCard.jsx'
import { Onboarding, onboardingDone, setOnboardingDone } from './Onboarding.jsx'
import { useRecorder } from './use-recorder.mjs'
import { VIEWS } from './registry.mjs'
import { Boot } from './Boot.jsx'
import './tokens.css'
import './neu.css'
import './stage.css'

// Die Oberfläche: Chat ist der Eingang, die Bühne ist der Zustand.
// Genau ein Eingabeweg (das Chatfeld). Alles andere ist Anzeige oder Technik
// hinter einem Knopf. Sechs Ziele, je ein Tipp. Die Ziele stehen in der
// Registry (registry.mjs) — diese Datei verdrahtet nur noch.
const STORE = { session: 'factory.ui.session', messages: 'factory.ui.messages' }
const readStore = (key, fallback) => {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback } catch { return fallback }
}
const writeStore = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* privater Modus: Verlauf bleibt lokal im Speicher */ }
}

export function NeuApp() {
  const [ready, setReady] = useState(false)
  const [view, setView] = useState('chat')
  const [techOpen, setTechOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settings, setSettings] = useState(() => readSettings())
  const [onboardOpen, setOnboardOpen] = useState(() => !onboardingDone())
  const sessionId = useSession(ready, (error) => setNotice({ tone: 'bad', text: 'Sitzung nicht angelegt: ' + error.message }))
  const [userMessages, setUserMessages] = useState(() => readStore(STORE.messages, []))
  const [localMessages, setLocalMessages] = useState([])
  const [notice, setNotice] = useState(null)
  const [sending, setSending] = useState(false)
  const [details, setDetails] = useState({})
  const [fx, setFx] = useState(null)
  // Eine Wahrheit je Figur: eine Karte, geöffnet aus Graph, Chat, Gilde,
  // Sammlung oder Figurenansicht. Schließen führt zum Auslöser zurück.
  const [cardRole, setCardRole] = useState(null)
  const cardOpener = useRef(null)
  const openAgent = useCallback((role) => {
    if (!role) return
    cardOpener.current = typeof document !== 'undefined' ? document.activeElement : null
    setCardRole(role)
  }, [])
  const closeAgent = useCallback(() => {
    setCardRole(null)
    const opener = cardOpener.current
    setTimeout(() => { if (opener && opener.isConnected) opener.focus?.() }, 0)
  }, [])
  const [stageEnter, setStageEnter] = useState(false)
  const [prefill, setPrefill] = useState('')
  const { recording, recordCount, toggleRecording, downloadScript } = useRecorder()
  const systemReduced = useReducedMotion()
  const reduced = effectiveReduced(settings, systemReduced)

  const changeSettings = useCallback((patch) => {
    setSettings((prev) => writeSettings({ ...prev, ...patch }))
  }, [])

  const health = useHealth()
  const status = useStatus(sessionId)
  const globalStatus = useGlobalStatus()
  const progression = useProgression()
  const coins = useCoins()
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

  // Boot mindestens 700 ms, damit der Übergang kein Zucken ist. Die
  // Schriften werden mit abgewartet, sonst flackert die Bühne beim
  // Font-Swap (Canvas-Labels und Überschriften wechseln die Schrift).
  useEffect(() => {
    if (health.data || health.error) {
      let cancelled = false
      const fonts = typeof document !== 'undefined' && document.fonts
        ? document.fonts.ready.catch(() => undefined)
        : Promise.resolve()
      Promise.all([
        new Promise((resolve) => setTimeout(resolve, 700)),
        fonts,
      ]).then(() => { if (!cancelled) setReady(true) })
      return () => { cancelled = true }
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

  const pushUser = useCallback((text, to = null) => {
    setUserMessages((rows) => [...rows, { id: 'u-' + Date.now() + (to ? '-' + to : ''), at: new Date().toISOString(), text, ...(to ? { to } : {}) }])
  }, [])

  const say = useCallback((text, tone = 'info') => {
    setLocalMessages((rows) => [...rows, { key: 'local-' + Date.now(), at: new Date().toISOString(), who: 'Shinon', role: 'orchestrator', tone, text }])
  }, [])

  const onSend = useCallback(async (text, targetRole, modelPin) => {
    unlockSound()
    playSound('send', { enabled: settings.sound, reduced })
    pushUser(text, targetRole || null)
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
        const role = targetRole || roleFromHint(text)
        const created = await enqueueJob({ role, task: text, sessionId: sessionId || undefined, ...(modelPin ? { model: modelPin } : {}) })
        setNotice({ tone: 'ok', text: 'Angenommen als ' + nameFor(role) + ' · ' + (created?.id || 'ohne Kennung') })
      }
    } catch (error) {
      setNotice({ tone: 'bad', text: 'Nicht angenommen: ' + error.message })
      say('Das ging nicht: ' + error.message, 'bad')
    }
    setSending(false)
  }, [jobs, sessionId, pushUser, say, settings.sound, reduced])

  // Team-Auftrag (Swarm): die Runtime baut aus Ziel + Policy echte Jobs —
  // flach parallel je Rolle oder hierarchisch ueber einen Orchestrator.
  // Die Rueckmeldung nennt die tatsaechliche Job-Zahl der Antwort.
  const onSwarm = useCallback(async (body) => {
    unlockSound()
    playSound('send', { enabled: settings.sound, reduced })
    pushUser(body.goal)
    if (!sessionId) {
      setNotice({ tone: 'bad', text: 'Sitzung wird noch vorbereitet — gleich erneut senden.' })
      return
    }
    setSending(true)
    try {
      const result = await startSwarm(sessionId, body)
      const count = Array.isArray(result?.jobs) ? result.jobs.length : 0
      setNotice({ tone: 'ok', text: 'Team gestartet · ' + count + ' Job' + (count === 1 ? '' : 's') + (result?.policy?.hierarchical ? ' (hierarchisch)' : ' (parallel)') })
    } catch (error) {
      setNotice({ tone: 'bad', text: error.message })
    } finally {
      setSending(false)
    }
  }, [sessionId, settings.sound, reduced, pushUser])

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
  // Kopf-Kennzahlen nur aus echten Feldern: XP/Level aus /api/progression,
  // Pipeline-Stufe nur wenn eine laufende Mission sie liefert, Reibung als
  // Wort aus blockierten Jobs/Eskalationen — kein Prozent, kein Shop.
  const swarm = progression.data?.swarm || null
  const missionStage = s?.missions?.current?.stage ?? s?.missions?.current?.currentStage ?? null
  const frictionWord = blocked > 0 || (Number(s?.openEscalations) || 0) > 0
    ? 'angespannt'
    : waiting.length > 0 ? 'wartend' : 'ruhig'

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
          {swarm ? <span><b>{swarm.totalXp ?? 'unbekannt'}</b> XP · Level {swarm.avgLevel ?? 'unbekannt'}</span> : null}
          {missionStage !== null && missionStage !== undefined ? <span>Stufe <b>{missionStage}</b> von 7</span> : null}
          <span>Stimmung <b>{frictionWord}</b></span>
          {s?.run ? <span title={'Laufende Runtime-Sitzung: ' + s.run}>Run <b>{String(s.run)}</b></span> : null}
          {coins.data ? <span title={'Agent Coins aus echten XP geminted (4 XP = 1 Coin), Stand aus dem Coin-Ledger'}><b>{coins.data.balance ?? 'unbekannt'}</b> Coins</span> : null}
        </div>
        <nav className="n-head-nav" aria-label="Hauptnavigation">
          {[
            ['Übersicht', 'chat', () => setView('chat'), 'Bühne und Feed'],
            ['Agenten', 'figures', () => setView('figures'), 'Agentenpool'],
            ['Jobs', 'quests', () => setView('quests'), 'Warteschlange und Aufträge'],
            ['Netzwerk', 'missions', () => setView('missions'), 'Missionen und Battles der Agenten'],
          ].map(([label, id, action, hint]) => (
            <button key={id} type="button" className={view === id ? 'is-on' : ''} aria-current={view === id ? 'page' : undefined} aria-label={label + ': ' + hint} onClick={action}>{label}</button>
          ))}
          <button type="button" className={techOpen ? 'is-on' : ''} aria-expanded={techOpen} aria-label="Tracing: Technik und Ereignisse" onClick={() => setTechOpen((value) => !value)}>Tracing</button>
          <button type="button" className={settingsOpen ? 'is-on' : ''} aria-expanded={settingsOpen} aria-label="Konfiguration: Einstellungen" onClick={() => { unlockSound(); setSettingsOpen((value) => !value) }}>Konfiguration</button>
        </nav>
        <div className="n-head-actions">
          <WorkspaceMenu sessionId={sessionId} />
          <button
            type="button"
            className={'n-tech-toggle' + (settingsOpen ? ' is-on' : '')}
            aria-label="Einstellungen"
            aria-expanded={settingsOpen}
            onClick={() => { unlockSound(); setSettingsOpen((open) => !open) }}
          >
            Einstellungen
          </button>
          <button
            type="button"
            className={'n-tech-toggle' + (techOpen ? ' is-on' : '')}
            aria-label="Technik"
            aria-expanded={techOpen}
            onClick={() => setTechOpen((open) => !open)}
          >
            Technik
          </button>
          {recording ? (
            <>
              <button
                type="button"
                className="n-tech-toggle is-on"
                aria-pressed={recording}
                aria-label={`Aufnahme läuft, ${recordCount} Schritte. Erneut klicken zum Stoppen.`}
                onClick={toggleRecording}
              >
                {`● ${recordCount}`}
              </button>
              <button type="button" className="n-tech-toggle" onClick={downloadScript}>
                Skript laden
              </button>
            </>
          ) : null}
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
                board={board.data}
                globalStatus={globalStatus.data}
                waitingJob={waitingForAnswer}
                onChoice={(text) => onSend(text)}
                onOpenAgent={openAgent}
                onNavigate={(target) => setView(target)}
                onPrefill={(value) => { setPrefill(value); setView('chat') }}
              />
            )
            : null}
          {view === 'quests' ? <Queue status={s} /> : null}
          {view === 'missions' ? <Missions /> : null}
          {view === 'figures' ? <Figures status={s} progression={progression.data} agents={agents.data} onOpenAgent={openAgent} /> : null}
          {view === 'fusion' ? <Fusion progression={progression.data} loading={progression.loading} error={progression.error} /> : null}
          {view === 'forum' ? <Forum board={board} forum={forum} sessionId={sessionId} /> : null}
        </div>

        {view === 'chat' ? (
          <div className="n-panel-col">
            {status.error ? <p className="n-card n-note-bad" role="status">Verbindung gestört: {status.error}</p> : null}
            <Chat
              messages={messages}
              onSend={onSend}
              onSwarm={onSwarm}
              onCancel={onCancel}
              busy={sending}
              notice={notice}
              waitingJob={waitingForAnswer}
              status={s}
              prefill={prefill}
              onPrefillUsed={() => setPrefill('')}
              onOpenAgent={openAgent}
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
      {cardRole ? (
        <AgentCard
          role={cardRole}
          jobs={jobs}
          progression={progression.data}
          agents={s?.agents || []}
          onClose={closeAgent}
          onMessage={(id, text) => messageJob(id, text)}
          onSent={(role, text) => pushUser(text, role)}
          onOpenAgent={openAgent}
          onPrefill={(value) => { closeAgent(); setPrefill(value); setView('chat') }}
        />
      ) : null}
    </div>
  )
}
