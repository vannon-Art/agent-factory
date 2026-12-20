// Pflichtfaelle fuer Laufdauer (Effort), Auto-Modus und Loop-Guard Zusammenspiel:
// laengere Profile geben mehr Raum, Auto waehlt nach struktureller Aufgabengroesse,
// einfache Ziele werden nicht beschenkt, Fortsetzungen erben das Profil, und der
// Loop-Guard stoppt weiterhin wiederholte Fehler, zu viele Schritte und das
// Ketten-Schrittbudget.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk, throws, includes } from '../helpers/harness.mjs'
import {
  EFFORT_MODES, EFFORT_LABELS, normalizeEffortMode, profileLimits,
  estimateGoalSize, resolveEffort, describeEffort,
} from '../../factory/runtime/effort.mjs'
import { detectRepeatedFailure } from '../../factory/runtime/loop-guard.mjs'
import { createStore } from '../../factory/runtime/store.mjs'
import { createWorkspace } from '../../factory/runtime/workspace.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { createRuntime } from '../../factory/runtime/service.mjs'
import { TEST_PROVIDER, contract, scriptedLlm, testKeys, toolCall } from './fake.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const rolesDir = path.join(ROOT, 'factory/roles')
const libraryDir = path.join(ROOT, 'factory/skill')

export const required = [
  'runtime.effort.profiles_monotonic',
  'runtime.effort.normalize_and_validate',
  'runtime.effort.estimate_structural',
  'runtime.effort.auto_not_generous',
  'runtime.effort.runtime_quick_fast_no_chain',
  'runtime.effort.runtime_quick_step_cap',
  'runtime.effort.runtime_thorough_more_room',
  'runtime.effort.auto_short_vs_complex',
  'runtime.effort.continuation_inherits_profile',
  'runtime.effort.loop_guard_stops_thorough',
  'runtime.effort.too_many_steps_detected',
  'runtime.effort.step_budget_stops_chain',
  'runtime.effort.setting_persists',
]

const BASE = Object.freeze({ maxSteps: 6, timeoutMs: 120000 })
const SIMPLE_GOAL = 'Schreibe app.txt neu.'
const MEDIUM_GOAL = 'Pruefe die drei Dateien alpha, beta und gamma und fasse die Abweichungen in einem kurzen Bericht mit Belegen zusammen. Nenne danach die offenen Punkte und schlage den naechsten Schritt vor. Halte die Antwort knapp und pruefbar.'
const COMPLEX_GOAL = [
  'Plane und setze die Aenderung an factory/runtime/service.mjs, factory/runtime/turn.mjs und tests/runtime/effort.test.mjs um.',
  'Pruefe danach alle Belege und schreibe den Bericht.',
  '- Schritt eins: Bestandsaufnahme und Abhaengigkeiten pruefen.',
  '- Schritt zwei: Umsetzung mit Tests und Gegenprobe.',
  '- Schritt drei: Dokumentation und Abschluss.',
].join('\n')

const badSummary = () => ({ content: JSON.stringify(contract({ summary: '' })) })
const okContract = () => ({ content: JSON.stringify(contract({ tests: [], changeReasons: {} })) })
const partialWith = (openTasks = [], note = 'Mehr Eingang noetig.') => ({
  content: JSON.stringify(contract({
    status: 'partial', missingInput: note, tests: [], changeReasons: {},
    board: { state: 'working', summary: 'Noch offen.', openTasks, knownIssues: [], checked: [], handoff: '' },
  })),
})
const readCall = (id) => toolCall('read_file', { path: 'app.txt' }, id)

