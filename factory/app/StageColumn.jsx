import { useMemo, useState } from 'react'
import { GameStage } from './GameStage.jsx'
import { withMobNodes } from './client/mob-pool.mjs'
import { GameHud } from './GameHud.jsx'
import { RootCauseCard } from './RootCauseCard.jsx'
import { InspectorDrawer } from './InspectorDrawer.jsx'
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
  selectedRole = '', selectedJobId = '', retryHistory = [], showWork = false, sound = null,
  onSelectRole, onCloseRole, children,
}) {
  const [selectedNodeId, setSelectedNodeId] = useState('')
  const [wide, setWide] = useState(false)
  // Gescheiterte/blockierte Jobs bringen ihren Mob als Knoten samt job_mob-Kante mit.
  const stageGraph = useMemo(() => withMobNodes(graph, jobs), [graph, jobs])
  function handleSelectRole(role, jobId) {
    setSelectedNodeId(role ? `role:${role}` : '')
    onSelectRole?.(role, jobId)
  }
  function clearFocus() {
    setSelectedNodeId('')
    if (selectedRole) onCloseRole?.()
  }
  // Rollenknoten oeffnen die Detailakte; alle anderen Knoten den Inspector-Drawer.
  const drawerNodeId = selectedNodeId && !selectedNodeId.startsWith('role:') ? selectedNodeId : ''
  const hasPane = Boolean(children)
  return (
    <div className={`stage-column${wide ? ' is-wide' : ''}`}>
      {/* Gewaehlte Ansicht zuerst: ein Klick auf Missionen/Gilde/etc. zeigt
          sofort deren Inhalt, nicht erst die Buehne. Der Chat hat keine
          eigene Ansicht und beginnt direkt mit der Buehne. */}
      {children}
      <GameStage
        jobs={jobs} threads={threads} graph={stageGraph} activeThreadId={activeThreadId}
        lastEvent={lastEvent} events={events} lastSeq={lastSeq} workspaceId={workspaceId}
        selectedNodeId={selectedNodeId} onSelectNode={(node) => setSelectedNodeId(node?.id || '')}
        wide={wide} onToggleWide={() => setWide((prev) => !prev)} dock={hasPane}
        onSelectRole={handleSelectRole} showWork={showWork} sound={sound}
      />
      {hasPane ? null : <GameHud missions={missions} jobs={jobs} threads={threads} onSelectRole={handleSelectRole} />}
      {hasPane ? null : <RootCauseCard jobs={jobs} missions={missions} />}
      {hasPane ? null : (
        <details className="stage-spuren" data-testid="stage-spuren">
          <summary>Spuren und Verlauf</summary>
          <StageSubpanels
            events={events} lastSeq={lastSeq} jobs={jobs} threads={threads} missions={missions}
            graph={stageGraph} retryHistory={retryHistory} activeThreadId={activeThreadId}
            selectedNodeId={selectedNodeId} selectedRole={selectedRole} onClearNode={clearFocus}
            showWork={showWork} onSelectRole={handleSelectRole}
          />
        </details>
      )}
      <InspectorDrawer
        nodeId={drawerNodeId} graph={stageGraph} jobs={jobs} threads={threads} missions={missions}
        onClose={() => setSelectedNodeId('')}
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
