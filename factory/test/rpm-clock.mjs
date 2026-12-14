// Abnahme des RPM-Fensters gegen eine injizierte Uhr.
//
// Vorher hing `rpmWindow` an `Date.now()` und einem echten `sleep`: unter Last
// lief ein Job ueber die Fenstergrenze und der Test wurde rot, ohne dass sich
// das Verhalten geaendert hatte. `factory/lib/routing/window.mjs` rechnet jetzt
// nur mit dem Zeitpunkt, den der Aufrufer uebergibt. Dieser Test schiebt die
// Zeit selbst vor und prueft das Limit gegen die injizierte Zeit.
//
// Keine Wartezeit in diesem Test, keine echte Uhr: gleiche Eingabe, gleiches
// Ergebnis, zwanzigmal.
import {
  DEFAULT_WINDOW_MS,
  MIN_WAIT_MS,
  keyFreeAt,
  pruneRpm,
  resolveWindowMs,
  rpmPlan,
  waitFrom,
} from '../lib/routing/window.mjs'

let checks = 0
let failed = 0
const ok = (name, condition, detail = '') => {
  checks += 1
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

const T0 = 1_000_000
const W = 8000

// --- Fensterbreite: der Testhaken ist scharf, aber nur im Testmodus ---------
const warnings = []
const guarded = resolveWindowMs(
  { FACTORY_RPM_WINDOW_MS: '2500' },
  { production: true, warn: (message) => warnings.push(message) },
)
ok('clock.window_production_guard', guarded === DEFAULT_WINDOW_MS && warnings.length === 1 && /ignoriert/.test(warnings[0]), guarded)
ok('clock.window_test_override', resolveWindowMs({ FACTORY_RPM_WINDOW_MS: '2500', FACTORY_TEST_MODE: '1' }) === 2500)
ok('clock.window_invalid', resolveWindowMs({ FACTORY_RPM_WINDOW_MS: 'zwei' }) === DEFAULT_WINDOW_MS)
ok('clock.window_floor', resolveWindowMs({ FACTORY_RPM_WINDOW_MS: '50', FACTORY_TEST_MODE: '1' }) === 1000)

// --- Fensterinhalt: die Grenze ist exakt, nicht gerundet --------------------
const rpm = [T0, T0 + 1000, T0 + 2000]
ok('clock.prune_inside', pruneRpm(rpm, T0 + 3000, W).length === 3)
ok('clock.prune_boundary', pruneRpm(rpm, T0 + W - 1, W).length === 3, 'kurz vor der Grenze bleibt alles')
ok('clock.prune_expired', pruneRpm(rpm, T0 + W + 1, W).length === 2 && pruneRpm(rpm, T0 + W + 1, W)[0] === T0 + 1000)
ok('clock.prune_empty', pruneRpm([], T0, W).length === 0)

// --- Freigabezeitpunkt -----------------------------------------------------
ok('clock.free_when_empty', keyFreeAt({ rpm: [] }, 1, T0, W) === T0)
ok('clock.free_inflight', keyFreeAt({ rpm: [], inflight: 1 }, 1, T0, W) === T0 + 1000)
const full = { rpm: [T0, T0 + 1000, T0 + 2000], inflight: 0 }
ok('clock.free_after_window', keyFreeAt(full, 1, T0 + 2000, W) === T0 + 2000 + W,
  `frei bei ${keyFreeAt(full, 1, T0 + 2000, W)}`)
ok('clock.free_cap_two', keyFreeAt({ rpm: [T0, T0 + 1000, T0 + 2000] }, 2, T0 + 2000, W) === T0 + 1000 + W,
  'cap 2: der zweite Ueberlauf gibt den Slot frei')

// --- Wartezeit und Deckel --------------------------------------------------
ok('clock.wait_min', waitFrom(T0, T0, W) === MIN_WAIT_MS)
ok('clock.wait_max', waitFrom(T0 + 10 * W, T0, W) === W)
ok('clock.wait_rest', waitFrom(T0 + 5000, T0 + 1000, W) === 4000)

const planFree = rpmPlan({ state: { rpm: [] }, cap: 1, capMs: 60000, now: T0, windowMs: W })
ok('clock.plan_free', planFree.giveUp === false && planFree.waitMs === MIN_WAIT_MS, JSON.stringify(planFree))
const planWait = rpmPlan({ state: { rpm: [T0] }, cap: 1, capMs: 60000, now: T0 + 1000, windowMs: W })
ok('clock.plan_rest_of_window', planWait.giveUp === false && planWait.retryAfterMs === 7000 && planWait.waitMs === 7000, JSON.stringify(planWait))
const planCap = rpmPlan({ state: { rpm: [T0] }, cap: 1, capMs: 250, now: T0 + 1000, windowMs: W })
ok('clock.plan_cap_binds', planCap.giveUp === true && planCap.waitMs === 250 && planCap.retryAfterMs === 7000, JSON.stringify(planCap))

// --- Die Zeit wird vorgeschoben, nicht abgewartet --------------------------
const steps = [0, 1000, 4000, 7999, 8000]
const waited = steps.map((step) => rpmPlan({ state: { rpm: [T0] }, cap: 1, capMs: 60000, now: T0 + step, windowMs: W }))
ok('clock.steps_monotone', waited.every((plan, index) => index === 0 || plan.waitMs <= waited[index - 1].waitMs),
  waited.map((plan) => plan.waitMs).join(' → '))
ok('clock.steps_free_at_end', waited.at(-1).retryAfterMs === MIN_WAIT_MS && waited.at(-1).giveUp === false)

// --- Determinismus: zwanzigmal dieselbe Eingabe, zwanzigmal dasselbe ------
const reference = JSON.stringify(rpmPlan({ state: { rpm: [T0] }, cap: 1, capMs: 250, now: T0 + 1000, windowMs: W }))
let drift = 0
for (let run = 0; run < 20; run += 1) {
  if (JSON.stringify(rpmPlan({ state: { rpm: [T0] }, cap: 1, capMs: 250, now: T0 + 1000, windowMs: W })) !== reference) drift += 1
}
ok('clock.deterministic', drift === 0, `${drift} Abweichungen in 20 Laeufen`)

console.log(`rpm-clock: ${checks} Pruefungen, ${failed} Fehler`)
process.exitCode = failed ? 1 : 0