function makeRuntime({ replies = [], config = {}, env = {} } = {}) {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-effort-'))
  const dir = path.join(baseDir, 'workspace')
  const targetDir = path.join(baseDir, 'target')
  for (const target of [dir, targetDir]) {
    fs.mkdirSync(target, { recursive: true })
    fs.writeFileSync(path.join(target, 'app.txt'), 'alt\n')
  }
  const store = createStore({ file: ':memory:' })
  const eventLog = createEventLog({ now: () => 9000 })
  const workspace = createWorkspace({ root: dir })
  const skillEngine = createSkillEngine({ libraryDir, rolesDir })
  const llm = scriptedLlm(replies)
  let clock = 10000
  const runtime = createRuntime({
    store, eventLog, workspace, applyDir: targetDir,
    config: { maxSteps: 6, budgets: { requestTimeoutMs: 1000 }, ...config },
    skillEngine, llm, providers: [TEST_PROVIDER], env, getValues: testKeys(),
    provider: 'testprov', rolesDir, root: baseDir, now: () => (clock += 1),
  })
  return {
    runtime, store, eventLog, llm,
    cleanup: () => { store.close(); fs.rmSync(baseDir, { recursive: true, force: true }) },
  }
}

test('runtime.effort.profiles_monotonic', () => {
  eq(EFFORT_MODES, ['auto', 'quick', 'balanced', 'thorough'])
  eq(EFFORT_LABELS.thorough, 'Gruendlich')
  const quick = profileLimits('quick', BASE)
  const balanced = profileLimits('balanced', BASE)
  const thorough = profileLimits('thorough', BASE)
  eq([quick.maxSteps, balanced.maxSteps, thorough.maxSteps], [3, 6, 12])
  eq([quick.maxGenerations, balanced.maxGenerations, thorough.maxGenerations], [1, 3, 5])
  ok(quick.timeoutMs < balanced.timeoutMs && balanced.timeoutMs < thorough.timeoutMs)
  ok(quick.chainSteps < balanced.chainSteps && balanced.chainSteps < thorough.chainSteps)
  eq(balanced.timeoutMs, 120000)
  eq(quick.timeoutMs, 60000)
  eq(thorough.timeoutMs, 240000)
  eq([quick.chainSteps, balanced.chainSteps, thorough.chainSteps], [3, 12, 48])
  const desc = describeEffort(BASE)
  eq(desc.modes.map((mode) => mode.id), ['auto', 'quick', 'balanced', 'thorough'])
  eq(desc.profiles.quick.maxSteps, 3)
  eq(desc.profiles.thorough.maxSteps, 12)
  eq(desc.auto.thresholds, { smallMax: 3, mediumMax: 7 })
  includes(desc.auto.sizes.map((entry) => entry.profile), 'quick')
  includes(desc.auto.sizes.map((entry) => entry.profile), 'thorough')
})

test('runtime.effort.normalize_and_validate', () => {
  eq(normalizeEffortMode('  AUTO '), 'auto')
  eq(normalizeEffortMode(''), 'balanced')
  eq(normalizeEffortMode(undefined), 'balanced')
  eq(normalizeEffortMode(null, { fallback: 'quick' }), 'quick')
  const error = throws(() => normalizeEffortMode('turbo'), /effort/i)
  eq(error.code, 'bad_request')
  const resolved = throws(() => resolveEffort({ mode: 'turbo', goal: SIMPLE_GOAL }), /effort/i)
  eq(resolved.code, 'bad_request')
})

test('runtime.effort.estimate_structural', () => {
  const simple = estimateGoalSize(SIMPLE_GOAL, { role: 'editor' })
  eq(simple.size, 'small')
  eq(simple.profile, 'quick')
  eq(simple.factors.chars, SIMPLE_GOAL.length)
  eq(simple.factors.pathRefs, 1)
  const withPath = estimateGoalSize('Pruefe app.txt jetzt.', { role: 'editor' })
  eq(withPath.factors.pathRefs, 1)
  eq(withPath.score, 3, 'Pfadbezug muss zum Score beitragen')
  const medium = estimateGoalSize(MEDIUM_GOAL, { role: 'editor' })
  eq(medium.size, 'medium')
  eq(medium.profile, 'balanced')
  const complex = estimateGoalSize(COMPLEX_GOAL, { role: 'orchestrator', mission: true })
  eq(complex.size, 'large')
  eq(complex.profile, 'thorough')
  ok(complex.factors.listItems >= 3)
  eq(complex.factors.roleWeight, 2)
  eq(complex.factors.mission, true)
  const a = estimateGoalSize('Pruefe das Feld alpha.txt jetzt.', { role: 'editor' })
  const b = estimateGoalSize('Pruefe den Wert omega.txt jetzt.', { role: 'editor' })
  eq(a.score, b.score, 'strukturelle Groesse darf nicht von Wortbedeutungen abhaengen')
  eq(a.factors.chars, b.factors.chars)
  const roleHeavy = estimateGoalSize('Pruefe die Lage.', { role: 'team-lead', mission: true })
  const roleLight = estimateGoalSize('Pruefe die Lage.', { role: 'editor' })
  ok(roleHeavy.score > roleLight.score)
})

