// Per-Key-RPM-Kalibrierung: langsam hoch, Bremspunkt aus zwei 429 im Fenster,
// Ziel 90 Prozent, persistierter Zustand, lesbare Timeline und eine
// Neustart-Hydratisierung, die wirklich in einem zweiten Prozess prueft.
//
// Drei Fehler, die vorher ungeprueft blieben und hier zuerst rot werden:
//  1. Mit gesetztem FACTORY_RPM_LIMIT startete ein Key auf dem Deckel statt
//     bei 5 — der Test ohne Env schaltete genau diesen Zweig ab.
//  2. Jeder 429 galt als RPM-Bremspunkt, auch TPM, Tagesbudget und ein 429
//     ohne Providertext.
//  3. Eine zweite Key-Position erbte den Zustand der ersten (keine Isolation).
//
// Seit dem Brake-Decay-Fix zusaetzlich belegt: ein einzelner 429 friert den
// Bremspunkt nicht ein, eine bestaetigte Bremse rueckt nach ruhiger Phase
// wieder hoch (Deckel aus der Provider-Konfig), und zwei schnelle 429 senken
// sie weiterhin sofort.
//
// Der Test faehrt die echten Router-Funktionen ohne Netz; die Provider sind
// zwei Fixture-Keys im Temp-Store.
import path from 'node:path'
import os from 'node:os'
import { mkdtempSync, rmSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { spawnSync } from 'node:child_process'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = mkdtempSync(path.join(os.tmpdir(), 'factory-rpm-calibration-'))
process.env.FACTORY_DATA_DIR = path.relative(ROOT, TMP)
process.env.FACTORY_DB = path.relative(ROOT, path.join(TMP, 'factory.db'))
process.env.FACTORY_PROVIDER = 'agnes'
process.env.FACTORY_RPM_LIMIT = ''
process.env.AGNES_API_KEY = 'agnes-rpm-calibration-fixture'
// Zweiter Slot: die Isolationspruefung braucht zwei echte Key-Positionen.
process.env.AGNES_API_KEY_2 = 'agnes-rpm-calibration-fixture-2'
process.env.OPENROUTER_API_KEY = ''
process.env.AGENT_KEYS = ''
process.env.AGENT_KEYS_FILE = ''
delete process.env.FACTORY_MODEL
delete process.env.FACTORY_ROUTE_STRATEGY

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

try {
  const { get } = await import('../lib/db.mjs')
  const { flushRouting, keyId, observe, reloadKeys, routingSnapshot, rpmLimitFor } = await import('../lib/router.mjs')
  const { memory, fresh } = await import('../lib/routing/keystore.mjs')
  const { keyTimeline } = await import('../lib/routing/timeline.mjs')
  const {
    BRAKE_CONFIRM_MS, BRAKE_DECAY_MS, BUDGET_COOLDOWN_MS, PROBE_AFTER_MS,
    loadCeilingFor, marginFor, onBrake, onSuccess, snapshotFor, startRpm, throttleScopeFor,
  } = await import('../lib/routing/calibration.mjs')

  reloadKeys('agnes')
  const id = keyId('agnes', 0)
  const twin = keyId('agnes', 1)
  const m = memory(40, 'agnes')
  const state = m.keys[id]
  const twinState = m.keys[twin]

  ok('calibration.two_keys', Boolean(state) && Boolean(twinState), Object.keys(m.keys).sort().join(','))
  ok('calibration.starts_slow', state.learnedLimit === 5 && state.safeRpm === 5 && state.samples === 0,
    `limit=${state.learnedLimit} safe=${state.safeRpm}`)
  ok('calibration.reserve_phase', snapshotFor(state, { limit: 40 }).phase === 'reserve', snapshotFor(state, { limit: 40 }).phase)

  // Die Rampe ist an die beobachtete Last gekoppelt: ohne Verkehr im Fenster
  // gibt es keinen Schritt. Vier Calls im Fenster plus dieser Erfolg ergeben
  // fuenf beobachtete Requests — genug fuer die naechste Stufe.
  state.rpm = [Date.now() - 400, Date.now() - 300, Date.now() - 200, Date.now() - 100]
  await observe('agnes', 0, { status: 200, ms: 120, limit: 40 })
  ok('calibration.success_raises_one', state.learnedLimit === 6 && state.safeRpm === 6 && state.samples === 1,
    `limit=${state.learnedLimit} safe=${state.safeRpm}`)
  ok('calibration.active_phase', snapshotFor(state, { limit: 40 }).phase === 'active', snapshotFor(state, { limit: 40 }).phase)

  // Schrittweise, nicht sprunghaft: der zweite Erfolg hebt um genau eine Stufe.
  await observe('agnes', 0, { status: 200, ms: 110, limit: 40 })
  ok('calibration.ramp_stepwise', state.learnedLimit === 7 && state.safeRpm === 7, `${state.learnedLimit}/${state.safeRpm}`)

  // Ein 429 mit ausdruecklichem RPM-Text ist ein Verdacht; erst der zweite
  // innerhalb des Fensters macht daraus den Bremspunkt. Beobachtet wird die
  // tatsaechliche Last im Fenster, nicht der Provider-Wunsch.
  state.rpm = Array.from({ length: 12 }, (_, index) => Date.now() - index * 10)
  await observe('agnes', 0, {
    status: 429, ms: 80, limit: 40, body: 'Rate limit reached for requests per min (RPM): Limit 20',
  })
  ok('calibration.single_429_is_suspicion', state.brakeRpm === null, String(state.brakeRpm))
  ok('calibration.single_429_throttles_to_observed', state.learnedLimit === 7,
    `limit=${state.learnedLimit} beobachtet=13`)
  await observe('agnes', 0, {
    status: 429, ms: 80, limit: 40, body: 'Rate limit reached for requests per min (RPM): Limit 20',
  })
  ok('calibration.brake_observed', state.brakeRpm === 13, String(state.brakeRpm))
  ok('calibration.safe_has_margin', state.safeRpm === Math.max(1, Math.floor(state.brakeRpm * 0.9)), `${state.brakeRpm} -> ${state.safeRpm} (90%)`)
  ok('calibration.learned_not_above_safe', state.learnedLimit === Math.max(1, state.safeRpm), `${state.learnedLimit}/${state.safeRpm}`)
  ok('calibration.throttled_phase', snapshotFor(state, { limit: 40 }).phase === 'throttled', snapshotFor(state, { limit: 40 }).phase)

  // Abstand ist Anzeige: Bremspunkt minus Ziel (90 Prozent). Kein fester
  // RPM-Wert mehr — bei 100 RPM sind das 10, bei 13 RPM sind das 2.
  ok('calibration.margin_narrow_when_stable', marginFor({ brakeRpm: 100, safeRpm: 90 }) === 10, String(marginFor({ brakeRpm: 100, safeRpm: 90 })))
  ok('calibration.margin_wide_when_noisy', marginFor({ brakeRpm: 100 }) === 10,
    String(marginFor({ brakeRpm: 100 })))
  // Kein Bremspunkt, kein Ziel: die Abstandsfrage ist leer, nicht erfunden.
  ok('calibration.margin_without_brake_is_zero', marginFor({ samples: 20, ok: 90, err: 10 }) === 0,
    String(marginFor({ samples: 20, ok: 90, err: 10 })))

  // 429 ist eine Klasse, kein Befund. Nur der RPM-Text bewegt den Bremspunkt.
  const scopeTable = [
    ['Rate limit reached for requests per minute', 'requests'],
    ['Too many requests', 'requests'],
    ['tokens per min (TPM) exceeded', 'tokens'],
    ['insufficient_quota', 'budget'],
    ['', 'unknown'],
    ['rate_limit_exceeded', 'unknown'],
  ]
  const scopeWrong = scopeTable.filter(([body, want]) => throttleScopeFor(body) !== want)
  ok('calibration.throttle_scope_table', scopeWrong.length === 0,
    scopeWrong.map(([body, want]) => `${JSON.stringify(body)}->${throttleScopeFor(body)} (${want})`).join(', ') || `${scopeTable.length} Texte`)

  await observe('agnes', 1, {
    status: 429, ms: 50, limit: 40, body: 'Rate limit reached on tokens per min (TPM): Limit 20000, Used 21000',
  })
  ok('calibration.tpm_is_not_brake', twinState.brakeRpm === null && twinState.safeRpm === 5,
    `brake=${twinState.brakeRpm} safe=${twinState.safeRpm}`)
  ok('calibration.tpm_cools_short', twinState.cooldownUntil > Date.now() + 1000 &&
    twinState.cooldownUntil < Date.now() + BUDGET_COOLDOWN_MS,
    String(twinState.cooldownUntil - Date.now()))

  await observe('agnes', 1, {
    status: 429, ms: 50, limit: 40, body: 'insufficient_quota: You exceeded your current quota, billing',
  })
  ok('calibration.budget_is_not_brake', twinState.brakeRpm === null, `brake=${twinState.brakeRpm}`)
  ok('calibration.budget_cools_long', twinState.cooldownUntil - Date.now() > BUDGET_COOLDOWN_MS - 5000,
    String(twinState.cooldownUntil - Date.now()))

  await observe('agnes', 1, { status: 429, ms: 50, limit: 40 })
  ok('calibration.anonymous_429_is_not_brake', twinState.brakeRpm === null,
    `brake=${twinState.brakeRpm} kind=${keyTimeline(twin, 1)[0]?.kind}`)

  // Zwei schnelle Request-429 auf der zweiten Position: die Bremse gilt erst
  // nach dem zweiten, dann aber sofort.
  await observe('agnes', 1, {
    status: 429, ms: 50, limit: 40, body: 'Too many requests: requests per minute exceeded',
  })
  ok('calibration.single_429_is_not_a_brake', twinState.brakeRpm === null,
    `brake=${twinState.brakeRpm}`)
  await observe('agnes', 1, {
    status: 429, ms: 50, limit: 40, body: 'Too many requests: requests per minute exceeded',
  })
  ok('calibration.requests_brake_on_twin', twinState.brakeRpm === 4, String(twinState.brakeRpm))
  ok('calibration.keys_isolated',
    state.brakeRpm === 13 && state.safeRpm === 11 && twinState.brakeRpm === 4 && twinState.safeRpm === 3,
    `key0=${state.brakeRpm}/${state.safeRpm} key1=${twinState.brakeRpm}/${twinState.safeRpm}`)

  // Peak-Probe: Ziel ist 90 Prozent (11 von 13). Ist das Ziel erreicht und
  // Budget frei (observed < learnedLimit), tastet sich der Key Richtung
  // Bremspunkt vor — aber nicht vor `nextProbeAt` (eine Sekunde Pause nach
  // der Messung).
  const earlyProbe = { ...state, learnedLimit: 11, safeRpm: 11, samples: 20, ok: 20, err: 0, rpm: [Date.now()] }
  onSuccess(earlyProbe, { limit: 40, now: Date.now(), observedRpm: 3 })
  ok('calibration.next_probe_gate', earlyProbe.learnedLimit === 11, `probe=${earlyProbe.learnedLimit}`)
  const probeState = { ...state, learnedLimit: 11, safeRpm: 11, samples: 20, ok: 20, err: 0, rpm: [Date.now()] }
  onSuccess(probeState, { limit: 40, now: Date.now() + PROBE_AFTER_MS + 1, observedRpm: 3 })
  ok('calibration.probe_toward_brake_when_budget_free', probeState.learnedLimit > 11 && probeState.learnedLimit <= 13,
    `probe=${probeState.learnedLimit}`)
  const fullProbe = { ...state, learnedLimit: 11, safeRpm: 11, samples: 20, ok: 20, err: 0 }
  onSuccess(fullProbe, { limit: 40, now: Date.now(), observedRpm: 11 })
  ok('calibration.no_probe_when_window_full', fullProbe.learnedLimit === 11, `full=${fullProbe.learnedLimit}`)

  // --- Simulation 1: ein einzelner 429 bei 2 beobachteten Requests ---------
  // Vorher setzte onBrake den Bremspunkt auf die eigene Zaehlung (2) und der
  // Wert blieb in SQLite fuer immer stehen. Jetzt ist der erste 429 ein
  // Verdacht; nach einer ruhigen Phase erholt sich der Key.
  const quietNow = Date.now() + 60 * 60 * 1000
  const single = { ...fresh(40), learnedLimit: 2, safeRpm: 2, rpm: [quietNow - 100, quietNow] }
  onBrake(single, { limit: 40, now: quietNow, observedRpm: 2 })
  ok('brake.single_429_leaves_no_brake', single.brakeRpm === null, `brake=${single.brakeRpm}`)
  ok('brake.single_429_throttles_now', single.learnedLimit === 2, String(single.learnedLimit))
  let quiet = quietNow
  for (let step = 0; step < 40; step += 1) {
    quiet += BRAKE_DECAY_MS
    onSuccess(single, { limit: 40, now: quiet, observedRpm: single.learnedLimit })
  }
  ok('brake.recovers_after_quiet_phase',
    single.brakeRpm === null && single.learnedLimit > 2,
    `nach 40 ruhigen Schritten: limit=${single.learnedLimit} brake=${single.brakeRpm}`)

  // --- Simulation 2: Bremse 40, der Provider hebt sein Limit ---------------
  // Persistiert war learnedLimit 36 bei brakeRpm 40. Ohne Rueckweg blieb der
  // Key bei 36, auch als der Provider 80 erlaubte. Nach jeder ruhigen Phase
  // rueckt die Bremse die halbe Reststrecke zum Deckel hoch, die Rampe folgt.
  const lifted = {
    ...fresh(80), brakeRpm: 40, safeRpm: 36, learnedLimit: 36, samples: 20,
    lastBrakeAt: quiet - BRAKE_DECAY_MS - 1,
  }
  let after = quiet
  for (let step = 0; step < 20; step += 1) {
    onSuccess(lifted, { limit: 80, now: after, observedRpm: lifted.learnedLimit })
    after += BRAKE_DECAY_MS
  }
  ok('brake.follows_raised_limit',
    lifted.brakeRpm === 80 && lifted.learnedLimit > 40,
    `brake=${lifted.brakeRpm} limit=${lifted.learnedLimit}`)

  // --- Simulation 3: Burst-Schutz bleibt ----------------------------------
  // Zwei schnelle 429 senken die Bremse sofort; ein einzelner bleibt ein
  // Verdacht, auch wenn der zweite erst nach dem Fenster kommt.
  const burstNow = quietNow + 24 * 60 * 60 * 1000
  const burst = { ...fresh(120), brakeRpm: 40, safeRpm: 36, learnedLimit: 36, samples: 5 }
  onBrake(burst, { limit: 120, now: burstNow, observedRpm: 30 })
  ok('brake.first_burst_429_keeps_brake', burst.brakeRpm === 40, String(burst.brakeRpm))
  onBrake(burst, { limit: 120, now: burstNow + 1000, observedRpm: 30 })
  ok('brake.two_fast_429_lower_immediately',
    burst.brakeRpm === 30 && burst.learnedLimit === 27,
    `brake=${burst.brakeRpm} limit=${burst.learnedLimit}`)
  const slow = { ...fresh(120), brakeRpm: 40, safeRpm: 36, learnedLimit: 36, samples: 5 }
  onBrake(slow, { limit: 120, now: burstNow, observedRpm: 30 })
  onBrake(slow, { limit: 120, now: burstNow + BRAKE_CONFIRM_MS + 1, observedRpm: 30 })
  ok('brake.slow_second_429_is_not_confirmed', slow.brakeRpm === 40, String(slow.brakeRpm))

  // --- Rampe ohne Bremspunkt folgt der Last, nicht dem Erfolgszaehler ------
  // Vorher: 34 Erfolge bei 1 RPM Last trieben learnedLimit auf 103, der erste
  // Burst kassierte die 429-Kaskade. Der Schritt ist jetzt an die beobachtete
  // Last gekoppelt (hoechstens 25 Prozent darueber).
  const idleKey = { ...fresh(0), learnedLimit: 5, safeRpm: 5 }
  for (let step = 0; step < 34; step += 1) onSuccess(idleKey, { limit: 0, now: 3_000 + step, observedRpm: 1 })
  ok('ramp.no_growth_without_load', idleKey.learnedLimit === 5, String(idleKey.learnedLimit))
  const guarded = { ...fresh(0), learnedLimit: 40, safeRpm: 40 }
  onSuccess(guarded, { limit: 0, now: 5_000, observedRpm: 1 })
  ok('ramp.step_bounded_by_load',
    guarded.learnedLimit === 40 && loadCeilingFor(40, 1) === 40,
    `${guarded.learnedLimit} · Decke ${loadCeilingFor(40, 1)}`)
  let seen = 5
  for (let step = 0; step < 40; step += 1) {
    onSuccess(idleKey, { limit: 0, now: 4_000 + step, observedRpm: seen })
    seen = idleKey.learnedLimit
  }
  ok('ramp.grows_with_load', idleKey.learnedLimit > 20, String(idleKey.learnedLimit))

  flushRouting()
  const row = get('SELECT state FROM routing WHERE key_id = ?', id)
  const stored = row ? JSON.parse(row.state) : {}
  ok('calibration.persisted', Number(stored.brakeRpm) === Number(state.brakeRpm) && Number(stored.safeRpm) === Number(state.safeRpm),
    JSON.stringify({ brake: stored.brakeRpm, safe: stored.safeRpm }))
  const twinRow = get('SELECT state FROM routing WHERE key_id = ?', twin)
  ok('calibration.twin_persisted', Boolean(twinRow) && Number(JSON.parse(twinRow.state).brakeRpm) === 4,
    twinRow ? JSON.parse(twinRow.state).brakeRpm : 'keine Zeile')

  const timeline = keyTimeline(id, 10)
  ok('calibration.timeline_success_and_brake',
    timeline.some((event) => event.kind === 'success') && timeline.some((event) => event.kind === 'brake'),
    timeline.map((event) => event.kind).join(','))
  const twinKinds = keyTimeline(twin, 10).map((event) => event.kind)
  ok('calibration.timeline_separates_throttle_classes',
    ['throttle_tokens', 'throttle_budget'].every((kind) => twinKinds.includes(kind)),
    twinKinds.join(','))
  ok('calibration.no_secret_in_timeline',
    !JSON.stringify(keyTimeline(twin, 10)).includes('agnes-rpm-calibration-fixture'),
    'Key-Wert steht nicht in der Historie')

  const snap = await routingSnapshot('agnes')
  const key = snap.keys.find((entry) => entry.key === id)
  ok('calibration.snapshot_exposes_state',
    key && key.brakeRpm === state.brakeRpm && key.safeRpm === state.safeRpm && Array.isArray(key.timeline),
    JSON.stringify({ brake: key?.brakeRpm, safe: key?.safeRpm, events: key?.timeline?.length || 0 }))
  ok('calibration.snapshot_has_confidence', key && key.confidence >= 0 && key.confidence <= 1, String(key?.confidence))
  ok('calibration.snapshot_has_phase', key?.phase === 'throttled' && snap.keys.find((e) => e.key === twin)?.phase === 'throttled',
    `${key?.phase}/${snap.keys.find((e) => e.key === twin)?.phase}`)
  ok('calibration.snapshot_has_savings',
    snap.savings && snap.savings.estimatedTokens >= 0 && snap.savings.samples === snap.savings.compressions &&
    (snap.savings.period === null || typeof snap.savings.period.from === 'string'),
    JSON.stringify(snap.savings || null))
  ok('calibration.snapshot_has_stability', Boolean(snap.stability) && (snap.stability.availability === null || Number.isFinite(snap.stability.availability)),
    JSON.stringify(snap.stability || null))

  // Neustart: ein zweiter Prozess liest denselben Store. Nur so ist "persistiert"
  // mehr als "ich habe die Zeile gerade selbst geschrieben und wieder gelesen".
  const urls = {
    keystore: pathToFileURL(path.join(ROOT, 'factory', 'lib', 'routing', 'keystore.mjs')).href,
    timeline: pathToFileURL(path.join(ROOT, 'factory', 'lib', 'routing', 'timeline.mjs')).href,
  }
  const childCode = `
    const { memory } = await import(${JSON.stringify(urls.keystore)})
    const { keyTimeline } = await import(${JSON.stringify(urls.timeline)})
    const state = memory(40, 'agnes').keys['agnes#key#0']
    const events = keyTimeline('agnes#key#0', 20)
    console.log(JSON.stringify({
      learnedLimit: state.learnedLimit, safeRpm: state.safeRpm, brakeRpm: state.brakeRpm,
      samples: state.samples, events: events.length, kinds: [...new Set(events.map((e) => e.kind))],
    }))
  `
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', childCode], {
    cwd: ROOT,
    encoding: 'utf8',
    env: {
      ...process.env,
      FACTORY_DATA_DIR: TMP,
      FACTORY_DB: path.join(TMP, 'factory.db'),
      FACTORY_RPM_LIMIT: '',
      AGNES_API_KEY: 'agnes-rpm-calibration-fixture',
      AGNES_API_KEY_2: 'agnes-rpm-calibration-fixture-2',
    },
  })
  const lines = String(child.stdout || '').trim().split('\n').filter(Boolean)
  let revived = null
  try { revived = JSON.parse(lines[lines.length - 1]) } catch { revived = null }
  ok('calibration.survives_restart',
    Boolean(revived) && revived.brakeRpm === 13 && revived.safeRpm === 11 && revived.samples === state.samples,
    revived ? JSON.stringify(revived) : `${String(child.stderr || '').slice(-240)}`)
  ok('calibration.timeline_survives_restart',
    Boolean(revived) && revived.events >= 2 && revived.kinds.includes('brake'),
    revived ? `${revived.events} Zeilen · ${revived.kinds.join(',')}` : 'kein Kindprozess-Ergebnis')

  // Ein Betreiberdeckel ist die Obergrenze, nicht der Start. Vorher sprang ein
  // frischer Key mit FACTORY_RPM_LIMIT sofort auf das Limit; der Test ohne Env
  // konnte das nie sehen.
  process.env.FACTORY_RPM_LIMIT = '40'
  reloadKeys('agnes')
  const envState = memory(40, 'agnes').keys[id]
  ok('calibration.env_limit_is_ceiling_not_start',
    envState.learnedLimit === 5 && envState.safeRpm === 5 && envState.samples === 0,
    `limit=${envState.learnedLimit} safe=${envState.safeRpm}`)
  ok('calibration.env_limit_caps_router', rpmLimitFor('agnes') === 40, String(rpmLimitFor('agnes')))
  ok('calibration.ramp_starts_at_five',
    startRpm(40) === 5 && startRpm(5) === 5 && startRpm(3) === 3 && startRpm(0) === 5,
    `${startRpm(40)}/${startRpm(5)}/${startRpm(3)}/${startRpm(0)}`)
  const ramp = { learnedLimit: startRpm(40), safeRpm: startRpm(40), samples: 0, ok: 0, err: 0 }
  for (let step = 0; step < 80; step += 1) {
    onSuccess(ramp, { limit: 40, now: 1_000 + step, observedRpm: ramp.learnedLimit })
  }
  ok('calibration.ramp_clamped_to_ceiling', ramp.learnedLimit === 40 && ramp.safeRpm === 40,
    `${ramp.learnedLimit}/${ramp.safeRpm}`)
  process.env.FACTORY_RPM_LIMIT = ''
} catch (error) {
  failed += 1
  console.log(`FAIL  calibration.setup — ${error.message}`)
} finally {
  const { closeDb } = await import('../lib/db.mjs')
  closeDb()
  rmSync(TMP, { recursive: true, force: true })
}

if (failed) {
  console.log(`${failed} Pruefung(en) rot`)
  process.exit(1)
}
console.log('RPM-Kalibrierung gruen (langsam hoch, Bremspunkt, Abstand, Isolation, Neustart)')
