// Missions-Recovery: Eine leere oder unparsebare Provider-Antwort beendet eine
// laufende Mission nicht sofort. Die Stufe wird begrenzt mit demselben Auftrag
// und Kontext wiederholt; jeder Versuch ist im Event sichtbar, ein Erfolg
// fuehrt die Mission weiter, ein endgueltiger Fehlschlag hinterlaesst keine Waise.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok } from '../helpers/harness.mjs'
import { createStore } from '../../factory/runtime/store.mjs'
import { createWorkspace } from '../../factory/runtime/workspace.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { createRuntime } from '../../factory/runtime/service.mjs'
import { RuntimeError } from '../../factory/runtime/errors.mjs'
import { createLlmClient } from '../../factory/runtime/llm-client.mjs'
import { MISSION_RETRY_LIMIT, missionRetryDecision } from '../../factory/runtime/mission-retry.mjs'
import { TEST_PROVIDER, contract, scriptedLlm, testKeys, toolCall } from './fake.mjs'

export const required = [
  'runtime.mission_retry.unparseable_retries_with_stage_context',
  'runtime.mission_retry.empty_provider_response_retries',
  'runtime.mission_retry.invalid_provider_json_retries',
  'runtime.mission_retry.retry_attempts_bounded_and_noted',
  'runtime.mission_retry.quick_effort_still_retries',
  'runtime.mission_retry.exhausted_no_orphan',
  'runtime.mission_retry.recheck_chain_keeps_retry_budget',
  'runtime.mission_retry.success_continues_to_done',
]

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const rolesDir = path.join(ROOT, 'factory/roles')
const libraryDir = path.join(ROOT, 'factory/skill')

function makeService({ replies = [], llm: customLlm = null } = {}) {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-mission-retry-'))
  const dir = path.join(baseDir, 'workspace')
  const targetDir = path.join(baseDir, 'target')
  for (const target of [dir, targetDir]) {
    fs.mkdirSync(target, { recursive: true })
    fs.writeFileSync(path.join(target, 'app.txt'), 'alt\n')
  }
  const store = createStore({ file: ':memory:' })
  const eventLog = createEventLog()
  const workspace = createWorkspace({ root: dir })
  const skillEngine = createSkillEngine({ libraryDir, rolesDir })
  const llm = customLlm || scriptedLlm(replies)
  let clock = 10000
  const runtime = createRuntime({
    store,
    eventLog,
    workspace,
    applyDir: targetDir,
    config: { maxSteps: 5, budgets: { requestTimeoutMs: 1000 } },
    skillEngine,
    llm,
    providers: [TEST_PROVIDER],
    env: {},
    getValues: testKeys(),
    provider: 'testprov',
    rolesDir,
    root: baseDir,
    now: () => (clock += 1),
  })
  return {
    store, eventLog, llm, runtime,
    cleanup: () => { store.close(); fs.rmSync(baseDir, { recursive: true, force: true }) },
  }
}

const proseReply = () => ({ content: 'Ich kann das gerade nicht beantworten.' })
const providerEmpty = () => new RuntimeError('provider_unavailable', 'Antwort ist leer', { exit: 90, responseKind: 'empty' })
const providerInvalidJson = () => new RuntimeError('provider_unavailable', 'Antwort ist kein gueltiges JSON', { exit: 90, responseKind: 'invalid_json' })
const providerNoMessage = () => new RuntimeError('provider_unavailable', 'Antwort enthaelt keine Nachricht', { exit: 90, responseKind: 'empty' })
const planOk = () => ({
  content: JSON.stringify(contract({
    role: 'orchestrator', scope: 'Mission', acceptance: 'Alle Stufen gruen.', tests: [], changeReasons: {},
  })),
})
const messageBody = (content) => JSON.stringify({ choices: [{ message: { content } }] })
function clientWithBodies(bodies) {
  const queue = bodies.slice()
  const calls = []
  const llm = createLlmClient({
    fetchImpl: async (url, options) => {
      calls.push({ url, body: options?.body })
      if (queue.length === 0) throw new Error('keine Antwort mehr geskriptet')
      return { ok: true, status: 200, text: async () => queue.shift() }
    },
  })
  return { llm, calls }
}