test('runtime.effort.auto_not_generous', () => {
  const simple = resolveEffort({ mode: 'auto', goal: SIMPLE_GOAL, role: 'editor', base: BASE })
  const complex = resolveEffort({ mode: 'auto', goal: COMPLEX_GOAL, role: 'orchestrator', mission: true, base: BASE })
  eq(simple.source, 'auto')
  eq(simple.mode, 'auto')
  eq(simple.profile, 'quick')
  eq(simple.size, 'small')
  eq(complex.source, 'auto')
  eq(complex.profile, 'thorough')
  eq(complex.size, 'large')
  ok(simple.maxSteps < complex.maxSteps)
  ok(simple.maxGenerations < complex.maxGenerations)
  ok(simple.timeoutMs < complex.timeoutMs)
  ok(simple.chainSteps < complex.chainSteps)
  const manual = resolveEffort({ mode: 'quick', goal: COMPLEX_GOAL, role: 'orchestrator', mission: true, base: BASE })
  eq(manual.source, 'manual')
  eq(manual.profile, 'quick')
  eq(manual.size, null)
  eq(manual.maxSteps, simple.maxSteps)
})

test('runtime.effort.runtime_quick_fast_no_chain', async () => {
  const h = makeRuntime({ replies: [badSummary(), okContract()] })
  try {
    const config = h.runtime.setEffortMode({ mode: 'quick' })
    eq(config.mode, 'quick')
    h.runtime.submitJob({ role: 'editor', goal: SIMPLE_GOAL })
    const outcomes = await h.runtime.tick({ max: 10 })
    eq(outcomes.length, 1, 'quick darf nach Vertragsfehler keine Kette starten')
    eq(outcomes[0].state, 'failed')
    eq(outcomes[0].exit, 95)
    const jobs = h.store.listJobs()
    eq(jobs.length, 1)
    eq(h.llm.calls.length, 1)
    eq(jobs[0].result.steps, 1)
    eq(jobs[0].result.effort.profile, 'quick')
    eq(jobs[0].result.effort.maxSteps, 3)
    eq(jobs[0].result.effort.maxGenerations, 1)
    ok(Array.isArray(jobs[0].result.errors) && jobs[0].result.errors.length > 0)
    eq(jobs[0].result.loopGuard, undefined, 'quick endet ueber die Effort-Grenze, nicht ueber den Loop-Guard')
  } finally { h.cleanup() }
})

test('runtime.effort.runtime_quick_step_cap', async () => {
  const h = makeRuntime({ replies: [readCall('c1'), readCall('c2'), readCall('c3'), readCall('c4'), okContract()] })
  try {
    h.runtime.setEffortMode({ mode: 'quick' })
    h.runtime.submitJob({ role: 'editor', goal: SIMPLE_GOAL })
    const outcomes = await h.runtime.tick({ max: 10 })
    eq(outcomes.length, 1)
    eq(outcomes[0].exit, 95)
    const jobs = h.store.listJobs()
    eq(jobs.length, 1)
    eq(h.llm.calls.length, 3, 'quick muss bei 3 Schritten stoppen')
    eq(jobs[0].result.steps, 3)
    eq(jobs[0].result.effort.maxSteps, 3)
  } finally { h.cleanup() }
})

test('runtime.effort.runtime_thorough_more_room', async () => {
  const calls = Array.from({ length: 7 }, (_, index) => readCall(`c${index}`))
  const h = makeRuntime({ replies: [...calls, okContract()] })
  try {
    h.runtime.setEffortMode({ mode: 'thorough' })
    h.runtime.submitJob({ role: 'editor', goal: SIMPLE_GOAL })
    const outcomes = await h.runtime.tick({ max: 5 })
    eq(outcomes.length, 1)
    eq(outcomes[0].state, 'complete')
    const job = h.store.listJobs()[0]
    eq(job.result.steps, 8)
    eq(job.result.effort.profile, 'thorough')
    eq(job.result.effort.maxSteps, 12)
    eq(h.llm.calls.length, 8, 'thorough darf ueber die balanced-Grenze von 6 Schritten hinaus')
  } finally { h.cleanup() }
})

