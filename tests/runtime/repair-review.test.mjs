// Pflichtfaelle fuer den Reparaturpfad bei blockierten Pruefstufen: Ein
// crosscheck mit verdict block startet eine Reparatur (orchestrator), danach
// prueft dieselbe Stufe erneut; ohne Befund passiert nichts, die Runden sind
// begrenzt und die Mission bleibt waehrend der Reparatur aktiv.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, includes } from '../helpers/harness.mjs'
import { createStore } from '../../factory/runtime/store.mjs'
import { createWorkspace } from '../../factory/runtime/workspace.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { createRuntime } from '../../factory/runtime/service.mjs'
import {
  REVIEW_LIMIT, REVIEW_REPAIR_MARKER, REVIEW_RECHECK_MARKER, repairDecision, reviewRecheckGoalText,
} from '../../factory/runtime/repair-plan.mjs'
import { TEST_PROVIDER, contract, scriptedLlm, testKeys } from './fake.mjs'

export const required = [
  'runtime.repair.review_block_queues_repair',
  'runtime.repair.review_repair_rechecks_and_continues',
  'runtime.repair.recheck_goal_keeps_findings',
  'runtime.repair.review_budget_stops',
  'runtime.repair.review_without_findings_does_not_repair',
]

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const rolesDir = path.join(ROOT, 'factory/roles')
const libraryDir = path.join(ROOT, 'factory/skill')

const reply = (value) => ({ content: JSON.stringify(value) })
const plan = () => reply(contract({
  role: 'orchestrator', summary: 'Plan steht.', scope: 'Mission', acceptance: 'Alle Stufen gruen.',
  tests: [], changeReasons: {},
}))
const blockedReview = () => reply(contract({
  role: 'crosscheck', verdict: 'block', summary: 'Der Plan hat eine Luecke.',
  findings: [{ problem: 'Plan blockiert.', required_correction: 'Abnahme konkretisieren.' }],
  tests: [], changeReasons: {},
}))
const passedReview = () => reply(contract({
  role: 'crosscheck', verdict: 'pass', summary: 'Der Plan traegt.', findings: [], tests: [], changeReasons: {},
}))
const planRepair = () => reply(contract({
  role: 'orchestrator', summary: 'Plan nachgeschaerft.', scope: 'Mission',
  acceptance: 'Alle Stufen gruen und belegt.', tests: [], changeReasons: {},
  reproduction: {
    errorType: 'review_blocked', before: { ok: false, status: 'blocked', exitCode: 96 },
    after: { ok: true, exitCode: 0 }, passed: true, regressionTest: 'tests/regression.test.mjs',
  },
}))

function makeEnv({ replies = [] } = {}) {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-review-repair-'))
  const dir = path.join(baseDir, 'workspace')
  const targetDir = path.join(baseDir, 'target')
  fs.mkdirSync(path.join(dir, 'tests'), { recursive: true })
  fs.mkdirSync(targetDir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'ziel', version: '1.0.0' }))
  fs.writeFileSync(path.join(dir, 'tests/regression.test.mjs'), 'console.log("review-repair regression gruen")\n')
  const store = createStore({ file: ':memory:' })
  const eventLog = createEventLog()
  const workspace = createWorkspace({ root: dir })
  const skillEngine = createSkillEngine({ libraryDir, rolesDir })
  const llm = scriptedLlm(replies)
  let clock = 10000
  const runtime = createRuntime({
    store, eventLog, workspace, applyDir: targetDir,
    config: { maxSteps: 8, budgets: { requestTimeoutMs: 1000 } },
    skillEngine, llm, providers: [TEST_PROVIDER], env: {}, getValues: testKeys(),
    provider: 'testprov', rolesDir, root: baseDir, now: () => (clock += 1),
  })
  return {
    dir, store, eventLog, llm, runtime,
    cleanup: () => { store.close(); fs.rmSync(baseDir, { recursive: true, force: true }) },
  }
}