test('runtime.mission_retry.unparseable_retries_with_stage_context', async () => {
  const h = makeService({ replies: [proseReply(), planOk()] })
  const started = h.runtime.submitMission({ goal: 'Mission mit leerer Antwort.' })
  const first = await h.runtime.runNext()
  eq(first.state, 'failed')
  eq(first.exit, 95)
  const afterFirst = h.store.listJobs()
  eq(afterFirst.length, 1, 'Exit 95 ist terminal: kein Wiederholungsjob')
  eq(afterFirst[0].state, 'failed')
  eq(afterFirst[0].stage, 'plan')
  eq(afterFirst[0].result.code, 'contract_invalid')
  ok(afterFirst[0].result.anomaly && afterFirst[0].result.anomaly.type === 'contract_violation')
  const missionAfterFirst = h.store.getMission(started.mission.id)
  eq(missionAfterFirst.state, 'failed')
  eq(missionAfterFirst.stageIndex, 0)
  const assigned = h.eventLog.list().filter((event) => event.type === 'job.assigned')
  eq(assigned.length, 1, 'kein job.assigned fuer einen Folgejob')
  eq(assigned[0].payload, { state: 'queued' })
  eq(await h.runtime.tick(), [])
  eq(h.store.listJobs().length, 1)
  eq(h.llm.calls.length, 1)
  h.cleanup()
})

test('runtime.mission_retry.empty_provider_response_retries', async () => {
  const { llm, calls } = clientWithBodies([messageBody(''), messageBody(planOk().content)])
  const h = makeService({ llm })
  const started = h.runtime.submitMission({ goal: 'Mission mit leerer Provider-Antwort.' })
  const first = await h.runtime.runNext()
  eq(first.state, 'failed')
  eq(first.exit, 90)
  const afterFirst = h.store.listJobs()
  eq(afterFirst.length, 2)
  eq(afterFirst[0].result.code, 'provider_unavailable')
  eq(afterFirst[0].result.error, 'Antwort ist leer')
  eq(afterFirst[0].result.responseKind, 'empty')
  eq(afterFirst[1].state, 'queued')
  eq(afterFirst[1].generation, 2)
  eq(afterFirst[1].goal, afterFirst[0].goal)
  const missionAfterFirst = h.store.getMission(started.mission.id)
  eq(missionAfterFirst.state, 'active')
  eq(missionAfterFirst.stageIndex, 0)
  const assigned = h.eventLog.list().filter((event) => event.type === 'job.assigned')
  eq(assigned[1].payload, {
    state: 'queued', retry: true, attempt: 2, maxAttempts: 3,
    replacesJobId: afterFirst[0].id, reason: 'empty_response',
  })
  const second = await h.runtime.runNext()
  eq(second.state, 'complete')
  eq(h.store.listJobs().length, 3)
  eq(h.store.listJobs()[2].stage, 'plan-review')
  const mission = h.store.getMission(started.mission.id)
  eq(mission.state, 'active')
  eq(mission.stageIndex, 1)
  eq(calls.length, 2)
  h.cleanup()
})

test('runtime.mission_retry.invalid_provider_json_retries', async () => {
  const { llm, calls } = clientWithBodies(['kein json', messageBody(planOk().content)])
  const h = makeService({ llm })
  const started = h.runtime.submitMission({ goal: 'Mission mit unparsebarer Provider-Antwort.' })
  const first = await h.runtime.runNext()
  eq(first.exit, 90)
  const jobs = h.store.listJobs()
  eq(jobs.length, 2)
  eq(jobs[0].result.responseKind, 'invalid_json')
  eq(jobs[1].state, 'queued')
  eq(jobs[1].goal, jobs[0].goal)
  const assigned = h.eventLog.list().filter((event) => event.type === 'job.assigned')
  eq(assigned[1].payload.reason, 'invalid_response')
  const second = await h.runtime.runNext()
  eq(second.state, 'complete')
  eq(h.store.getMission(started.mission.id).state, 'active')
  eq(calls.length, 2)
  h.cleanup()
})

