import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createUiState, applySnapshot, applyEvent, setConnected, listJobs, listLoot, listMissions, listThreads, needsSnapshotRefresh, seedEvents } from './client/store.mjs'
import { projectGraph } from '../core/projection.mjs'; import { latestThroughput } from './client/throughput.mjs'; import { buildLage } from './client/lage.mjs'
import { createApiClient } from './client/api.mjs'
import { createSseParser, createRefreshCoalescer } from './client/sse.mjs'
import { startMission } from './client/missions.mjs'
import { startThread, sendMessage } from './client/chat.mjs'
import { splitThreads } from './client/chat-projects.mjs'
import { useThreadArchive } from './client/use-thread-archive.mjs'
import { useChatDrawer } from './client/use-chat-drawer.mjs'
import { withWorkspaceQuery, workspaceErrorMessage, createLatestGuard } from './client/workspaces.mjs'
import { useWorkspaceAdmin } from './client/use-workspace-admin.mjs'
import { QuestsView, FiguresView, LootView, HubView } from './views.jsx'
import { MissionsView } from './MissionsView.jsx'
import { ChatView } from './ChatView.jsx'
import { TopBar } from './TopBar.jsx'
import { LageBar } from './LageBar.jsx'
import { SideRail } from './SideRail.jsx'
import { StageColumn } from './StageColumn.jsx'
import { EvolutionView } from './EvolutionView.jsx'
import { WorkspacesView } from './WorkspacesView.jsx'
import { saveEffort } from './client/effort.mjs'
import { scheduleMobileScroll } from './client/mobile.mjs'
import { NoticeBar } from './NoticeBar.jsx'
import { HelpPanel } from './HelpPanel.jsx'
import { useSound } from './client/use-sound.mjs'
import { readToken } from './client/token.mjs'
import { readSavedWorkspaceId, saveWorkspaceId, resolveWorkspaceId } from './client/workspace-restore.mjs'
import { useWorkspaceRestore } from './client/use-workspace-restore.mjs'
import './chat.css'; import './story.css'
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
export default function App() {
  const [token] = useState(readToken); const api = useMemo(() => createApiClient({ token }), [token])
  const [state, setState] = useState(createUiState); const [hydrated, setHydrated] = useState(false)
  const [tab, setTab] = useState('chat'); const { collapsed: chatCollapsed, toggle: toggleChat } = useChatDrawer(tab)
  const [showWork, setShowWork] = useState(false); const { soundOn, toggleSound, sound } = useSound()
  const [notice, setNotice] = useState(''); const [busy, setBusy] = useState(false)
  const [applying, setApplying] = useState(''); const [feedback, setFeedback] = useState({})
  const [missionBusy, setMissionBusy] = useState(false); const [missionFeedback, setMissionFeedback] = useState(null)
  const [chatBusy, setChatBusy] = useState(false); const [chatFeedback, setChatFeedback] = useState(null)
  const [effortBusy, setEffortBusy] = useState(false); const [effortFeedback, setEffortFeedback] = useState(null)
  const [activeThreadId, setActiveThreadId] = useState('')
  const [selectedRole, setSelectedRole] = useState(''); const [selectedJobId, setSelectedJobId] = useState('')
  const selectRole = (role, jobId = '') => { setSelectedRole(role); setSelectedJobId(jobId || '') }; const selectTab = (nextTab) => { setTab(nextTab); scheduleMobileScroll('tab', nextTab) }
  const selectThread = (threadId) => { setActiveThreadId(threadId); setTab('chat'); scheduleMobileScroll('thread', 'chat') }; function toggleWork() { setShowWork((prev) => !prev) }
  const [workspaceId, setWorkspaceId] = useState(() => resolveWorkspaceId({ savedId: readSavedWorkspaceId(), workspaces: [] })); const stateRef = useRef(state)
  const snapshotGuard = useRef(null); if (!snapshotGuard.current) snapshotGuard.current = createLatestGuard()
  const commit = useCallback((next) => { stateRef.current = next; setState(next) }, [])
  const refreshSnapshot = useCallback(async () => {
    const requestId = snapshotGuard.current.begin()
    try {
      const snapshot = await api.getSnapshot(workspaceId)
      // Ein neuerer Lauf uebernimmt die Anzeige; dieser Lauf ist kein Fehler.
      if (!snapshotGuard.current.isCurrent(requestId)) return true
      commit(applySnapshot(stateRef.current, snapshot))
      setHydrated(true)
      setNotice('')
    } catch (error) {
      if (!snapshotGuard.current.isCurrent(requestId)) return true
      setNotice(`Snapshot nicht ladbar: ${error.message}`)
      return false
    }
    // Der Ereignisstrom zeigt die echte Historie; Fehler bleiben sichtbar,
    // ohne den schon geladenen Snapshot zu verwerfen.
    try {
      const cursor = stateRef.current.lastSeq || 0
      const after = Math.max(0, cursor - 40)
      const history = await api.getEvents(after, workspaceId)
      if (!snapshotGuard.current.isCurrent(requestId)) return true
      const listed = (Array.isArray(history?.events) ? history.events : [])
        .filter((event) => Number.isInteger(event?.seq) && event.seq <= stateRef.current.lastSeq)
      const merged = [...listed, ...(stateRef.current.events || [])]
      commit(seedEvents(stateRef.current, merged))
    } catch (error) {
      if (snapshotGuard.current.isCurrent(requestId)) setNotice(`Ereignisstrom nicht ladbar: ${error.message}`)
    }
    return true
  }, [api, commit, workspaceId])
  useEffect(() => { refreshSnapshot() }, [refreshSnapshot])
  // SSE ueber fetch (Token-Header). Sequenzluecke -> Strom abbrechen, Snapshot
  // laden, ab neuer Sequenz verbinden; geraten wird nie. Erst nach dem ersten
  // Snapshot starten, damit die Historie nicht als frische Rueckmeldung tost.
  useEffect(() => {
    if (!hydrated) return undefined
    let closed = false
    let controller = null
    let refresher = null
    async function run() {
      refresher = createRefreshCoalescer(() => refreshSnapshot())
      while (!closed) {
        controller = new AbortController()
        let resync = false
        try {
          const headers = { accept: 'text/event-stream' }
          if (token) headers.authorization = `Bearer ${token}`
          const streamPath = withWorkspaceQuery(`/api/events/stream?after=${stateRef.current.lastSeq}`, workspaceId)
          const response = await fetch(streamPath, { headers, signal: controller.signal })
          if (!response.ok || !response.body) throw new Error(`SSE HTTP ${response.status}`)
          commit(setConnected(stateRef.current, true))
          const parser = createSseParser((frame) => {
            if (closed) return
            const payload = frame.data && typeof frame.data === 'object' ? frame.data : {}
            const seq = Number.isInteger(payload.seq) ? payload.seq : frame.seq
            const event = { ...payload, seq }
            const next = applyEvent(stateRef.current, event)
            if (next.needsResync) { resync = true; controller.abort(); return }
            commit(next)
            if (needsSnapshotRefresh(event)) refresher.trigger()
          })
          const reader = response.body.getReader(); const decoder = new TextDecoder()
          while (!closed && !resync) {
            const { value, done } = await reader.read()
            if (done) break
            parser.push(decoder.decode(value, { stream: true }))
          }
        } catch {
          if (closed) return
          if (!resync) { commit(setConnected(stateRef.current, false)); await sleep(1500); continue }
        }
        if (closed) return
        if (resync) { await refresher.trigger(); continue }
        commit(setConnected(stateRef.current, false))
        await sleep(1500)
      }
    }
    run()
    return () => { closed = true; if (refresher) refresher.cancel(); if (controller) controller.abort() }
  }, [token, commit, refreshSnapshot, hydrated])
  function handleWorkspaceChange(nextId) {
    if (!nextId || nextId === workspaceId) return
    snapshotGuard.current.begin()
    setHydrated(false)
    setNotice(''); setFeedback({}); setMissionFeedback(null); setChatFeedback(null); setEffortFeedback(null)
    setActiveThreadId(''); setSelectedRole('')
    commit(createUiState())
    saveWorkspaceId(nextId); setWorkspaceId(nextId)
  }
  async function handleCreate({ role, goal }) {
    setBusy(true); setNotice('')
    try {
      const out = await api.createJob({ role, goal, workspace: workspaceId })
      setNotice(`Quest ${out?.job?.id ?? ''} eingereiht.`)
      await refreshSnapshot()
    } catch (error) {
      setNotice(`Quest nicht angelegt: ${workspaceErrorMessage(error)}`)
    } finally { setBusy(false) }
  }

  async function handleStartMission(rawGoal) {
    if (missionBusy) return { ok: false, code: 'busy', error: 'Ein Missionsstart laeuft bereits.' }
    setMissionBusy(true); setMissionFeedback(null)
    try {
      const result = await startMission(api, rawGoal, { workspace: workspaceId })
      if (!result.ok) { setMissionFeedback({ kind: 'error', text: result.error }); return result }
      const refreshed = await refreshSnapshot()
      if (!refreshed) {
        const text = `Mission ${result.mission.id} gestartet, aber Anzeige nicht aktualisiert: Snapshot nicht ladbar.`
        setMissionFeedback({ kind: 'error', text })
        return { ...result, message: text, refreshed: false }
      }
      setMissionFeedback({ kind: 'success', text: result.message })
      return result
    } catch {
      const error = 'Mission konnte nicht angelegt werden: unerwarteter Fehler.'
      setMissionFeedback({ kind: 'error', text: error })
      return { ok: false, code: 'unexpected_error', error }
    } finally { setMissionBusy(false) }
  }

  async function runChat(kind, threadId, payload) {
    if (chatBusy) return { ok: false, code: 'busy', error: 'Ein Chat-Vorgang laeuft bereits.' }
    setChatBusy(true); setChatFeedback(null)
    try {
      const result = kind === 'thread'
        ? await startThread(api, { ...payload, workspace: workspaceId })
        : await sendMessage(api, threadId, payload, { workspace: workspaceId })
      if (!result.ok) { setChatFeedback({ kind: 'error', text: result.error }); return result }
      const refreshed = await refreshSnapshot()
      if (!refreshed) {
        const text = kind === 'thread'
          ? `Thread ${result.thread.id} erstellt, aber Anzeige nicht aktualisiert: Snapshot nicht ladbar.`
          : 'Nachricht gesendet, aber Anzeige nicht aktualisiert: Snapshot nicht ladbar.'
        setChatFeedback({ kind: 'error', text })
        return { ...result, message: text, refreshed: false }
      }
      setActiveThreadId(kind === 'thread' ? result.thread.id : threadId)
      setChatFeedback({ kind: 'success', text: result.message })
      return result
    } catch {
      const error = kind === 'thread'
        ? 'Thread konnte nicht eroeffnet werden: unerwarteter Fehler.'
        : 'Nachricht konnte nicht gesendet werden: unerwarteter Fehler.'
      setChatFeedback({ kind: 'error', text: error })
      return { ok: false, code: 'unexpected_error', error }
    } finally { setChatBusy(false) }
  }
  const handleCreateThread = (input) => runChat('thread', '', input)
  const handleSendMessage = (threadId, rawText) => runChat('message', threadId, rawText)
  const { archiveBusy, archive: handleArchiveThread } = useThreadArchive({
    api, refreshSnapshot, activeThreadId, workspaceId, onArchived: () => setActiveThreadId(''), onFeedback: setChatFeedback,
  })
  async function handleEffortChange(mode) {
    if (effortBusy) return
    setEffortBusy(true); setEffortFeedback(null)
    try {
      const result = await saveEffort(api, { mode, workspace: workspaceId })
      if (!result.ok) { setEffortFeedback({ kind: 'error', text: result.error }); return result }
      commit({ ...stateRef.current, effort: result.effort })
      setEffortFeedback({ kind: 'success', text: result.message })
      return result
    } finally { setEffortBusy(false) }
  }

  async function handleApply(id) {
    setApplying(id)
    try {
      const out = await api.applyDeliverable(id, workspaceId)
      const applied = Array.isArray(out.applied) && out.applied.length ? out.applied.join(', ') : 'keine Datei'
      const target = typeof out?.target === 'string' && out.target ? ` -> ${out.target}` : ''
      setFeedback((prev) => ({ ...prev, [id]: `Angewendet: ${applied}${target}` }))
      await refreshSnapshot()
    } catch (error) { setFeedback((prev) => ({ ...prev, [id]: `Nicht angewendet: ${error.message}` })) } finally { setApplying('') }
  }

  const workspaceAdmin = useWorkspaceAdmin({
    api, onSelect: (id) => { if (id) handleWorkspaceChange(id) },
    onRemoved: (id) => { if (id === workspaceId) handleWorkspaceChange('default') },
  })
  const workspaces = workspaceAdmin.workspaces
  useWorkspaceRestore({ workspaces, workspaceId, onResolve: handleWorkspaceChange })
  const jobs = listJobs(state); const missions = listMissions(state); const threads = listThreads(state)
  const projected = projectGraph(state.graph || { nodes: [], edges: [] }, { jobs, events: state.events }); const counts = projected.projection.header
  const lage = buildLage({ jobs, missions, threads, workspaceId, workspaceLabel: (workspaces.find((entry) => entry.id === workspaceId) || {}).label || '', connected: state.connected, applyReady: state.applyReady, lastEventAt: Number.isInteger(state.lastEvent?.at) ? state.lastEvent.at : null })
  // Ohne explizite Wahl gilt derselbe erste Thread wie links im Chat.
  const currentThreadId = activeThreadId || (splitThreads(threads).active[0]?.id || '')
  const importBusy = busy || missionBusy || chatBusy

  return (
    <div className="app leitstand" data-view={tab} data-work={showWork ? 'on' : 'off'}>
      <TopBar counts={counts} connected={state.connected} lastSeq={state.lastSeq} showWork={showWork} onToggleWork={toggleWork}
        soundOn={soundOn} onToggleSound={toggleSound}
        lastEventAt={Number.isInteger(state.lastEvent?.at) ? state.lastEvent.at : null}
        workspaces={workspaces} workspaceId={workspaceId} onWorkspaceChange={handleWorkspaceChange}
        chatCollapsed={chatCollapsed} onToggleChat={toggleChat} throughput={latestThroughput(jobs)}
        busy={importBusy} />
      <NoticeBar notice={notice || workspaceAdmin.error || (projected.projection.invariant.ok ? '' : `Zaehlfehler: ${projected.projection.invariant.errors.join('; ')}`)} onRetry={refreshSnapshot} />
      <LageBar lage={lage} onOpenTab={selectTab} onOpenRole={(role) => selectRole(role)} />
      <HelpPanel />
      <div className="leitstand-grid">
        <SideRail tab={tab} onTab={selectTab} threads={threads} missions={missions} jobs={jobs} showWork={showWork} />
        <main className={`workbench${chatCollapsed ? ' is-chat-collapsed' : ''}`} id="leitstand-pane">
          <aside className={`chat-rail${chatCollapsed ? ' is-collapsed' : ''}`} aria-label="Chat">
            {chatCollapsed ? (
              <div className="chat-rail-mini" data-testid="chat-rail-mini">
                {splitThreads(threads).active.slice(0, 4).map((entry) => (
                  <button key={entry.id} type="button" className="chat-rail-dot" title={entry.title || 'Thread'}
                    onClick={() => { toggleChat(); selectThread(entry.id) }} />
                ))}
                <button type="button" className="chat-rail-dot chat-rail-expand" title="Kommando einblenden" onClick={toggleChat}>›</button>
              </div>
            ) : null}
            <ChatView threads={threads} activeThreadId={currentThreadId}
              workspaces={workspaces} workspaceId={workspaceId} onWorkspaceChange={handleWorkspaceChange}
              onArchiveThread={handleArchiveThread} archiveBusy={archiveBusy}
              jobs={jobs} onSelectRole={selectRole}
              effort={state.effort} effortBusy={effortBusy} effortFeedback={effortFeedback}
              onEffortChange={handleEffortChange}
              onSelectThread={selectThread} onCreateThread={handleCreateThread} onSendMessage={handleSendMessage}
              busy={chatBusy} feedback={chatFeedback} showWork={showWork} />
          </aside>
          <StageColumn jobs={jobs} threads={threads} missions={missions} graph={projected} activeThreadId={currentThreadId} showWork={showWork} sound={sound}
            lastEvent={state.lastEvent} events={state.events} lastSeq={state.lastSeq} workspaceId={workspaceId}
            figures={state.figures} selectedRole={selectedRole} selectedJobId={selectedJobId} retryHistory={state.retryHistory}
            onSelectRole={selectRole} onCloseRole={() => { setSelectedRole(''); setSelectedJobId('') }}>
            {tab !== 'chat' ? (
              <section className="workspace-pane" data-pane={tab}>
                {tab === 'quests' ? <QuestsView jobs={jobs} onCreate={handleCreate} busy={busy} /> : null}
                {tab === 'missions' ? (
                  <MissionsView missions={missions} jobs={jobs} onStart={handleStartMission}
                    busy={missionBusy} feedback={missionFeedback} />
                ) : null}
                {tab === 'figures' ? <FiguresView figures={state.figures} jobs={jobs} /> : null}
                {tab === 'beute' ? (
                  <LootView loot={listLoot(state)} onApply={handleApply} applying={applying} feedback={feedback}
                    applyReady={state.applyReady} />
                ) : null}
                {tab === 'evolution' ? <EvolutionView api={api} workspaceId={workspaceId} /> : null}
                {tab === 'hub' ? <HubView api={api} workspaceId={workspaceId} figures={state.figures} loot={listLoot(state)} onOpenTab={selectTab} /> : null}
                {tab === 'workspaces' ? (
                  <WorkspacesView workspaces={workspaces} workspaceId={workspaceId} admin={workspaceAdmin}
                    onSelect={handleWorkspaceChange} busy={importBusy} api={api} />
                ) : null}
              </section>
            ) : null}
          </StageColumn>
        </main>
      </div>
    </div>
  )
}
