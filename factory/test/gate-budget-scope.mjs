// Budgets aus Messung, Bereichsplan und Lasterkennung: die drei Regeln, die
// verhindern, dass ein Timeout als Code-Fehler verkauft wird und jede
// Zwischenstufe den vollen Lauf braucht.
//
// Die Faelle, die niemand plant:
//  - Suite ohne Messung beim ersten Lauf
//  - eine Datei, die zwei Bereiche beruehrt
//  - eine geaenderte Datei ohne zugeordnete Suite
//  - zwei Bereichslaeufe gleichzeitig auf einem Arbeitsbaum
//  - eine Grenze knapp ueber der gemessenen Dauer (kein Flackern)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { budgetNote, measuredFallbackMs, readGateMs, suiteBudget, totalBudget, writeGateMs } from './budgets.mjs'
import { pendingAfterResume, shouldRetrySpawn } from './runner-gate.mjs'
import { ALWAYS_SUITES, AREAS, FULL_RUN_ONLY, areasForFile, areasForFiles, dependentsOf, planScope, suitesForAreas } from './scope.mjs'
import { NATIVE_SUITES } from './suites.mjs'
import { acquireScopeLock, liveRuns, registerRun, releaseScopeLock, scopeLockPath, timeoutIsLoad, unregisterRun } from './run-load.mjs'

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

// --- 1. Grenze kommt aus der Messung ---------------------------------------
ok('budget.from_measured', suiteBudget(20000) === 40000, `${suiteBudget(20000)} ms`)
// Unter Last braucht dieselbe Suite das Doppelte; das ist der Faktor, nicht
// eine dritte Schaetzung.
ok('budget.reserve_for_load', suiteBudget(20000) >= 40000, `${suiteBudget(20000)} ms`)
// Keine feste Untergrenze: eine kurze Suite bekommt das Doppelte ihrer Messung.
ok('budget.no_floor', suiteBudget(500) === 1000, `${suiteBudget(500)} ms`)
ok('budget.median_is_the_floor', suiteBudget(100, 1500) === 3000, `${suiteBudget(100, 1500)} ms`)
// Der Fall, den niemand plant: noch nie gemessen. Der Fallback ist der Median
// der gemessenen Teile — ohne jede Messung bleibt die Grenze 0 statt erfunden.
ok('budget.unmeasured_uses_fallback', suiteBudget(0, 4000) === 8000 && suiteBudget(undefined, 4000) === 8000, `${suiteBudget(0, 4000)} ms`)
ok('budget.unmeasured_without_fallback_is_zero', suiteBudget(0) === 0 && measuredFallbackMs([]) === 0)
ok('budget.fallback_is_measured_median', measuredFallbackMs([100, 9000, 300]) === 300, `${measuredFallbackMs([100, 9000, 300])} ms`)
// Kein Deckel: ein schwerer Teil bekommt eine schwere Grenze. Leichte Teile
// bleiben schnell fertig, schwere entsprechend langsamer getaktet.
ok('budget.no_cap', suiteBudget(900000) === 1800000 && suiteBudget(900000) > suiteBudget(500), `${suiteBudget(900000)} ms`)
ok('budget.note_names_source', budgetNote(69000) === `${suiteBudget(69000)} ms (2x 69000 ms)`, budgetNote(69000))
ok('budget.note_names_factor_for_long', budgetNote(209000) === '418000 ms (2x 209000 ms)', budgetNote(209000))
// Kein Retry unter Last: Fehlstart ja, aber nur wenn kein fremder Lauf steht.
ok('budget.no_retry_under_load', shouldRetrySpawn({ status: 3221225794, stdout: '', stderr: '' }, 0) === true && shouldRetrySpawn({ status: 3221225794, stdout: '', stderr: '' }, 2) === false)
// Wiederaufnahme: sauber beendete Teile fallen aus der Restliste, der beim
// Absturz laufende Teil bleibt dran.
ok('budget.resume_skips_only_done', JSON.stringify(pendingAfterResume(['a', 'b', 'c'], ['a', 'c'])) === JSON.stringify(['b']))

