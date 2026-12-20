// Pflichtfaelle fuer die Schleifen-Erkennung: identische Fehlersignaturen in
// zwei Generationen stoppen die Fortsetzung, unterschiedliche Fehler laufen
// weiter, und eine gescheiterte Mission laesst keine Waisen-Fortsetzung zu.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk } from '../helpers/harness.mjs'
import { createStore } from '../../factory/runtime/store.mjs'
import { createWorkspace } from '../../factory/runtime/workspace.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { createRuntime } from '../../factory/runtime/service.mjs'
import { chainJobs, detectRepeatedFailure, failureSignature } from '../../factory/runtime/loop-guard.mjs'
import { TEST_PROVIDER, contract, scriptedLlm, testKeys } from './fake.mjs'

export const required = [
  'runtime.loops.errors_repeat_stops',
  'runtime.loops.open_tasks_repeat_stops',
  'runtime.loops.different_errors_continue',
  'runtime.loops.different_open_tasks_continue',
  'runtime.loops.chain_cycle_and_cap',
  'runtime.loops.single_and_empty_no_stop',
  'runtime.loops.mission_failed_no_orphan',
  'runtime.loops.blocked_mission_terminates',
]

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const rolesDir = path.join(ROOT, 'factory/roles')
const libraryDir = path.join(ROOT, 'factory/skill')

