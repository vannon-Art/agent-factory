// Gekapselter UI-Store & einheitlicher API-Adapter (P7):
// Haelt exakt eine Zustandswahrheit fuer Topbar, Buehne, Panels, Drawer,
// Freigaben und SSE-Events (ausschliesslich React-L4-Laufzeit).
import { api } from '/ui/core.js'
import { nameFor } from '/ui/cast.js'
import { buildSelectors } from '/ui/store-selectors-map.js'
import { normalizeSnapshot, diffSnapshots } from '/ui/l4-projection.js'
import { deriveTeamSlots } from '/ui/l4-team.js'
import { findLiveOrchestrator } from '/ui/store-selectors.js'
import { resolveIdleDialog } from '/ui/idle-dialog.js'
import {
  MAX_REPORT_ARCHIVE,
  agentProfileFor,
  normalizeReportSettings,
  reportArchiveFromStorage,
  reportSettingsFromStorage,
  reportStatusLabel,
  reportStatusTone,
  reportSummary,
  reportTitle,
} from '/ui/job-report.js'

// Re-Exporte binden lokal nichts. Die beiden Namen werden im Closure-Koerper
// benutzt (uiMode-Zeile 25, pushEvent-Filter, Trace-Filter) und brauchen daher
// eine echte Import-Bindung; der Re-Export bleibt fuer die oeffentliche Flaeche
// zusaetzlich stehen. Ohne diesen Import wirft createStore() beim Aufruf
// `ReferenceError: resolveUiMode is not defined` und der L4-Boot stirbt.
import { resolveUiMode, visibleEvent, domainsForEvent as baseDomainsForEvent } from '/ui/store-mode.js'
import { createBoardActions } from '/ui/store-board.js'

export { resolveUiMode, canBootReactL4, visibleEvent } from '/ui/store-mode.js'

// Gilden-Ereignisse leben in derselben SSE-Wahrheit wie Progression, Status
// und Sessions. Der Basis-Selektor bleibt modular; die Gilde wird hier
// ergaenzt, damit ein Skill-/Job-Abschluss das Gilden-Panel mitzieht.
export function domainsForEvent(ev) {
  const type = String(ev?.type || '')
  if (type.startsWith('guild.')) return ['guild', 'progression']
  const domains = baseDomainsForEvent(ev)
  if (type.startsWith('skill.') || type.startsWith('progression.')) return [...domains, 'guild']
  if (['job.end', 'job.finish', 'job.failed', 'mission.complete', 'mission.done'].includes(type)) return [...domains, 'guild']
  return domains
}
export { shallowEqual, computeVisibleWindow } from '/ui/store-selectors.js'