// --- 2. Gesamtbudget waechst mit der Messung --------------------------------
ok('budget.total_from_parts', totalBudget([1000], 2, 0, 500) === 2000, `${totalBudget([1000], 2, 0, 500)} ms`)
ok('budget.total_scales', totalBudget([400000], 1) > totalBudget([1000], 1), `${totalBudget([400000], 1)} ms`)
// Die Summe der estMs unterschaetzt den Schwanz; der letzte gemessene Lauf
// dieser Maschine ist die ehrlichere Grundlage.
ok('budget.total_from_last_run', totalBudget([1000], 2, 300000) === 600000, `${totalBudget([1000], 2, 300000)} ms`)
const stateFile = path.join(os.tmpdir(), `factory-gate-state-${process.pid}.json`)
writeGateMs(123000, stateFile)
ok('budget.state_roundtrip', readGateMs(stateFile) === 123000, `${readGateMs(stateFile)} ms`)
fs.rmSync(stateFile, { force: true })

// --- 3. Pfad zu Bereich -----------------------------------------------------
ok('scope.path_to_area', areasForFile('factory/lib/orchestrator/pool.mjs').includes('orchestrator'))
ok('scope.unknown_is_named', JSON.stringify(areasForFiles(['Makefile']).unknown) === JSON.stringify(['Makefile']))
ok('scope.union_dedup', JSON.stringify(suitesForAreas(['ui', 'ui'])) === JSON.stringify(suitesForAreas(['ui'])))

// Eine Datei, zwei Bereiche: die Vereinigung, nicht der erste Treffer.
// `domain/hierarchy.mjs` gehoert zur Hierarchie (orchestrator) und zum
// Domain-Schnitt (domain).
const both = areasForFile('factory/lib/domain/hierarchy.mjs')
ok('scope.one_file_two_areas', both.includes('orchestrator') && both.includes('domain'), both.join(','))

// --- 4. Ein geaenderter Pfad landet im Plan oder wird genannt ---------------
const plan = planScope({ files: ['factory/web/DockComposer.jsx', 'Makefile'], includeDependents: false })
ok('scope.plan_areas', plan.areas.includes('ui'), plan.areas.join(','))
ok('scope.plan_names_unknown', plan.unknown.includes('Makefile'), plan.unknown.join(','))

// --- 5. Import-Graph findet den Abhaengigen ---------------------------------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-scope-'))
try {
  fs.mkdirSync(path.join(tmp, 'factory', 'lib', 'ap'), { recursive: true })
  fs.writeFileSync(path.join(tmp, 'factory', 'lib', 'ap', 'b.mjs'), 'export const b = 1\n')
  fs.writeFileSync(path.join(tmp, 'factory', 'lib', 'ap', 'a.mjs'), "import { b } from './b.mjs'\n")
  const deps = dependentsOf(['factory/lib/ap/b.mjs'], { root: tmp })
  ok('scope.graph_finds_dependent', deps.includes('factory/lib/ap/a.mjs'), deps.join(','))

  // --- 6. Zwei Bereichslaeufe auf demselben Baum ---------------------------
  // Ein Rest aus einem abgebrochenen Lauf im selben Temp darf den Test nicht
  // rot machen: erst raeumen, dann sperren.
  releaseScopeLock(scopeLockPath(tmp))
  const lock = acquireScopeLock(tmp)
  const second = acquireScopeLock(tmp)
  releaseScopeLock(lock.file)
  // `erst` und der Fehler gehoeren in die Zeile: ein gescheiterter Erstversuch
  // (z. B. Temp nicht schreibbar) sah vorher wie ein erfolgreicher Test aus.
  ok('scope.lock_is_exclusive', lock.ok === true && second.ok === false,
    `erst=${lock.ok} zweit=${second.ok}${lock.error ? ` fehler=${lock.error.message}` : ''}`)
} finally {
  fs.rmSync(tmp, { recursive: true, force: true })
}

