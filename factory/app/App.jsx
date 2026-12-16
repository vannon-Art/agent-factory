import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createUiState, applySnapshot, applyEvent, setConnected, listJobs, listLoot, needsSnapshotRefresh } from './client/store.mjs'
import { createApiClient } from './client/api.mjs'
import { createSseParser } from './client/sse.mjs'
import { QuestsView, FiguresView, LootView } from './views.jsx'

const TOKEN_KEY = 'factory.token'
const TABS = [
  { id: 'quests', label: 'Quests' },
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
  const stateRef = useRef(state)

  const commit = useCallback((next) => {
    stateRef.current = next
    setState(next)
  }, [])

  const refreshSnapshot = useCallback(async () => {
    try {
      const snapshot = await api.getSnapshot()
      commit(applySnapshot(stateRef.current, snapshot))
      setNotice('')
      return true
    } catch (error) {
      setNotice(`Snapshot nicht ladbar: ${error.message}`)
      return false
    }
  }, [api, commit])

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
          const response = await fetch(`/api/events/stream?after=${stateRef.current.lastSeq}`, {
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

  async function handleCreate({ role, goal }) {
    setBusy(true)
    setNotice('')
    try {
      const out = await api.createJob({ role, goal })
      setNotice(`Quest ${out?.job?.id ?? ''} eingereiht.`)
      await refreshSnapshot()
    } catch (error) {
      setNotice(`Quest nicht angelegt: ${error.message}`)
    } finally {
      setBusy(false)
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
        {tab === 'figures' ? <FiguresView figures={state.figures} /> : null}
        {tab === 'beute' ? (
          <LootView loot={listLoot(state)} onApply={handleApply} applying={applying} feedback={feedback} applyReady={state.applyReady} />
        ) : null}
      </main>
    </div>
  )
}
