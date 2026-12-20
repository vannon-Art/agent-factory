// Pflichtfaelle fuer den Turn-Pfad: kompletter Lauf mit Werkzeug und
// Lieferung, Abbruch ohne Key/Rolle/Vertrag, Skill-Befunde, Blockade, XP und
// die harte Grenze von drei ausgewaehlten Skills.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk, includes } from '../helpers/harness.mjs'
import { createStore } from '../../factory/runtime/store.mjs'
import { createWorkspace } from '../../factory/runtime/workspace.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { createSkillEngine, normalizeSkill, runValidators } from '../../factory/skills/index.mjs'
import { RuntimeError } from '../../factory/runtime/errors.mjs'
import { CONTRACT_RULES, buildMessages, runTurn } from '../../factory/runtime/turn.mjs'
import { TEST_PROVIDER, contract, scriptedLlm, testKeys, toolCall } from './fake.mjs'

export const required = [
  'runtime.turn.complete_deliverable',
  'runtime.turn.no_change_no_deliverable',
  'runtime.turn.skill_findings_downgrade',
  'runtime.turn.no_key_exit_3',
  'runtime.turn.unknown_role_exit_97',
  'runtime.turn.contract_unparseable_95',
  'runtime.turn.contract_invalid_95',
  'runtime.turn.blocked_exit_96',
  'runtime.turn.partial_exit_96',
  'runtime.turn.provider_error_exit_90',
  'runtime.turn.max_steps_contract_invalid',
  'runtime.turn.tool_error_goes_to_model',
  'runtime.turn.max_three_skills',
  'runtime.turn.write_only_editor',
  'runtime.turn.xp_level_up_events',
  'runtime.turn.contract_role_case_normalized',
  'runtime.turn.contract_null_handoff_normalized',
  'runtime.turn.contract_boolean_checked_normalized',
  'runtime.turn.contract_string_checked_normalized',
  'runtime.turn.contract_braces_in_prose',
  'runtime.turn.contract_stage_name_role_normalized',
]

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const rolesDir = path.join(ROOT, 'factory/roles')
const libraryDir = path.join(ROOT, 'factory/skill')

function setup({ replies = [], goal = 'Schreibe app.txt neu.', role = 'editor', files = { 'app.txt': 'alt\n' }, settings = {}, skillEngine } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-turn-'))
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
  const engine = skillEngine ?? createSkillEngine({ libraryDir, rolesDir })
  const llm = scriptedLlm(replies)
  let clock = 5000
  const base = { providers: [TEST_PROVIDER], env: {}, getValues: testKeys(), maxSteps: 5, timeoutMs: 1000 }
  return {
    job, store, eventLog, workspace, skillEngine: engine, llm, dir,
    run: (extra = {}) => runTurn({
      job, settings: { ...base, ...settings, ...extra }, store, eventLog, workspace,
      skillEngine: engine, llm, rolesDir, now: () => (clock += 1),
    }),
    cleanup: () => { store.close(); fs.rmSync(dir, { recursive: true, force: true }) },
  }
}

const typesOf = (h) => h.eventLog.list().map((event) => event.type)

