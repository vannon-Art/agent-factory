// Prueft die Gate-Entscheidung ohne Prozessstart. Der wichtigste Fall ist der
// alte Fehler: Exit != 0, alle PASS-Zahlen stimmen, keine FAIL-Zeile — das darf
// niemals "pass" werden. Seit 13.12.2026 kommt der zweite dazu: ein fehlender
// Pflichtname ist rot, auch wenn die Summe zufaellig stimmt.
//
// Und der dritte: ein Lauf mit Skips ist nicht gruen. Frueher gab es dafuer die
// Zeile `GATE pass_with_environment_gaps`; sie machte aus vier nie gelaufenen
// Teilen einen gruenen Lauf. Jetzt ist die Antwort `incomplete`.
import assert from 'node:assert/strict'
import * as suites from './suites.mjs'
import { checkNames, decideGate, describeSkips, isCleanUnit, registryFaults, shouldRetrySpawn } from './runner-gate.mjs'
import { measuredFallbackMs, suiteBudget } from './budgets.mjs'
import { classifyRun } from '../lib/run-summary.mjs'
import { REQUIRED } from './checks.mjs'

const { NATIVE_SUITES, SELF_SUITES, ROTATION_CASES, SEPARATED_KEYS, SEPARATED_SUITES, selectSuites } = suites

let failed = false
function check(name, fn) {
  try {
    fn()
    console.log(`PASS  gate.${name}`)
  } catch (error) {
    failed = true
    console.log(`FAIL  gate.${name} — ${error.message}`)
  }
}

// a) Ein fehlender Pflichtname und Exit 1: rot, der Name steht in der Zeile.
check('missing_name_is_red', () => {
  const result = decideGate({ failed: true, missing: ['hooks'], hardExit: ['hooks'] })
  assert.equal(result.failed, true)
  assert.match(result.line, /^GATE {4}fail: hooks$/)
})

// b) Exit 1 ohne FAIL-Zeile.
check('exit_without_fail_line', () => {
  const result = decideGate({ failed: true, hardExit: ['e2e'] })
  assert.equal(result.failed, true)
  assert.match(result.line, /^GATE {4}fail: e2e$/)
})

