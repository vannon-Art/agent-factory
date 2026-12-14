// Orchestrator-Fassade: Queue (bis zu config.workers parallel), Vertrags-
// pruefung, Rollen-Anpassung, Board und Heartbeat. Eine Datenbank, kein
// Fremdprojekt.
//
// Der Koerper liegt in `orchestrator/*`: Start (`init.mjs`), Pump
// (`pool.mjs`), Takt (`tick.mjs`), Turn (`turn/*`), Manager (`manager/*`),
// API (`api/*`). Diese Datei haelt nur die Namen und die Ladereihenfolge der
// Hooks; sie schreibt nichts selbst.
import { state } from './orchestrator/state.mjs'
import { pump } from './orchestrator/pool.mjs'
import { init } from './orchestrator/init.mjs'
import { heartbeatNow } from './orchestrator/tick.mjs'
import { status, shutdown } from './orchestrator/lifecycle.mjs'
import { jobRunnableProblem } from './orchestrator/queue-guard.mjs'
import { runTeamMeetingJob } from './orchestrator/turn/meeting.mjs'
import { configureJobQueue, enqueue } from './job-queue.mjs'
import { configureManager } from './orchestrator/manager.mjs'
import { configureRoleMode } from './orchestrator/role-mode.mjs'
import { configureApi, messageJob } from './orchestrator/api.mjs'

// Die Einreihung liegt in job-queue.mjs; der Worker-Pool bleibt im Pump. Diese
// Hooks sind die einzige Verbindung zurueck, deshalb kein Zyklus.
configureJobQueue({ pump, runId: () => state.runId, dynamicRoles: () => state.dynamicRoles })

// Der Manager-Pfad liegt in orchestrator/manager.mjs. Er bekommt Zustand und
// Ausgaenge als Hooks; ein Rueckimport waere ein Zyklus.
configureManager({ pump, messageJob, enqueue, heartbeatAt: () => state.heartbeatAt, dynamicRoles: () => state.dynamicRoles })
configureRoleMode(state)
configureApi(state)

export { extractContract, normalizeCheckedRoles } from './domain/contract.mjs'
export { commentOnThread, fetchThread, readThread, closeThread, threads } from './board-repo.mjs'
export { enqueueBatch, enqueue } from './job-queue.mjs'
export { inboxRows, inboxNote, wakesManager } from './orchestrator/manager.mjs'
export { fitPromptText } from './orchestrator/prompt.mjs'
export {
  releaseJob, messageJob, cancelJob, setJobPriority, setJobTask, boardPost, rolesList, registerRole, agentsList, retireAgent,
  spawnAgent, removeRole, setRoleMode, runsList, job, boardState, scheduleSkillOutjob,
} from './orchestrator/api.mjs'
export { init, heartbeatNow, runTeamMeetingJob, jobRunnableProblem, status, shutdown }