test('runtime.turn.complete_deliverable', async () => {
  const h = setup({ replies: [
    toolCall('write_file', { path: 'app.txt', content: 'neu\n' }),
    { content: JSON.stringify(contract()) },
  ] })
  const outcome = await h.run()
  eq(outcome.jobId, 'j1')
  eq(outcome.state, 'complete')
  eq(outcome.exit, 0)
  ok(typeof outcome.deliverableId === 'string' && outcome.deliverableId.startsWith('dlv-'))
  const job = h.store.getJob('j1')
  eq(job.state, 'complete')
  eq(job.exit, 0)
  eq(job.result.contract.role, 'editor')
  eq(job.result.skillFindings, [])
  eq(job.result.provider, { providerId: 'testprov', model: 'test-model', keyName: 'TEST_KEY' })
  eq(job.result.attempts, [])
  includes(typesOf(h), 'provider.resolved')
  eq(job.deliverable.status, 'complete')
  eq(job.deliverable.files, ['app.txt'])
  includes(job.deliverable.patch, '--- a/app.txt')
  includes(job.deliverable.patch, '+neu')
  includes(job.deliverable.patch, '-alt')
  eq(job.deliverable.report.summary, contract().summary)
  eq(job.deliverable.report.changes, [{ file: 'app.txt', reason: 'Neuer Inhalt laut Auftrag.' }])
  const types = typesOf(h)
  eq(types[0], 'job.started')
  includes(types, 'delivery.created')
  eq(types[types.length - 1], 'job.completed')
  eq(h.eventLog.list().map((event) => event.seq), h.eventLog.list().map((_, index) => index + 1))
  eq(h.llm.calls.length, 2)
  eq(h.llm.calls[0].tools.map((entry) => entry.function.name), ['list_files', 'read_file', 'write_file'])
  eq(h.llm.calls[0].model, 'test-model')
  eq(h.llm.calls[0].apiKey, 'test-key')
  ok(h.llm.calls[1].messages.some((msg) => msg.role === 'tool' && msg.content.includes('"written":true')), 'Werkzeugantwort ging an das Modell')
  const selected = h.skillEngine.select({ role: 'editor', text: 'Schreibe app.txt neu.', stage: 'implement' })
  eq(h.eventLog.list().filter((event) => event.type === 'skill.activated').map((event) => event.payload.skillId), selected.map((skill) => skill.id))
  const progress = h.store.listSkillProgress('editor')
  eq(progress.length, selected.length)
  ok(progress.every((entry) => entry.xp === 10 && entry.level === 1))
  eq(h.eventLog.list().filter((event) => event.type === 'skill.learned').length, selected.length)
  const system = h.llm.calls[0].messages[0].content
  ok(system.includes(selected[0].id), 'Skill-Anleitung steckt im Systemprompt')
  notOk(system.includes('{{"Skillinhalt"}}'))
  notOk(system.includes('{{auftrag}}'))
  h.cleanup()
})

test('runtime.turn.no_change_no_deliverable', async () => {
  const h = setup({ replies: [{ content: JSON.stringify(contract({ tests: [], changeReasons: {} })) }] })
  const outcome = await h.run()
  eq(outcome.state, 'complete')
  eq(outcome.exit, 0)
  eq(outcome.deliverableId, null)
  eq(h.store.getJob('j1').deliverable, null)
  notOk(typesOf(h).includes('delivery.created'))
  h.cleanup()
})

test('runtime.turn.skill_findings_downgrade', async () => {
  // Validator-Befund kippt complete auf complete_with_warnings; Pruefling ist
  // ein eigener Guard, weil diff-guard nur noch Anleitung ist.
  const guard = normalizeSkill({ id: 'needs-proof', name: 'Needs Proof', source: 'builtin', validators: [{ type: 'requires_fields', fields: ['proofX'] }] })
  const skillEngine = { select: () => [guard], run: (selected, output) => runValidators(selected, output) }
  const h = setup({ goal: 'Bitte eine Datei mit Diff aendern.', replies: [{ content: JSON.stringify(contract()) }], skillEngine })
  const outcome = await h.run()
  eq(outcome.state, 'complete_with_warnings')
  eq(outcome.exit, 0)
  const job = h.store.getJob('j1')
  eq(job.result.contract.status, 'complete')
  ok(job.result.skillFindings.length > 0, 'Skill-Befund ist vorhanden')
  eq(job.result.skillFindings[0].skill, 'needs-proof')
  eq(job.result.skillFindings[0].code, 'field_missing')
  eq(job.result.skillFindings[0].detail, 'proofX')
  eq(job.deliverable, null, 'ohne Dateiaenderung entsteht keine Lieferung')
  const completed = h.eventLog.list().find((event) => event.type === 'job.completed')
  eq(completed.payload.state, 'complete_with_warnings')
  ok(h.store.listSkillProgress('editor').every((entry) => entry.xp === 6))
  h.cleanup()
})


test('runtime.turn.no_key_exit_3', async () => {
  const h = setup({ replies: [{ content: JSON.stringify(contract()) }], settings: { provider: 'testprov', getValues: () => [] } })
  const outcome = await h.run()
  eq(outcome.state, 'failed')
  eq(outcome.exit, 3)
  eq(h.store.getJob('j1').result.code, 'no_key')
  eq(h.llm.calls.length, 0)
  eq(typesOf(h).at(-1), 'job.failed')
  notOk(typesOf(h).includes('skill.learned'))
  eq(h.store.listSkillProgress('editor'), [])
  h.cleanup()
})

