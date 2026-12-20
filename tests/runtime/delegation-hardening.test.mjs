// Pflichtfaelle fuer Delegations- und Handoff-Haertung: Auto-Kontext nur mit
// vorhandener Rolle, kein Kinder-Start aus blockierten Orchestrator-Vertraegen,
// objektige Handoffs werden Text statt "[object Object]", und der kontext-Prompt
// nutzt echte Werkzeuge samt JSON-Vertrag.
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
import { buildMessages, listRoles, loadRolePrompt } from '../../factory/runtime/turn.mjs'
import { delegationAllowed, planDelegation } from '../../factory/runtime/orchestrator.mjs'
import { stageGoal } from '../../factory/runtime/missions.mjs'
import { collectDossier } from '../../factory/evolution/evidence.mjs'
import { TEST_PROVIDER, contract, scriptedLlm, testKeys } from './fake.mjs'

export const required = [
  'runtime.delegation.auto_context_uses_known_role_only',
  'runtime.delegation.empty_workspace_gets_skeleton_editor',
  'runtime.delegation.delegation_allowed_only_on_success',
  'runtime.delegation.blocked_orchestrator_spawns_no_children',
  'runtime.delegation.chat_blocked_orchestrator_spawns_no_children',
  'runtime.handoff.object_serialized_not_object_object',
  'runtime.handoff.mission_history_has_no_object_object',
  'runtime.handoff.dossier_serializes_object_handoff',
  'runtime.roles.kontext_uses_real_tools_and_json_contract',
  'runtime.roles.orchestrator_names_npm_script_and_blocked_escalation',
]

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const rolesDir = path.join(ROOT, 'factory/roles')
const libraryDir = path.join(ROOT, 'factory/skill')
const LEGACY_TOOLS = /\b(replace_in_file|run_test|dispatch_jobs?|shell|search_code|list_dir)\b/i

const board = (over = {}) => ({
  state: 'done', summary: 'Board aktualisiert.', openTasks: [], knownIssues: [], checked: [], handoff: '', ...over,
})
const json = (value) => ({ content: JSON.stringify(value) })

function makeRuntime({ replies = [], files = { 'app.txt': 'alt\n' } } = {}) {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-hard-'))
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
  const skillEngine = createSkillEngine({ libraryDir, rolesDir })
  const llm = scriptedLlm(replies)
  let clock = 10000
  const runtime = createRuntime({
    store, eventLog, workspace, applyDir: targetDir,
    config: { maxSteps: 5, budgets: { requestTimeoutMs: 1000 } },
    skillEngine, llm, providers: [TEST_PROVIDER], env: {}, getValues: testKeys(),
    provider: 'testprov', rolesDir, root: baseDir, now: () => (clock += 1),
  })
  return {
    baseDir, dir, store, eventLog, workspace, llm, runtime,
    cleanup: () => { store.close(); fs.rmSync(baseDir, { recursive: true, force: true }) },
  }
}

const orchestration = (over = {}) => contract({
  role: 'orchestrator', summary: 'Plan und Delegation stehen.',
  evidence: ['Lage: Rollen und Projektstruktur gelesen'],
  scope: 'Datei aendern', acceptance: 'Datei geaendert und belegt',
  tests: [], changeReasons: {}, board: board({ checked: ['Lage'] }),
  ...over,
})

test('runtime.delegation.auto_context_uses_known_role_only', () => {
  const picked = planDelegation({
    contract: { delegation: [{ role: 'editor', goal: 'Baue src/app.mjs.' }] },
    workspaceEmpty: false, knownRoles: ['editor', 'harvest', 'gate'],
  })
  eq(picked.map((entry) => entry.role), ['harvest', 'editor'])
  eq(picked[0].origin, 'auto-context')
  const none = planDelegation({
    contract: { delegation: [{ role: 'editor', goal: 'Baue src/app.mjs.' }] },
    workspaceEmpty: false, knownRoles: ['editor', 'gate'],
  })
  eq(none.map((entry) => entry.role), ['editor'])
  eq(none.filter((entry) => entry.origin === 'auto-context').length, 0)
  const fallback = planDelegation({
    contract: { delegation: [{ role: 'editor', goal: 'Baue.' }] },
    workspaceEmpty: false, knownRoles: [],
  })
  eq(fallback.map((entry) => entry.role), ['kontext', 'editor'])
  ok(listRoles(rolesDir).includes('kontext'))
})

