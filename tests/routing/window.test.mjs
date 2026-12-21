// Pflichtfaelle fuer das RPM-Fenster: reine Rechnung, injizierte Uhr, kein Sleep.
// Jede Aussage ueber Wartezeit ist hier nachrechenbar, weil `now` von aussen kommt.
import { test, eq, ok, notOk } from '../helpers/harness.mjs'
import {
  DEFAULT_WINDOW_MS,
  MIN_WAIT_MS,
  keyFreeAt,
  pruneRpm,
  pruneTokens,
  resolveWindowMs,
  rpmPlan,
  tokenFreeAt,
  tokenTotal,
  waitFrom,
} from '../../factory/routing/window.mjs'

export const required = [
  'routing.window.default_width',
  'routing.window.test_override',
  'routing.window.production_guard',
  'routing.window.floor',
  'routing.window.prune_window',
  'routing.window.free_now',
  'routing.window.free_after_oldest',
  'routing.window.inflight_waits',
  'routing.window.wait_bounds',
  'routing.window.plan_cap',
  'routing.window.plan_wait_clamped',
  'routing.window.tokens_prune_total',
  'routing.window.tokens_free_at',
]

const T0 = 1000000
const W = 8000
const quiet = () => {}

test('routing.window.default_width', () => {
  eq(DEFAULT_WINDOW_MS, 60000)
  eq(MIN_WAIT_MS, 250)
  eq(resolveWindowMs({}, { warn: quiet }), DEFAULT_WINDOW_MS)
  eq(resolveWindowMs({ FACTORY_RPM_WINDOW_MS: '0' }, { warn: quiet }), DEFAULT_WINDOW_MS)
  eq(resolveWindowMs({ FACTORY_RPM_WINDOW_MS: 'keine-zahl' }, { warn: quiet }), DEFAULT_WINDOW_MS)
})

test('routing.window.test_override', () => {
  eq(resolveWindowMs({ FACTORY_RPM_WINDOW_MS: '2500', FACTORY_TEST_MODE: '1' }, { warn: quiet }), 2500)
  eq(resolveWindowMs({ FACTORY_RPM_WINDOW_MS: '2500', NODE_ENV: 'test' }, { warn: quiet }), 2500)
  eq(resolveWindowMs({ FACTORY_RPM_WINDOW_MS: '90000', FACTORY_TEST_MODE: '1' }, { warn: quiet }), 90000)
})

test('routing.window.production_guard', () => {
  const warnings = []
  const value = resolveWindowMs(
    { FACTORY_RPM_WINDOW_MS: '2500', FACTORY_TEST_MODE: '1' },
    { production: true, warn: (message) => warnings.push(message) },
  )
  eq(value, DEFAULT_WINDOW_MS)
  eq(warnings.length, 1)
  ok(warnings[0].includes('2500'))
  // Ohne Testmodus warnt der Aufruf und bleibt beim vollen Fenster.
  const early = []
  eq(resolveWindowMs({ FACTORY_RPM_WINDOW_MS: '2500' }, { warn: (message) => early.push(message) }), DEFAULT_WINDOW_MS)
  eq(early.length, 1)
})

test('routing.window.floor', () => {
  eq(resolveWindowMs({ FACTORY_RPM_WINDOW_MS: '500', FACTORY_TEST_MODE: '1' }, { warn: quiet }), 1000)
})

test('routing.window.prune_window', () => {
  eq(pruneRpm([], T0, W), [])
  eq(pruneRpm([T0 - W, T0 - W + 1, T0], T0, W), [T0 - W + 1, T0])
  // Genau auf der Kante faellt raus: das Fenster ist halboffen.
  eq(pruneRpm([T0 - W], T0, W), [])
})

test('routing.window.free_now', () => {
  eq(keyFreeAt({}, 1, T0, W), T0)
  eq(keyFreeAt({ rpm: [] }, 2, T0, W), T0)
  eq(keyFreeAt({ rpm: [T0 - 100] }, 2, T0, W), T0)
  // Kapazitaet 0 oder Unsinn ist immer mindestens ein Slot.
  eq(keyFreeAt({ rpm: [] }, 0, T0, W), T0)
  eq(keyFreeAt({ rpm: [] }, 'x', T0, W), T0)
})

test('routing.window.free_after_oldest', () => {
  // Ein Slot, zwei Aufrufe: Platz ist erst, wenn beide aus dem Fenster gefallen sind.
  eq(keyFreeAt({ rpm: [T0 - 3000, T0 - 1000] }, 1, T0, W), T0 - 1000 + W)
  // Genau ein Aufruf bei Kapazitaet eins: belegt, nicht frei.
  eq(keyFreeAt({ rpm: [T0 - 4000] }, 1, T0, W), T0 - 4000 + W)
  // Kapazitaet 2, drei Aufrufe: der zweitletzte bestimmt.
  eq(keyFreeAt({ rpm: [T0 - 5000, T0 - 2000, T0 - 1000] }, 2, T0, W), T0 - 2000 + W)
})