test('runtime.turn.unknown_role_exit_97', async () => {
  const h = setup({ role: 'gibt-es-nicht', replies: [{ content: JSON.stringify(contract()) }] })
  const outcome = await h.run()
  eq(outcome.state, 'failed')
  eq(outcome.exit, 97)
  eq(h.store.getJob('j1').result.code, 'unknown_role')
  eq(h.llm.calls.length, 0)
  eq(typesOf(h), ['job.started', 'job.failed'])
  h.cleanup()
})

test('runtime.turn.contract_unparseable_95', async () => {
  const h = setup({ replies: [{ content: 'Ich bin fertig, aber ohne JSON.' }] })
  const outcome = await h.run()
  eq(outcome.state, 'failed')
  eq(outcome.exit, 95)
  eq(h.store.getJob('j1').result.code, 'contract_invalid')
  eq(typesOf(h).at(-1), 'job.failed')
  h.cleanup()
})

test('runtime.turn.contract_invalid_95', async () => {
  const h = setup({ replies: [{ content: '```json\n{"role":"editor","status":"complete"}\n```' }] })
  const outcome = await h.run()
  eq(outcome.state, 'failed')
  eq(outcome.exit, 95)
  const result = h.store.getJob('j1').result
  ok(Array.isArray(result.errors) && result.errors.length > 0)
  ok(result.errors.some((entry) => entry.code === 'summary_missing'))
  h.cleanup()
})

test('runtime.turn.blocked_exit_96', async () => {
  const reply = contract({ status: 'blocked', blockedReason: 'Werkstatt verschlossen.', tests: [], changeReasons: {} })
  const h = setup({ replies: [{ content: JSON.stringify(reply) }] }); const outcome = await h.run()
  eq(outcome.state, 'blocked')
  eq(outcome.exit, 96)
  eq(typesOf(h).at(-1), 'job.blocked')
  eq(h.eventLog.list().at(-1).payload, { state: 'blocked' })
  h.cleanup()
})

test('runtime.turn.partial_exit_96', async () => {
  const reply = contract({ status: 'partial', missingInput: 'Mehr Kontext noetig.', tests: [], changeReasons: {} })
  const h = setup({ replies: [{ content: JSON.stringify(reply) }] }); const outcome = await h.run()
  eq(outcome.state, 'partial')
  eq(outcome.exit, 96)
  eq(typesOf(h).at(-1), 'job.waiting')
  ok(h.store.listSkillProgress('editor').every((entry) => entry.xp === 2))
  h.cleanup()
})

test('runtime.turn.provider_error_exit_90', async () => {
  const h = setup({ replies: [new RuntimeError('provider_unavailable', 'Anbieter aus', { exit: 90 })] })
  const outcome = await h.run()
  eq(outcome.state, 'failed')
  eq(outcome.exit, 90)
  eq(h.store.getJob('j1').result.code, 'provider_unavailable')
  h.cleanup()
})

test('runtime.turn.max_steps_contract_invalid', async () => {
  const h = setup({
    settings: { maxSteps: 2 },
    replies: [
      toolCall('list_files', {}, 'c1'),
      toolCall('list_files', {}, 'c2'),
      { content: JSON.stringify(contract()) },
    ],
  })
  const outcome = await h.run()
  eq(outcome.state, 'failed')
  eq(outcome.exit, 95)
  eq(h.llm.calls.length, 2)
  eq(h.store.getJob('j1').result.code, 'contract_invalid')
  ok(h.llm.calls[1].messages.some((msg) => msg.role === 'tool'))
  h.cleanup()
})

