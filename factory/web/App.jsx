import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { createUi } from './ui/panels.jsx'
import { StageIsland } from './StageIsland.jsx'
import { useStoreSelector } from './useStoreSelector.js'

// Die Shell kennt keine Panels mehr. Sie kennt Bereiche: Kopfzeile, Sidebar,
// Register, Monitor, Buehne, Overlays. Was dort steht, entscheidet die
// Registry (ui/panels.jsx). Ein neuer Bereichseintrag braucht keinen Eingriff
// hier — und ein entfernter laesst keinen toten Knopf zurueck.
export function App({ store, stageBridge }) {
  const ui = useMemo(() => createUi(), [])
  // Fokus: die Buehne ist das Bild, Register und Monitor sind Zusatzinfo.
  // Der Zustand bleibt lokal — er ist Ansicht, nicht Datenlage.
  const [focus, setFocus] = useState(false)
  const toggleFocus = useCallback(() => setFocus((on) => !on), [])
  const { activeRailTab, activeMonitorTab, stageView } = useStoreSelector(store, store.selectors.layout)
  const counts = useStoreSelector(store, (s) => ({
    openPings: s.status?.board?.pings || 0,
    jobsTotal: (s.status?.jobs || []).length,
    liveCount: (s.status?.runningJobs || []).length,
  }))

  const railTabs = ui.list('rail')
  const monitorTabs = ui.list('monitor')
  const stages = ui.list('stage')
  const topbar = ui.first('topbar')
  const sidebar = ui.first('sidebar')

  useEffect(() => {
    // Nach einem Registerwechsel wird der Composer neu gerendert. Ein einzelnes
    // rAF kann deshalb den alten, schon ersetzten Knoten fokussieren.
    const focusTask = () => {
      let tries = 0
      const attempt = () => {
        const field = document.getElementById('task')
        if (field) {
          field.focus()
          if (document.activeElement === field) return
        }
        if (tries++ < 12) requestAnimationFrame(attempt)
      }
      requestAnimationFrame(attempt)
    }
    const onKeyDown = (e) => {
      if (e.target.matches?.('input, textarea, select') || e.target?.isContentEditable) {
        if (e.key === 'Escape' && !store.closeReleaseModal()) e.target.blur()
        return
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === '/') {
        e.preventDefault()
        focusTask()
      } else if (e.key === 'c') {
        e.preventDefault()
        store.setRailTab('chat')
        focusTask()
      } else if (e.key === 'Escape') {
        setFocus(false)
        store.closeDrawer()
        store.closeReleaseModal()
      } else if (e.key === 'f') {
        e.preventDefault()
        toggleFocus()
      } else if (e.key === 'r') {
        store.refreshAll().catch(() => {})
      } else if (e.key === 'p') {
        document.getElementById('pause')?.click()
      } else if (e.key === '1') {
        store.setStageView?.('swarm')
        requestAnimationFrame(() => document.getElementById('p-net')?.scrollIntoView({ block: 'start' }))
      } else if (e.key === '2') {
        store.setMonitorTab('ledger')
        requestAnimationFrame(() => document.getElementById('p-ledger')?.scrollIntoView({ block: 'start' }))
      } else if (e.key === '3') {
        store.setRailTab('mission')
        requestAnimationFrame(() => document.getElementById('p-board')?.scrollIntoView({ block: 'start' }))
      } else if (e.key === '4') {
        store.setMonitorTab('trace')
        requestAnimationFrame(() => document.getElementById('p-trace')?.scrollIntoView({ block: 'start' }))
      } else if (e.key === '5') {
        store.setStageView?.('router')
        requestAnimationFrame(() => document.getElementById('p-net')?.scrollIntoView({ block: 'start' }))
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [store, toggleFocus])

  const tabLabel = (tab) => {
    const count = tab.badge ? tab.badge(counts) : 0
    return count ? `${tab.label} · ${count}` : tab.label
  }

  return (
    <div id="l4-root" data-focus={focus ? 'on' : 'off'} data-stage={stageView}>
      <a className="skip" href="#p-net">zum Schwarm springen</a>
      {topbar ? topbar.mount({ store }) : null}
      <main>
        {sidebar ? sidebar.mount({ store }) : null}

        <StageIsland store={store} stageBridge={stageBridge} stages={stages} focus={focus} onToggleFocus={toggleFocus} />

        <div className="workspace-rail" aria-label="Arbeitsbereich">
          <div className="rail-nav" role="tablist" aria-label="Ansichten">
            {railTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeRailTab === tab.id}
                className={'rail-tab' + (activeRailTab === tab.id ? ' on' : '')}
                onClick={() => store.setRailTab(tab.id)}
              >
                {tabLabel(tab)}
              </button>
            ))}
          </div>

          {railTabs.filter((tab) => tab.subnav).map((tab) => (
            <div key={tab.id} className="monitor-subnav" role="tablist" aria-label="Monitor-Unteransichten" hidden={activeRailTab !== tab.id}>
              {monitorTabs.map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  className={'monitor-subtab' + (activeMonitorTab === sub.id ? ' on' : '')}
                  onClick={() => store.setMonitorTab(sub.id)}
                >
                  {sub.label}
                </button>
              ))}
            </div>
          ))}

          {railTabs.map((tab) => (
            <div
              key={tab.id}
              className={'rail-pane rail-pane-' + (tab.pane || 'full') + (activeRailTab !== tab.id ? ' is-hidden' : '')}
            >
              {tab.mount ? tab.mount({ store, stageBridge }) : null}
              {tab.pane === 'monitor' ? monitorTabs.map((sub) => (
                <div key={sub.id} className={'monitor-pane' + (activeMonitorTab !== sub.id ? ' is-hidden' : '')}>
                  {sub.mount({ store, stageBridge })}
                </div>
              )) : null}
            </div>
          ))}
        </div>
      </main>
      <nav className="tabs" aria-label="Bereiche" style={{ position: 'sticky', bottom: 0, background: 'var(--bg-dock)', zIndex: 30 }}>
        <a href="#p-net" onClick={() => store.setStageView?.('swarm')}>Schwarm</a>
        <a href="#p-orch-chat" onClick={() => store.setRailTab('chat')}>Chat</a>
        <a href="#p-ledger" onClick={() => store.setMonitorTab('ledger')}>Vorgänge</a>
        <a href="#p-board" onClick={() => store.setRailTab('mission')}>Forum</a>
        <a href="#p-trace" onClick={() => store.setMonitorTab('trace')}>Strom</a>
        <a href="#p-net" onClick={() => store.setStageView?.('router')}>Routing</a>
      </nav>
      {ui.list('overlay').map((overlay) => (
        <React.Fragment key={overlay.id}>
          {overlay.mount({ store, stageBridge })}
        </React.Fragment>
      ))}
    </div>
  )
}
