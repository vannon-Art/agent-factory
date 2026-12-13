import React, { useEffect, useMemo, useRef, useState } from 'react'
import { identity } from '/ui/characters.js'
import { shortTask } from '/ui/graph-geometry.js'
import { phaseOfJob } from '/ui/l4-phases.js'
import { Avatar } from './Avatar.jsx'
import { ReportShelf } from './ReportShelf.jsx'
import { useStoreSelector } from './useStoreSelector.js'
import { bumpUnread, isNearBottom } from './panel-logic.js'
import { ChatComposer } from './ChatComposer.jsx'
import { ApprovalsPanel } from './ApprovalsPanel.jsx'
import { nameFor } from '/ui/cast.js'

const ORCHESTRATOR_NAME = nameFor('orchestrator')
import { findLiveOrchestrator, LIVE_JOB_STATES } from '/ui/store-selectors.js'

const STARTER_PROMPTS = [
  'Status & offene Aufgaben im Projekt zusammenfassen',
  'Codebase auf Risiken prüfen und Review delegieren',
  'Nächsten Umsetzungsschritt planen und verteilen',
]

function timeLabel(iso) {
  const s = String(iso || '')
  return s.length >= 16 ? s.slice(11, 16) : 'jetzt'
}

export function OrchestratorChatPanel({ store }) {
  const {
    jobs,
    missions,
    events,
    recentEvents,
    sessions,
    selectedSessionId,
    optimisticChat,
    progression,
  } = useStoreSelector(store, store.selectors.orchestratorChat)
  const { activeRailTab } = useStoreSelector(store, store.selectors.layout)
  const {
    entryMode,
    roles,
    workspaces,
    selectedWorkspace,
    projectLabel,
    intakePreview,
  } = useStoreSelector(store, store.selectors.composer)

  const [sending, setSending] = useState(false)
  const [scopeAll, setScopeAll] = useState(false)
  const [globalJobs, setGlobalJobs] = useState(null)
  const [globalError, setGlobalError] = useState(false)
  const [unread, setUnread] = useState(0)
  const feedRef = useRef(null)
  const stickRef = useRef(true)
  const prevFeedLenRef = useRef(0)
  const prevFeedScopeRef = useRef('')
  // null ist ein laufender Ladevorgang, kein leerer Betrieb. Die Gesamtansicht
  // darf während des ersten Snapshots nicht wie ein stiller Direktkanal
  // aussehen; genau diese Täuschung war der Fehler.
  const globalLoading = scopeAll && globalJobs === null && !globalError

  const selectedSession = sessions.find((s) => s.id === selectedSessionId) || null
  // Die Session-ID bestimmt die Datenbasis. Die Gesamtansicht ist ein
  // ausdrücklich gewählter, nur lesender Sonderfall — kein stiller Fallback.
  const scopeSessionId = scopeAll ? '' : selectedSessionId
  // Die Gesamtansicht braucht einen echten globalen Status. Der normale
  // Status ist serverseitig auf die gewählte Session gefiltert; ihn als
  // „alle Sessions“ auszugeben wäre genau die Täuschung, die weg soll.
  const sourceJobs = scopeAll ? (globalJobs || []) : jobs
  const scopedJobs = useMemo(
    () => (scopeSessionId ? sourceJobs.filter((j) => j.sessionId === scopeSessionId) : sourceJobs),
    [sourceJobs, scopeSessionId],
  )
  const scopedJobIds = useMemo(() => new Set(scopedJobs.map((j) => j.id)), [scopedJobs])
  const eventInScope = (jobId, eventSessionId) => {
    if (!scopeSessionId) return true
    if (eventSessionId && String(eventSessionId) === scopeSessionId) return true
    return Boolean(jobId && scopedJobIds.has(jobId))
  }
  const orchAll = useMemo(
    () => scopedJobs.filter((j) => j.role === 'orchestrator' && String(j.jobKind || 'work') !== 'skill_outjob'),
    [scopedJobs],
  )
  const standaloneAll = useMemo(
    () => scopedJobs.filter((j) => j.role !== 'orchestrator' && !j.parentId && String(j.jobKind || 'work') !== 'skill_outjob'),
    [scopedJobs],
  )
  const orchJobs = useMemo(() => orchAll.slice(0, 14).reverse(), [orchAll])
  const standaloneJobs = useMemo(() => standaloneAll.slice(0, 8).reverse(), [standaloneAll])
  // Ohne Session gibt es keinen Adressaten. Die Gesamtansicht darf laufende
  // Läufe zeigen, aber nicht als „mein Orchestrator“ ausgeben.
  const liveOrch = useMemo(
    () => findLiveOrchestrator(scopedJobs, scopeSessionId, { allowAny: scopeAll }),
    [scopedJobs, scopeAll, scopeSessionId],
  )
  // Bei gewählter Session liefert der Server missions.current genau dafür.
  // In der Gesamtansicht wäre dieselbe Mission eine falsche Zuordnung.
  const currentMission = !scopeAll && selectedSessionId && missions?.current && missions.current.sessionId === selectedSessionId
    ? missions.current
    : null
  const presence = useMemo(() => {
    if (globalLoading) return []
    const byRole = new Map()
    for (const job of scopedJobs) {
      if (!LIVE_JOB_STATES.has(job.state) || String(job.jobKind || 'work') === 'skill_outjob') continue
      if (!byRole.has(job.role)) byRole.set(job.role, job)
    }
    return [...byRole.values()].slice(0, 6)
  }, [scopedJobs, globalLoading])

  const missionProgress = useMemo(() => {
    if (scopeAll) {
      return {
        pct: 0,
        label: liveOrch ? 'Aktiv' : 'Gesamtansicht',
        goal: 'Gesamtansicht über alle Sessions — nur lesend. Für Aufträge eine Session wählen.',
      }
    }
    if (!selectedSessionId) {
      return {
        pct: 0,
        label: 'Gesamtansicht',
        goal: 'Keine Session gewählt — Fragen laufen direkt, Aufträge legen eine Session an.',
      }
    }
    if (!currentMission) return { pct: 0, label: 'Bereit', goal: `Direktkanal zu ${ORCHESTRATOR_NAME} bereit — Auftrag oder Frage senden.` }
    const stages = currentMission.stages || []
    const done = stages.filter((s) => s.state === 'complete').length
    const running = stages.some((s) => s.state === 'running')
    const pct = stages.length
      ? Math.round(((done + (running ? 0.5 : 0)) / stages.length) * 100)
      : (currentMission.state === 'complete' ? 100 : 18)
    const label = currentMission.state === 'blocked'
      ? 'Blockiert'
      : currentMission.state === 'complete'
        ? 'Fertig'
        : 'Aktiv'
    return {
      pct: Math.max(0, Math.min(100, pct)),
      label,
      goal: String(currentMission.goal || '').replace(/\s+/g, ' ').trim() || 'Mission aktiv',
    }
  }, [currentMission, scopeAll, liveOrch, selectedSessionId])

  // Kinder pro Orchestrator-Job gruppieren, damit Delegationen direkt im Chat mit eigenem Avatar erscheinen
  const childrenByParent = useMemo(() => {
    const map = new Map()
    for (const j of scopedJobs) {
      if (!j.parentId || String(j.jobKind || 'work') === 'skill_outjob') continue
      const arr = map.get(j.parentId) || []
      arr.push(j)
      map.set(j.parentId, arr)
    }
    return map
  }, [scopedJobs])

  const outjobBySourceJob = useMemo(() => {
    const map = new Map()
    for (const j of scopedJobs) {
      if (String(j.jobKind || 'work') !== 'skill_outjob' || !j.sourceJobId) continue
      if (!map.has(j.sourceJobId)) map.set(j.sourceJobId, j)
    }
    return map
  }, [scopedJobs])

  const impulseByJob = useMemo(() => {
    const map = new Map()
    for (const imp of progression?.recentImpulses || []) {
      if (!eventInScope(imp?.jobId, imp?.sessionId)) continue
      if (imp?.jobId && !map.has(imp.jobId)) map.set(imp.jobId, imp)
    }
    for (const ev of [...recentEvents, ...events]) {
      if (!String(ev?.type || '').startsWith('skill.')) continue
      if (ev.type === 'skill.activated' || ev.type === 'skill.outjob.start' || ev.type === 'skill.outjob.queued') continue
      const p = ev.payload && typeof ev.payload === 'object' ? ev.payload : ev
      if (eventInScope(p.jobId, p.sessionId || ev.sessionId) && p.jobId && p.summary && !map.has(p.jobId)) {
        map.set(p.jobId, { jobId: p.jobId, summary: p.summary, action: ev.type.replace('skill.', ''), skillName: p.skillName })
      }
    }
    return map
  }, [progression, recentEvents, events, scopeSessionId, scopedJobIds])

  const activatedByJob = useMemo(() => {
    const map = new Map()
    for (const j of scopedJobs) {
      if (Array.isArray(j.activatedSkills) && j.activatedSkills.length) {
        map.set(j.id, j.activatedSkills)
      }
    }
    for (const ev of [...recentEvents, ...events]) {
      if (ev?.type !== 'skill.activated') continue
      const p = ev.payload && typeof ev.payload === 'object' ? ev.payload : ev
      if (!eventInScope(p.jobId, p.sessionId || ev.sessionId) || !p.jobId || !p.skillName) continue
      const prev = map.get(p.jobId) || []
      if (!prev.some((x) => x.skillName === p.skillName)) {
        map.set(p.jobId, [...prev, p])
      }
    }
    return map
  }, [scopedJobs, recentEvents, events, scopeSessionId, scopedJobIds])

  // Chronologische Nachrichtenliste aus echten Jobs, delegierten Fachagenten, Berichten und Benutzereingaben
  const messages = useMemo(() => {
    const items = []
    const seenUserKeys = new Set()

    for (const j of orchJobs) {
      const createdAt = j.createdAt || ''
      const taskText = String(j.task || '').trim()
      if (taskText) {
        seenUserKeys.add(taskText.toLowerCase())
        items.push({
          id: `u-${j.id}`,
          who: 'user',
          text: taskText,
          time: timeLabel(createdAt),
          sortKey: createdAt || j.id,
          jobId: j.id,
        })
      }

      const kids = childrenByParent.get(j.id) || []
      const isLive = LIVE_JOB_STATES.has(j.state)
      const summary = String(
        j.resultPreview ||
        j.contract?.summary ||
        j.error ||
        (isLive ? 'Koordiniert den Auftrag.' : 'Kein Ergebnisbericht.'),
      ).trim()
      const orchLearn = !isLive ? impulseByJob.get(j.id) || null : null
      const orchOutjob = outjobBySourceJob.get(j.id) || null
      const orchActs = activatedByJob.get(j.id) || []

        items.push({
        id: `k-${j.id}`,
        who: 'orchestrator',
        role: 'orchestrator',
        authorName: ORCHESTRATOR_NAME,
        authorRole: 'Orchestrator',
        tag: phaseOfJob(j).label,
        text: summary,
        learningNote: orchLearn?.summary || (orchOutjob?.state === 'running' ? '⚒ Skill-Schmiede Outjob läuft…' : null),
        activatedSkills: orchActs,
        state: j.state || 'queued',
        exit: j.exit,
        time: timeLabel(j.finishedAt || j.createdAt),
        sortKey: (j.finishedAt || createdAt || j.id) + '~1',
        jobId: j.id,
      })

      // Delegierte Worker als echte Zwischenstimmen im Team-Chat zeigen
      for (const child of kids.slice(0, 4)) {
        const chId = identity(child.role)
        // Die Aufgabe eines Kindes ist kein Ergebnis. Sie hier als "Antwort"
        // anzuzeigen spiegelte den Nutzertext zurueck und sah wie ein Echo aus.
        const childText = String(
          child.resultPreview ||
          child.contract?.summary ||
          child.error ||
          (LIVE_JOB_STATES.has(child.state) ? 'Noch kein Zwischenbericht.' : 'Ohne Ergebnisbericht.'),
        ).trim()
        const childLearn = child.state === 'complete' ? impulseByJob.get(child.id) || null : null
        const childOutjob = outjobBySourceJob.get(child.id) || null
        const childActs = activatedByJob.get(child.id) || []
        items.push({
          id: `c-${child.id}`,
          who: 'agent',
          role: child.role,
          authorName: chId.name,
          authorRole: chId.role,
          tag: phaseOfJob(child).label,
          text: childText,
          learningNote: childLearn?.summary || (childOutjob?.state === 'running' ? '⚒ Skill-Schmiede Outjob läuft…' : null),
          activatedSkills: childActs,
          state: child.state || 'queued',
          time: timeLabel(child.finishedAt || child.createdAt),
          sortKey: (child.finishedAt || child.createdAt || j.id) + '~2',
          jobId: child.id,
        })
      }
    }

    for (const sj of standaloneJobs) {
      const sId = identity(sj.role)
      const sLearn = sj.state === 'complete' ? impulseByJob.get(sj.id) || null : null
      const sOutjob = outjobBySourceJob.get(sj.id) || null
      const sActs = activatedByJob.get(sj.id) || []
      items.push({
        id: `s-${sj.id}`,
        who: 'agent',
        role: sj.role,
        authorName: sId.name,
        authorRole: sId.role,
        tag: phaseOfJob(sj).label,
        text: String(sj.resultPreview || sj.contract?.summary || sj.error || sj.task || 'Auftrag').trim(),
        learningNote: sLearn?.summary || (sOutjob?.state === 'running' ? '⚒ Skill-Schmiede Outjob läuft…' : null),
        activatedSkills: sActs,
        state: sj.state || 'queued',
        time: timeLabel(sj.finishedAt || sj.createdAt),
        sortKey: (sj.finishedAt || sj.createdAt || sj.id) + '~1',
        jobId: sj.id,
      })
    }

    // Direkte Nachfragen / User-Messages aus Trace-Events
    const allEv = [...recentEvents, ...events]
    const seenEvIds = new Set()
    for (const ev of allEv) {
      if (!ev || seenEvIds.has(ev.id)) continue
      seenEvIds.add(ev.id)
      const type = String(ev.type || '')
      const payload = ev.payload && typeof ev.payload === 'object' ? ev.payload : ev
      if (type === 'user.message' && !eventInScope(payload.jobId || ev.jobId || null, payload.sessionId || ev.sessionId)) continue
      if (type === 'user.message' && (payload.body || payload.message || payload.text)) {
        const body = String(payload.body || payload.message || payload.text).trim()
        if (!body || seenUserKeys.has(body.toLowerCase())) continue
        seenUserKeys.add(body.toLowerCase())
        items.push({
          id: `ev-u-${ev.id}`,
          who: 'user',
          text: body,
          time: timeLabel(ev.t),
          sortKey: ev.t || String(ev.id),
          jobId: ev.jobId || payload.jobId || null,
        })
      }
    }

    // Aktuelle Zwischenberichte der laufenden Mission einweben
    const reports = currentMission?.reports || []
    for (const rep of reports.slice(-6)) {
      if (!rep?.body) continue
      items.push({
        id: `rep-${rep.id || rep.createdAt || rep.stage}`,
        who: 'orchestrator',
        role: 'orchestrator',
        authorName: ORCHESTRATOR_NAME,
        authorRole: 'Orchestrator',
        text: rep.body,
        tag: rep.stage ? `Stufe ${rep.stage}` : 'Bericht',
        state: 'running',
        time: timeLabel(rep.createdAt),
        sortKey: rep.createdAt || '',
      })
    }

    // Runtime XP-Strafen & Bonus-Dialoge einweben (inkl. technischem Fehlermuster innerhalb des Dialogs)
    const seenDialogueKeys = new Set()
    const pushXpDialogue = (d) => {
      if (!d || !d.dialogue) return
      if (!eventInScope(d.jobId || d.refId || null, d.sessionId)) return
      const key = `${d.jobId || d.refId || ''}:${d.patternKey || ''}:${d.xpDelta || 0}`
      if (seenDialogueKeys.has(key)) return
      seenDialogueKeys.add(key)
      const isPenalty = Number(d.xpDelta || 0) < 0
      const targetId = identity(d.role || 'editor')
      const speakerRole = isPenalty ? 'orchestrator' : (d.role || 'orchestrator')
      const speakerId = identity(speakerRole)
      items.push({
        id: `xpd-${d.id || key}`,
        who: speakerRole === 'orchestrator' ? 'orchestrator' : 'agent',
        role: speakerRole,
        authorName: isPenalty ? ORCHESTRATOR_NAME : targetId.name,
        authorRole: isPenalty ? `Rüge an ${targetId.name}` : speakerId.role,
        tag: isPenalty ? `${d.xpDelta} XP` : `+${d.xpDelta} Bonus-XP`,
        text: d.dialogue,
        xpKind: isPenalty ? 'penalty' : 'bonus',
        xpTech: `${d.patternLabel || d.patternKey || 'Muster'}${d.streak ? ` · Serie ×${d.streak}` : ''}`,
        time: timeLabel(d.createdAt),
        sortKey: (d.createdAt || 'zzzz') + '~3',
        jobId: d.jobId || d.refId || null,
      })
    }

    for (const d of progression?.recentDialogues || []) {
      pushXpDialogue(d)
    }
    for (const ev of [...recentEvents, ...events]) {
      const t = String(ev?.type || '')
      if (t === 'progression.xp_penalty' || t === 'progression.xp_bonus') {
        const p = ev.payload && typeof ev.payload === 'object' ? ev.payload : ev
        pushXpDialogue({
          id: `ev-${ev.id}`,
          role: p.role,
          xpDelta: p.xpDelta,
          dialogue: p.dialogue || p.summary,
          patternKey: p.patternKey,
          patternLabel: p.patternLabel,
          streak: p.streak,
          jobId: p.jobId || ev.jobId,
          sessionId: p.sessionId || ev.sessionId || null,
          createdAt: ev.t,
        })
      } else if (t === 'skill.escalated' || t === 'skill.forgotten') {
        const p = ev.payload && typeof ev.payload === 'object' ? ev.payload : ev
        if (!eventInScope(p.jobId || ev.jobId || null, p.sessionId || ev.sessionId)) continue
        const targetId = identity(p.role || 'editor')
        const isForgotten = t === 'skill.forgotten'
        items.push({
          id: `ske-${ev.id}`,
          who: isForgotten ? 'orchestrator' : 'agent',
          role: isForgotten ? 'orchestrator' : (p.role || 'editor'),
          authorName: isForgotten ? ORCHESTRATOR_NAME : targetId.name,
          authorRole: isForgotten ? `Skill-Prüfung · ${targetId.name}` : targetId.role,
          tag: isForgotten ? 'Skill vergessen' : 'Skill-Eskalation',
          text: p.summary || `${targetId.name}: ${p.skillName || 'Skill'}`,
          xpKind: isForgotten ? 'penalty' : 'bonus',
          time: timeLabel(ev.t),
          sortKey: (ev.t || 'zzzz') + '~4',
          jobId: p.jobId || ev.jobId || null,
        })
      }
    }

    // Optimistische Benutzernachrichten und direkte Orchestrator-Antworten. Die
    // Antwort ist kein Job und wird deshalb nicht aus der Jobliste erfunden.
    for (const opt of (scopeAll ? [] : optimisticChat)) {
      if (!opt?.body) continue
      if (opt.who === 'orchestrator') {
        items.push({
          id: opt.id,
          who: 'orchestrator',
          role: 'orchestrator',
          authorName: ORCHESTRATOR_NAME,
          authorRole: 'Orchestrator',
          tag: 'Direkt',
          text: opt.body,
          state: 'complete',
          time: timeLabel(opt.createdAt),
          sortKey: opt.createdAt || 'zzzz',
        })
        continue
      }
      if (opt.status === 'sent' && seenUserKeys.has(opt.body.toLowerCase())) continue
      items.push({
        id: opt.id,
        who: 'user',
        text: opt.body,
        time: timeLabel(opt.createdAt),
        sortKey: opt.createdAt || 'zzzz',
        pending: opt.status === 'sending',
        error: opt.error || null,
      })
    }

    return items.sort((a, b) => String(a.sortKey).localeCompare(String(b.sortKey)))
  }, [orchJobs, standaloneJobs, childrenByParent, outjobBySourceJob, activatedByJob, recentEvents, events, currentMission, optimisticChat, impulseByJob, progression, scopeSessionId, scopedJobIds, scopeAll])

  const readOnlyScope = scopeAll && Boolean(selectedSessionId)

  const scrollFeedToBottom = () => {
    const el = feedRef.current
    if (!el) return
    el.scrollTop = el.scrollHeight
    stickRef.current = true
    setUnread(0)
  }

  const handleFeedScroll = () => {
    const near = isNearBottom(feedRef.current)
    stickRef.current = near
    if (near) setUnread(0)
  }

  // Nur nachziehen, wenn der Nutzer ohnehin am Ende liest. Wer mitten in
  // einem älteren Bericht steckt, bleibt dort und bekommt einen Zähler.
  useEffect(() => {
    const el = feedRef.current
    if (!el) return
    const scopeKey = `${selectedSessionId}|${scopeAll}`
    const previousLength = prevFeedLenRef.current
    const scopeChanged = prevFeedScopeRef.current !== scopeKey
    prevFeedScopeRef.current = scopeKey
    prevFeedLenRef.current = messages.length
    if (scopeChanged) {
      stickRef.current = true
      setUnread(0)
      el.scrollTop = el.scrollHeight
      return
    }
    if (messages.length <= previousLength) return
    const added = messages.length - previousLength
    if (stickRef.current) {
      el.scrollTop = el.scrollHeight
    } else {
      setUnread((count) => bumpUnread(count, added))
    }
  }, [messages.length, selectedSessionId, scopeAll])

  useEffect(() => {
    setScopeAll(false)
    setUnread(0)
  }, [selectedSessionId])

  // Echter globaler Status für die Gesamtansicht. Bewusst Polling statt SSE:
  // der Snapshot ist ein Lesebild und darf den Session-Status nicht ersetzen.
  useEffect(() => {
    if (!scopeAll) {
      setGlobalJobs(null)
      setGlobalError(false)
      return undefined
    }
    let alive = true
    const load = () => {
      store.api('/api/status')
        .then((data) => {
          if (!alive) return
          setGlobalJobs(Array.isArray(data?.jobs) ? data.jobs : [])
          setGlobalError(false)
        })
        .catch(() => { if (alive) setGlobalError(true) })
    }
    load()
    const timer = setInterval(load, 5000)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [scopeAll, store])

  // Beim Zurückwechseln in den Chat ist die Scrollposition im versteckten
  // Panel verloren; dann gilt wieder „am Ende lesen“.
  useEffect(() => {
    if (activeRailTab !== 'chat') return
    scrollFeedToBottom()
  }, [activeRailTab])

  // Eine Eingabe fuer den Direktkanal: das Auftragsfeld im Dock. Das Panel
  // fuehrt das Gespraech; zwei Textfelder mit demselben Ziel waren zwei Wege
  // zum selben Ort. Die Vorschlaege senden deshalb direkt.
  const submitMessage = async (textToSend) => {
    const clean = String(textToSend || '').trim()
    if (!clean || sending || readOnlyScope) return
    setSending(true)
    try {
      await store.sendOrchestratorChat(composeIntakeText(clean))
    } finally {
      setSending(false)
    }
  }

  const handleCancel = async () => {
    if (!liveOrch || readOnlyScope) return
    if (!globalThis.confirm?.('Laufenden Orchestrator abbrechen?')) return
    try {
      await store.cancelMissionJob(liveOrch.id)
    } catch (error) {
      store.showToast('Fehler: ' + error.message)
    }
  }

  // Der Composer (Frage/Auftrag/Mission) lebt als eigenes Modul im Chat
  // (ChatComposer.jsx); hier bleibt nur das Forum-Feld darunter.
  const [boardBody, setBoardBody] = useState('')
  useEffect(() => { setBoardBody('') }, [selectedSessionId])
  const isOrch = entryMode === 'orchestrator'

  const handleBoardSubmit = async (e) => {
    e.preventDefault()
    try {
      const mentions = [...new Set((boardBody.match(/@([a-z][a-z0-9_-]*)/gi) || []).map((m) => m.slice(1).toLowerCase()))].join(', ')
      await store.postBoard({ body: boardBody, mentions })
      setBoardBody('')
    } catch (error) {
      store.showToast('Fehler: ' + error.message)
    }
  }

  return (
    <section className="panel orch-chat" id="p-orch-chat" aria-label="Direkt-Chat mit dem Orchestrator">
      <div className="orch-mission-pin">
        <div className="orch-pin-top">
          <span className="orch-pin-star" aria-hidden="true">★</span>
          <h2 className="orch-pin-title">
            {currentMission
              ? `Mission: ${shortTask(currentMission.scope || currentMission.goal, 80)}`
              : `Orchestrator · ${ORCHESTRATOR_NAME}`}
          </h2>
          <span
            className={'orch-pin-badge' + (currentMission?.state === 'blocked' ? ' is-bad' : liveOrch ? ' is-live' : '')}
            id="orch-chat-status"
          >
            {liveOrch
              ? `Aktiv · ${scopeAll || !selectedSession ? 'alle Sessions' : shortTask(selectedSession.name, 14)}`
              : missionProgress.label}
          </span>
          {liveOrch && !readOnlyScope ? (
            <button className="ghost orch-stop-btn" type="button" onClick={handleCancel}>Stopp</button>
          ) : null}
        </div>
        <div className="orch-pin-goal" title={missionProgress.goal}>
          Ziel: {shortTask(missionProgress.goal, 170)}
        </div>
        <div className="orch-scope-line">
          <span className="orch-scope-kicker">Bereich</span>
          {selectedSessionId ? (
            <button
              type="button"
              className={'orch-scope-btn' + (scopeAll ? ' is-all' : '')}
              onClick={() => setScopeAll((value) => !value)}
              title={scopeAll
                ? 'Zurück auf das gewählte Kapitel'
                : 'Alle Sessions anzeigen — lesend, ohne Aufträge zu starten'}
            >
              {scopeAll
                ? 'Gesamtansicht · alle Sessions'
                : `Kapitel · ${shortTask(selectedSession?.name || 'gewählt', 30)}`}
            </button>
          ) : (
            <>
              <span className="orch-scope-static">Gesamtansicht · kein Kapitel</span>
              <button
                type="button"
                className="ghost orch-scope-btn"
                onClick={() => {
                  store.setRailTab('monitor')
                  store.setMonitorTab('sessions')
                }}
              >
                Kapitel wählen
              </button>
            </>
          )}
          {readOnlyScope ? <span className="orch-scope-warn">nur lesend</span> : null}
          {scopeAll && globalError ? <span className="orch-scope-warn">Status nicht lesbar — unvollständig</span> : null}
        </div>
        <div className="orch-presence" aria-label="Anwesende Agenten">
          {presence.length ? presence.map((job) => {
            const person = identity(job.role)
            return (
              <span className="orch-presence-chip" key={job.id} title={`${person.name} · ${job.task || job.role}`}>
                <Avatar role={job.role} size={20} />
                <b>{person.name}</b>
                <em>{phaseOfJob(job).label}</em>
              </span>
            )
          }) : (
            <span className="orch-presence-empty">
              {globalLoading
                ? 'Status wird geladen …'
                : scopeAll
                  ? 'Keine laufenden Läufe in der Gesamtansicht'
                  : `Büro still · ${ORCHESTRATOR_NAME} wartet auf den nächsten Auftrag`}
            </span>
          )}
        </div>
        <div className="orch-pin-track" aria-label={`Fortschritt ${missionProgress.pct}%`}>
          <i style={{ width: `${Math.max(currentMission ? 10 : 0, missionProgress.pct)}%` }} />
        </div>
      </div>

      <ReportShelf store={store} />

      <div className="orch-feed" ref={feedRef} id="orch-feed" onScroll={handleFeedScroll}>
        {globalLoading ? (
          <div className="orch-welcome" role="status">
            <p className="orch-welcome-lead">Gesamtansicht wird geladen …</p>
          </div>
        ) : !messages.length && scopeAll ? (
          <div className="orch-welcome">
            <p className="orch-welcome-lead">
              Keine geladenen Läufe in der Gesamtansicht. Wähle ein Kapitel, um direkt mit {ORCHESTRATOR_NAME} zu sprechen.
            </p>
          </div>
        ) : !messages.length ? (
          <div className="orch-welcome">
            <p className="orch-welcome-lead">
              Direktkanal zu <strong>{ORCHESTRATOR_NAME}</strong>. Eine Frage wird direkt beantwortet, ein kleiner Auftrag geht als einzelner Job raus, und nur echter Strukturbedarf startet eine Mission. {ORCHESTRATOR_NAME} sagt dir, was er daraus macht.
            </p>
            <div className="orch-starters">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  className="ghost orch-starter"
                  disabled={sending || readOnlyScope}
                  onClick={() => { void submitMessage(prompt) }}
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div key={msg.id} className={`orch-row is-${msg.who}${msg.xpKind ? ` is-xp-dialogue is-${msg.xpKind}` : ''}`}>
              <div className="orch-row-avatar">
                {msg.who === 'user' ? (
                  <span className="orch-user-av" aria-hidden="true">Du</span>
                ) : (
                  <Avatar role={msg.role || 'orchestrator'} size={34} />
                )}
              </div>
              <div className="orch-row-main">
                <div className="orch-msg-head">
                  <span className="orch-msg-author">
                    {msg.who === 'user' ? 'Du' : msg.authorName}
                  </span>
                  {msg.authorRole && !identity(msg.authorRole) ? (
                    <span className="orch-msg-subrole">· {msg.authorRole}</span>
                  ) : null}
                  {msg.tag ? <span className="orch-msg-tag">{msg.tag}</span> : null}
                  <span className="orch-msg-time">{msg.time}</span>
                </div>
                <div className={`orch-bubble is-${msg.who}${msg.xpKind ? ` is-xp-${msg.xpKind}` : ''}`}>
                  <div className="orch-msg-body">{msg.text}</div>
                  {msg.xpTech ? (
                    <div className="orch-xp-callout">
                      <span className="orch-xp-tech">{msg.xpTech}</span>
                    </div>
                  ) : null}
                  {Array.isArray(msg.activatedSkills) && msg.activatedSkills.length ? (
                    <div
                      className="orch-skill-activated"
                      style={{ '--fx-c1': msg.activatedSkills[0]?.animationSpec?.primaryColor || '#38bdf8' }}
                    >
                      ⚡ Fähigkeit aktiviert: {msg.activatedSkills.map((a) => `${a.skillName} (Lv.${a.level || 1})`).join(' · ')}
                    </div>
                  ) : null}
                  {msg.learningNote ? (
                    <div className="orch-skill-outcome">✦ {msg.learningNote}</div>
                  ) : null}
                  {msg.error ? <div className="orch-msg-err">{msg.error}</div> : null}
                  {msg.jobId && msg.who !== 'user' ? (
                    <button
                      type="button"
                      className="orch-dossier-link"
                      onClick={() => store.openJobDossier(msg.jobId, 'task').catch(() => {})}
                    >
                      Akte öffnen
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          ))
        )}

        {liveOrch ? (
          <div className="orch-typing" aria-live="polite">
            <span className="orch-typing-dot" />
            <span>{readOnlyScope ? 'Laufende Läufe — die Gesamtansicht ist lesend' : `${ORCHESTRATOR_NAME} arbeitet aktiv — Antworten erscheinen live`}</span>
          </div>
        ) : null}

        {messages.length > 0 && (orchAll.length > orchJobs.length || standaloneAll.length > standaloneJobs.length) ? (
          <div className="orch-feed-note">
            Ausschnitt: {orchJobs.length} von {orchAll.length} Orchestrator-Läufen
            {standaloneAll.length ? ` · ${standaloneJobs.length} von ${standaloneAll.length} Einzeljobs` : ''}
            {' '}· ältere sind hier nicht geladen
          </div>
        ) : null}
      </div>

      {unread > 0 ? (
        <button type="button" className="orch-new-messages" onClick={scrollFeedToBottom}>
          ↓ {unread} neue {unread === 1 ? 'Nachricht' : 'Nachrichten'}
          <span>ans Ende springen</span>
        </button>
      ) : null}

      <ApprovalsPanel store={store} selectedSessionId={selectedSessionId} scopeAll={scopeAll} />

      {!scopeAll ? (
        <div className="orch-composer">
          <ChatComposer
            store={store}
            isOrch={isOrch}
            roles={roles}
            jobs={jobs}
            sessions={sessions}
            selectedSessionId={selectedSessionId}
            selectedWorkspace={selectedWorkspace}
            projectLabel={projectLabel}
            workspaces={workspaces}
            intakePreview={intakePreview}
          />
          <form id="boardform" onSubmit={handleBoardSubmit}>
            <input
              id="body"
              placeholder="Offener Punkt ins Forum"
              autoComplete="off"
              required
              value={boardBody}
              onChange={(e) => setBoardBody(e.target.value)}
            />
            <button type="submit">Posten</button>
          </form>
        </div>
      ) : null}
    </section>
  )
}
