import React, { useEffect, useRef } from 'react'
import { fmtTime } from '/ui/format.js'
import { openConfig } from '/ui/config.js'
import { GithubPanel } from './GithubPanel.jsx'
import { useStoreSelector } from './useStoreSelector.js'
import { JobDossier } from './drawers/JobDossier.jsx'
import { AgentDossier } from './drawers/AgentDossier.jsx'
import { ThreadDossier } from './drawers/ThreadDossier.jsx'
import { PerfDossier } from './drawers/PerfDossier.jsx'
import { JobTableDossier } from './drawers/JobTableDossier.jsx'

// Rahmen der Akte: Fokus, Rueckweg, Escape und Scroll. Die Inhalte liegen
// in `drawers/`; jede Akte kennt nur ihre eigenen Daten und Aktionen.
export function DrawerHost({ store, stageBridge }) {
  const drawer = useStoreSelector(store, store.selectors.drawer)
  const jobs = useStoreSelector(store, (s) => s.status?.jobs || [])
  const status = useStoreSelector(store, (s) => s.status)
  const drawerRef = useRef(null)
  const bodyRef = useRef(null)
  const closeBtnRef = useRef(null)
  const returnElRef = useRef(null)
  const prevOpenRef = useRef(false)

  useEffect(() => {
    if (drawer.open && drawer.kind === 'config') {
      const ac = new AbortController()
      void openConfig(drawer.payload?.focusProvider || null, { signal: ac.signal })
      return () => {
        ac.abort()
        if (bodyRef.current) bodyRef.current.innerHTML = ''
      }
    }
    return undefined
  }, [drawer.open, drawer.kind, drawer.payload])

  useEffect(() => {
    const wasOpen = prevOpenRef.current
    if (!wasOpen && drawer.open) {
      const explicit = drawer.returnToId ? document.getElementById(drawer.returnToId) : null
      const active = document.activeElement
      const trigger = explicit || (active && active !== document.body && !drawerRef.current?.contains(active) ? active : null)
      returnElRef.current = trigger && typeof trigger.focus === 'function' ? trigger : null
      if (active && !drawerRef.current?.contains(active)) {
        closeBtnRef.current?.focus?.()
      }
    } else if (wasOpen && !drawer.open) {
      const back = returnElRef.current && document.contains(returnElRef.current)
        ? returnElRef.current
        : (drawer.returnToId ? document.getElementById(drawer.returnToId) : null)
      returnElRef.current = null
      if (back && typeof back.focus === 'function') back.focus()
    }
    prevOpenRef.current = drawer.open
  }, [drawer.open, drawer.returnToId])

  // Fokusfalle: offen ist die Akte ein Dialog, kein Regal. Ohne Falle lief
  // Tab nach dem letzten Knopf in die Seite dahinter, waehrend der Dialog
  // sichtbar blieb. Escape schliesst weiterhin zentral in App.jsx.
  useEffect(() => {
    if (!drawer.open) return undefined
    const root = drawerRef.current
    if (!root) return undefined
    const onKey = (event) => {
      if (event.key !== 'Tab') return
      const items = [...root.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')]
        .filter((node) => !node.disabled && node.offsetParent !== null)
      if (!items.length) {
        event.preventDefault()
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      const active = document.activeElement
      const inside = root.contains(active)
      if (!inside) {
        event.preventDefault()
        first.focus()
      } else if (event.shiftKey && active === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && active === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [drawer.open])

  const handleClose = () => {
    if (document.activeElement && drawerRef.current?.contains(document.activeElement)) {
      document.activeElement.blur()
    }
    store.closeDrawer()
  }

  return (
    <aside
      ref={drawerRef}
      className={'drawer' + (drawer.open ? ' open' : '')}
      id="drawer"
      data-kind={drawer.open ? (drawer.kind || undefined) : undefined} data-job-id={drawer.open && drawer.kind === 'job' ? (drawer.payload?.id || undefined) : undefined}
      role={drawer.open ? 'dialog' : undefined}
      aria-modal={drawer.open ? 'true' : undefined}
      aria-hidden={drawer.open ? 'false' : 'true'}
      aria-label={drawer.title || 'Akte'}
    >
      <header>
        <h2 id="drawer-title">{drawer.title || 'Akte'}</h2>
        <button ref={closeBtnRef} className="ghost" id="drawer-close" type="button" onClick={handleClose}>esc</button>
      </header>
      <div className="body" id="drawer-body" ref={bodyRef}>
        {drawer.open && drawer.kind === 'job' && drawer.payload ? <JobDossier job={drawer.payload} store={store} /> : null}
        {drawer.open && drawer.kind === 'agent' && drawer.payload ? <AgentDossier payload={drawer.payload} jobs={jobs} store={store} /> : null}
        {drawer.open && drawer.kind === 'thread' && drawer.payload ? <ThreadDossier store={store} thread={drawer.payload} /> : null}
        {drawer.open && drawer.kind === 'history' && Array.isArray(drawer.payload) ? (
          drawer.payload.length ? (
            <div className="hist">
              {drawer.payload.map((a) => (
                <div
                  key={a.id}
                  className="hist-row"
                  data-retired={a.id}
                  role="button"
                  tabIndex={0}
                  style={{ cursor: 'pointer' }}
                  onClick={() => store.openAgentDossier(a.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      store.openAgentDossier(a.id)
                    }
                  }}
                >
                  <b>{a.role}</b>
                  <span>{a.owner}</span>
                  <span>{fmtTime(a.createdAt)} – {fmtTime(a.retiredAt)}</span>
                  <span>{a.jobs || 0} jobs</span>
                </div>
              ))}
            </div>
          ) : <div className="meta">Noch kein Agent im Ruhestand.</div>
        ) : null}
        {drawer.open && drawer.kind === 'perf' ? <PerfDossier store={store} stageBridge={stageBridge} /> : null}
        {drawer.open && drawer.kind === 'github' ? <GithubPanel store={store} /> : null}
        {drawer.open && drawer.kind === 'jobtable' ? <JobTableDossier store={store} status={status} /> : null}
      </div>
    </aside>
  )
}
