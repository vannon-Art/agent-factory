// Pflichtfaelle fuer den Fehlerpfad des Turns: ein gescheiterter Lauf vergisst
// seine Arbeit nicht. Geschriebene Dateien werden als Lieferung mit Status
// partial festgehalten, und Prompt-Plan samt Skill-Befunden bleiben sichtbar.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, includes } from '../helpers/harness.mjs'
import { createStore } from '../../factory/runtime/store.mjs'
import { createWorkspace } from '../../factory/runtime/workspace.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { runTurn } from '../../factory/runtime/turn.mjs'
import { TEST_PROVIDER, scriptedLlm, testKeys, toolCall } from './fake.mjs'

export const required = [
  'runtime.turn.contract_invalid_keeps_delivery',
  'runtime.turn.contract_invalid_keeps_prompt_plan',
]

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const rolesDir = path.join(ROOT, 'factory/roles')
const libraryDir = path.join(ROOT, 'factory/skill')

function setup({ replies = [], goal = 'Schreibe app.txt neu.', role = 'editor', files = { 'app.txt': 'alt\n' } } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-failpath-'))
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(dir, rel)
    fs.mkdirSync(path.dirname(abs), { recursive: true })
    fs.writeFileSync(abs, content)
  }
  const store = createStore({ file: ':memory:' })
  const job = store.createJob({ id: 'j1', role, goal, now: 1000 })
  store.claimNextJob({ now: 1001 })
  const eventLog = createEventLog({ now: () => 2000 })
  const workspace = createWorkspace({ root: dir })
  const skillEngine = createSkillEngine({ libraryDir, rolesDir })
  const llm = scriptedLlm(replies)
  let clock = 5000
  const base = { providers: [TEST_PROVIDER], env: {}, getValues: testKeys(), maxSteps: 5, timeoutMs: 1000 }
  return {
    job, store, eventLog, workspace, skillEngine, llm, dir,
    run: (options = {}) => runTurn({
      job, settings: base, store, eventLog, workspace,
      skillEngine, llm, rolesDir, now: () => (clock += 1), ...options,
    }),
    cleanup: () => { store.close(); fs.rmSync(dir, { recursive: true, force: true }) },
  }
}

const typesOf = (h) => h.eventLog.list().map((event) => event.type)

// Der Fehlerpfad behaelt die Arbeit: zwei geschriebene Dateien hinterlassen
// Patch und Dateiliste, aber keine erfundenen Tests und keinen complete-Status.
test('runtime.turn.contract_invalid_keeps_delivery', async () => {
  const h = setup({ replies: [
    toolCall('write_file', { path: 'app.txt', content: 'neu\n' }),
    toolCall('write_file', { path: 'notiz.txt', content: 'zwei\n' }),
    { content: 'Fertig, aber ohne JSON-Vertrag.' },
  ] })
  const outcome = await h.run()
  eq(outcome.state, 'failed')
  eq(outcome.exit, 95)
  const job = h.store.getJob('j1')
  eq(job.result.code, 'contract_invalid')
  ok(job.deliverable, 'die geschriebenen Dateien bleiben als Lieferung sichtbar')
  eq(job.deliverable.status, 'partial')
  eq([...job.deliverable.files].sort(), ['app.txt', 'notiz.txt'])
  includes(job.deliverable.patch, '--- a/app.txt')
  includes(job.deliverable.patch, '+neu')
  includes(job.deliverable.patch, '+++ b/notiz.txt')
  includes(job.deliverable.patch, '+zwei')
  eq(job.deliverable.report.tests, [], 'der Fehlerpfad erfindet keine bestandenen Tests')
  includes(typesOf(h), 'delivery.created')
  eq(typesOf(h).at(-1), 'job.failed')
  h.cleanup()
})

// Ohne Vertrag bleiben Prompt-Plan und Skill-Befund trotzdem im Ergebnis, damit
// die Lernroutine nicht auf einen ausgefallenen Assembler schliesst.
test('runtime.turn.contract_invalid_keeps_prompt_plan', async () => {
  const evolution = {
    learnedSkills: () => [],
    assemblePrompt: ({ rolePrompt, selected }) => ({
      text: rolePrompt,
      plan: { skillIds: selected.map((skill) => skill.id), baseParts: ['identity'], blockIds: [], intentIds: [], chars: 123, budgetChars: null },
    }),
  }
  const h = setup({ replies: [{ content: 'Kein JSON am Ende.' }] })
  const outcome = await h.run({ evolution })
  eq(outcome.state, 'failed')
  eq(outcome.exit, 95)
  const result = h.store.getJob('j1').result
  eq(result.code, 'contract_invalid')
  ok(result.promptPlan && typeof result.promptPlan === 'object', 'promptPlan bleibt im Fehlerpfad erhalten')
  ok(Array.isArray(result.promptPlan.skillIds) && result.promptPlan.skillIds.length > 0, 'skillIds des Plans sind da')
  eq(result.promptPlan.chars, 123)
  ok(Array.isArray(result.skillFindings), 'skillFindings bleibt eine Liste')
  eq(result.skillFindings, [])
  h.cleanup()
})
