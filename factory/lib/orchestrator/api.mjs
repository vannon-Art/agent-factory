// Job-API: Freigabe, Nachricht, Abbruch, Board und Rollenverwaltung. Die
// Koerper liegen in `orchestrator/api/*`; diese Datei haelt nur die Namen
// stabil, damit kein Aufrufer angefasst werden muss. Der Orchestrator-Zustand
// kommt als Referenz herein (`api/state.mjs`), nicht als Rueckimport.
export { configureApi } from './api/state.mjs'
export { releaseJob } from './api/release.mjs'
export { messageJob, cancelJob, setJobPriority, setJobTask } from './api/jobs.mjs'
export { rolesList, registerRole, removeRole, setRoleMode } from './api/roles.mjs'
export { agentsList, retireAgent, spawnAgent } from './api/agents.mjs'
export { boardPost, boardState, runsList, jobDetail, job, scheduleSkillOutjob } from './api/board.mjs'