test('runtime.turn.tool_error_goes_to_model', async () => {
  const h = setup({
    replies: [
      toolCall('zauber', { x: 1 }, 'c1'),
      { content: JSON.stringify(contract({ tests: [], changeReasons: {} })) },
    ],
  })
  const outcome = await h.run()
  eq(outcome.state, 'complete')
  eq(outcome.exit, 0)
  const toolMessage = h.llm.calls[1].messages.find((msg) => msg.role === 'tool')
  ok(toolMessage, 'Fehlerantwort ging als Werkzeug-Nachricht zurueck')
  includes(toolMessage.content, 'unbekannt')
  includes(toolMessage.content, 'tool_unknown')
  h.cleanup()
})

test('runtime.turn.max_three_skills', async () => {
  const real = createSkillEngine({ libraryDir, rolesDir })
  const seen = []
  const spy = {
    list: () => real.list(),
    resolve: (ref) => real.resolve(ref),
    reload: () => real.reload(),
    run: (skills, output, opts) => real.run(skills, output, opts),
    select: (context, opts) => {
      const picked = real.select(context, opts)
      seen.push({ context, picked })
      return picked
    },
  }
  const goal = 'diff patch beleg evidence bericht contract output vertrag'
  const h = setup({ goal, skillEngine: spy, replies: [{ content: JSON.stringify(contract({ tests: [], changeReasons: {} })) }] })
  const outcome = await h.run()
  eq(outcome.state, 'complete')
  eq(seen.length, 1)
  eq(seen[0].context, { role: 'editor', text: goal, stage: 'implement' })
  eq(seen[0].picked.length, 3)
  const activated = h.eventLog.list().filter((event) => event.type === 'skill.activated').map((event) => event.payload.skillId)
  eq(activated, seen[0].picked.map((skill) => skill.id))
  const prompt = h.llm.calls[0].messages.map((msg) => msg.content).join('\n')
  for (const skill of seen[0].picked) ok(prompt.includes(`### Skill ${skill.id}`), `Hinweis fuer ${skill.id} fehlt im Prompt`)
  h.cleanup()
})

test('runtime.turn.write_only_editor', async () => {
  const reply = contract({ role: 'crosscheck', verdict: 'pass', findings: [], tests: [], changeReasons: {} })
  const h = setup({
    role: 'crosscheck',
    replies: [toolCall('write_file', { path: 'app.txt', content: 'neu\n' }, 'c1'), { content: JSON.stringify(reply) }],
  })
  const outcome = await h.run()
  eq(outcome.state, 'complete')
  eq(outcome.exit, 0)
  eq(outcome.deliverableId, null)
  eq(h.llm.calls[0].tools.map((entry) => entry.function.name), ['list_files', 'read_file'])
  const toolMessage = h.llm.calls[1].messages.find((msg) => msg.role === 'tool')
  ok(toolMessage && toolMessage.content.includes('tool_forbidden'), 'Schreibversuch wird als tool_forbidden abgewiesen')
  eq(fs.readFileSync(path.join(h.dir, 'app.txt'), 'utf8'), 'alt\n')
  const job = h.store.getJob('j1')
  eq(job.deliverable, null)
  notOk(typesOf(h).includes('delivery.created'))
  eq(job.result.provider, { providerId: 'testprov', model: 'test-model', keyName: 'TEST_KEY' })
  eq(job.result.attempts, [])
  h.cleanup()
})

