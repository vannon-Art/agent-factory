// Pflichtfaelle fuer die Planungskette: kreative Vorarbeit aus mehreren
// Perspektiven vor dem Ergebnisvertrag, ausgeloest nur bei neuen Projekten,
// kreativen Auftraegen oder Fokus-Bias; der Vertrag ist immer der letzte Schritt.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk, includes } from '../helpers/harness.mjs'
import { createStore } from '../../factory/runtime/store.mjs'
import { createWorkspace } from '../../factory/runtime/workspace.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { createRuntime } from '../../factory/runtime/service.mjs'
import {
  CHAIN_PERSPECTIVES, PLAN_CHAIN_MARKER, chainBriefText, chainDigest, focusBias, planningChainNeed, preparePlanningChain,
} from '../../factory/runtime/planning-chain.mjs'
import { TEST_PROVIDER, contract, scriptedLlm, testKeys } from './fake.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const rolesDir = path.join(ROOT, 'factory/roles')
const libraryDir = path.join(ROOT, 'factory/skill')

export const required = [
  'runtime.planning_chain.need_triggers_and_quiet',
  'runtime.planning_chain.queue_runs_perspectives_before_contract',
  'runtime.planning_chain.orchestrator_marker_prevents_rerun',
  'runtime.planning_chain.failed_perspective_is_reported_honestly',
  'runtime.planning_chain.focus_bias_needs_repeat_trouble',
]

const board = (over = {}) => ({
  state: 'done', summary: 'Perspektive geliefert.', openTasks: [], knownIssues: [], checked: [], handoff: '', ...over,
})
const reply = (value) => ({ content: JSON.stringify(value) })
const perspectiveReply = (role, summary) => reply(contract({
  role, summary, tests: [], changeReasons: {}, board: board(),
  ...(role === 'thinker' ? { scope: 'Idee ordnen', acceptance: 'Schritte pruefbar' } : {}),
}))
const orchestratorReply = () => reply({
  role: 'orchestrator', status: 'complete', summary: 'Plan steht und ist belegt.',
  evidence: ['Lage gelesen'], scope: 'Projekt planen', acceptance: 'Schritte und Tests stehen',
  tests: [], changeReasons: {}, board: board({ summary: 'Delegation bereit', checked: ['Lage'] }),
  plan: {
    steps: [{ id: 'a', title: 'A', purpose: 'Z', depends_on: [], expected_result: 'E', acceptance: 'A' }],
    tests: ['Sichtbare Funktion ist geklaert'],
    chain: [
      { role: 'thinker', perspective: 'Struktur', contribution: 'Schritte geordnet' },
      { role: 'art-director', perspective: 'Wirkung', contribution: 'Wirkung beschrieben' },
    ],
  },
  delegation: [],
})

function makeRuntime({ replies = [], files = { 'app.txt': 'alt\n' } } = {}) {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-chain-'))
  const dir = path.join(baseDir, 'workspace')
  const targetDir = path.join(baseDir, 'target')
  fs.mkdirSync(dir, { recursive: true })
  fs.mkdirSync(targetDir, { recursive: true })
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(dir, rel)
    fs.mkdirSync(path.dirname(abs), { recursive: true })
    fs.writeFileSync(abs, content)
  }
  const store = createStore({ file: ':memory:' })
  const eventLog = createEventLog()
  const workspace = createWorkspace({ root: dir })
  const llm = scriptedLlm(replies)
  let clock = 10000
  const runtime = createRuntime({
    store, eventLog, workspace, applyDir: targetDir,
    config: { maxSteps: 5, budgets: { requestTimeoutMs: 1000 } },
    skillEngine: createSkillEngine({ libraryDir, rolesDir }), llm,
    providers: [TEST_PROVIDER], env: {}, getValues: testKeys(), provider: 'testprov',
    rolesDir, root: baseDir, now: () => (clock += 1),
  })
  return {
    dir, store, eventLog, llm, runtime,
    cleanup: () => { store.close(); fs.rmSync(baseDir, { recursive: true, force: true }) },
  }
}