export function createStore({ apiFn = api, env = globalThis } = {}) {
  let prevSnapshot = null
  let sessionTouched = false
  let initialSessionPicked = false
  let seenReleases = new Set()
  let lastSpark = 0
  let toastTimer = null
  let toastSeq = 0
  let reportRequestSeq = 0
  const reportedReportKeys = new Set()
  const reportStorage = (() => {
    try { return env?.localStorage || null } catch { return null }
  })()

  let state = {
    uiMode: resolveUiMode(env),
    entryMode: 'orchestrator',
    status: { queue: 0, jobs: [], agents: [], runningJobs: [], waitingJobs: [], board: { pings: 0, delivered: 0, fetched: 0, seen: 0, done: 0 }, missions: null, release: null },
    routing: { keys: [], metrics: null },
    board: { threads: [], statuses: [] },
    roles: [],
    sessions: [],
    workspaces: [],
    progression: null,
    // `null` heisst: noch nie erfolgreich geladen. Ein leerer Pool ist ein
    // erfolgreicher Zustand, ein kaputter Request nicht. Sonst sieht jeder
    // 500er wie „kein Modell ausgewaehlt“ aus.
    guild: null,
    guildLoading: false,
    guildError: null,
    guildSaving: null,
    relationByActor: {},
    relationLoading: {},
    relationError: {},
    teamSlots: [],
    selectedSessionId: '',
    selectedWorkspace: '',
    projectLabel: '',
    filter: 'all',
    paused: false,
    events: [],
    recentEvents: [],
    idleDialogHistory: [],
    idleDialog: null,
    traceError: null,
    focusAgent: null,
    focusKey: null,
    healthFilter: null,
    qualityTier: 'full',
    reducedMotion: false,
    perfSnap: null,
    connection: { state: 'reconnecting', error: null, lastEventId: 0 },
    lastEventId: 0,
    projectionHints: [],
    projectionBatchKey: '',
    lastFxBatchKey: '',
    schedulerActive: true,
    rpmHist: [],
    drawer: { open: false, kind: null, title: '', payload: null, returnToId: null },
    release: {
      open: false,
      current: null,
      config: null,
      queue: [],
      queueError: null,
      status: '',
      statusBad: false,
      dismissed: null,
      busy: false,
      returnToId: null,
    },
    toast: { message: '', visible: false, seq: 0 },
    report: {
      open: false,
      loading: false,
      error: null,
      job: null,
      kind: 'job',
      id: null,
      queue: [],
      returnToId: null,
      settings: reportSettingsFromStorage(reportStorage),
    },
    reportArchive: reportArchiveFromStorage(reportStorage),
    optimisticChat: [],
    intakePreview: null,
    activeRailTab: 'chat',
    activeMonitorTab: 'ledger',
    stageView: 'swarm',
    recentRoutingEvents: [],
    boardLoaded: false,
    // `false` heisst: noch keine Antwort war da. Die Oberflaeche zeigt dann
    // eine Ladeflaeche, nicht die Zahl 0 — eine 0 ist eine Aussage ueber die
    // Lage, "noch nicht gelesen" ist eine andere.
    booted: false,
  }

  const listeners = new Set()
  const notify = () => {
    for (const fn of [...listeners]) {
      // Ein werfender Abonnent darf die uebrigen nicht mitreissen. Sichtbar
      // bleibt er trotzdem: die Zeile nennt Abonnent und Meldung.
      try { fn(state) } catch (error) {
        console.error('store.notify: Abonnent warf', error)
      }
    }
  }

  const setState = (updater) => {
    const patch = typeof updater === 'function' ? updater(state) : updater
    if (!patch || patch === state) return state
    state = { ...state, ...patch }
    notify()
    return state
  }

  const getState = () => state

  const subscribe = (listener) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }

  const subscribeSelector = (selector, listener, eqFn = Object.is) => {
    let prev = selector(state)
    return subscribe((nextState) => {
      const next = selector(nextState)
      if (!eqFn(prev, next)) {
        prev = next
        listener(next, nextState)
      }
    })
  }

  const showToast = (message) => {
    toastSeq += 1
    const seq = toastSeq
    clearTimeout(toastTimer)
    setState({ toast: { message: String(message || ''), visible: true, seq } })
    toastTimer = setTimeout(() => {
      if (state.toast.seq === seq) setState({ toast: { ...state.toast, visible: false } })
    }, 2400)
  }

  const pushEvent = (ev, fresh = true) => {
    if (!ev) return
    const nextRecent = state.recentEvents.some((item) => item.id === ev.id)
      ? state.recentEvents
      : [...state.recentEvents, ev].slice(-20)
    const lastId = Math.max(state.lastEventId, Number(ev.id) || 0)
    let nextEvents = state.events
    if (!state.paused && visibleEvent(ev, state.filter)) {
      const entry = { ...ev, _fresh: Boolean(fresh) }
      nextEvents = [entry, ...state.events].slice(0, 260)
    }
    setState({
      recentEvents: nextRecent,
      lastEventId: lastId,
      events: nextEvents,
    })
  }

  const setConnection = (conn) => {
    setState({
      connection: {
        ...conn,
        lastEventId: Math.max(state.lastEventId, Number(conn?.lastEventId) || 0),
      },
    })
  }

  const setQualityProfile = (perfSnap) => {
    if (!perfSnap) return
    setState({
      qualityTier: perfSnap.tier || state.qualityTier,
      reducedMotion: Boolean(perfSnap.hw?.reducedMotion),
      perfSnap,
    })
  }

  const setHealthFilter = (healthState) => {
    const normalized = healthState ? String(healthState) : null
    const next = state.healthFilter === normalized ? null : normalized
    setState({ healthFilter: next })
    return next
  }

  const loadChatHistory = async (id = state.selectedSessionId) => {
    const sid = String(id || '')
    if (!sid) { setState({ optimisticChat: [] }); return [] }
    try {
      const data = await apiFn('/api/sessions/' + encodeURIComponent(sid) + '/messages')
      if (state.selectedSessionId !== sid) return []
      const messages = (data.messages || []).map((msg) => ({
        id: msg.id,
        who: msg.role === 'user' ? 'user' : 'orchestrator',
        role: msg.role === 'user' ? 'user' : 'orchestrator',
        body: msg.body,
        text: msg.body,
        createdAt: msg.createdAt,
        time: String(msg.createdAt || '').slice(11, 16) || 'jetzt',
        authorName: msg.role === 'user' ? 'Du' : nameFor('orchestrator'),
        lane: msg.meta?.lane || null,
        status: 'sent',
        persisted: true,
      }))
      setState({ optimisticChat: messages })
      return messages
    } catch {
      // Ein fehlender Verlauf ist kein Grund, den Kanal zu leeren.
      return []
    }
  }

  const selectSession = (id) => {
    sessionTouched = true
    const s = state.sessions.find((x) => x.id === id)
    setState({
      selectedSessionId: String(id || ''),
      selectedWorkspace: s ? (s.workspace || '') : state.selectedWorkspace,
      // Ein Sessionwechsel darf nie den Verlauf der vorherigen Session als
      // eigenen ausgeben. Erst leeren, dann den echten Verlauf laden.
      optimisticChat: [],
      intakePreview: null,
    })
    void loadChatHistory(id)
    // Der Wechsel laedt den gesamten Zustand der neuen Session: Status,
    // Forum (scoped), Jobs und Verlauf — nicht die Sicht der alten.
    void refreshAll()
  }

  const ensureSession = async ({ task = '' } = {}) => {
    if (state.selectedSessionId) {
      const selected = state.sessions.find((s) => s.id === state.selectedSessionId)
      if (!selected) {
        // Ein automatischer Purge kann die ausgewaehlte Session entfernt haben.
        // Nicht mit einer toten ID weiterarbeiten; der naechste Auftrag legt
        // eine neue Session an.
        setState({ selectedSessionId: '', optimisticChat: [] })
      } else if ((selected.workspace || '') !== (state.selectedWorkspace || '')) {
        // Der Workspace hat gewechselt, die gewaehlte Session gehoert zum
        // alten Rahmen. Sie nicht wiederverwenden: die Bindung wuerde den
        // Auftrag ablehnen oder den alten Chat als neuen ausgeben. Fallen
        // lassen; unten entsteht eine frische Session im neuen Workspace.
        setState({ selectedSessionId: '', optimisticChat: [] })
      } else {
        if (selected.state !== 'active') throw new Error('Session ist archiviert')
        return selected.id
      }
    }
    const cleaned = String(task || '').replace(/\s+/g, ' ').trim()
    const name = cleaned.slice(0, 60) || `Chat ${new Date().toLocaleTimeString('de-DE')}`
    const created = await apiFn('/api/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, project: state.projectLabel.trim(), workspace: state.selectedWorkspace || '', skillOutjob: true }),
    })
    await refreshAll()
    selectSession(created.id)
    showToast('Session angelegt · ' + created.name)
    return created.id
  }

  let domainFlushPromise = null
  const queuedDomains = new Set()

  const applyFetchedData = ({
    status = state.status,
    routing = state.routing,
    board = state.board,
    roleData = null,
    sessionData = null,
    workspaceData = null,
    progData = state.progression,
    guildData = state.guild,
    touchedProg = false,
    boardFetched = false,
  } = {}) => {
    const previousSessionId = state.selectedSessionId
    // Eine beantwortete Statusabfrage, egal ob leer oder voll, beendet den
    // Ladezustand. Ein Fehler kommt hier nicht an: `Promise.all` in
    // `refreshAll` bricht vorher ab, der Ladezustand bleibt stehen.
    const booted = true
    const sessions = sessionData ? (sessionData.sessions || []) : state.sessions
    const workspaces = workspaceData ? (workspaceData.workspaces || []) : state.workspaces
    const roles = roleData ? (roleData.roles || []) : state.roles
    const entryMode = status?.entryMode || state.entryMode || 'orchestrator'

    let selectedSessionId = state.selectedSessionId
    // Auch ohne direkten Klick kann die ausgewaehlte Session durch die
    // Retention verschwinden. Eine tote ID ist kein gueltiger Zustand.
    if (selectedSessionId && !sessions.some((s) => s.id === selectedSessionId)) selectedSessionId = ''
    if (!sessionTouched && !initialSessionPicked && !selectedSessionId && sessions.length) {
      const active = sessions.find((s) => s.state === 'active')
      if (active) selectedSessionId = active.id
      initialSessionPicked = true
    }

    let projectLabel = state.projectLabel
    if (!projectLabel) {
      const firstProj = sessions.map((s) => String(s.project || '').trim()).find(Boolean)
      if (firstProj) projectLabel = firstProj
    }

    let projectionHints = state.projectionHints
    let projectionBatchKey = state.projectionBatchKey
    const nextSnapshot = normalizeSnapshot(status, routing, board)
    if (prevSnapshot) {
      const diff = diffSnapshots(prevSnapshot, nextSnapshot)
      projectionHints = diff.hasChanges ? diff.hints : []
      if (diff.hasChanges) projectionBatchKey = Date.now() + ':' + diff.hints.length
    }
    prevSnapshot = nextSnapshot

    const totalRpm = (routing?.keys || []).reduce((sum, k) => sum + k.rpm, 0)
    const now = Date.now()
    let rpmHist = state.rpmHist
    if (now - lastSpark > 5000 || rpmHist.length === 0) {
      rpmHist = [...rpmHist, totalRpm].slice(-40)
      lastSpark = now
    }

    const teamSlots = deriveTeamSlots(status, board, progData)

    let nextDrawer = state.drawer
    if (state.drawer.open && state.drawer.kind === 'agent' && touchedProg && state.drawer.payload?.agent?.id) {
      const agId = state.drawer.payload.agent.id
      const updatedPool = progData?.agentPools?.[agId]
      const updatedAgent = (status?.agents || []).find((a) => a.id === agId) || state.drawer.payload.agent
      if (updatedPool || updatedAgent !== state.drawer.payload.agent) {
        const prevProg = state.drawer.payload.progData || {}
        const prevProf = prevProg.profile || {}
        nextDrawer = {
          ...state.drawer,
          payload: {
            ...state.drawer.payload,
            agent: updatedAgent,
            progData: updatedPool
              ? { ...prevProg, profile: { ...prevProf, skillPool: updatedPool } }
              : prevProg,
          },
        }
      }
    } else if (state.drawer.open && state.drawer.kind === 'job' && state.drawer.payload?.id) {
      const freshJob = (status?.jobs || []).find((j) => j.id === state.drawer.payload.id)
      if (freshJob) {
        nextDrawer = {
          ...state.drawer,
          payload: { ...state.drawer.payload, ...freshJob },
        }
      }
    }

    setState({
      entryMode,
      status,
      routing,
      board,
      roles,
      sessions,
      workspaces,
      progression: progData,
      guild: guildData || state.guild,
      teamSlots,
      selectedSessionId,
      projectLabel,
      // Der Verlauf wird nur beim Wechsel geladen; jeder Poll wuerde ihn mit
      // einer aelteren Antwort ueberschreiben.
      ...(selectedSessionId !== previousSessionId ? { optimisticChat: [] } : {}),
      projectionHints,
      projectionBatchKey,
      rpmHist,
      booted,
      boardLoaded: state.boardLoaded || boardFetched,
      drawer: nextDrawer,
    })

    if (selectedSessionId && selectedSessionId !== previousSessionId) void loadChatHistory(selectedSessionId)
    if (status?.release) void syncReleaseSummary(status.release)
    return state
  }

  let guildFetchPromise = null
  const fetchGuild = ({ force = false } = {}) => {
    if (guildFetchPromise && !force) return guildFetchPromise
    setState({ guildLoading: true, guildError: null })
    guildFetchPromise = (async () => {
      try {
        const data = await apiFn('/api/guild')
        if (!data || data.ok !== true) throw new Error(data?.error || 'Gilden-Antwort unvollständig')
        setState({ guild: data, guildLoading: false, guildError: null })
        return data
      } catch (error) {
        // Alte Daten bleiben stehen; der Fehler steht daneben. Ein leerer Pool
        // wird nur bei einer erfolgreichen Antwort ohne Identitäten behauptet.
        setState({ guildLoading: false, guildError: error.message || 'Gilde nicht lesbar' })
        return state.guild
      }
    })().finally(() => { guildFetchPromise = null })
    return guildFetchPromise
  }

  const loadGuild = () => fetchGuild({ force: true })

  const setGuildPin = async ({ role, identityId = null } = {}) => {
    const cleanRole = String(role || '').trim()
    if (!cleanRole) return null
    setState({ guildSaving: cleanRole })
    try {
      const result = await apiFn('/api/guild/select', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: cleanRole, identityId: identityId || null }),
      })
      showToast(identityId ? `Pin gesetzt: ${cleanRole}` : `Automatik aktiv: ${cleanRole}`)
      await fetchGuild({ force: true })
      return result
    } catch (error) {
      showToast('Gilden-Auswahl nicht gespeichert: ' + error.message)
      return null
    } finally {
      setState({ guildSaving: null })
    }
  }

  const loadRelation = async (actorId, { force = false } = {}) => {
    const id = String(actorId || '').trim()
    if (!id) return null
    if (!force && state.relationByActor?.[id]) return state.relationByActor[id]
    if (state.relationLoading?.[id]) return null
    setState({ relationLoading: { ...state.relationLoading, [id]: true } })
    try {
      const data = await apiFn('/api/relation?actorId=' + encodeURIComponent(id))
      setState({
        relationByActor: { ...state.relationByActor, [id]: data },
        relationLoading: { ...state.relationLoading, [id]: false },
      })
      return data
    } catch (error) {
      setState({
        relationLoading: { ...state.relationLoading, [id]: false },
        relationError: { ...state.relationError, [id]: error.message || 'Fokus nicht lesbar' },
      })
      return null
    }
  }

  const refreshDomains = async (domains = ['status']) => {
    const requested = Array.isArray(domains) ? domains : [domains]
    for (const d of requested) {
      if (d) queuedDomains.add(String(d))
    }
    if (domainFlushPromise) return domainFlushPromise
    domainFlushPromise = (async () => {
      try {
        while (queuedDomains.size > 0) {
          const batch = new Set(queuedDomains)
          queuedDomains.clear()
          const [status, routing, board, roleData, sessionData, workspaceData, progData, guildData] = await Promise.all([
            batch.has('status') ? apiFn('/api/status' + (state.selectedSessionId ? '?sessionId=' + encodeURIComponent(state.selectedSessionId) : '')) : Promise.resolve(state.status),
            batch.has('routing') ? apiFn('/api/routing') : Promise.resolve(state.routing),
            batch.has('board') ? apiFn('/api/board' + (state.selectedSessionId ? '?sessionId=' + encodeURIComponent(state.selectedSessionId) : '')) : Promise.resolve(state.board),
            batch.has('roles') ? apiFn('/api/roles') : Promise.resolve(null),
            batch.has('sessions') ? apiFn('/api/sessions') : Promise.resolve(null),
            batch.has('workspaces') ? apiFn('/api/workspaces') : Promise.resolve(null),
            batch.has('progression') ? apiFn('/api/progression').catch(() => state.progression) : Promise.resolve(state.progression),
            batch.has('guild') ? fetchGuild() : Promise.resolve(state.guild),
          ])
          applyFetchedData({
            status,
            routing,
            board,
            roleData,
            sessionData,
            workspaceData,
            progData,
            guildData,
            touchedProg: batch.has('progression'),
            boardFetched: batch.has('board'),
          })
        }
      } finally {
        domainFlushPromise = null
      }
      return state
    })()
    return domainFlushPromise
  }

  const applyRuntimeEvent = (ev) => {
    if (!ev || typeof ev !== 'object') return state
    const type = String(ev.type || '')
    const payload = ev.payload && typeof ev.payload === 'object' ? ev.payload : ev
    const refs = ev.refs && typeof ev.refs === 'object' ? ev.refs : ev
    const jobId = refs.jobId || payload.jobId || payload.outjobId || null
    const role = refs.role || payload.role || null

    let nextStatus = state.status
    let nextProg = state.progression
    let statusTouched = false
    let progTouched = false

    const ensureJobsCopy = () => (Array.isArray(nextStatus?.jobs) ? [...nextStatus.jobs] : [])
    const patchJob = (id, updater) => {
      if (!id) return
      const jobs = ensureJobsCopy()
      const idx = jobs.findIndex((j) => j.id === id)
      if (idx >= 0) {
        jobs[idx] = updater(jobs[idx])
      } else {
        jobs.unshift(updater({
          id,
          role: role || 'orchestrator',
          agentId: refs.agentId || payload.agentId || null,
          parentId: refs.parentId || payload.parentId || null,
          sessionId: refs.sessionId || payload.sessionId || null,
          state: 'queued',
          createdAt: ev.t || new Date().toISOString(),
          activatedSkills: [],
        }))
      }
      const runningJobs = jobs.filter((j) => j.state === 'running').map((j) => ({ id: j.id, role: j.role, agentId: j.agentId }))
      const waitingJobs = jobs.filter((j) => j.state === 'waiting').map((j) => ({ id: j.id, role: j.role, agentId: j.agentId }))
      nextStatus = {
        ...nextStatus,
        jobs,
        runningJobs,
        waitingJobs,
        running: runningJobs[0]?.id || null,
        runningRole: runningJobs[0]?.role || null,
        queue: jobs.filter((j) => j.state === 'queued').length,
      }
      statusTouched = true
    }

    if (type === 'job.queued' && jobId) {
      patchJob(jobId, (j) => ({ ...j, state: 'queued', status: 'queued', task: payload.task || j.task || 'Auftrag eingereiht' }))
    } else if (type === 'job.start' && jobId) {
      patchJob(jobId, (j) => ({
        ...j,
        state: 'running',
        status: 'running',
        provider: payload.provider || j.provider,
        model: payload.model || j.model,
        startedAt: j.startedAt || ev.t || new Date().toISOString(),
      }))
    } else if (type === 'job.waiting' && jobId) {
      patchJob(jobId, (j) => ({ ...j, state: 'waiting', status: 'waiting' }))
    } else if ((type === 'job.end' || type === 'job.finish' || type === 'job.failed') && jobId) {
      const doneState = type === 'job.failed' ? 'error' : (payload.status === 'blocked' ? 'blocked' : 'complete')
      patchJob(jobId, (j) => ({
        ...j,
        state: doneState,
        status: payload.status || doneState,
        exit: payload.exit ?? (type === 'job.failed' ? 1 : j.exit ?? 0),
        finishedAt: ev.t || j.finishedAt || new Date().toISOString(),
      }))
    } else if (type === 'skill.outjob.queued' && payload.outjobId) {
      patchJob(payload.outjobId, (j) => ({
        ...j,
        jobKind: 'skill_outjob',
        sourceJobId: payload.sourceJobId || j.sourceJobId || null,
        agentId: payload.agentId || j.agentId || null,
        state: 'queued',
        task: j.task || `Skill-Schmiede Outjob für ${role || 'Agent'}`,
      }))
    } else if (type === 'skill.outjob.start' && payload.outjobId) {
      patchJob(payload.outjobId, (j) => ({
        ...j,
        jobKind: 'skill_outjob',
        sourceJobId: payload.sourceJobId || j.sourceJobId || null,
        agentId: payload.agentId || j.agentId || null,
        state: 'running',
        provider: payload.provider || j.provider,
        model: payload.model || j.model,
        startedAt: j.startedAt || ev.t || new Date().toISOString(),
      }))
    } else if (type === 'skill.outjob.done' && payload.outjobId) {
      patchJob(payload.outjobId, (j) => ({
        ...j,
        jobKind: 'skill_outjob',
        state: 'complete',
        exit: 0,
        finishedAt: ev.t || new Date().toISOString(),
      }))
    }

    if (type === 'skill.activated') {
      const actEntry = {
        agentId: refs.agentId || payload.agentId || null,
        role: role || '',
        jobId: jobId || null,
        skillId: payload.skillId || null,
        skillKey: payload.skillKey || payload.skillName || 'skill',
        skillName: payload.skillName || payload.skillKey || 'Skill',
        level: Number(payload.level || 1),
        isSecretPower: Boolean(payload.isSecretPower),
        matchReason: payload.matchReason || '',
        directive: payload.directive || '',
        animationSpec: payload.animationSpec || null,
        sessionId: refs.sessionId || payload.sessionId || null,
        at: ev.t || new Date().toISOString(),
      }
      if (jobId) {
        patchJob(jobId, (j) => {
          const prev = Array.isArray(j.activatedSkills) ? j.activatedSkills : []
          const exists = prev.some((s) => s.skillKey === actEntry.skillKey && s.skillName === actEntry.skillName)
          return exists ? j : { ...j, activatedSkills: [...prev, actEntry] }
        })
      }
      const prevActs = Array.isArray(nextProg?.recentActivations) ? nextProg.recentActivations : []
      nextProg = { ...(nextProg || {}), recentActivations: [actEntry, ...prevActs].slice(0, 20) }
      progTouched = true
    }

    if (type === 'skill.learned' || type === 'skill.upgraded' || type === 'skill.fused' || type === 'skill.escalated' || type === 'skill.seed_pair' || type === 'skill.forgotten') {
      const actionVerb = type === 'skill.learned'
        ? 'erlernt'
        : type === 'skill.fused'
          ? 'zu Secret Power fusioniert'
          : type === 'skill.escalated' || type === 'skill.seed_pair'
            ? 'per Eskalation geschmiedet'
            : type === 'skill.forgotten'
              ? 'wegen geringer Brauchbarkeit vergessen'
              : `auf Lv.${payload.newLevel || payload.level || 2} gesteigert`
      const impEntry = {
        agentId: refs.agentId || payload.agentId || null,
        role: role || '',
        jobId: jobId || payload.sourceJobId || null,
        action: type.split('.')[1],
        skillKey: payload.skillKey || payload.targetName || payload.skillName || 'skill',
        skillName: payload.targetName || payload.skillName || payload.skillKey || 'Skill',
        prevLevel: Number(payload.prevLevel || 1),
        newLevel: Number(payload.newLevel || payload.resultingLevel || payload.level || 1),
        summary: payload.summary || `${role || 'Agent'}: Skill ‚${payload.targetName || payload.skillName || 'Skill'}‘ ${actionVerb}`,
        sessionId: refs.sessionId || payload.sessionId || null,
        at: ev.t || new Date().toISOString(),
      }
      const prevImps = Array.isArray(nextProg?.recentImpulses) ? nextProg.recentImpulses : []
      nextProg = { ...(nextProg || {}), recentImpulses: [impEntry, ...prevImps].slice(0, 24) }
      progTouched = true
    }

    if (type === 'progression.xp_penalty' || type === 'progression.xp_bonus') {
      const dialEntry = {
        eventId: ev.id ?? null,
        kind: type === 'progression.xp_penalty' ? 'penalty' : 'bonus',
        role: role || '',
        agentId: refs.agentId || payload.agentId || null,
        jobId: jobId || payload.jobId || null,
        xpDelta: Number(payload.xpDelta || 0),
        streak: Number(payload.streak || 0),
        patternKey: payload.patternKey || '',
        patternLabel: payload.patternLabel || '',
        text: payload.dialogue || payload.reason || '',
        sessionId: refs.sessionId || payload.sessionId || null,
        at: ev.t || new Date().toISOString(),
      }
      const prevDials = Array.isArray(nextProg?.recentDialogues) ? nextProg.recentDialogues : []
      nextProg = { ...(nextProg || {}), recentDialogues: [dialEntry, ...prevDials].slice(0, 20) }
      progTouched = true
    }

    let nextRouting = state.routing
    let routingTouched = false
    if (type.startsWith('routing.') || type.startsWith('llm.')) {
      const routeEntry = {
        id: ev.id ?? null,
        type,
        at: ev.t || new Date().toISOString(),
        provider: payload.provider || payload.nach || state.routing?.provider || null,
        fromProvider: payload.von || null,
        model: payload.modell || payload.model || null,
        key: payload.key || payload.keyId || null,
        scope: payload.scope || null,
        role: role || null,
        jobId: jobId || null,
        latencyMs: Number.isFinite(Number(payload.ms)) ? Number(payload.ms) : null,
        status: payload.status ?? null,
        reason: payload.grund || payload.reason || null,
      }
      nextRouting = { ...(nextRouting || {}), lastEvent: routeEntry }
      routingTouched = true
    }

    const patch = {}
    if (statusTouched) patch.status = nextStatus
    if (progTouched) patch.progression = nextProg
    if (routingTouched) {
      patch.routing = nextRouting
      patch.recentRoutingEvents = [nextRouting.lastEvent, ...(state.recentRoutingEvents || [])].slice(0, 24)
    }
    // Ein Zwischenbericht gehoert zur Substanz, nicht zur Verdichtung.
    // `compression.applied` traegt `hasSubstance` aus dem Server (Code-
    // Pruefung in report-substance.mjs). Ohne Substanz kein Fenster.
    // Replay ist Anzeige, keine neue Handlung; `reportedReportKeys` verhindert
    // doppelte Fenster, wenn dasselbe Ereignis erneut zugestellt wird.
    const compressionId = ev.compressionId || payload.compressionId || null
    const hasSubstance = ev.hasSubstance === true || payload.hasSubstance === true
    const maybeReportCompression = () => {
      if (!ev.replay && type === 'compression.applied' && compressionId && hasSubstance) requestInterimReport(compressionId)
    }
    if (!statusTouched && !progTouched && !routingTouched) {
      maybeReportCompression()
      return state
    }
    if (statusTouched || progTouched) {
      patch.teamSlots = deriveTeamSlots(nextStatus, state.board, nextProg)
    }
    setState(patch)
    maybeReportCompression()
    return state
  }

  const refreshAll = async () => {
    const [status, routing, board, roleData, sessionData, workspaceData, progData, guildData] = await Promise.all([
      apiFn('/api/status' + (state.selectedSessionId ? '?sessionId=' + encodeURIComponent(state.selectedSessionId) : '')),
      apiFn('/api/routing'),
      apiFn('/api/board' + (state.selectedSessionId ? '?sessionId=' + encodeURIComponent(state.selectedSessionId) : '')),
      apiFn('/api/roles'),
      apiFn('/api/sessions'),
      apiFn('/api/workspaces'),
      apiFn('/api/progression').catch(() => null),
      fetchGuild(),
    ])
    return applyFetchedData({
      status,
      routing,
      board,
      roleData,
      sessionData,
      workspaceData,
      progData,
      guildData,
      touchedProg: true,
      boardFetched: true,
    })
  }

  const loadTrace = async (filter = state.filter) => {
    setState({ filter, traceError: null })
    try {
      const d = await apiFn('/api/trace?limit=120')
      const rows = (d.events || []).filter((ev) => visibleEvent(ev, filter)).slice(0, 260)
      setState({ events: rows, traceError: null })
    } catch (error) {
      setState({ events: [], traceError: 'Trace nicht lesbar: ' + error.message })
    }
  }

  const setPaused = (paused) => setState({ paused: Boolean(paused) })

  const submitJob = async ({ role, task, context = '' }) => {
    const cleanTask = String(task || '').trim()
    if (!cleanTask) { showToast('Auftrag fehlt'); return null }
    if (role === 'orchestrator') {
      showToast('Orchestrator-Aufträge laufen über den Chat oder „Neue Mission“')
      return null
    }
    const sessionId = await ensureSession({ task: cleanTask })
    const created = await apiFn('/api/jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role, task: cleanTask, context, sessionId, workspace: state.selectedWorkspace || '', skillOutjob: true }),
    })
    showToast('Auftrag eingereiht')
    await refreshAll()
    return created
  }

  const startSwarm = async ({ goal, role }) => {
    const clean = String(goal || '').trim()
    if (!clean) { showToast('Ziel in das Auftragsfeld schreiben'); return null }
    const sessionId = await ensureSession({ task: clean })
    const selected = state.sessions.find((s) => s.id === sessionId)
    if (['archived', 'closed'].includes(selected?.state)) { showToast('Session ist archiviert'); return null }
    const resolvedRole = role || (state.entryMode === 'orchestrator' ? 'orchestrator' : '')
    const started = await apiFn('/api/sessions/' + encodeURIComponent(sessionId) + '/swarm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ goal: clean, role: resolvedRole, skillOutjob: true }),
    })
    showToast((started.policy?.orchestrator ? 'Orchestrator-Run gestartet · ' : 'Schwarm gestartet · ') + started.jobs.length + ' Jobs')
    await refreshAll()
    return started
  }

  const startMission = async ({ goal }) => {
    const clean = String(goal || '').trim()
    if (!clean) { showToast('Projektauftrag in das Auftragsfeld schreiben'); return null }
    const sessionId = await ensureSession({ task: clean })
    const selected = state.sessions.find((s) => s.id === sessionId)
    if (['archived', 'closed'].includes(selected?.state)) { showToast('Session ist archiviert'); return null }
    const started = await apiFn('/api/missions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ goal: clean, sessionId, skillOutjob: true }),
    })
    showToast('Mission gestartet · ' + started.job.id)
    await refreshAll()
    return started
  }

  const createSession = async ({ name }) => {
    const clean = String(name || '').trim()
    if (!clean) return null
    const created = await apiFn('/api/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: clean, project: state.projectLabel.trim(), workspace: state.selectedWorkspace || '' }),
    })
    await refreshAll()
    selectSession(created.id)
    showToast('Session angelegt · ' + created.name)
    return created
  }

  const browseWorkspace = async (folder = '') => {
    const suffix = folder ? '?path=' + encodeURIComponent(folder) : ''
    return apiFn('/api/workspaces/browse' + suffix)
  }

  const registerWorkspace = async ({ name, path: folder, readOnly = true, confirmWritable = false } = {}) => {
    const result = await apiFn('/api/workspaces', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, path: folder, readOnly, confirm: true, confirmWritable }),
    })
    const workspace = result.workspace
    // Die Mutation ist bereits erfolgreich. Ein fehlgeschlagener Refresh darf
    // daraus keinen falschen "nicht registriert"-Fehler machen.
    setState({ selectedWorkspace: workspace.id, projectLabel: workspace.label })
    // Frischer Workspace = frischer Chat: eine Session aus dem alten Rahmen
    // darf nicht als gewaehlte Session stehen bleiben, sonst erbt der neue
    // Workspace den alten Chat-Status (ensureSession wuerde sie wiederverwenden).
    const staleSession = state.sessions.find((s) => s.id === state.selectedSessionId)
    if (staleSession && (staleSession.workspace || '') !== workspace.id) {
      setState({ selectedSessionId: '', optimisticChat: [] })
    }
    showToast(`Workspace ${workspace.label} registriert · ${workspace.readOnly ? 'read-only' : 'schreibbar'}`)
    try { await refreshAll() } catch (error) {
      showToast('Workspace registriert, Ansicht nicht aktualisiert: ' + error.message)
    }
    return workspace
  }
  // `confirm: true`: der Dialog hat zugestimmt. Der Server prueft trotzdem.
  const removeWorkspace = async (id, { confirm = false, deleteTree = false } = {}) => {
    const workspace = state.workspaces.find((item) => item.id === id)
    if (!workspace?.removable) { showToast('Env-Workspaces lassen sich hier nicht entfernen'); return false }
    if (!confirm && !globalThis.confirm?.(`Workspace „${workspace.label || id}“ aus der Registry entfernen? Der Ordner bleibt unberuehrt.`)) return false
    try {
      const suffix = deleteTree ? '?confirm=1&tree=delete' : '?confirm=1'
      const result = await apiFn('/api/workspaces/' + encodeURIComponent(id) + suffix, { method: 'DELETE' })
      if (state.selectedWorkspace === id) setState({ selectedWorkspace: '', projectLabel: '' })
      showToast(result?.treeDeleted ? 'Workspace und Ordner entfernt' : 'Workspace entfernt · Ordner bleibt unberuehrt')
      try { await refreshAll() } catch (error) {
        showToast('Workspace entfernt, Ansicht nicht aktualisiert: ' + error.message)
      }
      return true
    } catch (error) {
      showToast('Workspace nicht entfernt: ' + error.message)
      return false
    }
  }

  const closeActiveSession = async () => {
    const sid = state.selectedSessionId
    if (!sid) { showToast('Keine Session ausgewählt'); return false }
    try {
      const session = state.sessions.find((s) => s.id === sid)
      await apiFn('/api/sessions/' + encodeURIComponent(sid) + '/close', { method: 'POST' })
      showToast(`Session archiviert · ${session?.retentionDays || 30} Tage wiederherstellbar`)
      await refreshAll()
      return true
    } catch (error) {
      showToast('Archivieren fehlgeschlagen: ' + error.message)
      return false
    }
  }

  const archiveActiveSession = async (id = state.selectedSessionId) => {
    const sid = String(id || '')
    if (!sid) { showToast('Kein Kapitel ausgewählt'); return false }
    const session = state.sessions.find((s) => s.id === sid)
    const retention = Number(session?.retentionDays) || 30
    if (!globalThis.confirm?.(`Kapitel „${session?.name || sid}“ archivieren? Es bleibt ${retention} Tage wiederherstellbar; Projektdateien bleiben unberuehrt.`)) return false
    try {
      await apiFn('/api/sessions/' + encodeURIComponent(sid) + '/archive', { method: 'POST' })
      showToast(`Kapitel archiviert · ${retention} Tage wiederherstellbar`)
      await refreshAll()
      await loadChatHistory(sid)
      return true
    } catch (error) {
      showToast('Archivieren fehlgeschlagen: ' + error.message)
      return false
    }
  }

  const restoreArchivedSession = async (id) => {
    const sid = String(id || '')
    if (!sid) return false
    try {
      await apiFn('/api/sessions/' + encodeURIComponent(sid) + '/restore', { method: 'POST' })
      showToast('Kapitel wiederhergestellt')
      await refreshAll()
      selectSession(sid)
      return true
    } catch (error) {
      showToast('Wiederherstellen fehlgeschlagen: ' + error.message)
      return false
    }
  }

  const deleteArchivedSession = async (id, { confirm = false } = {}) => {
    const sid = String(id || '')
    if (!sid) return false
    const session = state.sessions.find((s) => s.id === sid)
    if (!confirm && !globalThis.confirm?.(`Kapitel „${session?.name || sid}“ endgültig löschen? Verlauf, Notizen und Aufträge werden entfernt. Workspace und Projektdateien bleiben unberührt.`)) return false
    try {
      await apiFn('/api/sessions/' + encodeURIComponent(sid) + '?confirm=1', { method: 'DELETE' })
      showToast('Kapitel endgültig gelöscht')
      if (state.selectedSessionId === sid) {
        setState({ selectedSessionId: '', optimisticChat: [] })
      }
      await refreshAll()
      return true
    } catch (error) {
      showToast('Loeschen fehlgeschlagen: ' + error.message)
      return false
    }
  }

  // Die Board-Aktionen entstehen weiter unten (nach `closeDrawer`), weil
  // die Fabrik ihre Drawer-Abhaengigkeit sofort aufloest — ein Aufruf an
  // dieser Stelle liefe in einen TDZ-Fehler beim Store-Boot.

  const sendMissionMessage = async (jobId, body) => {
    if (!jobId) { showToast('Kein aktiver Orchestrator'); return null }
    const sent = await apiFn('/api/jobs/' + encodeURIComponent(jobId) + '/message', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body }),
    })
    showToast(sent.woken ? 'zugestellt · Manager geweckt' : 'zugestellt · wird beim Aufwachen gelesen')
    await refreshAll()
    return sent
  }

  const resumeMission = async (missionId) => {
    if (!missionId) { showToast('Keine Mission'); return null }
    const resumed = await apiFn('/api/missions/' + encodeURIComponent(missionId) + '/resume', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ note: 'Fortsetzen im Büro' }),
    })
    showToast('Mission fortgesetzt')
    await refreshAll()
    return resumed
  }

  const cancelMissionJob = async (jobId) => {
    if (!jobId) { showToast('Kein aktiver Orchestrator'); return null }
    await apiFn('/api/jobs/' + encodeURIComponent(jobId) + '/cancel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ reason: 'Abbruch im Leitstand' }),
    })
    showToast('abgebrochen')
    await refreshAll()
  }

  const setRailTab = (tab) => {
    const next = ['chat', 'mission', 'monitor'].includes(tab) ? tab : 'chat'
    setState({ activeRailTab: next })
    return next
  }

  const setMonitorTab = (subTab) => {
    const next = ['ledger', 'trace', 'sessions'].includes(subTab) ? subTab : 'ledger'
    setState({ activeRailTab: 'monitor', activeMonitorTab: next })
    return next
  }

  const setStageView = (view) => {
    // Die drei registrierten Buehnen. Eine unbekannte Ansicht bleibt bei der
    // Gilde, statt die Flaeche leer zu lassen.
    const next = view === 'router' ? 'router' : view === 'bureau' ? 'bureau' : 'swarm'
    setState({ stageView: next })
    return next
  }

  // Debounced Vorschau der Eingangsleiter. Sie startet nichts; sie sagt nur,
  // welche der drei Aktionen der Text auslösen wird. Damit zeigen Dock und
  // Chat dasselbe Label, statt zwei Semantiken zu erfinden.
  let intakePreviewTimer = null
  let intakePreviewSeq = 0
  const previewIntake = (text) => {
    const clean = String(text || '').trim()
    intakePreviewSeq += 1
    const seq = intakePreviewSeq
    clearTimeout(intakePreviewTimer)
    if (!clean) return
    if (state.intakePreview?.text === clean) return
    intakePreviewTimer = setTimeout(() => {
      apiFn('/api/intake/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ task: clean }),
      })
        .then((res) => {
          if (seq !== intakePreviewSeq) return
          setState({ intakePreview: { text: clean, lane: res?.lane || '' } })
        })
        .catch(() => {
          if (seq === intakePreviewSeq) setState({ intakePreview: null })
        })
    }, 220)
  }

  const sendOrchestratorChat = async (text) => {
    const clean = String(text || '').trim()
    if (!clean) { showToast('Nachricht fehlt'); return null }
    const sid = String(getState().selectedSessionId || '')
    // Ohne gewählte Session gibt es keinen „aktiven Orchestrator“. Sonst
    // würde der Direktkanal eine fremde Session fernsteuern, obwohl die
    // Oberfläche „neue Session“ verspricht.
    const liveOrch = findLiveOrchestrator(getState().status?.jobs, sid)
    const currentMission = getState().status?.missions?.current || null
    const blockedMission = Boolean(
      sid && !liveOrch && currentMission && currentMission.state === 'blocked' && currentMission.sessionId === sid,
    )
    const optId = 'opt-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6)
    const entry = {
      id: optId,
      who: 'user',
      role: 'user',
      body: clean,
      createdAt: new Date().toISOString(),
      status: 'sending',
      jobId: liveOrch?.id || null,
    }
    const _prevChat = getState().optimisticChat || []
    setState({ optimisticChat: [..._prevChat.slice(-199), entry] })
    try {
      let res = null
      if (liveOrch) {
        // Läuft in der Session ein Orchestrator, ist er der Adressat — auch
        // für eine Frage. Die Lane-Vorschau entscheidet nur, was ohne
        // laufenden Lauf passieren würde; sie darf den Nutzertext nicht am
        // aktiven Manager vorbeischicken. Der Vorfilter läuft trotzdem: rohe
        // Tool-Kommandos werden vorher in einen Auftrag übersetzt.
        let filtered = clean
        try {
          const preview = await apiFn('/api/intake/preview', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ task: clean }),
          })
          filtered = preview?.task || clean
        // Bestand: ein Preview, das nicht parsebar ist, faellt auf den Rohtext; die Mission geht trotzdem raus.
        } catch {}
        res = await sendMissionMessage(liveOrch.id, filtered)
      } else {
        // Der Direktkanal ist keine zweite Missionsmaschine: die Eingangsleiter
        // entscheidet, ob der Orchestrator antwortet, ein kurzer Job laeuft oder eine
        // Mission startet. Die UI zeigt die Entscheidung nur an. Eine Frage
        // darf auch bei blockierter Mission beantwortet werden; nur Arbeit
        // wuerde einen zweiten Baum starten und wird deshalb abgewiesen.
        if (blockedMission) {
          const preview = await apiFn('/api/intake/preview', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ task: clean }),
          })
          if (preview.lane !== 'chat') {
            if (getState().selectedSessionId === sid) {
              setState({
                optimisticChat: (getState().optimisticChat || []).map((m) => (m.id === optId
                  ? { ...m, status: 'error', error: 'Mission blockiert — erst im Missionspanel fortsetzen' }
                  : m)),
              })
            }
            showToast('Mission blockiert — erst im Missionspanel fortsetzen')
            return null
          }
        }
        res = await apiFn('/api/intake', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            task: clean,
            sessionId: getState().selectedSessionId || null,
            project: getState().projectLabel.trim(),
            workspace: getState().selectedWorkspace || '',
          }),
        })
      }
      // Ein später Antwortschreibvorgang darf nie im Chat einer anderen
      // Session landen, nur weil der Nutzer während des Requests gewechselt hat.
      if (getState().selectedSessionId !== sid) return res
      const createdJobId = res?.job?.id || res?.id || liveOrch?.id || null
      let nextChat = (getState().optimisticChat || []).map((m) => (m.id === optId ? { ...m, status: 'sent', jobId: createdJobId } : m))
      if (res?.lane === 'chat' && res.reply) {
        nextChat = [...nextChat, {
          id: 'orchestrator-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
          who: 'orchestrator',
          role: 'orchestrator',
          body: String(res.reply),
          createdAt: new Date().toISOString(),
          status: 'sent',
          lane: 'chat',
        }]
      }
      setState({ optimisticChat: nextChat.slice(-200), intakePreview: null })
      // Der Intake legt ohne Session eine an — und die Zugriffsfreigabe legt
      // eine eigene, an den freigegebenen Workspace gebundene an. Ohne
      // Übernahme bliebe der Chat in der falschen Session und die Antwort
      // unsichtbar. Wechseln und den vollen Zustand dieser Session laden.
      const createdSessionId = res?.sessionId || res?.mission?.sessionId || res?.job?.sessionId || null
      if (createdSessionId && createdSessionId !== sid) {
        selectSession(createdSessionId)
      }
      if (res?.lane === 'quick') showToast('Kurzer Job eingereiht')
      if (res?.lane === 'mission') showToast('Mission gestartet')
      return res
    } catch (error) {
      if (getState().selectedSessionId === sid) {
        setState({
          optimisticChat: (getState().optimisticChat || []).map((m) => (m.id === optId ? { ...m, status: 'error', error: error.message } : m)),
        })
      }
      showToast('Fehler: ' + error.message)
      return null
    }
  }

  // Drawer-Aktionen
  const closeDrawer = () => {
    setState({
      drawer: { ...state.drawer, open: false },
      focusAgent: null,
      focusKey: null,
    })
  }

  const { postBoard, replyThread, closeThread, openThreadDossier } = createBoardActions({
    apiFn, getState: () => state, setState, showToast, refreshAll, closeDrawer,
  })

  const openJobDossier = async (id, returnToId = null) => {
    const job = await apiFn('/api/jobs/' + encodeURIComponent(id))
    setState({
      focusAgent: job.agentId || null,
      focusKey: job.key || null,
      drawer: { open: true, kind: 'job', title: nameFor(job.role) + ' · Akte', payload: job, returnToId }, // id-Rest nur im data-Attribut
    })
  }

  const persistReportArchive = (entries) => {
    // Persistenz ist Komfort: ein voller oder gesperrter Speicher darf die Oberflaeche nicht reissen.
    try { reportStorage?.setItem?.('factory.jobReports.v1', JSON.stringify(entries)) } catch {}
  }

  const reportSnapshot = (job) => {
    const copy = { ...(job || {}) }
    if (typeof copy.result === 'string') copy.result = copy.result.slice(0, 6000)
    if (typeof copy.resultPreview === 'string') copy.resultPreview = copy.resultPreview.slice(0, 3000)
    return copy
  }

  const reportEntryKey = (entry) => `${entry.kind || 'job'}:${entry.id}`
  const normalizeReportEntry = (entry) => typeof entry === 'string'
    ? { kind: 'job', id: entry }
    : { kind: entry?.kind === 'compression' ? 'compression' : 'job', id: String(entry?.id || '') }

  const rememberReport = (job) => {
    const isCompression = Boolean(job?.compression)
    const profile = agentProfileFor(job?.role)
    const entry = {
      id: isCompression ? `compression:${job.compression.id}` : String(job?.id || ''),
      kind: isCompression ? 'compression' : 'job',
      reportId: isCompression ? job.compression.id : job?.id || '',
      title: isCompression ? `Zwischenbericht von ${profile.name}` : reportTitle(job),
      role: job?.role || 'agent',
      portraitRole: profile.portraitRole || job?.role || 'agent',
      profileId: profile.id,
      agentName: profile.name,
      aspect: profile.aspect,
      layout: profile.layout,
      levelLabel: isCompression ? job.compression.levelLabel || '' : '',
      statusLabel: isCompression ? (job.compression.substanceReasons?.includes('failed_check') ? 'Prüfung gekippt' : job.compression.substanceReasons?.includes('hindrance') ? 'Hindernis erkannt' : job.compression.substanceReasons?.includes('acceptance') ? 'Abnahme erreicht' : job.compression.substanceReasons?.includes('decision') ? 'Entscheidung gefallen' : job.compression.substanceReasons?.includes('finding') ? 'Neuer Befund' : 'Im Lauf geprüft') : reportStatusLabel(job),
      statusTone: isCompression ? 'info' : reportStatusTone(job),
      summary: isCompression ? job.compression.summary || reportSummary(job) : reportSummary(job),
      model: job?.model || '',
      finishedAt: job?.finishedAt || null,
      createdAt: job?.createdAt || null,
      job: reportSnapshot(job),
    }
    const next = [entry, ...(state.reportArchive || []).filter((row) => row.id !== entry.id)]
      .slice(0, MAX_REPORT_ARCHIVE)
    persistReportArchive(next)
    return next
  }

  const loadReport = async (input, returnToId = null) => {
    const entry = normalizeReportEntry(input)
    if (!entry.id) return null
    const seq = ++reportRequestSeq
    setState({
      report: {
        ...state.report,
        open: true,
        loading: true,
        error: null,
        job: null,
        kind: entry.kind,
        id: entry.id,
        returnToId: returnToId || null,
      },
    })
    try {
      const job = entry.kind === 'compression'
        ? await apiFn('/api/compressions/' + encodeURIComponent(entry.id))
        : await apiFn('/api/jobs/' + encodeURIComponent(entry.id))
      if (seq !== reportRequestSeq) return state
      // Substanz-Gate auch beim Laden: eine reine Verdichtung oeffnet kein
      // Fenster, auch wenn sie jemand direkt anfordert. Die Zeile bleibt
      // ueber /api/compressions lesbar (Buchhaltung), nur nicht als Bericht.
      if (job?.compression && job.compression.hasSubstance === false) {
        setState({ report: { ...state.report, open: false, loading: false, job: null, error: null, kind: 'job', id: null, returnToId: null } })
        return null
      }
      const kind = job?.compression ? 'compression' : 'job'
      const archive = rememberReport(job)
      setState({
        report: { ...state.report, open: true, loading: false, job, error: null, kind, id: kind === 'compression' ? job.compression.id : job.id },
        reportArchive: archive,
      })
      return job
    } catch (error) {
      if (seq !== reportRequestSeq) return null
      setState({
        report: {
          ...state.report,
          open: true,
          loading: false,
          job: null,
          error: `${entry.kind === 'compression' ? 'Zwischenbericht' : 'Bericht'} nicht lesbar: ${error.message}`,
        },
      })
      return null
    }
  }

  const openJobReport = (id, returnToId = null) => {
    if (!id) return null
    return loadReport({ kind: 'job', id: String(id) }, returnToId)
  }

  const openInterimReport = (id, returnToId = null) => {
    if (!id) return null
    return loadReport({ kind: 'compression', id: String(id) }, returnToId)
  }

  // Automatischer Weg: kein Bericht darf verloren gehen, wenn zwei
  // Kompressionen gleichzeitig eintreffen. Der naechste wartet in der Schlange.
  const enqueueReport = (input) => {
    const entry = normalizeReportEntry(input)
    if (!entry.id) return null
    const key = reportEntryKey(entry)
    if (reportedReportKeys.has(key)) return null
    reportedReportKeys.add(key)
    if (state.report.open) {
      if (state.report.kind === entry.kind && String(state.report.id) === String(entry.id)) return null
      const queue = (state.report.queue || []).map(normalizeReportEntry)
      if (!queue.some((row) => reportEntryKey(row) === key)) {
        setState({ report: { ...state.report, queue: [...queue, entry] } })
      }
      return null
    }
    return loadReport(entry)
  }

  const requestJobReport = (id) => enqueueReport({ kind: 'job', id })
  const requestInterimReport = (id) => enqueueReport({ kind: 'compression', id })

  const closeJobReport = () => {
    const queue = (state.report.queue || []).map(normalizeReportEntry)
    if (queue.length) {
      const [next, ...rest] = queue
      setState({ report: { ...state.report, queue: rest, job: null, loading: true, error: null, kind: next.kind, id: next.id } })
      void loadReport(next)
      return
    }
    setState({
      report: { ...state.report, open: false, loading: false, job: null, error: null, kind: 'job', id: null, returnToId: null },
    })
  }

  const openArchivedReport = (id) => {
    const entry = (state.reportArchive || []).find((row) => row.id === id)
    if (!entry?.job) { showToast('Bericht nicht gefunden'); return null }
    reportRequestSeq += 1
    const kind = entry.kind || (entry.job.compression ? 'compression' : 'job')
    setState({
      report: {
        ...state.report,
        open: true,
        loading: false,
        error: null,
        job: entry.job,
        kind,
        id: entry.reportId || entry.id,
        returnToId: null,
      },
    })
    return entry.job
  }

  const setReportSettings = (patch = {}) => {
    const settings = normalizeReportSettings({ ...state.report.settings, ...patch })
    // Persistenz ist Komfort: ein voller oder gesperrter Speicher darf die Oberflaeche nicht reissen.
    try { reportStorage?.setItem?.('factory.jobReportSettings.v1', JSON.stringify(settings)) } catch {}
    setState({ report: { ...state.report, settings } })
    return settings
  }

  const openAgentDossier = async (id, returnToId = null) => {
    const [data, progData] = await Promise.all([
      apiFn('/api/agents'),
      apiFn('/api/agents/' + encodeURIComponent(id) + '/progression').catch(() => null),
    ])
    const agent = (data.agents || []).find((a) => a.id === id)
    if (!agent) { showToast('Agent unbekannt'); return }
    const history = (data.agents || []).filter((a) => a.role === agent.role)
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    setState({
      focusAgent: agent.id,
      drawer: {
        open: true,
        kind: 'agent',
        title: nameFor(agent.role),
        payload: { agent, history, progData },
        returnToId,
      },
    })
  }

  const fuseAgentSkills = async (agentId, skillIds = null) => {
    const res = await apiFn('/api/agents/' + encodeURIComponent(agentId) + '/skills/fuse', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ skillIds: Array.isArray(skillIds) ? skillIds : null }),
    })
    if (state.drawer.open && state.drawer.kind === 'agent' && state.drawer.payload?.agent?.id === agentId) {
      const prevProg = state.drawer.payload.progData || {}
      const prevProf = prevProg.profile || {}
      setState({
        drawer: {
          ...state.drawer,
          payload: {
            ...state.drawer.payload,
            progData: {
              ...prevProg,
              profile: {
                ...prevProf,
                skillPool: res.skillPool || prevProf.skillPool,
              },
            },
          },
        },
      })
    }
    showToast(res.skill ? `⚡ Secret Power: ${res.skill.name} (Lv.${res.skill.level})` : 'Skills fusioniert')
    await refreshAll()
    return res
  }

  const toggleAgentAutoFuse = async (agentId, autoFuse) => {
    const res = await apiFn('/api/agents/' + encodeURIComponent(agentId) + '/skills/auto-fuse', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ autoFuse: Boolean(autoFuse) }),
    })
    if (state.drawer.open && state.drawer.kind === 'agent' && state.drawer.payload?.agent?.id === agentId) {
      const prevProg = state.drawer.payload.progData || {}
      const prevProf = prevProg.profile || {}
      setState({
        drawer: {
          ...state.drawer,
          payload: {
            ...state.drawer.payload,
            progData: {
              ...prevProg,
              profile: {
                ...prevProf,
                skillPool: res.skillPool || prevProf.skillPool,
              },
            },
          },
        },
      })
    }
    showToast(res.autoFuse ? 'Auto-Fusion aktiviert' : 'Auto-Fusion deaktiviert')
    await refreshAll()
    return res
  }

  const triggerSkillOutjob = async (jobId, { force = true } = {}) => {
    const res = await apiFn('/api/jobs/' + encodeURIComponent(jobId) + '/skill-outjob', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ force }),
    })
    showToast(res.alreadyExists ? 'Skill-Outjob läuft bereits' : '⚒ Skill-Schmiede Outjob gestartet')
    await refreshAll()
    return res
  }

  const triggerIdleDialog = () => {
    const state = getState()
    const agents = (state.status?.agents || []).filter((a) => a.state === 'idle' || !a.state)
    const candidates = agents.length ? agents : (state.status?.agents || [])
    const res = resolveIdleDialog({ agents: candidates, history: state.idleDialogHistory || [] })
    setState((prev) => ({
      idleDialog: res,
      idleDialogHistory: res.key ? [...(prev.idleDialogHistory || []), res.key].slice(-200) : (prev.idleDialogHistory || []),
    }))
    if (res.outjobFlag) showToast('Pause-Gespräch geplant')
  }

  const openConfigDossier = async (focusProvider = null, returnToId = 'config') => {
    const cfg = await apiFn('/api/config')
    setState({
      drawer: { open: true, kind: 'config', title: 'Konfiguration', payload: { cfg, focusProvider }, returnToId },
    })
  }

  const openHistoryDossier = async (returnToId = 'hist') => {
    const data = await apiFn('/api/agents')
    const retired = (data.agents || []).filter((a) => a.state === 'retired')
    setState({
      drawer: { open: true, kind: 'history', title: 'Ruhestand · ' + retired.length, payload: retired, returnToId },
    })
  }

  const openPerfDossier = (returnToId = 'perf-open') => {
    setState({
      drawer: { open: true, kind: 'perf', title: 'Leistung & Qualitätsstufen', payload: state.perfSnap, returnToId },
    })
  }

  const openJobTableDossier = (returnToId = 'jobtable-open') => {
    setState({
      drawer: { open: true, kind: 'jobtable', title: 'Vorgänge · Vollansicht', payload: state.status, returnToId },
    })
  }

  // Release-Aktionen
  const loadReleaseQueue = async () => {
    try {
      const data = await apiFn('/api/releases?limit=20')
      const queue = (data.releases || []).filter((row) => ['ready', 'awaiting_pr', 'blocked', 'failed'].includes(row.state))
      return { queue, queueError: null }
    } catch (error) {
      return { queue: [], queueError: error.message }
    }
  }

  const openReleaseById = async (id, { returnToId = 'release-open' } = {}) => {
    const current = await apiFn('/api/releases/' + encodeURIComponent(id))
    let config = state.release.config
    let cfgStatus = ''
    let cfgBad = false
    if (!config) {
      try { config = await apiFn('/api/releases/config') }
      catch (err) { config = { mode: '' }; cfgStatus = 'Release-Konfiguration nicht lesbar: ' + err.message; cfgBad = true }
    }
    const { queue, queueError } = await loadReleaseQueue()
    const bad = current.state === 'blocked' || current.state === 'failed'
    setState({
      release: {
        ...state.release,
        open: true,
        dismissed: null,
        current,
        config,
        queue,
        queueError,
        status: bad ? (current.error || 'Release blockiert') : cfgStatus,
        statusBad: bad || cfgBad,
        returnToId,
      },
    })
  }

  const openLatestRelease = async (returnToId = 'release-open') => {
    const data = await apiFn('/api/releases?limit=20')
    const row = (data.releases || []).find((entry) => ['ready', 'awaiting_pr', 'blocked', 'failed'].includes(entry.state))
    if (!row) { showToast('Keine offene Freigabe.'); return }
    await openReleaseById(row.id, { returnToId })
  }

  const closeReleaseModal = () => {
    if (!state.release.open) return false
    const dismissed = state.release.current ? { id: state.release.current.id, state: state.release.current.state } : null
    setState({
      release: { ...state.release, open: false, dismissed },
    })
    return true
  }

  const syncReleaseSummary = async (summary) => {
    if (!summary?.id) return
    const openableStates = ['ready', 'awaiting_pr', 'blocked', 'failed']
    if (!seenReleases.has(summary.id)) {
      seenReleases.add(summary.id)
      if (openableStates.includes(summary.state)) await openReleaseById(summary.id)
      return
    }
    if (!state.release.current && openableStates.includes(summary.state)) {
      await openReleaseById(summary.id)
      return
    }
    if (state.release.current?.id === summary.id && summary.updatedAt !== state.release.current.updatedAt) {
      try {
        const current = await apiFn('/api/releases/' + encodeURIComponent(summary.id))
        const { queue, queueError } = await loadReleaseQueue()
        const dismissed = state.release.dismissed
        const shouldOpen = openableStates.includes(current.state) &&
          !(dismissed?.id === current.id && dismissed.state === current.state)
        setState({
          release: {
            ...state.release,
            current,
            queue,
            queueError,
            open: shouldOpen ? true : state.release.open,
          },
        })
      } catch (err) {
        setState({ release: { ...state.release, status: 'Freigabe-Status nicht lesbar: ' + err.message, statusBad: true } })
      }
    }
  }

  const setReleaseMode = async (mode) => {
    const config = await apiFn('/api/releases/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode }),
    })
    setState({ release: { ...state.release, config } })
    showToast('Freigabe-Modus geändert')
  }

  const setReleaseTone = async (tone) => {
    const cur = state.release.current
    if (!cur) return
    const updated = await apiFn('/api/releases/' + encodeURIComponent(cur.id) + '/tone', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tone }),
    })
    const config = await apiFn('/api/releases/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tone }),
    }).catch(() => state.release.config)
    setState({ release: { ...state.release, current: updated, config } })
    showToast('Destill-Ton: ' + tone)
  }

  const prepareRelease = async () => {
    const cur = state.release.current
    if (!cur) return
    setState({ release: { ...state.release, busy: true } })
    try {
      const updated = await apiFn('/api/releases/prepare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scopeType: cur.scopeType, scopeId: cur.scopeId }),
      })
      const { queue, queueError } = await loadReleaseQueue()
      setState({ release: { ...state.release, current: updated, queue, queueError, busy: false, status: '', statusBad: false } })
      showToast('Aktueller Stand neu eingelesen — Diff prüfen')
    } catch (error) {
      setState({ release: { ...state.release, busy: false, status: error.message, statusBad: true } })
    }
  }

  const approveRelease = async (actions, commitMessage) => {
    const cur = state.release.current
    if (!cur) return
    setState({ release: { ...state.release, busy: true, status: 'Git-Operationen laufen …', statusBad: false } })
    try {
      const updated = await apiFn('/api/releases/' + encodeURIComponent(cur.id) + '/approve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ actions, commitMessage: commitMessage?.trim() || undefined }),
      })
      const config = await apiFn('/api/releases/config').catch(() => state.release.config)
      const statusMsg = updated.state === 'awaiting_pr'
        ? 'Push erledigt. Der PR-Button ist die letzte menschliche Freigabe.'
        : updated.state === 'complete'
          ? ''
          : 'Die Freigabe ist noch offen; der nächste Schritt steht im Fenster.'
      setState({
        release: {
          ...state.release,
          current: updated,
          config,
          busy: false,
          status: statusMsg,
          statusBad: updated.state !== 'complete' && updated.state !== 'awaiting_pr',
        },
      })
      if (updated.state === 'complete') {
        showToast('Release abgeschlossen · Destill/Self-Improvement laufen im Hintergrund')
        setTimeout(() => closeReleaseModal(), 700)
      }
    } catch (error) {
      setState({ release: { ...state.release, busy: false, status: error.message, statusBad: true } })
    }
  }

  return {
    getState,
    setState,
    subscribe,
    subscribeSelector,
    api: apiFn,
    showToast,
    pushEvent,
    setConnection,
    setQualityProfile,
    setHealthFilter,
    selectSession,
    ensureSession,
    refreshDomains,
    loadGuild,
    setGuildPin,
    loadRelation,
    applyRuntimeEvent,
    refreshAll,
    loadTrace,
    setPaused,
    submitJob,
    startSwarm,
    startMission,
    createSession,
    browseWorkspace,
    registerWorkspace,
    removeWorkspace,
    closeActiveSession,
    archiveActiveSession,
    restoreArchivedSession,
    deleteArchivedSession,
    loadChatHistory,
    postBoard,
    replyThread,
    closeThread,
    sendMissionMessage,
    resumeMission,
    cancelMissionJob,
    setRailTab,
    setMonitorTab,
    setStageView,
    sendOrchestratorChat,
    previewIntake,
    closeDrawer,
    openJobDossier,
    openJobReport,
    requestJobReport,
    openInterimReport,
    requestInterimReport,
    closeJobReport,
    openArchivedReport,
    setReportSettings,
    openAgentDossier,
    fuseAgentSkills,
    toggleAgentAutoFuse,
    triggerSkillOutjob,
    triggerIdleDialog,
    openThreadDossier,
    openConfigDossier,
    openHistoryDossier,
    openPerfDossier,
    openJobTableDossier,
    loadReleaseQueue,
    openReleaseById,
    openLatestRelease,
    closeReleaseModal,
    syncReleaseSummary,
    setReleaseMode,
    setReleaseTone,
    prepareRelease,
    approveRelease,
    // Reine Selektoren als stabile Schnittstelle
    selectors: buildSelectors(),
  }
}