// --- 7. Last wird erkannt, nicht geraten ------------------------------------
const runsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-runs-'))
try {
  registerRun({ pid: process.pid, dir: runsDir })
  const onlySelf = liveRuns({ pid: process.pid, dir: runsDir })
  ok('load.self_is_not_foreign', onlySelf.length === 0, `${onlySelf.length}`)
  // Ein toter Marker ist keine Last und wird aufgeraeumt.
  fs.writeFileSync(path.join(runsDir, '999999.json'), JSON.stringify({ pid: 999999, mode: 'gate', cwd: 'x' }))
  const afterDead = liveRuns({ pid: process.pid, dir: runsDir })
  ok('load.dead_marker_cleaned', afterDead.length === 0 && !fs.existsSync(path.join(runsDir, '999999.json')))
  unregisterRun(path.join(runsDir, `${process.pid}.json`))
} finally {
  fs.rmSync(runsDir, { recursive: true, force: true })
}
ok('load.timeout_is_load_only_with_foreign', timeoutIsLoad(2) === true && timeoutIsLoad(0) === false)

// --- 8. Jede Suite gehoert einem Bereich ------------------------------------
// Gate-Suiten sind Pflicht: sie laufen bei jeder Zwischenstufe. Tiefen-Suiten
// duerfen fehlen, aber nicht stillschweigend: entweder sie haben einen
// Bereich oder sie stehen als Vollauf-Suite in `FULL_RUN_ONLY`. Vorher pruefte
// nur das Gate, und eine neue Gate-Suite ohne Bereich war ein Zufallsfund.
const mapped = new Set(Object.values(AREAS).flatMap((area) => area.suites))
const unmappedGate = NATIVE_SUITES.filter((suite) => suite.fast && !mapped.has(suite.key)).map((suite) => suite.key)
ok('scope.every_fast_suite_mapped', unmappedGate.length === 0, unmappedGate.join(',') || `${NATIVE_SUITES.filter((suite) => suite.fast).length} Fast-Suiten zugeordnet`)
const unmappedAll = NATIVE_SUITES
  .filter((suite) => !suite.fast && !mapped.has(suite.key) && !FULL_RUN_ONLY.includes(suite.key))
  .map((suite) => suite.key)
ok('scope.every_suite_mapped_or_full_run', unmappedAll.length === 0, unmappedAll.join(',') || `${NATIVE_SUITES.length - FULL_RUN_ONLY.length} Suiten zugeordnet, ${FULL_RUN_ONLY.length} als Vollauf markiert`)
// Und keine Suite im Plan ist unbekannt (Tippfehler in der Tabelle).
const known = new Set(NATIVE_SUITES.map((suite) => suite.key))
const ghosts = [...mapped].filter((key) => !known.has(key))
ok('scope.no_ghost_suites', ghosts.length === 0, ghosts.join(',') || 'keine')

// --- 9. Baum-Suiten laufen in jedem Bereichslauf ----------------------------
// Diese Suiten pruefen den ganzen Baum, nicht einen Bereich. Wuerden sie an
// einer Bereichsliste haengen, waere ein MR gruen und dieselbe Regel auf main
// rot — der Zeilenwaechter lief genau so an !12 vorbei.
const fastKeys = new Set(NATIVE_SUITES.filter((suite) => suite.fast).map((suite) => suite.key))
const unregistered = ALWAYS_SUITES.filter((key) => !fastKeys.has(key))
ok('scope.always_suites_are_fast', unregistered.length === 0,
  unregistered.join(',') || `${ALWAYS_SUITES.length} Baum-Suiten im Fast-Pool: ${ALWAYS_SUITES.join(', ')}`)
// Der Beweis am Fall: eine Aenderung im Router-Zweig zieht die Baum-Suiten mit.
const routerPlan = planScope({ files: ['factory/lib/router.mjs'], includeDependents: false })
const missing = ALWAYS_SUITES.filter((key) => !routerPlan.suites.includes(key))
ok('scope.always_suites_in_plan', missing.length === 0,
  missing.length ? missing.join(',') : `Router-Aenderung plant ${routerPlan.suites.length} Suiten inkl. ${ALWAYS_SUITES.join(', ')}`)

if (failed) {
  console.log(`Budget/Scope/Load rot: ${failed} FAIL`)
  process.exit(1)
}
console.log('Budget, Scope und Last gruen')