test('runtime.turn.contract_role_case_normalized', async () => {
  const reply = contract({ role: ' Editor ', tests: [], changeReasons: {} })
  const h = setup({ replies: [{ content: JSON.stringify(reply) }] }); const outcome = await h.run()
  eq(outcome.state, 'complete')
  eq(outcome.exit, 0)
  eq(h.store.getJob('j1').result.contract.role, 'editor')
  h.cleanup()
})
test('runtime.turn.contract_null_handoff_normalized', async () => {
  const reply = contract({ tests: [], changeReasons: {} })
  reply.board.handoff = null
  const h = setup({ replies: [{ content: JSON.stringify(reply) }] }); const outcome = await h.run()
  eq(outcome.state, 'complete')
  eq(outcome.exit, 0)
  eq(h.store.getJob('j1').result.contract.board.handoff, '')
  h.cleanup()
})
test('runtime.turn.contract_boolean_checked_normalized', async () => {
  const reply = contract({ tests: [], changeReasons: {} })
  reply.board.checked = true
  const h = setup({ replies: [{ content: JSON.stringify(reply) }] }); const outcome = await h.run()
  eq(outcome.state, 'complete')
  eq(outcome.exit, 0)
  eq(h.store.getJob('j1').result.contract.board.checked, ['checked'])
  h.cleanup()
})
test('runtime.turn.contract_string_checked_normalized', async () => {
  const reply = contract({ tests: [], changeReasons: {} })
  reply.board.checked = '  Datei gelesen.  '
  const h = setup({ replies: [{ content: JSON.stringify(reply) }] }); const outcome = await h.run()
  eq(outcome.state, 'complete')
  eq(outcome.exit, 0)
  eq(h.store.getJob('j1').result.contract.board.checked, ['Datei gelesen.'])
  h.cleanup()
})
test('runtime.turn.contract_braces_in_prose', async () => {
  const reply = contract({ tests: [], changeReasons: {} })
  const content = `Hinweis {kein JSON} und Beispiel {"role":"editor","status":"complete"} vorab.\n${JSON.stringify(reply)}\nEnde.`
  const h = setup({ replies: [{ content }] })
  const outcome = await h.run()
  eq(outcome.state, 'complete')
  eq(outcome.exit, 0)
  eq(h.store.getJob('j1').result.contract.role, 'editor')
  h.cleanup()
})
test('runtime.turn.contract_stage_name_role_normalized', async () => {
  const reply = contract({ role: 'final-gate', tests: [], changeReasons: {} })
  const h = setup({ role: 'gate', replies: [{ content: JSON.stringify(reply) }] })
  const outcome = await h.run()
  eq(outcome.state, 'complete')
  eq(outcome.exit, 0)
  eq(h.store.getJob('j1').result.contract.role, 'gate')
  h.cleanup()
})

test('runtime.turn.xp_level_up_events', async () => {
  const real = createSkillEngine({ libraryDir, rolesDir })
  const goal = 'Schreibe app.txt neu.'
  const selected = real.select({ role: 'editor', text: goal, stage: 'implement' })
  eq(selected.length, 3)
  const h = setup({ goal, skillEngine: real, replies: [{ content: JSON.stringify(contract({ tests: [], changeReasons: {} })) }] })
  h.store.setSkillProgress('editor', selected[0].id, { xp: 75, level: 2 })
  h.store.setSkillProgress('editor', selected[1].id, { xp: 20, level: 1 })
  const outcome = await h.run()
  eq(outcome.state, 'complete')
  const rows = h.store.listSkillProgress('editor')
  const byId = Object.fromEntries(rows.map((entry) => [entry.skillId, entry]))
  eq(byId[selected[0].id], { role: 'editor', skillId: selected[0].id, xp: 85, level: 3 })
  eq(byId[selected[1].id], { role: 'editor', skillId: selected[1].id, xp: 30, level: 2 })
  eq(byId[selected[2].id], { role: 'editor', skillId: selected[2].id, xp: 10, level: 1 })
  const upgraded = h.eventLog.list().find((event) => event.type === 'skill.upgraded' && event.payload.skillId === selected[0].id)
  ok(upgraded, 'Level-up-Ereignis fuer den Skill fehlt')
  eq(upgraded.payload, { skillId: selected[0].id, role: 'editor', level: 3, xp: 85 })
  const roleUp = h.eventLog.list().find((event) => event.type === 'progression.level_up')
  eq(roleUp.payload, { role: 'editor', level: 2 })
  h.cleanup()
})

test('runtime.turn.tool_rules_name_write_and_check', () => {
  // Schreibrecht und run_check-Ziel bleiben ehrlich benannt; Weglassen waere ein stilles Privileg.
  ok(CONTRACT_RULES.includes('write_file (nur editor)'), 'write_file bleibt an editor gebunden')
  ok(CONTRACT_RULES.includes('run_check (gate und test-agent'), 'run_check nennt gate und test-agent')
  ok(CONTRACT_RULES.includes('freigegebene Testdatei'), 'run_check bleibt auf die Pruefliste beschraenkt')
  ok(buildMessages({ rolePrompt: 'Prompt', goal: 'Ziel', selected: [] })[0].content.includes('run_check'), 'Regeln landen in der Nachricht')
})