test('runtime.planning_chain.need_triggers_and_quiet', () => {
  eq(planningChainNeed({ goal: 'Pruefe app.txt.', workspaceEmpty: false, jobs: [] }), { needed: false, reasons: [] })
  eq(planningChainNeed({ goal: 'Baue ein lauffaehiges Spiel.', workspaceEmpty: false, jobs: [] }).needed, false, 'Spiel-Reparatur ist kein Kreativauftrag')
  ok(planningChainNeed({ goal: 'Pruefe app.txt.', workspaceEmpty: true, jobs: [] }).reasons.includes('new_project'))
  eq(planningChainNeed({ goal: 'Pruefe app.txt.', workspaceEmpty: true, jobs: [{ role: 'editor', state: 'complete' }] }).needed, false, 'leerer Workspace mit Historie ist kein neues Projekt')
  const creative = planningChainNeed({ goal: 'Entwickle ein Konzept fuer ein Roughlite-Spiel mit Progression.', workspaceEmpty: false, jobs: [] })
  eq(creative, { needed: true, reasons: ['creative_task'] })
  const failed = planningChainNeed({
    goal: 'Pruefe app.txt.', workspaceEmpty: false,
    jobs: [{ role: 'editor', state: 'failed', exit: 95 }, { role: 'editor', state: 'failed', exit: 95 }],
  })
  eq(failed, { needed: true, reasons: ['focus_bias'] })
  eq(CHAIN_PERSPECTIVES.map((entry) => entry.role), ['thinker', 'art-director', 'reason'])
  const brief = chainBriefText([{ ...CHAIN_PERSPECTIVES[0], job: { state: 'complete', result: { contract: { summary: 'Idee steht.' } } } }], ['creative_task'])
  includes(brief, PLAN_CHAIN_MARKER)
  includes(brief, 'thinker (Idee und Struktur): Idee steht.')
  includes(chainDigest({ state: 'failed', result: { contract: { blockedReason: 'Eingabe fehlt' } } }), 'nicht abgeschlossen (failed): Eingabe fehlt')
})

test('runtime.planning_chain.focus_bias_needs_repeat_trouble', () => {
  ok(focusBias([{ role: 'editor', state: 'failed', exit: 95 }, { role: 'editor', state: 'failed', exit: 95 }]))
  notOk(focusBias([{ role: 'editor', state: 'failed', exit: 90 }, { role: 'editor', state: 'failed', exit: 91 }]), 'Provider-Fehler sind kein Fokus-Bias')
  notOk(focusBias([{ role: 'editor', state: 'failed', exit: 95 }, { role: 'crosscheck', state: 'blocked', exit: 96 }]), 'verschiedene Rollen sind kein Fokus-Bias')
  ok(focusBias([{ role: 'gate', state: 'complete', result: { loopGuard: { stopped: true } } }]))
})

test('runtime.planning_chain.orchestrator_marker_prevents_rerun', async () => {
  const h = makeRuntime({ replies: [] })
  try {
    const job = h.store.createJob({ id: 'job-marked', role: 'orchestrator', goal: `${PLAN_CHAIN_MARKER} Plan steht.`, now: 1 })
    let called = 0
    const same = await preparePlanningChain({
      ctx: { store: h.store, eventLog: h.eventLog, workspace: { readTree: () => ({}) } },
      job, nextJobId: () => 'job-neu', clock: () => 2, runTurn: async () => { called += 1 },
    })
    eq(same, job)
    eq(called, 0)
    eq(h.store.listJobs().length, 1)
  } finally { h.cleanup() }
})

