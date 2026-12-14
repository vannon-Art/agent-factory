// Eigentest der Rotation-Mechanik: SQLite-Zähler, Fortschritt nur nach Erfolg,
// ungültiger Override und Reproduktion ohne State. Die Fälle selbst laufen in
// rotation.mjs; hier wird nur der Rahmen geprüft, der sonst ungetestet wäre.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const runner = path.join(here, 'rotation.mjs')
const dir = mkdtempSync(path.join(os.tmpdir(), 'factory-rotation-state-'))
const state = path.join(dir, 'state.db')
const env = { ...process.env, FACTORY_TEST_STATE: state }

function run(extra = {}) {
  return spawnSync(process.execPath, [runner], {
    env: { ...env, ...extra },
    encoding: 'utf8',
    timeout: 30000,
  })
}

function counter(file = state) {
  const db = new DatabaseSync(file, { readOnly: true })
  try { return Number(db.prepare('SELECT idx FROM rotation WHERE id = 1').get()?.idx) } finally { db.close() }
}

let failed = false
try {
  const first = run()
  assert.equal(first.status, 0, first.stderr || first.stdout)
  assert.equal(counter(), 1, 'Zähler nach dem ersten Lauf')
  const second = run()
  assert.equal(second.status, 0, second.stderr || second.stdout)
  assert.equal(counter(), 2, 'Zähler nach dem zweiten Lauf')

  const pinned = run({ FACTORY_TEST_CASE: '0' })
  assert.equal(pinned.status, 0, pinned.stderr || pinned.stdout)
  assert.equal(counter(), 2, 'Override darf den Zähler nicht verändern')

  const invalid = run({ FACTORY_TEST_CASE: '99' })
  assert.equal(invalid.status, 1, 'ungültiger Override muss rot sein')
  assert.match(invalid.stderr + invalid.stdout, /FACTORY_TEST_CASE/)

  const corrupt = path.join(dir, 'corrupt.db')
  writeFileSync(corrupt, 'das ist keine SQLite-Datei')
  const broken = run({ FACTORY_TEST_STATE: corrupt })
  assert.notEqual(broken.status, 0, 'korrupter State muss sichtbar fehlschlagen')
  assert.match(broken.stderr + broken.stdout, /Rotation-State unlesbar|database/i)

  // Jeder neue Fall muss ueber den bestehenden Fehler-Hook gezielt rot werden.
  const newCases = ['session-budget-rebudget', 'compression-rebudget', '429-fallback-persisted']
  for (const caseId of newCases) {
    const forced = run({ FACTORY_TEST_CASE_ID: caseId, FACTORY_TEST_FAIL_CASE: caseId })
    assert.equal(forced.status, 1, `${caseId} wurde durch den Hook nicht rot`)
    assert.match(forced.stdout, new RegExp(`FAIL  rotation\\.${caseId}`))
  }

  // Ein absichtlich roter Fall wird nicht verbraucht: der nächste Lauf zieht ihn erneut.
  const failureState = path.join(dir, 'failure.db')
  const failedRun = run({ FACTORY_TEST_STATE: failureState, FACTORY_TEST_FAIL_CASE: 'routing-hot-peak-pinned' })
  assert.equal(failedRun.status, 1, 'erzwungener Fehler muss rot sein')
  assert.equal(counter(failureState), 0, 'roter Fall darf den Zähler nicht verschieben')
  const repeat = run({ FACTORY_TEST_STATE: failureState })
  assert.equal(repeat.status, 0, repeat.stderr || repeat.stdout)
  assert.equal(counter(failureState), 1, 'Wiederholung muss den Zähler erst nach Erfolg verschieben')
  assert.match(repeat.stdout, /rotation\.routing-hot-peak-pinned/, 'roter Fall wurde nicht wiederholt')

  console.log('PASS  rotation.state_counter — 1 -> 2, Override unverändert')
  console.log('PASS  rotation.state_override — ungültiger Fall exit 1')
  console.log('PASS  rotation.state_failure — roter Fall bleibt stehen und wird wiederholt')
  console.log('PASS  rotation.state_corrupt — kaputter State exit ungleich 0, kein stiller Fall 0')
  console.log('PASS  rotation.failure_hook — drei neue Fälle gezielt rot')
  console.log('      Schichten: SQLite-State + Prozessgrenze + Runner-CLI + Fehler-Hook')
} catch (error) {
  failed = true
  console.log(`FAIL  rotation.state — ${error.message}`)
} finally {
  // Testaufbau: Fehler absichtlich ignoriert
  try { rmSync(dir, { recursive: true, force: true }) } catch {}
}
process.exitCode = failed ? 1 : 0
