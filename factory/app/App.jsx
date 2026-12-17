import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createUiState, applySnapshot, applyEvent, setConnected, listJobs, listLoot, listMissions, needsSnapshotRefresh } from './client/store.mjs'
import { createApiClient } from './client/api.mjs'
import { createSseParser } from './client/sse.mjs'
import { startMission } from './client/missions.mjs'
import { parseWorkspaces, normalizeWorkspaceSelection, withWorkspaceQuery, workspaceErrorMessage, createLatestGuard } from './client/workspaces.mjs'
import { QuestsView, FiguresView, LootView } from './views.jsx'
import { MissionsView } from './MissionsView.jsx'
import { WorkspaceSelect } from './WorkspaceSelect.jsx'

const TOKEN_KEY = 'factory.token'
const TABS = [
  { id: 'quests', label: 'Quests' },
  { id: 'missions', label: 'Missionen' },
  { id: 'figures', label: 'Figuren' },
  { id: 'beute', label: 'Beute' },
]

function readToken() {
  try {
    const fromUrl = new URLSearchParams(window.location.search).get('token')
    if (fromUrl) {
      window.localStorage.setItem(TOKEN_KEY, fromUrl)
      return fromUrl
    }
    return window.localStorage.getItem(TOKEN_KEY) || ''
  } catch {
    return ''
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export default function App() {
  const [token] = useState(readToken)
  const api = useMemo(() => createApiClient({ token }), [token])
  const [state, setState] = useState(createUiState)
  const [tab, setTab] = useState('quests')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [applying, setApplying] = useState('')
  const [feedback, setFeedback] = useState({})
  const [missionBusy, setMissionBusy] = useState(false)
  const [missionFeedback, setMissionFeedback] = useState(null)
  const [workspaces, setWorkspaces] = useState([])
  const [workspaceId, setWorkspaceId] = useState('default')
  const stateRef = useRef(state)
  const snapshotGuard = useRef(null)
  if (!snapshotGuard.current) snapshotGuard.current = createLatestGuard()

  const commit = useCallback((next) => {
    stateRef.current = next
    setState(next)
  }, [])

  const refreshSnapshot = useCallback(async () => {
    const requestId = snapshotGuard.current.begin()
    try {
      const snapshot = await api.getSnapshot(workspaceId)
      if (!snapshotGuard.current.isCurrent(requestId)) return false
      commit(applySnapshot(stateRef.current, snapshot))
      setNotice('')
      return true
    } catch (error) {
      if (!snapshotGuard.current.isCurrent(requestId)) return false
      setNotice(`Snapshot nicht ladbar: ${error.message}`)
      return false
    }
  }, [api, commit, workspaceId])

  useEffect(() => {
    let ignore = false
    api.listWorkspaces()
      .then((out) => {
        if (ignore) return
        const parsed = parseWorkspaces(out)
        setWorkspaces(parsed)
        setWorkspaceId((current) => normalizeWorkspaceSelection(parsed, current))
      })
      .catch((error) => {
        if (!ignore && error?.status !== 401) setNotice(`Workspaces nicht ladbar: ${error.message}`)
      })
    return () => { ignore = true }
  }, [api])

  useEffect(() => {
    refreshSnapshot()
  }, [refreshSnapshot])

  // Der Strom laeuft ueber fetch statt EventSource, damit der Token-Header
  // mitgeht. Eine Sequenzluecke beendet den Strom, laedt den Snapshot neu und
  // verbindet ab der neuen letzten Sequenz — geraten wird nie.
  useEffect(() => {
    let closed = false
    let controller = null
    async function run() {
      while (!closed) {
        controller = new AbortController()
        let resync = false
        try {
          const headers = { accept: 'text/event-stream' }
          if (token) headers.authorization = `Bearer ${token}`
          const streamPath = withWorkspaceQuery(`/api/events/stream?after=${stateRef.current.lastSeq}`, workspaceId)
          const response = await fetch(streamPath, {
            headers,
            signal: controller.signal,
          })
          if (!response.ok || !response.body) throw new Error(`SSE HTTP ${response.status}`)
          commit(setConnected(stateRef.current, true))
          const parser = createSseParser((frame) => {
            if (closed) return
            const payload = frame.data && typeof frame.data === 'object' ? frame.data : {}
            const seq = Number.isInteger(payload.seq) ? payload.seq : frame.seq
            const event = { ...payload, seq }
            const next = applyEvent(stateRef.current, event)
            if (next.needsResync) {
              resync = true
              controller.abort()
              return
            }
            commit(next)
            // Beute traegt Bericht und Belege nur im Snapshot: einmal frisch
            // laden, statt bis zum Seitenreload eine Huelle zu zeigen.
            if (needsSnapshotRefresh(event)) refreshSnapshot()
          })
          const reader = response.body.getReader()
          const decoder = new TextDecoder()
          while (!closed && !resync) {
            const { value, done } = await reader.read()
            if (done) break
            parser.push(decoder.decode(value, { stream: true }))
          }
        } catch {
          if (closed) return
          if (!resync) {
            commit(setConnected(stateRef.current, false))
            await sleep(1500)
            continue
          }
        }
        if (closed) return
        if (resync) {
          // Die Luecke wird durch einen frischen Snapshot geschlossen; danach
          // startet der Strom mit der Sequenz des Snapshots neu.
          await refreshSnapshot()
          continue
        }
        commit(setConnected(stateRef.current, false))
        await sleep(1500)
      }
    }
    run()
    return () => {
      closed = true
      if (controller) controller.abort()
    }
  }, [token, commit, refreshSnapshot])

  function handleWorkspaceChange(nextId) {
    if (!nextId || nextId === workspaceId) return
    snapshotGuard.current.begin()
    setNotice('')
    setFeedback({})
    setMissionFeedback(null)
    commit(createUiState())
    setWorkspaceId(nextId)
  }

  async function handleCreate({ role, goal }) {
    setBusy(true)
    setNotice('')
    try {
      const out = await api.createJob({ role, goal, workspace: workspaceId })
      setNotice(`Quest ${out?.job?.id ?? ''} eingereiht.`)
      await refreshSnapshot()
    } catch (error) {
      setNotice(`Quest nicht angelegt: ${workspaceErrorMessage(error)}`)
    } finally {
      setBusy(false)
    }
  }

  async function handleStartMission(rawGoal) {
    if (missionBusy) return { ok: false, code: 'busy', error: 'Ein Missionsstart laeuft bereits.' }
    setMissionBusy(true)
    setMissionFeedback(null)
    try {
      const result = await startMission(api, rawGoal, { workspace: workspaceId })
      if (!result.ok) {
        setMissionFeedback({ kind: 'error', text: result.error })
        return result
      }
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
    } finally {
      setMissionBusy(false)
    }
  }

  async function handleApply(id) {
    setApplying(id)
    try {
      const out = await api.applyDeliverable(id)
      const applied = Array.isArray(out.applied) && out.applied.length ? out.applied.join(', ') : 'keine Datei'
      const target = typeof out?.target === 'string' && out.target ? ` -> ${out.target}` : ''
      setFeedback((prev) => ({ ...prev, [id]: `Angewendet: ${applied}${target}` }))
      await refreshSnapshot()
    } catch (error) {
      setFeedback((prev) => ({ ...prev, [id]: `Nicht angewendet: ${error.message}` }))
    } finally {
      setApplying('')
    }
  }

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">▸</span>
          <div>
            <h1>Factory</h1>
            <p>Agenten-Werkstatt · Quests, Figuren, Beute</p>
          </div>
        </div>
        <div className="top-status">
          <WorkspaceSelect workspaces={workspaces} value={workspaceId} onChange={handleWorkspaceChange} busy={busy || missionBusy} />
          <span className={`live-dot ${state.connected ? 'is-live' : 'is-offline'}`} aria-hidden="true" />
          <span>{state.connected ? 'Strom verbunden' : 'Strom getrennt'}</span>
          <span className="seq">Sequenz {state.lastSeq}</span>
        </div>
      </header>

      <nav className="tabs" aria-label="Ansichten">
        {TABS.map((entry) => (
          <button
            key={entry.id}
            type="button"
            className={tab === entry.id ? 'tab is-active' : 'tab'}
            onClick={() => setTab(entry.id)}
          >
            {entry.label}
          </button>
        ))}
      </nav>

      {notice ? <p className="notice" role="status">{notice}</p> : null}

      <main>
        {tab === 'quests' ? (
          <QuestsView jobs={listJobs(state)} onCreate={handleCreate} busy={busy} />
        ) : null}
        {tab === 'missions' ? (
          <MissionsView
            missions={listMissions(state)}
            jobs={listJobs(state)}
            onStart={handleStartMission}
            busy={missionBusy}
            feedback={missionFeedback}
          />
        ) : null}
        {tab === 'figures' ? <FiguresView figures={state.figures} /> : null}
        {tab === 'beute' ? (
          <LootView loot={listLoot(state)} onApply={handleApply} applying={applying} feedback={feedback} applyReady={state.applyReady} />
        ) : null}
      </main>
    </div>
  )
}
