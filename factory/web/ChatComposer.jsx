import React, { useEffect, useRef, useState } from 'react'
import { composeIntakeText, intakeActionHint, primaryActionLabel } from './panel-logic.js'
import { nameFor } from '/ui/cast.js'
import { findLiveOrchestrator } from '/ui/store-selectors.js'

const ORCHESTRATOR_NAME = nameFor('orchestrator')

// Der Composer im Chat: EIN Eingang fuer Frage, Auftrag und Mission
// (Audit: das Dock ist weg, diese Funktion lebt im Direktkanal). Eigenes
// Modul, damit das Panel schlank bleibt und der Eingabepfad eine Grenze hat.
export function ChatComposer({ store, isOrch, roles, jobs, sessions, selectedSessionId, selectedWorkspace, projectLabel, workspaces, intakePreview }) {
  const [composerTask, setComposerTask] = useState('')
  const [composerContext, setComposerContext] = useState('')
  const [composerRole, setComposerRole] = useState('orchestrator')
  const [composerExpanded, setComposerExpanded] = useState(false)
  const [composerBusy, setComposerBusy] = useState(false)
  const composerBusyRef = useRef(false)
  const selectableRoles = isOrch && roles.includes('orchestrator') ? ['orchestrator'] : roles

  useEffect(() => {
    if (!selectableRoles.includes(composerRole)) {
      if (selectableRoles.includes('orchestrator')) setComposerRole('orchestrator')
      else if (selectableRoles.length) setComposerRole(selectableRoles[0])
    }
  }, [selectableRoles, composerRole])

  // Dieselbe Vorschau wie im Dock: das Label sagt vor dem Absenden, ob der
  // Text eine Antwort, ein Job oder eine Mission wird.
  const previewText = composeIntakeText(composerTask, composerContext)
  useEffect(() => {
    if (!isOrch) return
    store.previewIntake?.(previewText)
  }, [isOrch, previewText, store])

  // Ein Sessionwechsel setzt die Eingaben ehrlich zurueck: halb Getipptes
  // der vorigen Session darf nicht in der naechsten landen.
  useEffect(() => {
    setComposerTask('')
    setComposerContext('')
  }, [selectedSessionId])

  const selectedSessionForComposer = sessions.find((s) => s.id === selectedSessionId)
  const liveOrchComposer = isOrch ? findLiveOrchestrator(jobs, selectedSessionId) : null
  const previewLane = intakePreview?.text === previewText ? intakePreview.lane : undefined
  const actionLabel = isOrch ? primaryActionLabel({ lane: previewLane, live: Boolean(liveOrchComposer) }) : 'Einreihen'
  const laneHint = isOrch ? intakeActionHint(previewLane, ORCHESTRATOR_NAME) : ''
  const usableWorkspaces = workspaces.filter((w) => w.available)
  const projectSuggestions = [...new Set(sessions.map((s) => String(s.project || '').trim()).filter(Boolean))]

  const handleComposerSubmit = async (e) => {
    e.preventDefault()
    if (composerBusyRef.current) return
    if (!composerTask.trim()) {
      store.showToast('Auftrag fehlt')
      document.getElementById('task')?.focus()
      return
    }
    composerBusyRef.current = true
    setComposerBusy(true)
    try {
      if (isOrch) {
        const result = await store.sendOrchestratorChat(previewText)
        if (result?.lane === 'chat') store.setRailTab?.('chat')
        if (!result) return
      } else {
        const created = await store.submitJob({ role: composerRole, task: composerTask, context: composerContext })
        if (!created) return
      }
      setComposerTask('')
      setComposerContext('')
    } catch (error) {
      store.showToast('Fehler: ' + error.message)
    } finally {
      composerBusyRef.current = false
      setComposerBusy(false)
    }
  }

  const handleSwarm = async () => {
    if (composerBusyRef.current) return
    if (!composerTask.trim()) {
      store.showToast('Ziel in das Auftragsfeld schreiben')
      document.getElementById('task')?.focus()
      return
    }
    composerBusyRef.current = true
    setComposerBusy(true)
    try {
      const started = await store.startSwarm({ goal: composerTask, role: composerRole || (isOrch ? 'orchestrator' : '') })
      if (started) setComposerTask('')
    } catch (error) {
      store.showToast('Fehler: ' + error.message)
    } finally {
      composerBusyRef.current = false
      setComposerBusy(false)
    }
  }

  // Der bewusste Zweiteingang: eine neue Mission, auch wenn bereits eine
  // läuft. Der Kontext gehört mit, sonst startet sie blind.
  const handleHierarchy = async () => {
    if (composerBusyRef.current) return
    const goal = composeIntakeText(composerTask, composerContext)
    if (!goal) {
      store.showToast('Ziel in das Auftragsfeld schreiben')
      document.getElementById('task')?.focus()
      return
    }
    if (liveOrchComposer && !globalThis.confirm?.('In dieser Session läuft bereits ein Orchestrator. Trotzdem eine zweite Mission starten?')) return
    composerBusyRef.current = true
    setComposerBusy(true)
    try {
      const started = await store.startMission({ goal })
      if (started) {
        setComposerTask('')
        setComposerContext('')
      }
    } catch (error) {
      store.showToast('Fehler: ' + error.message)
    } finally {
      composerBusyRef.current = false
      setComposerBusy(false)
    }
  }

  const handleCloseSession = async () => {
    if (!selectedSessionId) { store.showToast('Kein Kapitel ausgewählt'); return }
    const retention = Number(selectedSessionForComposer?.retentionDays) || 30
    if (!globalThis.confirm?.(`Kapitel archivieren? Es bleibt ${retention} Tage wiederherstellbar; die Notizen bleiben erhalten.`)) return
    try {
      await store.closeActiveSession()
    } catch (error) {
      store.showToast('Fehler: ' + error.message)
    }
  }

  return (
    <form id="jobform" className={composerExpanded ? 'expanded' : ''} onSubmit={handleComposerSubmit}>
      <div className="crow">
        <input
          id="task"
          placeholder={isOrch
            ? (liveOrchComposer ? 'Nachricht an den laufenden Orchestrator …'
              : previewLane === 'chat' ? `Frage an ${ORCHESTRATOR_NAME} …`
                : previewLane === 'quick' ? `Auftrag an ${ORCHESTRATOR_NAME} …`
                  : previewLane === 'mission' ? `Mission für ${ORCHESTRATOR_NAME} …`
                    : 'Auftrag, Frage oder Mission …')
            : 'Schnellauftrag — / fokussiert'}
          autoComplete="off"
          required
          value={composerTask}
          onChange={(e) => setComposerTask(e.target.value)}
        />
        <button
          className="primary"
          type="submit"
          disabled={composerBusy}
          aria-busy={composerBusy ? 'true' : 'false'}
          title={isOrch
            ? (liveOrchComposer ? 'Sendet eine Nachricht an den laufenden Orchestrator.' : `${ORCHESTRATOR_NAME} entscheidet: Direktantwort, einzelner Job oder Mission.`)
            : 'Reiht einen einzelnen Job ein.'}
        >
          {actionLabel}
        </button>
        <button
          className="ghost more"
          type="button"
          id="composer-more"
          aria-expanded={composerExpanded ? 'true' : 'false'}
          aria-controls="jobform"
          onClick={() => setComposerExpanded((prev) => !prev)}
        >
          {composerExpanded ? 'Weniger' : 'Optionen'}
        </button>
      </div>
      {isOrch ? (
        <div className="crow-secondary">
          <span className="dock-mode">
            {liveOrchComposer
              ? 'Laufende Mission · Sendet an den Orchestrator'
              : laneHint
                ? `Nächster Schritt: ${laneHint}`
                : `Neuer Auftrag · ${ORCHESTRATOR_NAME} entscheidet, was daraus wird`}
          </span>
        </div>
      ) : null}
      <div className="cadv">
        <select
          id="role"
          aria-label="Rolle"
          value={composerRole}
          onChange={(e) => setComposerRole(e.target.value)}
        >
          {selectableRoles.map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
        <select
          id="session"
          aria-label="Kapitel"
          value={selectedSessionId}
          onChange={(e) => store.selectSession(e.target.value)}
        >
          <option value="">ohne Kapitel</option>
          {sessions.map((s) => (
            <option key={s.id} value={s.id}>
              {`${s.name}${s.project ? ' · ' + s.project : ''}${s.workspace ? ' · ' + s.workspace : ''} (${s.bytes}/${s.budgetBytes} B)${s.state === 'active' ? '' : ` · Archiv (${s.daysLeft ?? 0} T)`}`}
            </option>
          ))}
        </select>
        <select
          id="workspace"
          aria-label="Workspace"
          disabled={Boolean(selectedSessionForComposer)}
          value={selectedSessionForComposer ? (selectedSessionForComposer.workspace || '') : selectedWorkspace}
          onChange={(e) => store.setState({ selectedWorkspace: e.target.value })}
          title={selectedSessionForComposer
            ? (selectedSessionForComposer.workspace ? `Session ist an Workspace ${selectedSessionForComposer.workspace} gebunden.` : 'Session hat keinen zusaetzlichen Workspace; Bindung bleibt /project.')
            : usableWorkspaces.length
              ? 'Workspace fuer neue Sessions; read-only oder explizit schreibbar je Eintrag. Bestehende Sessions behalten ihre Bindung.'
              : 'Kein zusaetzlicher Workspace konfiguriert; neue Sessions laufen gegen /project.'}
        >
          {workspaces.length ? (
            <>
              <option value="">— Standard /project —</option>
              {workspaces.map((item) => (
                <option key={item.id} value={item.id} disabled={!item.available}>
                  {`${item.label}${item.readOnly ? ' · read-only' : ' · schreibbar'}${item.available ? '' : ' · nicht verfügbar'}`}
                </option>
              ))}
            </>
          ) : (
            <option value="" disabled>kein zusätzlicher Workspace konfiguriert</option>
          )}
        </select>
        <input
          id="project"
          list="project-list"
          placeholder="Projekt / Label"
          autoComplete="off"
          title="Projektlabel fuer die Session; der Workspace wird oben ausgewaehlt (ohne Auswahl /project)."
          value={projectLabel}
          onChange={(e) => store.setState({ projectLabel: e.target.value })}
        />
        <datalist id="project-list">
          {projectSuggestions.map((val) => <option key={val} value={val} />)}
        </datalist>
        <input
          id="context"
          placeholder="Kontextrahmen (optional)"
          autoComplete="off"
          value={composerContext}
          onChange={(e) => setComposerContext(e.target.value)}
        />
        <button
          className="ghost"
          type="button"
          id="new-session"
          onClick={() => {
            store.setMonitorTab('sessions')
            requestAnimationFrame(() => {
              const input = document.getElementById('chat-name')
              input?.focus()
              input?.scrollIntoView?.({ block: 'nearest' })
            })
          }}
        >
          Kapitel
        </button>
        <button className="ghost" type="button" id="close-session" onClick={handleCloseSession}>Archivieren</button>
        <button className="ghost" type="button" id="swarm" disabled={composerBusy} onClick={handleSwarm}>Schwarm</button>
        <button
          className="ghost"
          type="button"
          id="hierarchy"
          disabled={composerBusy}
          title="Startet bewusst eine zweite Mission — auch während eine läuft."
          onClick={handleHierarchy}
        >
          Neue Mission
        </button>
      </div>
    </form>
  )
}