test('routing.window.inflight_waits', () => {
  eq(keyFreeAt({ inflight: 1, rpm: [] }, 1, T0, W), T0 + 1000)
  eq(keyFreeAt({ inflight: 1, rpm: [T0 - 100] }, 2, T0, W), T0 + 1000)
  // Voller Slot gewinnt gegen den laufenden Aufruf: das Fenster ist die Wahrheit.
  eq(keyFreeAt({ inflight: 1, rpm: [T0 - 100] }, 1, T0, W), T0 - 100 + W)
})

test('routing.window.wait_bounds', () => {
  eq(waitFrom(T0, T0, W), MIN_WAIT_MS)
  eq(waitFrom(T0 + 2000, T0, W), 2000)
  // Nie laenger als ein Fenster: danach ist keine Aussage mehr belastbar.
  eq(waitFrom(T0 + W * 5, T0, W), W)
  eq(waitFrom(T0 - 5000, T0, W), MIN_WAIT_MS)
})

test('routing.window.plan_cap', () => {
  const plan = rpmPlan({ state: { rpm: [T0 - 1000, T0 - 500] }, cap: 1, capMs: 9000, now: T0, windowMs: W })
  eq(plan.freeAt, T0 - 500 + W)
  eq(plan.retryAfterMs, W - 500)
  eq(plan.waitMs, W - 500)
  eq(plan.capMs, 9000)
  eq(plan.giveUp, false)
  // Deckel kleiner als die Wartezeit: aufgeben ist besser als haengen.
  const short = rpmPlan({ state: { rpm: [T0 - 1000, T0 - 500] }, cap: 1, capMs: 1000, now: T0, windowMs: W })
  eq(short.giveUp, true)
  eq(short.waitMs, 1000)
  // Ohne Deckel gibt es kein Aufgeben.
  const open = rpmPlan({ state: { rpm: [T0 - 1000, T0 - 500] }, cap: 1, now: T0, windowMs: W })
  eq(open.giveUp, false)
  eq(open.capMs, 0)
})

test('routing.window.plan_wait_clamped', () => {
  // Jede Wartezeit hat einen Boden: kein Busy-Loop bei freiem Slot.
  const free = rpmPlan({ state: { rpm: [] }, cap: 1, capMs: 5000, now: T0, windowMs: W })
  eq(free.freeAt, T0)
  eq(free.retryAfterMs, MIN_WAIT_MS)
  eq(free.waitMs, MIN_WAIT_MS)
  eq(free.giveUp, false)
  // Unsinniger Deckel (negativ) zaehlt als "kein Deckel".
  const weird = rpmPlan({ state: { rpm: [] }, cap: 1, capMs: -5, now: T0, windowMs: W })
  eq(weird.capMs, 0)
  notOk(weird.giveUp)
})

test('routing.window.tokens_prune_total', () => {
  eq(pruneTokens([], T0, W), [])
  eq(
    pruneTokens([{ at: T0 - W, tokens: 5 }, { at: T0 - W + 1, tokens: 7 }, { at: T0, tokens: 3 }], T0, W),
    [{ at: T0 - W + 1, tokens: 7 }, { at: T0, tokens: 3 }],
  )
  eq(tokenTotal([]), 0)
  eq(tokenTotal([{ at: T0, tokens: 30 }, { at: T0, tokens: 20 }]), 50)
  // Unsinnige Eintraege zaehlen nicht und brechen nichts.
  eq(tokenTotal([{ at: T0, tokens: -5 }, { at: T0, tokens: 'x' }, null]), 0)
})

test('routing.window.tokens_free_at', () => {
  // Ohne Deckel oder bei freiem Budget ist der Key sofort frei.
  eq(tokenFreeAt({ tokens: [] }, 0, T0, W), T0)
  eq(tokenFreeAt({ tokens: [{ at: T0 - 1000, tokens: 40 }] }, 100, T0, W), T0)
  // Genau am Deckel ist voll: frei, sobald der aelteste Eintrag faellt.
  eq(
    tokenFreeAt({ tokens: [{ at: T0 - 1000, tokens: 50 }, { at: T0 - 2000, tokens: 50 }] }, 100, T0, W),
    T0 - 2000 + W,
  )
  // Ein einzelner Aufruf ueber dem Deckel: frei, wenn er das Fenster verlaesst.
  eq(tokenFreeAt({ tokens: [{ at: T0 - 500, tokens: 5000 }] }, 100, T0, W), T0 - 500 + W)
})