test('runtime.repair.review_block_queues_repair', async () => {
  const h = makeEnv({ replies: [plan(), blockedReview()] })
  try {
    const started = h.runtime.submitMission({ goal: 'Mission mit blockiertem Plan.', workspace: 'default' })
    const outcomes = await h.runtime.tick({ max: 2, workspace: 'default' })
    eq(outcomes.length, 2)
    const jobs = h.store.listJobs()
    eq(jobs.map((job) => job.role), ['orchestrator', 'crosscheck', 'orchestrator'])
    const repair = jobs[2]
    includes(repair.goal, REVIEW_REPAIR_MARKER)
    includes(repair.goal, 'Plan blockiert.')
    includes(repair.goal, 'Abnahme konkretisieren.')
    eq(repair.stage, null, 'Reparaturjob gehoert nicht auf die Missionsstufe')
    const mission = h.store.getMission(started.mission.id)
    eq(mission.state, 'active', 'Mission bleibt waehrend der Reparatur aktiv')
    eq(mission.stageIndex, 1)
  } finally { h.cleanup() }
})

test('runtime.repair.review_repair_rechecks_and_continues', async () => {
  const h = makeEnv({ replies: [plan(), blockedReview(), planRepair(), passedReview()] })
  try {
    const started = h.runtime.submitMission({ goal: 'Mission mit Reparatur.', workspace: 'default' })
    const outcomes = await h.runtime.tick({ max: 4, workspace: 'default' })
    eq(outcomes.length, 4)
    const jobs = h.store.listJobs()
    eq(jobs.slice(0, 4).map((job) => job.role), ['orchestrator', 'crosscheck', 'orchestrator', 'crosscheck'])
    eq(jobs[4].stage, 'implement', 'danach laeuft die naechste Missionsstufe')
    const recheck = jobs[3]
    includes(recheck.goal, REVIEW_RECHECK_MARKER)
    eq(recheck.stage, 'plan-review', 'Nachpruefung laeuft auf derselben Stufe')
    eq(recheck.missionId, started.mission.id)
    eq(recheck.result.contract.verdict, 'pass')
    const mission = h.store.getMission(started.mission.id)
    eq(mission.stageIndex, 2, 'Mission ist nach bestandener Nachpruefung weitergerueckt')
    eq(mission.state, 'active')
  } finally { h.cleanup() }
})

test('runtime.repair.recheck_goal_keeps_findings', () => {
  const finding = 'Befund am Ende: Der Delegationstext nennt einen leeren Workspace, obwohl acht Dateien vorhanden sind.'
  const longGoal = `Urspruenglicher Auftrag ${'x'.repeat(1500)} ${finding}`
  const text = reviewRecheckGoalText({ reviewJob: { id: 'r1', goal: longGoal }, repairJob: { id: 'p1' } })
  includes(text, REVIEW_RECHECK_MARKER)
  includes(text, finding, 'Befunde am Ende des Pruefauftrags bleiben vollstaendig erhalten')
  ok(text.length > 1200, 'der Nachpruefauftrag wird nicht bei 1200 Zeichen abgeschnitten')
})

test('runtime.repair.review_budget_stops', async () => {
  const h = makeEnv({ replies: [plan(), blockedReview(), planRepair(), blockedReview(), planRepair(), blockedReview()] })
  try {
    const started = h.runtime.submitMission({ goal: 'Mission mit begrenzter Reparatur.', workspace: 'default' })
    await h.runtime.tick({ max: 6, workspace: 'default' })
    const jobs = h.store.listJobs()
    eq(jobs.length, 6)
    eq(jobs.filter((job) => job.goal.includes(REVIEW_REPAIR_MARKER)).length, REVIEW_LIMIT)
    const last = jobs[5]
    eq(last.result.loopGuard.reason, 'repair_budget_exceeded')
    eq(last.result.loopGuard.rounds, REVIEW_LIMIT)
    const mission = h.store.getMission(started.mission.id)
    eq(mission.state, 'blocked', 'erst nach erschoepftem Budget blockiert die Mission')
    eq(mission.stageIndex, 1)
  } finally { h.cleanup() }
})

test('runtime.repair.review_without_findings_does_not_repair', async () => {
  const decision = repairDecision({
    job: { id: 'r1', role: 'crosscheck', stage: 'plan-review', state: 'complete', goal: 'Pruefe den Plan.', result: { contract: { verdict: 'pass', findings: [] } } },
    result: { contract: { verdict: 'pass', findings: [] } },
    jobs: [],
  })
  eq(decision, null)
})