test('runtime.mission_retry.retry_attempts_bounded_and_noted', async () => {
  const h = makeService({ replies: [providerEmpty(), providerInvalidJson(), providerNoMessage(), providerEmpty()] })
  const started = h.runtime.submitMission({ goal: 'Mission ohne Vertrag.' })
  const outcomes = await h.runtime.tick()
  eq(outcomes.length, 3)
  eq(outcomes.map((outcome) => outcome.exit), [90, 90, 90])
  const jobs = h.store.listJobs()
  eq(jobs.length, 3)
  eq(jobs.map((job) => job.generation), [1, 2, 3])
  eq(jobs.map((job) => job.state), ['failed', 'failed', 'failed'])
  eq(jobs[1].replacesJobId, jobs[0].id)
  eq(jobs[2].replacesJobId, jobs[1].id)
  ok(jobs.every((job) => job.goal === jobs[0].goal))
  const mission = h.store.getMission(started.mission.id)
  eq(mission.state, 'failed')
  eq(mission.stageIndex, 0)
  const assigned = h.eventLog.list().filter((event) => event.type === 'job.assigned')
  eq(assigned.length, 3)
  eq(assigned[0].payload, { state: 'queued' })
  eq(assigned[1].payload, {
    state: 'queued', retry: true, attempt: 2, maxAttempts: 3,
    replacesJobId: jobs[0].id, reason: 'empty_response',
  })
  eq(assigned[2].payload, {
    state: 'queued', retry: true, attempt: 3, maxAttempts: 3,
    replacesJobId: jobs[1].id, reason: 'invalid_response',
  })
  eq(await h.runtime.tick(), [])
  eq(h.store.listJobs().length, 3)
  eq(h.llm.calls.length, 3)
  h.cleanup()
})

test('runtime.mission_retry.quick_effort_still_retries', async () => {
  const h = makeService({ replies: [providerEmpty(), planOk()] })
  h.runtime.setEffortMode({ mode: 'quick' })
  const started = h.runtime.submitMission({ goal: 'Mission im schnellen Modus.' })
  const first = await h.runtime.runNext()
  eq(first.exit, 90)
  const afterFirst = h.store.listJobs()
  eq(afterFirst.length, 2)
  eq(afterFirst[0].result.effort.maxGenerations, 1)
  eq(afterFirst[1].generation, 2)
  eq(h.store.getMission(started.mission.id).state, 'active')
  const second = await h.runtime.runNext()
  eq(second.state, 'complete')
  eq(h.store.getMission(started.mission.id).state, 'active')
  eq(h.llm.calls.length, 2)
  h.cleanup()
})

test('runtime.mission_retry.exhausted_no_orphan', async () => {
  const h = makeService({ replies: [providerEmpty(), providerInvalidJson(), providerEmpty(), providerEmpty()] })
  h.runtime.setEffortMode({ mode: 'thorough' })
  const started = h.runtime.submitMission({ goal: 'Mission mit erschoepften Wiederholungen.' })
  const outcomes = await h.runtime.tick()
  eq(outcomes.length, 3)
  const jobs = h.store.listJobs()
  eq(jobs.length, 3)
  eq(jobs.map((job) => job.state), ['failed', 'failed', 'failed'])
  eq(jobs.map((job) => job.generation), [1, 2, 3])
  const mission = h.store.getMission(started.mission.id)
  eq(mission.state, 'failed')
  eq(mission.stageIndex, 0)
  eq(await h.runtime.tick(), [])
  eq(h.store.listJobs().length, 3)
  eq(h.llm.calls.length, 3)
  h.cleanup()
})