test('runtime.effort.auto_short_vs_complex', async () => {
  const h = makeRuntime({ replies: [okContract(), okContract()] })
  try {
    const config = h.runtime.setEffortMode({ mode: 'auto' })
    eq(config.mode, 'auto')
    h.runtime.submitJob({ role: 'editor', goal: SIMPLE_GOAL })
    h.runtime.submitJob({ role: 'editor', goal: COMPLEX_GOAL })
    const outcomes = await h.runtime.tick({ max: 10 })
    eq(outcomes.length, 2)
    const jobs = h.store.listJobs()
    eq(jobs.length, 2)
    eq(jobs[0].result.effort.source, 'auto')
    eq(jobs[0].result.effort.profile, 'quick')
    eq(jobs[0].result.effort.size, 'small')
    eq(jobs[0].result.effort.maxSteps, 3)
    eq(jobs[1].result.effort.source, 'auto')
    eq(jobs[1].result.effort.profile, 'thorough')
    eq(jobs[1].result.effort.size, 'large')
    eq(jobs[1].result.effort.maxSteps, 12)
    ok(jobs[0].result.steps < jobs[1].result.steps || jobs[0].result.effort.maxSteps < jobs[1].result.effort.maxSteps)
    ok(jobs[0].result.effort.chainSteps < jobs[1].result.effort.chainSteps)
  } finally { h.cleanup() }
})

test('runtime.effort.continuation_inherits_profile', async () => {
  const h = makeRuntime({ replies: [partialWith(['A']), partialWith(['B'])] })
  try {
    h.runtime.setEffortMode({ mode: 'auto' })
    h.runtime.submitJob({ role: 'editor', goal: MEDIUM_GOAL })
    const first = await h.runtime.runNext()
    eq(first.state, 'partial')
    eq(first.exit, 96)
    const afterFirst = h.store.listJobs()
    eq(afterFirst.length, 2)
    eq(afterFirst[0].result.effort.profile, 'balanced')
    h.runtime.setEffortMode({ mode: 'thorough' })
    const second = await h.runtime.runNext()
    eq(second.state, 'partial')
    const jobs = h.store.listJobs()
    eq(jobs.length, 3, 'Fortsetzung darf laufen, aber ohne Hochstufen')
    eq(jobs[1].generation, 2)
    eq(jobs[1].result.effort.profile, 'balanced', 'Fortsetzung darf nicht auf thorough hochstufen')
    eq(jobs[1].result.effort.maxSteps, 6)
    eq(jobs[1].result.effort.maxGenerations, 3)
    eq(jobs[1].result.effort.inheritedFrom, jobs[0].id)
    eq(h.store.getSetting('runtime.effort'), 'thorough')
  } finally { h.cleanup() }
})

test('runtime.effort.loop_guard_stops_thorough', async () => {
  const h = makeRuntime({ replies: [partialWith(['A']), partialWith(['A']), partialWith(['A'])] })
  try {
    h.runtime.setEffortMode({ mode: 'thorough' })
    h.runtime.submitJob({ role: 'editor', goal: SIMPLE_GOAL })
    const outcomes = await h.runtime.tick({ max: 10 })
    eq(outcomes.length, 2, 'Loop-Guard muss auch im thorough-Modus stoppen')
    eq(h.store.listJobs().length, 2)
    eq(h.llm.calls.length, 2)
    const second = h.store.listJobs()[1]
    eq(second.result.effort.profile, 'thorough')
    eq(second.result.loopGuard.stopped, true)
    eq(second.result.loopGuard.reason, 'open_tasks_repeat')
  } finally { h.cleanup() }
})