test('runtime.delegation.empty_workspace_gets_skeleton_editor', () => {
  const planned = planDelegation({
    contract: { delegation: [{ role: 'gate', goal: 'Fuehre tests/cli-test.mjs mit run_check aus.' }] },
    workspaceEmpty: true, knownRoles: ['editor', 'gate'], parentGoal: 'Baue ein lauffaehiges Spiel.',
  })
  eq(planned.map((entry) => entry.role), ['editor', 'gate'])
  eq(planned[0].origin, 'auto-skeleton')
  includes(planned[0].goal, 'Projektskelett')
  includes(planned[0].goal, 'Baue ein lauffaehiges Spiel.')
  const noEditorRole = planDelegation({
    contract: { delegation: [{ role: 'gate', goal: 'Fuehre Tests aus.' }] },
    workspaceEmpty: true, knownRoles: ['gate'], parentGoal: 'Auftrag.',
  })
  eq(noEditorRole.map((entry) => entry.role), ['gate'], 'ohne bekannte Editor-Rolle kein erfundener Editor')
  const filled = planDelegation({
    contract: { delegation: [{ role: 'gate', goal: 'Fuehre Tests aus.' }] },
    workspaceEmpty: false, knownRoles: ['editor', 'gate'],
  })
  eq(filled.map((entry) => entry.role), ['gate'], 'gefuellter Workspace braucht kein Skelett')
  const hasEditor = planDelegation({
    contract: { delegation: [{ role: 'editor', goal: 'Lege app.txt an.' }, { role: 'gate', goal: 'Pruefe app.txt.' }] },
    workspaceEmpty: true, knownRoles: ['editor', 'gate'],
  })
  eq(hasEditor.map((entry) => entry.role), ['editor', 'gate'])
  eq(hasEditor.filter((entry) => entry.origin === 'auto-skeleton').length, 0)
  const nothing = planDelegation({ contract: {}, workspaceEmpty: true, knownRoles: ['editor', 'gate'] })
  eq(nothing, [], 'ohne Delegation kein erfundener Skelett-Editor')
})

test('runtime.delegation.delegation_allowed_only_on_success', () => {
  eq(delegationAllowed({ status: 'complete' }), true)
  eq(delegationAllowed({ status: 'complete_with_warnings' }), true)
  eq(delegationAllowed({ status: 'blocked' }), false)
  eq(delegationAllowed({ status: 'partial' }), false)
  eq(delegationAllowed({ status: 'invalid_output' }), false)
  eq(delegationAllowed({}), false)
  eq(delegationAllowed(null), false)
})

test('runtime.delegation.blocked_orchestrator_spawns_no_children', async () => {
  const h = makeRuntime({ replies: [
    json(orchestration({
      status: 'blocked', blockedReason: 'Gate braucht ein Ausfuehrungsrecht, das keine Rolle hat.',
      board: board({ state: 'blocked' }),
      delegation: [{ role: 'editor', goal: 'Erfinde Testbelege.' }],
    })),
  ] })
  try {
    const parent = h.runtime.submitJob({ role: 'orchestrator', goal: 'Liefere Testprotokolle.' })
    const outcome = await h.runtime.runNext()
    eq(outcome.state, 'blocked')
    eq(outcome.exit, 96)
    const jobs = h.store.listJobs()
    eq(jobs.length, 1, 'blockierter Orchestrator darf keine Kinder starten')
    eq(jobs[0].id, parent.id)
    eq(h.eventLog.list().filter((event) => event.type === 'job.assigned').length, 1)
  } finally { h.cleanup() }
})

test('runtime.delegation.chat_blocked_orchestrator_spawns_no_children', async () => {
  const h = makeRuntime({ replies: [
    json(orchestration({
      status: 'blocked', blockedReason: 'Kein Ausfuehrungsrecht fuer npm test in dieser Lage.',
      board: board({ state: 'blocked' }),
      delegation: [{ role: 'editor', goal: 'Trotzdem weiter.' }],
    })),
  ] })
  try {
    const thread = h.runtime.createThread({ role: 'orchestrator', title: 'Blocker' })
    const result = await h.runtime.postMessage({ threadId: thread.id, text: 'Ziehe die Abnahme durch.' })
    eq(result.job.state, 'blocked')
    eq(result.delegatedJobs, [])
    eq(h.store.listJobs().length, 1)
    eq(h.llm.calls.length, 1)
  } finally { h.cleanup() }
})