test('runtime.planning_chain.queue_runs_perspectives_before_contract', async () => {
  const h = makeRuntime({
    replies: [
      perspectiveReply('thinker', 'Kernschleife und Etappen stehen.'),
      perspectiveReply('art-director', 'Wirkung und Rueckmeldung beschrieben.'),
      perspectiveReply('reason', 'Zwei Alternativen verworfen.'),
      orchestratorReply(),
    ],
  })
  try {
    const job = h.runtime.submitJob({ role: 'orchestrator', goal: 'Entwickle ein Konzept fuer ein Roughlite-Spiel mit Progression.' })
    const outcome = await h.runtime.runNext()
    eq(outcome.state, 'complete')
    const jobs = h.store.listJobs()
    eq(jobs.map((entry) => entry.role), ['orchestrator', 'thinker', 'art-director', 'reason'])
    eq(jobs.map((entry) => entry.state), ['complete', 'complete', 'complete', 'complete'])
    const perspectiveJobs = jobs.slice(1)
    eq(perspectiveJobs.every((entry) => entry.missionId === null && entry.stage === null), true)
    includes(perspectiveJobs[0].goal, 'Perspektive Idee und Struktur')
    includes(perspectiveJobs[0].goal, 'Entwickle ein Konzept fuer ein Roughlite-Spiel')
    eq(perspectiveJobs.every((entry) => entry.updatedAt <= jobs[0].updatedAt), true, 'Perspektiven enden vor dem Vertrag')
    eq(h.llm.calls.length, 4)
    const orchestratorCall = h.llm.calls[3]
    includes(orchestratorCall.messages[0].content, 'plan.chain')
    const lastUser = orchestratorCall.messages.at(-1).content
    includes(lastUser, PLAN_CHAIN_MARKER)
    includes(lastUser, 'Die kreative Planungskette ist abgeschlossen (creative_task)')
    includes(lastUser, 'Kernschleife und Etappen stehen.')
    includes(lastUser, 'Zwei Alternativen verworfen.')
    const stored = h.store.getJob(job.id)
    includes(stored.goal, PLAN_CHAIN_MARKER)
    eq(stored.result.contract.plan.chain.length, 2)
    const assigned = h.eventLog.list().filter((event) => event.type === 'job.assigned')
    eq(assigned.length, 4)
    eq(assigned[1].payload.planningChain, job.id)
  } finally { h.cleanup() }
})

test('runtime.planning_chain.failed_perspective_is_reported_honestly', async () => {
  const h = makeRuntime({
    replies: [
      { content: 'Ich liefere lieber Prosa statt eines Vertrags.' },
      perspectiveReply('art-director', 'Wirkung beschrieben.'),
      perspectiveReply('reason', 'Gegenprobe gemacht.'),
      orchestratorReply(),
    ],
  })
  try {
    const job = h.runtime.submitJob({ role: 'orchestrator', goal: 'Erstelle ein neues Konzept fuer das Projekt.' })
    const outcome = await h.runtime.runNext()
    eq(outcome.state, 'complete')
    const jobs = h.store.listJobs()
    const thinker = jobs.find((entry) => entry.role === 'thinker')
    eq(thinker.state, 'failed')
    eq(thinker.exit, 95)
    includes(h.store.getJob(job.id).goal, 'nicht abgeschlossen (failed)')
    includes(h.store.getJob(job.id).goal, 'Wirkung beschrieben.')
  } finally { h.cleanup() }
})

test('runtime.planning_chain.normal_work_skips_chain', async () => {
  const h = makeRuntime({ replies: [orchestratorReply()] })
  try {
    const job = h.runtime.submitJob({ role: 'orchestrator', goal: 'Pruefe app.txt und liefere den Bericht.' })
    const outcome = await h.runtime.runNext()
    eq(outcome.state, 'complete')
    notOk(h.store.getJob(job.id).goal.includes(PLAN_CHAIN_MARKER))
    eq(h.store.listJobs().map((entry) => entry.role), ['orchestrator'])
    eq(h.llm.calls.length, 1)
  } finally { h.cleanup() }
})