test('runtime.effort.too_many_steps_detected', async () => {
  const repeated = detectRepeatedFailure([
    { id: 'a', generation: 1, result: { code: 'contract_invalid', error: 'Kein Ergebnisvertrag nach 4 Schritten' } },
    { id: 'b', generation: 2, result: { code: 'contract_invalid', error: 'Kein Ergebnisvertrag nach 4 Schritten' } },
  ])
  ok(repeated.repeated)
  eq(repeated.reason, 'too_many_steps')
  const h = makeRuntime({ replies: Array.from({ length: 12 }, (_, index) => readCall(`t${index}`)), config: { maxSteps: 2 } })
  try {
    h.runtime.setEffortMode({ mode: 'thorough' })
    h.runtime.submitJob({ role: 'editor', goal: SIMPLE_GOAL })
    const outcomes = await h.runtime.tick({ max: 10 })
    eq(outcomes.length, 1, 'Exit 95 ist terminal: keine zweite Generation')
    const jobs = h.store.listJobs()
    eq(jobs.length, 1)
    eq(h.llm.calls.length, 4)
    eq(jobs[0].result.steps, 4)
    eq(jobs[0].result.code, 'contract_invalid')
    includes(jobs[0].result.error, 'Kein Ergebnisvertrag nach 4 Schritten')
    eq(jobs[0].result.loopGuard, undefined, 'terminaler Fehler braucht keinen Loop-Guard')
  } finally { h.cleanup() }
})

test('runtime.effort.step_budget_stops_chain', async () => {
  const h = makeRuntime({
    replies: [readCall('b1'), partialWith(['A']), readCall('b2'), partialWith(['B']), okContract()],
    config: { maxSteps: 2 },
  })
  try {
    h.runtime.setEffortMode({ mode: 'balanced' })
    h.runtime.submitJob({ role: 'editor', goal: SIMPLE_GOAL })
    const outcomes = await h.runtime.tick({ max: 10 })
    eq(outcomes.length, 2)
    eq(h.llm.calls.length, 4)
    const jobs = h.store.listJobs()
    eq(jobs.length, 2, 'Ketten-Schrittbudget muss vor der dritten Generation stoppen')
    eq(jobs[1].result.steps, 2)
    eq(jobs[1].result.loopGuard.stopped, true)
    eq(jobs[1].result.loopGuard.reason, 'step_budget_exceeded')
    eq(jobs[1].result.loopGuard.usedSteps, 4)
    eq(jobs[1].result.loopGuard.budget, 4)
    eq(jobs[1].result.effort.maxGenerations, 3)
  } finally { h.cleanup() }
})

test('runtime.effort.setting_persists', () => {
  const h = makeRuntime()
  try {
    eq(h.runtime.effortConfig().mode, 'balanced')
    eq(h.runtime.effortConfig().source, 'default')
    const set = h.runtime.setEffortMode({ mode: 'AUTO' })
    eq(set.mode, 'auto')
    eq(set.source, 'settings')
    eq(h.store.getSetting('runtime.effort'), 'auto')
    eq(h.runtime.effortConfig().mode, 'auto')
    eq(h.runtime.effortConfig().source, 'settings')
    const error = throws(() => h.runtime.setEffortMode({ mode: 'turbo' }), /effort/i)
    eq(error.code, 'bad_request')
    eq(h.store.getSetting('runtime.effort'), 'auto')
    notOk(JSON.stringify(h.runtime.effortConfig()).includes('test-key'))
  } finally { h.cleanup() }
  const envRuntime = makeRuntime({ env: { FACTORY_RUN_EFFORT: 'quick' }, config: { runEffort: 'thorough' } })
  try {
    eq(envRuntime.runtime.effortConfig().mode, 'quick')
    eq(envRuntime.runtime.effortConfig().source, 'env')
    envRuntime.runtime.setEffortMode({ mode: 'thorough' })
    eq(envRuntime.runtime.effortConfig().mode, 'thorough')
    eq(envRuntime.runtime.effortConfig().source, 'settings')
  } finally { envRuntime.cleanup() }
  const configRuntime = makeRuntime({ config: { runEffort: 'thorough' } })
  try {
    eq(configRuntime.runtime.effortConfig().mode, 'thorough')
    eq(configRuntime.runtime.effortConfig().source, 'config')
  } finally { configRuntime.cleanup() }
})
