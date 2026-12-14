// E2E des Test-Harness: die vier Eigenschaften, mit echten Prozessen und
// Dateien statt mit Funktionsaufrufen allein.
//
// 1. Taktung: jede geplante Suite bekommt ihre Grenze aus `suiteBudget` —
//    auch Tiefen- und separierte Teile, kein festes Fenster je Zeile.
// 2. Tempo nach Schwierigkeit: die Grenze waechst mit der gemessenen Dauer,
//    leichte Teile sind frueh fertig, schwere bekommen entsprechend mehr.
// 3. Sperre ohne Warteschlange: ein zweiter Halter wird sofort abgewiesen,
//    ein toter Halter wird uebernommen (`tryAcquireFileLock`).
// 4. Wiederaufnahme: ein Kindprozess schreibt Resume-Stand und stirbt mit
//    Exit 130 ohne Aufraeumen; der Elternprozess liest den Stand und faehrt
//    nur die offenen Teile weiter (`pendingAfterResume`).
//
// Die Freigabe-Eigenschaften (Auto-Freigabe im Workspace, Agenten-Freigabe)
// laeuft der echte Daemon in `edit-approval.mjs` gegen HTTP.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRunner } from './harness.mjs'
import { measuredFallbackMs, suiteBudget } from './budgets.mjs'
import { NATIVE_SUITES, ROTATION_EST_MS, SELF_SUITES } from './suites.mjs'
import { effectiveJobs, pendingAfterResume, shouldRetrySpawn } from './runner-gate.mjs'
import { readResumeState, resumeStatePath, tryAcquireFileLock, writeResumeState } from './run-load.mjs'

const { ok, done } = createRunner()
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-harness-e2e-'))
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

try {
  // --- 1+2. Taktung und Tempo ---------------------------------------------
  const fallback = measuredFallbackMs([
    ...NATIVE_SUITES.map((suite) => suite.estMs),
    ...SELF_SUITES.map((suite) => suite.estMs),
    ...Object.values(ROTATION_EST_MS),
  ])
  const unmeasured = [...NATIVE_SUITES, ...SELF_SUITES].filter((suite) => !(suite.estMs > 0))
  ok('harness.every_suite_takted', [...NATIVE_SUITES, ...SELF_SUITES].every((suite) => suiteBudget(suite.estMs, fallback) > 0),
    `${NATIVE_SUITES.length + SELF_SUITES.length} Suiten, Fallback ${fallback} ms`)
  ok('harness.no_fixed_timeout_field', [...NATIVE_SUITES, ...SELF_SUITES].every((suite) => suite.timeoutMs === undefined),
    'kein timeoutMs-Fenster in der Registry')
  ok('harness.tempo_scales_with_measured', suiteBudget(100, fallback) < suiteBudget(100000, fallback) && suiteBudget(100000, fallback) === 200000,
    `${suiteBudget(100, fallback)} ms gegen ${suiteBudget(100000, fallback)} ms`)
  ok('harness.unmeasured_uses_median', unmeasured.every((suite) => suiteBudget(suite.estMs, fallback) === fallback * 2),
    `${unmeasured.length} ohne Messung, Median ${fallback} ms`)

  // --- 3. Sperre: Warteschlange 0 -----------------------------------------
  const lockFile = path.join(TMP, 'held.lock')
  const holderScript = `
    import { tryAcquireFileLock } from ${JSON.stringify(new URL('./run-load.mjs', import.meta.url).href)}
    import fs from 'node:fs'
    const held = tryAcquireFileLock(${JSON.stringify(lockFile)})
    if (!held.ok) process.exit(3)
    fs.writeFileSync(${JSON.stringify(path.join(TMP, 'ready'))}, String(process.pid))
    setInterval(() => {}, 1000)
  `
  const holder = spawn(process.execPath, ['--input-type=module', '-e', holderScript], { cwd: ROOT, stdio: 'ignore' })
  try {
    for (let i = 0; i < 50 && !fs.existsSync(path.join(TMP, 'ready')); i += 1) await sleep(100)
    const started = Date.now()
    const second = tryAcquireFileLock(lockFile)
    const waited = Date.now() - started
    ok('harness.lock_denied_without_wait', second.ok === false && second.holder?.pid === holder.pid && waited < 1000,
      `zweiter Versuch nach ${waited} ms abgewiesen (kein Warten)`)
  } finally {
    holder.kill('SIGKILL')
    await sleep(300)
  }
  const takeover = tryAcquireFileLock(lockFile)
  ok('harness.lock_dead_holder_taken_over', takeover.ok === true, 'toter Halter, Sperre uebernommen')
  takeover.release?.()

  // --- 4. Wiederaufnahme nach Absturz --------------------------------------
  const resumeFile = path.join(TMP, 'resume.json')
  ok('harness.resume_path_is_temp_not_tree', resumeStatePath('gate', ROOT).startsWith(os.tmpdir()),
    resumeStatePath('gate', ROOT))
  const crashScript = `
    import { writeResumeState } from ${JSON.stringify(new URL('./run-load.mjs', import.meta.url).href)}
    writeResumeState(${JSON.stringify(resumeFile)}, {
      mode: 'gate',
      startedAt: new Date().toISOString(),
      done: { suiteA: { key: 'suiteA', pass: 3, at: new Date().toISOString() } },
    })
    process.exit(130)
  `
  const crashed = spawn(process.execPath, ['--input-type=module', '-e', crashScript], { cwd: ROOT, stdio: 'ignore' })
  const crashExit = await new Promise((resolve) => crashed.on('close', resolve))
  const resumed = readResumeState(resumeFile)
  const pending = resumed ? pendingAfterResume(['suiteA', 'suiteB', 'suiteC'], Object.keys(resumed.done)) : []
  ok('harness.resume_after_crash', crashExit === 130 && resumed?.done?.suiteA?.pass === 3 && JSON.stringify(pending) === JSON.stringify(['suiteB', 'suiteC']),
    `Exit ${crashExit}, offen: ${pending.join(', ')}`)

  // --- Ausweichen bei paralleler Arbeit -----------------------------------
  // Fremde Laeufe kosten diesen Lauf Worker statt die Maschine zu bremsen:
  // je fremdem Lauf einer weniger, nie unter 1, ohne fremde Laeufe unveraendert.
  ok('harness.yield_reduces_workers', effectiveJobs(4, 0) === 4 && effectiveJobs(4, 2) === 2 && effectiveJobs(2, 5) === 1 && effectiveJobs(1, 3) === 1,
    `4/0=${effectiveJobs(4, 0)}, 4/2=${effectiveJobs(4, 2)}, 2/5=${effectiveJobs(2, 5)}`)

  // --- Retry-Regel als Teil des Harnesses ----------------------------------
  ok('harness.no_retry_under_load', shouldRetrySpawn({ status: 3221225794, stdout: '', stderr: '' }, 1) === false
    && shouldRetrySpawn({ status: 3221225794, stdout: '', stderr: '' }, 0) === true)
} catch (error) {
  ok('harness.exception', false, String(error?.stack || error).slice(0, 400))
} finally {
  fs.rmSync(TMP, { recursive: true, force: true })
}

process.exitCode = done('harness-e2e') ? 0 : 1