// c) Kein Fehler, aber vier Skips. Das ist nicht gruen.
check('skip_is_incomplete_not_pass', () => {
  const skips = [
    { key: 'releaseApi', reason: 'chromium fehlt: Binary fehlt' },
    { key: 'responsive', reason: 'chromium fehlt: Systembibliotheken fehlen: libnss3' },
    { key: 'releaseLock', reason: 'chromium fehlt: Binary fehlt' },
    { key: 'poolUi', reason: 'chromium fehlt: Binary fehlt' },
  ]
  const result = decideGate({ failed: false, skipCount: skips.length, skips })
  assert.equal(result.failed, true)
  assert.match(result.line, /^GATE {4}incomplete: skip=4 \(/)
  assert.match(result.line, /chromium fehlt/)
})

// d) Ein sauberer Lauf bleibt gruen und schreibt keinen Gate-Text.
check('clean_run', () => {
  const result = decideGate({ failed: false })
  assert.equal(result.failed, false)
  assert.equal(result.complete, true)
  assert.equal(result.line, null)
})

// e) `failed` ohne Namen: rot, ohne Ausrede.
check('no_reason_is_not_a_pass', () => {
  const result = decideGate({ failed: true })
  assert.equal(result.failed, true)
  assert.equal(result.line, 'GATE    fail: siehe FAIL-Zeilen oben')
})

// f) Ein abgebrochener Teil macht den Lauf unvollstaendig — auch ohne Skip.
check('not_run_is_incomplete', () => {
  const result = decideGate({ failed: false, notRun: 7 })
  assert.equal(result.failed, true)
  assert.match(result.line, /^GATE {4}incomplete: not_run=7$/)
})

// g) Skip und abgebrochene Teile stehen beide in der Zeile.
check('skip_and_not_run', () => {
  const result = decideGate({ failed: false, skipCount: 1, skips: [{ key: 'poolUi', reason: 'chromium fehlt' }], notRun: 2 })
  assert.equal(result.failed, true)
  assert.match(result.line, /skip=1 \(poolUi \(chromium fehlt\)\)/)
  assert.match(result.line, /not_run=2/)
})

// h) Ein Budgetriss bleibt fatal.
check('budget_breach_is_fatal', () => {
  const result = decideGate({ failed: true, budgetBreaches: ['testzeit (272 s > 120 s)'] })
  assert.equal(result.failed, true)
  assert.match(result.line, /^GATE {4}fail: testzeit \(272 s > 120 s\)$/)
})

// i) Fehlender Name plus Skip: der Fehler gewinnt, nicht der Skip.
check('missing_beats_skip', () => {
  const result = decideGate({ failed: true, missing: ['hooks'], skipCount: 1, skips: [{ key: 'poolUi', reason: 'chromium fehlt' }] })
  assert.equal(result.failed, true)
  assert.equal(result.line, 'GATE    fail: hooks')
})

// j) Eine Wahrheit fuer beide Leser: `classifyRun` und `decideGate` duerfen fuer
//    dieselbe Lage nicht verschiedene Urteile liefern.
check('one_truth_for_run_and_gate', () => {
  const cases = [
    { pass: 10, fail: 0, skip: 0, notRun: 0 },
    { pass: 10, fail: 1, skip: 0, notRun: 0 },
    { pass: 10, fail: 0, skip: 1, notRun: 0, skips: [{ key: 'poolUi', reason: 'chromium fehlt' }] },
    { pass: 10, fail: 0, skip: 0, notRun: 3 },
  ]
  for (const entry of cases) {
    const status = classifyRun(entry)
    const gate = decideGate({
      failed: entry.fail > 0,
      skipCount: entry.skip,
      skips: entry.skips || [],
      notRun: entry.notRun,
    })
    assert.equal(gate.failed, !status.complete, JSON.stringify(entry))
  }
})

// k) Jede Suite, die ein Werkzeug verlangt, nennt eines, das eine Sonde hat.
check('requires_names_a_probe', () => {
  const known = new Set(['gh', 'chromium', 'posix'])
  const withRequires = NATIVE_SUITES.filter((suite) => suite.requires)
  assert.equal(withRequires.length >= 4, true)
  for (const suite of withRequires) assert.equal(known.has(suite.requires), true, `${suite.key}: ${suite.requires}`)
  assert.equal(NATIVE_SUITES.find((suite) => suite.key === 'release').requires, undefined, 'release laeuft ohne gh')
})

// l) Die Skip-Zeile ist lesbar und nennt jeden Grund.
check('skip_description', () => {
  assert.equal(describeSkips([{ key: 'a', reason: 'x' }, { key: 'b', reason: '' }]), 'a (x), b')
  assert.equal(describeSkips([]), '')
})

// m) E2E ist eigene Abnahme: die Tiefenabnahme laesst ihn weg, bis jemand ihn
//    ausdruecklich anfordert; das Gate faehrt ihn nie.
// Kein Retry unter Last: ein Fehlstart auf freiem Rechner darf es, unter
// fremder Last nicht — er wuerde genau die Konkurrenz wiederholen, die ihn
// ausgeloest hat.
check('no_retry_under_load', () => {
  const failedStart = { status: 3221225794, stdout: '', stderr: '', error: null, timedOut: false }
  assert.equal(shouldRetrySpawn(failedStart, 0), true)
  assert.equal(shouldRetrySpawn(failedStart, 1), false)
  assert.equal(shouldRetrySpawn({ ...failedStart, stdout: 'PASS  x' }, 0), false)
  assert.equal(shouldRetrySpawn({ ...failedStart, status: 1 }, 0), false)
})

check('deep_without_e2e', () => {
  const keys = selectSuites({ deep: true }).map((suite) => suite.key)
  assert.equal(keys.includes('e2e'), false)
  assert.equal(keys.length > 10, true)
  assert.equal(selectSuites({ deep: false }).some((suite) => suite.key === 'e2e'), false)
  assert.equal(selectSuites({ deep: true, e2e: true }).some((suite) => suite.key === 'e2e'), true)
})

// n) Die separierten Kerntests sind markiert, aber nicht verschwunden.
check('separated_marked_not_gate', () => {
  const gateKeys = selectSuites({ deep: false }).map((suite) => suite.key)
  const deepKeys = selectSuites({ deep: true }).map((suite) => suite.key)
  assert.deepEqual([...SEPARATED_KEYS].sort(), ['delegation', 'mission', 'poolKeys', 'progression', 'releaseLocal'].sort())
  assert.equal(SEPARATED_SUITES.every((suite) => suite.separated === true && !suite.fast), true)
  for (const suite of SEPARATED_SUITES) {
    assert.equal(gateKeys.includes(suite.key), false, `${suite.key} darf nicht im 60-s-Pool liegen`)
    assert.equal(deepKeys.includes(suite.key), true, `${suite.key} muss im Tiefenlauf liegen`)
    const fallback = measuredFallbackMs(NATIVE_SUITES.map((item) => item.estMs))
    assert.equal(suiteBudget(suite.estMs, fallback) > suite.estMs, true, `${suite.key} braucht eine Grenze ueber seiner Messung`)
    assert.equal(suiteBudget(suite.estMs, fallback), suite.estMs * 2, `${suite.key} wird aus seiner Messung getaktet`)
  }
})

// o) Der Kern der Aenderung: keine Summe als Sollwert. Wer `EXPECTED` oder
//    `REGISTRY_MIN` wieder einfuehrt, faellt hier auf, bevor er ein Gate gruen
//    rechnet, das nur eine Zahl getroffen hat.
check('no_count_targets', () => {
  assert.equal('EXPECTED' in suites, false, 'suites.mjs exportiert wieder EXPECTED')
  assert.equal('REGISTRY_MIN' in suites, false, 'suites.mjs exportiert wieder REGISTRY_MIN')
  assert.equal('SELF_EXPECTED' in suites, false, 'suites.mjs exportiert wieder SELF_EXPECTED')
  const withExpected = [...NATIVE_SUITES, ...SELF_SUITES].filter((suite) => 'expected' in suite)
  assert.deepEqual(withExpected.map((suite) => suite.key), [], 'Suite traegt wieder eine Sollzahl')
})

// p) Ein sauberer Teil braucht Exit 0, keinen FAIL und keinen fehlenden Namen.
check('clean_unit_contract', () => {
  const clean = { status: 0, error: null, timedOut: false, fail: 0, missing: 0, hard: false }
  assert.equal(isCleanUnit(clean), true)
  assert.equal(isCleanUnit({ ...clean, status: 1 }), false)
  assert.equal(isCleanUnit({ ...clean, fail: 1 }), false)
  assert.equal(isCleanUnit({ ...clean, missing: 1 }), false)
  assert.equal(isCleanUnit({ ...clean, timedOut: true }), false)
  assert.equal(isCleanUnit({ ...clean, error: new Error('spawn') }), false)
  assert.equal(isCleanUnit({ ...clean, hard: true }), false)
})

// q) Der Namensvergleich: Verlust ist rot, Zuwachs ist erlaubt und sichtbar.
check('name_check_semantics', () => {
  const verdict = checkNames({ required: ['b', 'a'], pass: ['a', 'b', 'c'] })
  assert.deepEqual(verdict.missing, [])
  assert.deepEqual(verdict.fresh, ['c'])
  assert.equal(verdict.ok, true)
  const lost = checkNames({ required: ['a', 'b'], pass: ['a'] })
  assert.deepEqual(lost.missing, ['b'])
  assert.equal(lost.ok, false)
  // Eine gleiche Summe ist kein Beleg: andere Namen, gleiche Zahl.
  const swapped = checkNames({ required: ['a', 'b'], pass: ['a', 'c'] })
  assert.deepEqual(swapped.missing, ['b'])
  assert.deepEqual(swapped.fresh, ['c'])
  assert.equal(swapped.ok, false)
})

// r) Registry: beide Richtungen. Eine Suite ohne Manifest ist rot, ein
//    Manifest ohne Suite ebenso.
check('registry_completeness', () => {
  assert.deepEqual(registryFaults({ required: { a: ['x'] }, keys: ['a'] }), [])
  const noManifest = registryFaults({ required: {}, keys: ['hooks'] })
  assert.equal(noManifest.length, 1)
  assert.match(noManifest[0], /hooks: kein Prüfmanifest/)
  const orphan = registryFaults({ required: { gone: ['x'] }, keys: [] })
  assert.equal(orphan.length, 1)
  assert.match(orphan[0], /gone: Manifest ohne Suite/)
})

// s) Der echte Bestand: jeder Teil der Standardlinie hat ein Manifest, und
//    jedes Manifest nennt mindestens einen Namen. Tiefen-Teile ohne Manifest
//    sind eine benannte Luecke (`checks.unknown`), kein stilles Nichts.
check('manifest_matches_suites', () => {
  const all = [
    ...NATIVE_SUITES.map((suite) => suite.key),
    ...SELF_SUITES.map((suite) => suite.key),
    ...ROTATION_CASES.map((caseId) => `rotation.${caseId}`),
  ]
  const mustHave = [
    ...NATIVE_SUITES.filter((suite) => suite.fast).map((suite) => suite.key),
    ...SELF_SUITES.map((suite) => suite.key),
    ...ROTATION_CASES.map((caseId) => `rotation.${caseId}`),
  ]
  assert.deepEqual(registryFaults({ required: REQUIRED, keys: all, requiredKeys: mustHave }), [])
  const empty = Object.entries(REQUIRED).filter(([, names]) => !names.length)
  assert.deepEqual(empty.map(([key]) => key), [], 'Manifest ohne Namen')
})

process.exitCode = failed ? 1 : 0
