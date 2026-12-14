// Ein Turn: Start, Route, Prompt, Modellschleife, Abschluss. Diese Datei ist
// nur die Reihenfolge; die Schritte liegen in den Nachbarmodulen. Die
// Reihenfolge der Schritte und der Abbruchpfade ist aus `runJob` uebernommen.
import { nowIso } from '../../store.mjs'
import { waitRowFor } from '../prompt.mjs'
import { state } from '../state.mjs'
import { prepareTurn, failTurnStart } from './setup.mjs'
import { selectTurnRoute, hardLimitFor } from './route.mjs'
import { assembleTurnPrompt } from './budget.mjs'
import { exchangeTurn } from './exchange.mjs'
import { finishTurn } from './finish.mjs'
import { runSkillOutjobTurn } from './outjob.mjs'
import { runTeamMeetingJob } from './meeting.mjs'

export async function runJob(job) {
  const startedMs = Date.now()
  // Die Art kommt aus dem Queue-Mapper (`jobKind`) oder, bei einem direkten
  // Aufruf mit DB-Zeile, aus `job_kind`. Beide Formen werden getrimmt und
  // gleich behandelt; sonst rutscht ein team_meeting in den Agenten-Setup-Pfad
  // und endet dort als Exit 97 ohne Battle.
  const jobKind = String(job.jobKind ?? job.job_kind ?? 'work').trim()
  // Ein Team-Meeting ist kein Denker-Prompt. Es fuehrt genau das Battle aus
  // und endet; der Plan-Job startet erst nach der Nutzer-Freigabe.
  if (jobKind === 'team_meeting') return runTeamMeetingJob(job)
  const turn = beginTurn(job, jobKind, startedMs)
  try {
    await prepareTurn(turn)
  } catch (error) {
    return failTurnStart(turn, error)
  }
  await selectTurnRoute(turn)
  turn.hardLimit = hardLimitFor(turn)
  if (turn.skillOutjob) return runSkillOutjobTurn(turn)
  await assembleTurnPrompt(turn)
  await exchangeTurn(turn)
  return finishTurn(turn)
}

function beginTurn(job, jobKind, startedMs) {
  const skillOutjob = jobKind === 'skill_outjob'
  const legacy = jobKind === 'legacy_system'
  const previousWait = skillOutjob ? null : waitRowFor(job.id)
  const resumed = Boolean(previousWait)
  job.startedAt = nowIso()
  const mode = state.roleModes[job.role] || 'normal'
  // Der Turn traegt alles, was die Schritte teilen. Ein Objekt statt freier
  // Variablen, weil die Schritte in eigenen Dateien liegen.
  return {
    job,
    jobKind,
    startedMs,
    skillOutjob,
    legacy,
    previousWait,
    resumed,
    mode,
    agent: null,
    workspace: null,
    contractContext: undefined,
    roleDef: null,
    selection: null,
    providerId: null,
    model: null,
    activeRoutes: [],
    allowGlobalBase: false,
    hardLimit: 0,
    systemContent: '',
    systemBytes: 0,
    promptLimit: 0,
    promptParts: null,
    session: null,
    skillInjection: { activations: [], injectedText: '' },
    prompt: { text: '', bytes: 0, trimmed: false },
    messages: [],
  }
}
