// Abnahme des Performance-Wächters: Hardware-Erkennung, Startstufe, manuelles
// Umschalten. Geprüft wird die Entscheidung, nicht eine FPS-Zahl.
// `l4-performance.js` importiert `/ui/core.js`; der Test-Loader löst die
// Browser-Specifier auf die echten Dateien auf.
import { register } from 'node:module'
register(new URL('./ui-app-loader.mjs', import.meta.url))
const { QUALITY_TIERS, detectHardware, initialTierFor, createPerformanceGuard } = await import('../ui/l4-performance.js')

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

ok('performance.tiers_are_fixed',
  QUALITY_TIERS.length === 4 && QUALITY_TIERS[0] === 'full' && QUALITY_TIERS.includes('reduced-motion'),
  QUALITY_TIERS.join(','))

const hw = detectHardware({
  navigator: { hardwareConcurrency: 4, deviceMemory: 8 },
  matchMedia: () => ({ matches: false }),
  document: { visibilityState: 'visible' },
})
ok('performance.hardware_is_read',
  hw.cores === 4 && hw.memoryGb === 8 && hw.reducedMotion === false && hw.hidden === false,
  `cores=${hw.cores}, mem=${hw.memoryGb}`)

const motion = detectHardware({
  navigator: { hardwareConcurrency: 8, deviceMemory: 16 },
  matchMedia: (q) => ({ matches: q === '(prefers-reduced-motion: reduce)' }),
  document: { visibilityState: 'hidden' },
})
ok('performance.reduced_motion_is_detected',
  motion.reducedMotion === true && motion.hidden === true,
  `reduced=${motion.reducedMotion}, hidden=${motion.hidden}`)

ok('performance.reduced_motion_wins_the_tier',
  initialTierFor({ reducedMotion: true, cores: 16, memoryGb: 32 }) === 'reduced-motion',
  'Systemeinstellung schlägt Hardware')
ok('performance.weak_machine_gets_spar',
  initialTierFor({ cores: 2 }) === 'spar' && initialTierFor({ memoryGb: 2 }) === 'spar',
  '2 Kerne oder 2 GB → spar')
ok('performance.strong_machine_gets_full',
  initialTierFor({ cores: 8, memoryGb: 16 }) === 'full',
  '8 Kerne / 16 GB → full')

const changes = []
const guard = createPerformanceGuard({
  env: {
    navigator: { hardwareConcurrency: 4, deviceMemory: 8 },
    matchMedia: () => ({ matches: false }),
    document: { visibilityState: 'visible', documentElement: { dataset: {} }, getElementById: () => null },
    addEventListener() {},
    removeEventListener() {},
  },
  onChange: (snap) => changes.push(snap),
})
const snap = guard.snapshot()
ok('performance.guard_starts_in_auto',
  snap.mode === 'auto' && snap.tier === 'full' && snap.activeFx === 0,
  `mode=${snap.mode}, tier=${snap.tier}`)
guard.setMode('spar')
ok('performance.manual_mode_switches_and_notifies',
  guard.snapshot().mode === 'spar' && guard.snapshot().tier === 'spar' &&
  changes.length >= 1 && changes[changes.length - 1].mode === 'spar',
  `changes=${changes.length}, last=${changes[changes.length - 1]?.mode}`)
ok('performance.guard_stops_without_throw',
  (() => { try { guard.stop(); guard.stop(); return true } catch { return false } })(),
  'stop ist idempotent')

if (failed) {
  console.log(`Performance-Pruefungen rot: ${failed} FAIL`)
  process.exitCode = 1
} else {
  console.log('Performance-Pruefungen gruen')
}
