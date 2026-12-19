import { useState } from 'react'
import { GameStage } from './GameStage.jsx'
import { GameHud } from './GameHud.jsx'
import { StageDetail } from './StageDetail.jsx'
import { StageSubpanels } from './StageSubpanels.jsx'
import './stage-deck.css'

// Rechte Arbeitsseite: grosse Spielbuehne oben, dazwischen die Tab-Ansichten,
// darunter die Subpanels mit Kontext/Ereignissen/Verlauf. Die Detailakte
// bleibt ein Portal-Dialog; die Buehne kann auf Knopfdruck die volle Breite
// einnehmen, damit der Graph wirklich Buehne ist und nicht Briefmarke.
export function StageColumn({
  jobs = [], threads = [], missions = [], graph = null, activeThreadId = '',
  lastEvent = null, events = [], lastSeq = 0, workspaceId = 'default', figures = {},
  selectedRole = '', selectedJobId = '', retryHistory = [], showWork = false,
  onSelectRole, onCloseRole, children,
}) {
  const [selectedNodeId, setSelectedNodeId] = useState('')
  const [wide, setWide] = useState(false)
  function handleSelectRole(role, jobId) {
    setSelectedNodeId(role ? `role:${role}` : '')
    onSelectRole?.(role, jobId)
  }
  function clearFocus() {
    setSelectedNodeId('')
    if (selectedRole) onCloseRole?.()
  }
  return (
    <div className={`stage-column${wide ? ' is-wide' : ''}`}>
      <GameStage
        jobs={jobs} threads={threads} graph={graph} activeThreadId={activeThreadId}
        lastEvent={lastEvent} events={events} lastSeq={lastSeq} workspaceId={workspaceId}
        selectedNodeId={selectedNodeId} onSelectNode={(node) => setSelectedNodeId(node?.id || '')}
        wide={wide} onToggleWide={() => setWide((prev) => !prev)}
        onSelectRole={handleSelectRole} showWork={showWork}
      />
      <GameHud missions={missions} jobs={jobs} threads={threads} onSelectRole={handleSelectRole} />
      {children}
      <StageSubpanels
        events={events} lastSeq={lastSeq} jobs={jobs} threads={threads} missions={missions}
        graph={graph} retryHistory={retryHistory} activeThreadId={activeThreadId}
        selectedNodeId={selectedNodeId} selectedRole={selectedRole} onClearNode={clearFocus}
        showWork={showWork} onSelectRole={handleSelectRole}
      />
      {selectedRole ? (
        <StageDetail
          role={selectedRole} jobId={selectedJobId} jobs={jobs} threads={threads} figures={figures}
          activeThreadId={activeThreadId} onClose={onCloseRole}
        />
      ) : null}
    </div>
  )
}