function makeService({ replies = [] } = {}) {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-loops-'))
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
  const llm = scriptedLlm(replies)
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

const badSummary = () => ({ content: JSON.stringify(contract({ summary: '' })) })
const badStatus = () => ({ content: JSON.stringify(contract({ status: 'quatsch' })) })
const partialWith = (openTasks) => ({
  content: JSON.stringify(contract({
    status: 'partial',
    missingInput: 'Mehr Eingang noetig.',
    tests: [],
    changeReasons: {},
    board: {
      state: 'working',
      summary: 'Noch offen.',
      openTasks,
      knownIssues: [],
      checked: [],
      handoff: '',
    },
  })),
})

test('runtime.loops.errors_repeat_stops', async () => {
  // Exit 95 ist seit der Vertragswahrheit terminal: ein ungueltiger Vertrag
  // erzeugt keine zweite Generation. Die errors_repeat-Erkennung selbst
  // bleibt ueber die reinen Funktionen (single_and_empty_no_stop) belegt.
  const h = makeService({ replies: [badSummary(), badSummary(), badSummary()] })
  h.runtime.submitJob({ role: 'editor', goal: 'Schreibe app.txt neu.' })
  const outcomes = await h.runtime.tick()
  eq(outcomes.length, 1)
  eq(outcomes[0].exit, 95)
  const jobs = h.store.listJobs()
  eq(jobs.length, 1)
  eq(jobs[0].generation, 1)
  eq(jobs[0].state, 'failed')
  eq(jobs[0].result.code, 'contract_invalid')
  eq(h.llm.calls.length, 1)
  eq(jobs[0].result.loopGuard, undefined)
  ok(jobs[0].result.errors.some((entry) => entry.code === 'summary_missing'))
  eq(h.eventLog.list().filter((event) => event.type === 'job.assigned').length, 1)
  eq(await h.runtime.tick(), [])
  eq(h.store.listJobs().length, 1)
  h.cleanup()
})

test('runtime.loops.open_tasks_repeat_stops', async () => {
  const h = makeService({
    replies: [partialWith(['A', 'B']), partialWith(['B', 'A']), partialWith(['A', 'B'])],
  })
  h.runtime.submitJob({ role: 'editor', goal: 'Schreibe app.txt neu.' })
  const outcomes = await h.runtime.tick()
  eq(outcomes.length, 2)
  eq(outcomes.map((outcome) => outcome.exit), [96, 96])
  const jobs = h.store.listJobs()
  eq(jobs.length, 2)
  eq(jobs.map((job) => job.state), ['partial', 'partial'])
  eq(h.llm.calls.length, 2)
  eq(jobs[1].result.loopGuard.stopped, true)
  eq(jobs[1].result.loopGuard.reason, 'open_tasks_repeat')
  eq(await h.runtime.tick(), [])
  h.cleanup()
})

test('runtime.loops.different_errors_continue', async () => {
  const h = makeService({ replies: [partialWith(['A']), partialWith(['B'])] })
  h.runtime.submitJob({ role: 'editor', goal: 'Schreibe app.txt neu.' })
  const first = await h.runtime.runNext()
  eq(first.state, 'partial')
  eq(first.exit, 96)
  eq(h.store.listJobs().length, 2)
  const second = await h.runtime.runNext()
  eq(second.state, 'partial')
  const jobs = h.store.listJobs()
  eq(jobs.length, 3)
  eq(jobs[2].generation, 3)
  eq(jobs[2].state, 'queued')
  eq(jobs[2].replacesJobId, jobs[1].id)
  eq(h.llm.calls.length, 2)
  h.cleanup()
})

test('runtime.loops.different_open_tasks_continue', async () => {
  const h = makeService({ replies: [partialWith(['A']), partialWith(['B'])] })
  h.runtime.submitJob({ role: 'editor', goal: 'Schreibe app.txt neu.' })
  await h.runtime.runNext()
  eq(h.store.listJobs().length, 2)
  await h.runtime.runNext()
  const jobs = h.store.listJobs()
  eq(jobs.length, 3)
  eq(jobs[2].generation, 3)
  eq(jobs[2].state, 'queued')
  eq(h.llm.calls.length, 2)
  h.cleanup()
})

test('runtime.loops.chain_cycle_and_cap', () => {
  const chain = [
    { id: 'j1', generation: 1, replacesJobId: null },
    { id: 'j2', generation: 2, replacesJobId: 'j1' },
    { id: 'j3', generation: 3, replacesJobId: 'j2' },
  ]
  eq(chainJobs(chain, 'j3').map((job) => job.id), ['j3', 'j2', 'j1'])
  eq(chainJobs(chain, 'j3', 2).map((job) => job.id), ['j3', 'j2'])
  eq(chainJobs(chain, 'fehlt'), [])
  const cycle = [
    { id: 'x', generation: 2, replacesJobId: 'y' },
    { id: 'y', generation: 1, replacesJobId: 'x' },
  ]
  eq(chainJobs(cycle, 'x').map((job) => job.id), ['x', 'y'])
  const many = Array.from({ length: 15 }, (_, index) => ({
    id: `k${index + 1}`,
    generation: index + 1,
    replacesJobId: index === 0 ? null : `k${index}`,
  }))
  eq(chainJobs(many, 'k15').length, 12)
  eq(chainJobs(many, 'k15')[11].id, 'k4')
})

test('runtime.loops.single_and_empty_no_stop', () => {
  eq(failureSignature({ id: 'a', result: null }), null)
  eq(failureSignature({ id: 'a', result: {} }), null)
  eq(failureSignature({ id: 'a', result: { errors: [], contract: { board: { openTasks: [] } } } }), null)
  const first = { id: 'a', generation: 1, result: { errors: [{ code: 'x', field: 'f', message: 'm' }] } }
  notOk(detectRepeatedFailure([first]).repeated)
  const sameGeneration = [first, { ...first, id: 'b' }]
  notOk(detectRepeatedFailure(sameGeneration).repeated)
  const second = { id: 'c', generation: 2, result: { errors: [{ code: 'x', field: 'f', message: 'm' }] } }
  const repeated = detectRepeatedFailure([first, second])
  ok(repeated.repeated)
  eq(repeated.reason, 'errors_repeat')
  eq(repeated.evidence, ['a', 'c'])
  const errorsA = { result: { errors: [{ code: 'z', field: 'b', message: 'zwei' }, { code: 'a', field: 'a', message: 'eins' }] } }
  const errorsB = { result: { errors: [{ code: 'a', field: 'a', message: 'eins' }, { code: 'z', field: 'b', message: 'zwei' }] } }
  eq(failureSignature(errorsA), failureSignature(errorsB))
  const unparseable = (id, generation) => ({
    id, generation, result: { code: 'contract_invalid', error: 'Antwort enthaelt keinen gueltigen Ergebnisvertrag' },
  })
  ok(failureSignature(unparseable('u1', 1)))
  eq(detectRepeatedFailure([unparseable('u1', 1), unparseable('u2', 2)]).reason, 'errors_repeat')
})

test('runtime.loops.mission_failed_no_orphan', async () => {
  const badSummary = () => ({ content: JSON.stringify(contract({ role: 'orchestrator', summary: '' })) })
  const badStatus = () => ({ content: JSON.stringify(contract({ role: 'orchestrator', status: 'quatsch' })) })
  const h = makeService({ replies: [{ content: '' }, badSummary(), badStatus(), badSummary()] })
  h.runtime.setEffortMode({ mode: 'thorough' })
  const started = h.runtime.submitMission({ goal: 'Mission mit kaputtem Vertrag.' })
  const outcomes = await h.runtime.tick()
  eq(outcomes.length, 1, 'leere Antwort ohne Vertrag ist Exit 95 und terminal')
  eq(h.store.getMission(started.mission.id).state, 'failed')
  const jobs = h.store.listJobs()
  eq(jobs.length, 1)
  eq(jobs[0].generation, 1)
  eq(jobs[0].state, 'failed')
  eq(jobs[0].result.code, 'contract_invalid')
  eq(jobs[0].result.anomaly.type, 'contract_violation')
  eq(jobs[0].result.loopGuard, undefined, 'Endfehlschlag haengt nicht am Loop-Guard')
  eq(await h.runtime.tick(), [])
  eq(h.llm.calls.length, 1)
  h.cleanup()
})

test('runtime.loops.blocked_mission_terminates', async () => {
  // Entscheidung zu P1-14: blockierte Missionen (Exit 96, status partial)
  // bleiben fortsetzbar, die Kette endet aber hart am Generations-Cap des
  // Aufwandsprofils; bei wechselnden Blockern greift der Loop-Guard nicht,
  // der Cap muss also allein terminieren.
  const partial = (note) => ({ content: JSON.stringify(contract({
    role: 'orchestrator', scope: 'Mission', acceptance: 'Alle Stufen.',
    status: 'partial', missingInput: note, tests: [],
    changeReasons: {}, board: { state: 'working', summary: 'Blocker neu.', openTasks: [note], knownIssues: [], checked: [], handoff: '' },
  })) })
  const quick = makeService({ replies: [partial('Eingang A'), partial('Eingang B'), partial('Eingang C')] })
  quick.runtime.setEffortMode({ mode: 'quick' })
  const startedQuick = quick.runtime.submitMission({ goal: 'Blockierte Mission, Cap 1.' })
  const outcomesQuick = await quick.runtime.tick()
  eq(outcomesQuick.length, 1)
  eq(outcomesQuick[0].exit, 96)
  eq(quick.store.getMission(startedQuick.mission.id).state, 'blocked')
  eq(quick.store.listJobs().map((job) => job.generation), [1])
  eq(await quick.runtime.tick(), [], 'Cap 1: keine zweite Generation')
  eq(quick.llm.calls.length, 1)
  quick.cleanup()

  const balanced = makeService({ replies: [partial('Eingang A'), partial('Eingang B'), partial('Eingang C'), partial('Eingang D')] })
  balanced.runtime.setEffortMode({ mode: 'balanced' })
  const startedBalanced = balanced.runtime.submitMission({ goal: 'Blockierte Mission, Cap 3.' })
  const outcomesBalanced = await balanced.runtime.tick()
  eq(outcomesBalanced.length, 3, 'Cap 3: genau drei Generationen')
  eq(balanced.store.listJobs().map((job) => job.generation), [1, 2, 3])
  eq(balanced.store.getMission(startedBalanced.mission.id).state, 'blocked')
  eq(await balanced.runtime.tick(), [], 'danach bleibt die Warteschlange still')
  eq(balanced.llm.calls.length, 3)
  balanced.cleanup()
})