test('runtime.handoff.object_serialized_not_object_object', async () => {
  const handoff = { next: 'Pruefe tests/cli-test.mjs', files: ['app.txt'] }
  const reply = contract({
    tests: [], changeReasons: {},
    board: { state: 'done', summary: 'Fertig.', openTasks: 'offene Aufgabe', knownIssues: [{ problem: 'Randfall' }], checked: 'gelesen', handoff },
  })
  const h = makeRuntime({ replies: [json(reply)] })
  try {
    const job = h.runtime.submitJob({ role: 'editor', goal: 'Aendere app.txt.' })
    const outcome = await h.runtime.runNext()
    eq(outcome.state, 'complete')
    eq(outcome.exit, 0)
    const stored = h.store.getJob(job.id).result.contract
    includes(stored.board.handoff, 'Pruefe tests/cli-test.mjs')
    notOk(stored.board.handoff.includes('[object Object]'))
    eq(stored.board.openTasks, ['offene Aufgabe'])
    eq(stored.board.knownIssues, ['{"problem":"Randfall"}'])
    eq(stored.board.checked, ['gelesen'])
  } finally { h.cleanup() }
})

test('runtime.handoff.mission_history_has_no_object_object', () => {
  const job = {
    stage: 'implement', role: 'editor', state: 'complete',
    result: { contract: {
      summary: { text: 'Datei geaendert.' }, scope: ['src/app.mjs'], acceptance: { test: 'gruen' },
      findings: [{ severity: 'high', problem: { code: 'P1' }, required_correction: ['Fix', 'Test'] }],
      evidence: ['app.txt:1'],
    } },
  }
  const goal = stageGoal({ goal: 'Setze die Mission um.' }, 'implement', [job])
  notOk(goal.includes('[object Object]'))
  includes(goal, 'Datei geaendert.')
  includes(goal, 'src/app.mjs')
  includes(goal, 'gruen')
  includes(goal, 'Korrektur: ["Fix","Test"]')
})

test('runtime.handoff.dossier_serializes_object_handoff', () => {
  const fakeStore = {
    listJobs: () => [{
      id: 'j-obj', role: 'editor', goal: 'Ziel.', state: 'complete', result: {
        contract: { status: 'complete', summary: 'Fertig.', evidence: ['a:1'], tests: [], board: { handoff: { weiter: 'an gate' } } },
      },
    }],
    listMissions: () => [], listThreads: () => [], listPromptBlocks: () => [], listSkillBlocks: () => [],
    listIntents: () => [], listRoutineRuns: () => [], listRoutineNotes: () => [],
  }
  const dossier = collectDossier({ store: fakeStore, eventLog: { list: () => [] }, triggerJob: fakeStore.listJobs()[0], now: () => 1 })
  eq(dossier.jobs[0].handoff, '{"weiter":"an gate"}')
  eq(dossier.jobs[0].contract.handoff, '{"weiter":"an gate"}')
  notOk(JSON.stringify(dossier).includes('[object Object]'))
})

test('runtime.roles.kontext_uses_real_tools_and_json_contract', () => {
  const prompt = loadRolePrompt('kontext', rolesDir)
  includes(prompt, 'list_files')
  includes(prompt, 'read_file')
  includes(prompt, 'genau ein JSON-Objekt')
  includes(prompt, 'Ergebnisvertrag')
  includes(prompt, 'ohne CONTRACT:-Block')
  includes(prompt, 'ohne Beispiel-JSON')
  includes(prompt, 'evidence')
  includes(prompt, 'board')
  notOk(LEGACY_TOOLS.test(prompt), 'kontext nennt ein Legacy-Werkzeug')
  const messages = buildMessages({ rolePrompt: prompt, goal: 'Sammle Kontext.', selected: [] })
  const system = messages[0].content
  notOk(system.includes('{{') || system.includes('}}'))
  includes(system, 'Sammle Kontext.')
})

test('runtime.roles.orchestrator_names_npm_script_and_blocked_escalation', () => {
  const orchestrator = loadRolePrompt('orchestrator', rolesDir)
  includes(orchestrator, 'npm-Testskript')
  includes(orchestrator, 'gate und test-agent duerfen')
  includes(orchestrator, 'script "test"')
  includes(orchestrator, 'blockedReason')
  includes(orchestrator, 'status "blocked"')
  includes(orchestrator, 'Rollenhierarchie')
  const gate = loadRolePrompt('gate', rolesDir)
  includes(gate, 'script')
  includes(gate, 'entspricht "npm test"')
  includes(gate, 'npm test')
  includes(gate, 'tests/cli-test.mjs')
  notOk(LEGACY_TOOLS.test(gate), 'gate nennt ein Legacy-Werkzeug')
})
