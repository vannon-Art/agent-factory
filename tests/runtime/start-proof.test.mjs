// Pflichtfaelle fuer das Abnahme-Gate mit echtem Start: lauffaehige Programme
// brauchen Start, saubere Konsole, Screenshot/Aufnahme und bewegte Kernfunktion.
// read_file und node --check sind Datei-/Syntaxpruefung und kein Laufbeweis.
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
import { isRunnableProgram, validateStartProof } from '../../factory/runtime/start-proof.mjs'
import { TEST_PROVIDER, contract, scriptedLlm, testKeys, toolCall } from './fake.mjs'

export const required = [
  'runtime.start_proof.runnable_detection',
  'runtime.start_proof.validator_rejects_file_or_syntax_checks',
  'runtime.start_proof.missing_proof_is_unverified_not_complete',
  'runtime.start_proof.real_start_proof_is_verified_complete',
]

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const rolesDir = path.join(ROOT, 'factory/roles')
const libraryDir = path.join(ROOT, 'factory/skill')
const reply = (value) => ({ content: JSON.stringify(value) })
const board = (over = {}) => ({
  state: 'done', summary: 'Auftrag abgeschlossen.', openTasks: [], knownIssues: [], checked: [], handoff: '', ...over,
})
const validProof = (over = {}) => ({
  started: true, consoleErrors: [], screenshot: 'evidence/run-1.png',
  motion: { observed: true, detail: 'Kampf laeuft automatisch, Fortschritt steigt von Welle 1 auf 2.' }, ...over,
})
const editorGameContract = (over = {}) => contract({
  role: 'editor', summary: 'Das Spiel in index.html wurde gebaut und gestartet.',
  evidence: ['index.html:1 geladen, Konsole leer'],
  tests: [{ name: 'smoke', status: 'passed', evidence: 'Browserlauf ohne Fehler' }],
  changeReasons: { 'index.html': 'Neues lauffaehiges Spiel.' },
  board: board({ checked: ['index.html'] }), ...over,
})

function makeEnv({ replies = [], files = {} } = {}) {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-start-'))
  const dir = path.join(baseDir, 'workspace')
  const targetDir = path.join(baseDir, 'target')
  fs.mkdirSync(dir, { recursive: true })
  fs.mkdirSync(targetDir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'app.txt'), 'alt\n')
  for (const [rel, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true })
    fs.writeFileSync(path.join(dir, rel), content)
  }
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
    store, eventLog, llm, runtime,
    cleanup: () => { store.close(); fs.rmSync(baseDir, { recursive: true, force: true }) },
  }
}

test('runtime.start_proof.runnable_detection', () => {
  for (const file of ['index.html', 'src/main.js', 'src/coreLoop.js', 'game/board.js', 'coreLoop.js', 'pieces.js', 'app.jsx']) {
    ok(isRunnableProgram([file]), file)
  }
  for (const file of ['app.txt', 'tests/cli-test.mjs', 'package.json', 'README.md', 'docs/plan.md']) {
    notOk(isRunnableProgram([file]), file)
  }
  ok(isRunnableProgram({ 'src/game.mjs': 'x' }))
  notOk(isRunnableProgram([]))
})

test('runtime.start_proof.validator_rejects_file_or_syntax_checks', () => {
  const missing = validateStartProof(null)
  notOk(missing.ok)
  eq(missing.status, 'UNVERIFIED')
  ok(missing.errors.some((entry) => entry.code === 'start_proof_missing'))
  for (const method of ['read_file', 'node --check', 'syntax']) {
    const check = validateStartProof(validProof({ method }))
    notOk(check.ok, method)
    eq(check.status, 'UNVERIFIED')
    ok(check.errors.some((entry) => entry.code === 'not_a_run_proof'), method)
  }
  notOk(validateStartProof(validProof({ started: false })).ok)
  const errors = validateStartProof(validProof({ consoleErrors: ['TypeError: board is undefined'] }))
  ok(errors.errors.some((entry) => entry.code === 'console_errors_present'))
  notOk(validateStartProof(validProof({ screenshot: 'evidence/run-1.txt' })).ok)
  notOk(validateStartProof(validProof({ screenshot: '', recording: '' })).ok)
  notOk(validateStartProof(validProof({ motion: { observed: false, detail: 'nichts passiert' } })).ok)
  const good = validateStartProof(validProof())
  ok(good.ok)
  eq(good.status, 'VERIFIED')
  ok(validateStartProof(validProof({ consoleErrors: undefined, console: { errors: [] }, recording: 'evidence/run-1.webm' })).ok)
})

test('runtime.start_proof.missing_proof_is_unverified_not_complete', async () => {
  const h = makeEnv({ replies: [
    toolCall('write_file', { path: 'index.html', content: '<canvas id="game"></canvas>\n' }, 'c1'),
    reply(editorGameContract({ startProof: { started: true, consoleErrors: [], screenshot: 'evidence/run.png', motion: { observed: true, detail: 'Kampf laeuft.' }, method: 'read_file' } })),
  ] })
  try {
    const job = h.runtime.submitJob({ role: 'editor', goal: 'Baue ein lauffaehiges Spiel in index.html.' })
    const outcome = await h.runtime.runNext()
    eq(outcome.state, 'partial')
    eq(outcome.exit, 96)
    const stored = h.store.getJob(job.id)
    eq(stored.result.startProofStatus, 'UNVERIFIED')
    ok(stored.result.startProofErrors.some((entry) => entry.code === 'not_a_run_proof'))
    ok(stored.result.skillFindings.some((entry) => entry.code === 'start_proof_missing'))
    ok(stored.deliverable)
    eq(stored.deliverable.status, 'partial')
    eq(stored.deliverable.verification, 'UNVERIFIED')
  } finally { h.cleanup() }
})

test('runtime.start_proof.real_start_proof_is_verified_complete', async () => {
  const h = makeEnv({ replies: [
    toolCall('write_file', { path: 'index.html', content: '<canvas id="game"></canvas>\n' }, 'c1'),
    reply(editorGameContract({ startProof: validProof() })),
  ] })
  try {
    const job = h.runtime.submitJob({ role: 'editor', goal: 'Baue ein lauffaehiges Spiel in index.html.' })
    const outcome = await h.runtime.runNext()
    eq(outcome.state, 'complete')
    eq(outcome.exit, 0)
    const stored = h.store.getJob(job.id)
    eq(stored.result.startProofStatus, 'VERIFIED')
    eq(stored.result.startProofErrors, [])
    ok(stored.deliverable)
    eq(stored.deliverable.status, 'complete')
    eq(stored.deliverable.verification, 'VERIFIED')
    ok(stored.deliverable.id.startsWith('dlv-'), stored.deliverable.id)
  } finally { h.cleanup() }
})
