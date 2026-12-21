// Pflichtfall fuer das Kontext-Sparen am Vertrag: die Prompt-Vorgabe verlangt
// kompaktes JSON, und die mechanische Normalisierung entschaerft Textwerte
// (doppelte Leerzeichen, Zeilenumbrueche), ohne Zahlen, Wahrheitswerte oder
// Struktur anzutasten.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk, includes } from '../helpers/harness.mjs'
import { compactContractValue, compactText, extractContract } from '../../factory/runtime/contract-extract.mjs'
import { CONTRACT_RULES, runTurn } from '../../factory/runtime/turn.mjs'
import { createStore } from '../../factory/runtime/store.mjs'
import { createWorkspace } from '../../factory/runtime/workspace.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { TEST_PROVIDER, contract, scriptedLlm, testKeys, toolCall } from './fake.mjs'

export const required = [
  'runtime.contract_compact.normalization_and_rule',
  'runtime.contract_compact.evidence_normalized',
  'runtime.contract_compact.extract_prefers_contract',
  'runtime.turn.change_reasons_missing_95',
  'runtime.turn.diff_guard_accepts_change_reasons',
]

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

function setup({ replies = [], goal = 'Schreibe app.txt neu.' } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-turn-reasons-'))
  fs.writeFileSync(path.join(dir, 'app.txt'), 'alt\n')
  const store = createStore({ file: ':memory:' })
  const job = store.createJob({ id: 'j1', role: 'editor', goal, now: 1000 })
  store.claimNextJob({ now: 1001 })
  const eventLog = createEventLog({ now: () => 2000 })
  const workspace = createWorkspace({ root: dir })
  const skillEngine = createSkillEngine({ libraryDir: path.join(ROOT, 'factory/skill'), rolesDir: path.join(ROOT, 'factory/roles') })
  const llm = scriptedLlm(replies)
  let clock = 5000
  return {
    store, eventLog, run: () => runTurn({
      job, settings: { providers: [TEST_PROVIDER], env: {}, getValues: testKeys(), maxSteps: 5, timeoutMs: 1000 },
      store, eventLog, workspace, skillEngine, llm, rolesDir: path.join(ROOT, 'factory/roles'), now: () => (clock += 1),
    }),
    cleanup: () => { store.close(); fs.rmSync(dir, { recursive: true, force: true }) },
  }
}

test('runtime.turn.change_reasons_missing_95', async () => {
  const h = setup({
    replies: [
      toolCall('write_file', { path: 'app.txt', content: 'neu\n' }),
      { content: JSON.stringify(contract({ changeReasons: { 'anderes.txt': 'Nicht diese Datei.' } })) },
    ],
  })
  const outcome = await h.run()
  eq(outcome.state, 'failed')
  eq(outcome.exit, 95)
  const job = h.store.getJob('j1')
  eq(job.result.code, 'contract_invalid')
  eq(job.result.errors[0].code, 'change_reasons_missing')
  eq(job.result.errors[0].field, 'changeReasons')
  includes(job.result.errors[0].message, 'app.txt')
  eq(job.deliverable ?? null, null)
  notOk(h.eventLog.list().some((event) => event.type === 'delivery.created'))
  h.cleanup()
})

test('runtime.turn.diff_guard_accepts_change_reasons', async () => {
  const h = setup({
    goal: 'Bitte eine Datei mit Diff aendern.',
    replies: [
      toolCall('write_file', { path: 'app.txt', content: 'neu\n' }),
      { content: JSON.stringify(contract()) },
    ],
  })
  const outcome = await h.run()
  eq(outcome.state, 'complete')
  eq(outcome.exit, 0)
  eq(h.store.getJob('j1').result.skillFindings, [])
  ok(outcome.deliverableId, 'Lieferung entsteht mit echter Begruendung')
  h.cleanup()
})