test('runtime.mission_retry.recheck_chain_keeps_retry_budget', () => {
  // Reparatur (gen 2) und Nachpruefung (gen 3) duerfen das Vertrags-Retry-Budget
  // der Nachpruefung nicht aufbrauchen; gezaehlt werden Versuche desselben Auftrags.
  const mission = { state: 'active', stageIndex: 3 }
  const outcome = { state: 'failed', exit: 90 }
  const result = { code: 'provider_unavailable', responseKind: 'empty' }
  const jobs = [
    { id: 'j1', role: 'evil-twin', stage: 'adversarial-review', missionId: 'm1', goal: 'Erstpruefung.', generation: 1 },
    { id: 'j2', role: 'editor', goal: 'Reparatur.', replacesJobId: 'j1', generation: 2 },
    { id: 'j3', role: 'evil-twin', stage: 'adversarial-review', missionId: 'm1', goal: 'Nachpruefung.', replacesJobId: 'j2', generation: 3 },
  ]
  eq(missionRetryDecision({ job: jobs[2], outcome, mission, result, jobs }), {
    retry: true, reason: 'empty_response', attempt: 2, maxAttempts: MISSION_RETRY_LIMIT,
  })
  const j4 = { ...jobs[2], id: 'j4', replacesJobId: 'j3', generation: 4 }
  jobs.push(j4)
  eq(missionRetryDecision({ job: j4, outcome, mission, result, jobs }).attempt, 3)
  const j5 = { ...jobs[2], id: 'j5', replacesJobId: 'j4', generation: 5 }
  jobs.push(j5)
  eq(missionRetryDecision({ job: j5, outcome, mission, result, jobs }), null)
})

test('runtime.mission_retry.success_continues_to_done', async () => {
  const h = makeService({ replies: [
    providerEmpty(),
    planOk(),
    { content: JSON.stringify(contract({ role: 'crosscheck', verdict: 'pass', findings: [], tests: [], changeReasons: {} })) },
    toolCall('write_file', { path: 'app.txt', content: 'neu\n' }),
    { content: JSON.stringify(contract({ role: 'editor' })) },
    { content: JSON.stringify(contract({ role: 'evil-twin', verdict: 'pass', findings: [], tests: [], changeReasons: {} })) },
    { content: JSON.stringify(contract({ role: 'test-agent', tests: [], changeReasons: {} })) },
    { content: JSON.stringify(contract({ role: 'gate', tests: [], changeReasons: {} })) },
    { content: JSON.stringify(contract({ role: 'publish', tests: [], changeReasons: {} })) },
  ] })
  const started = h.runtime.submitMission({ goal: 'Mission mit erfolgreichem Retry.' })
  const outcomes = await h.runtime.tick()
  eq(outcomes.length, 8)
  const jobs = h.store.listJobs()
  eq(jobs.length, 8)
  eq(jobs.map((job) => job.stage), [
    'plan', 'plan', 'plan-review', 'implement', 'adversarial-review', 'harden', 'final-gate', 'push',
  ])
  eq(jobs[0].state, 'failed')
  eq(jobs[1].state, 'complete')
  eq(jobs[1].generation, 2)
  eq(jobs[1].goal, jobs[0].goal)
  ok(jobs[1].goal.includes('Stufe plan'))
  ok(jobs.slice(2).every((job) => job.state === 'complete'))
  const mission = h.store.getMission(started.mission.id)
  eq(mission.state, 'done')
  eq(mission.stageIndex, 6)
  const assigned = h.eventLog.list().filter((event) => event.type === 'job.assigned')
  eq(assigned.length, 8)
  eq(assigned[1].payload.retry, true)
  eq(assigned[1].payload.attempt, 2)
  eq(assigned[1].payload.reason, 'empty_response')
  h.cleanup()
})