test('runtime.contract_compact.normalization_and_rule', () => {
  ok(CONTRACT_RULES.includes('kompakt'), 'Prompt verlangt kompaktes JSON')
  ok(CONTRACT_RULES.includes('eine Zeile'), 'Prompt verlangt eine Zeile')
  ok(CONTRACT_RULES.includes('keine Einrueckung'), 'Prompt verbietet Einrueckung')
  eq(compactText('  a   b\n\nc  '), 'a b c')
  eq(compactText(42), 42)
  const raw = {
    role: 'editor',
    status: 'complete',
    summary: 'Zeile eins.\n\nZeile   zwei.',
    evidence: ['  pfad/a.js:12 —\n   Beleg  ', { path: 'x', note: ' ein\n zwei ' }],
    board: { state: 'done', summary: 'Fertig\n.', openTasks: [], knownIssues: [], checked: ['a', ' b '], handoff: ' Naechste\tSchritte ' },
    tests: [{ name: 'unit', status: 'passed', evidence: 'exit 0\n' }],
    weight: 3,
    ok: true,
    missing: null,
  }
  const compact = compactContractValue(raw)
  eq(compact.summary, 'Zeile eins. Zeile zwei.')
  eq(compact.evidence, ['pfad/a.js:12 — Beleg', { path: 'x', note: 'ein zwei' }])
  eq(compact.board.summary, 'Fertig .')
  eq(compact.board.checked, ['a', 'b'])
  eq(compact.board.handoff, 'Naechste Schritte')
  eq(compact.tests[0].evidence, 'exit 0')
  eq(compact.weight, 3)
  eq(compact.ok, true)
  eq(compact.missing, null)
  ok(compact.summary.length < raw.summary.length + 8, 'Normalisierung verkleinert den Text')
  const parsed = extractContract('{"role":"editor","status":"complete","summary":"Kurz und   knapp.","board":{"state":"done","summary":"Fertig.","openTasks":[],"knownIssues":[],"checked":[],"handoff":""}}')
  eq(compactContractValue(parsed).summary, 'Kurz und knapp.')
})

test('runtime.contract_compact.evidence_normalized', async () => {
  const base = contract({ tests: [], changeReasons: {} })
  const cases = [
    { value: 'tests/run.mjs:1 — gruen', expected: ['tests/run.mjs:1 — gruen'], state: 'complete' },
    { value: { path: 'app.txt', line: 1, note: 'gelesen' }, expected: [{ path: 'app.txt', line: 1, note: 'gelesen' }], state: 'complete' },
    { value: undefined, expected: [], state: 'complete_with_warnings' },
    { value: null, expected: [], state: 'complete_with_warnings' },
  ]
  for (const item of cases) {
    const raw = { ...base }
    if (item.value === undefined) delete raw.evidence
    else raw.evidence = item.value
    const h = setup({ replies: [{ content: JSON.stringify(raw) }] })
    const outcome = await h.run()
    eq(outcome.state, item.state, `evidence ${JSON.stringify(item.value)}`)
    const stored = h.store.getJob('j1').result
    eq(stored.contract.evidence, item.expected, 'Belege werden verlustfrei zur Liste')
    if (item.expected.length === 0) {
      ok(stored.skillFindings.length > 0, 'fehlende Belege landen im Guard-Pfad statt in Exit 95')
    }
    h.cleanup()
  }
})

test('runtime.contract_compact.extract_prefers_contract', () => {
  const real = JSON.stringify(contract({ tests: [], changeReasons: {}, summary: 'Echter Vertrag am Ende.' }))
  const noisy = `Analyse:\n\`\`\`json\n{"beispiel":{"status":"x"}}\n\`\`\`\n${real}`
  eq(extractContract(noisy).summary, 'Echter Vertrag am Ende.', 'Beispiel-Fence verdraengt den echten Vertrag nicht')
  const first = JSON.stringify(contract({ summary: 'Erster Vertrag.' }))
  const last = JSON.stringify(contract({ summary: 'Letzter Vertrag.' }))
  eq(extractContract(`\`\`\`json\n${first}\n\`\`\`\n${last}`).summary, 'Letzter Vertrag.')
  eq(extractContract('{"nur":"nebenobjekt"}'), { nur: 'nebenobjekt' })
  eq(extractContract('   '), null)
})
