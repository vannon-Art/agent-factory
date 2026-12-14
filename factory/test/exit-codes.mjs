// Eine Zahl, eine Bedeutung. Dieser Test haelt die Zuordnung Fehler->Exit-Code
// fest, damit 99 nicht wieder zum Sammelbecken fuer alles wird.
import { readFileSync } from 'node:fs'
import { JOB_EXIT, exitForError } from '../lib/job-exit.mjs'
import { createRunner } from './harness.mjs'

// Bootstrap aus `harness.mjs`: Zähler, Format und Exit-Code an einer Stelle.
const { ok, done } = createRunner()

const codes = Object.entries(JOB_EXIT)
ok('exit.codes_unique', new Set(codes.map(([, v]) => v)).size === codes.length, codes.map(([k, v]) => `${k}=${v}`).join(' '))

ok('exit.capacity_no_key', exitForError(Object.assign(new Error('x'), { code: 'no_key' })) === JOB_EXIT.capacity)
ok('exit.capacity_busy', exitForError(Object.assign(new Error('x'), { code: 'keys_busy' })) === JOB_EXIT.capacity)
ok('exit.context_overflow', exitForError(Object.assign(new Error('x'), { code: 'context_overflow' })) === 93)
ok('exit.route_exhausted', exitForError(Object.assign(new Error('x'), { code: 'no_pool_model' })) === 94)
ok('exit.unhandled', exitForError(new Error('irgendwas')) === 99)
// Die drei neuen Fehlerklassen haben eigene Codes. Vorher waren sie im Ledger
// von einem unbehandelten Crash nicht zu unterscheiden (alle 99).
ok('exit.bad_request', exitForError(Object.assign(new Error('x'), { code: 'bad_request' })) === 89)
ok('exit.provider_unavailable', exitForError(Object.assign(new Error('x'), { code: 'provider_unavailable' })) === 90)
ok('exit.key_rejected', exitForError(Object.assign(new Error('x'), { code: 'key_rejected' })) === 91)
ok('exit.unhandled_unknown_code', exitForError(Object.assign(new Error('x'), { code: 'provider_error' })) === 99)
ok('exit.no_error_object', exitForError(null) === 99)

// 95 gehoert dem Contract, nicht dem Budget: die Zaehler in Ledger und Metriken
// lesen genau diese Zahl.
const rules = readFileSync(new URL('../lib/job-rules.mjs', import.meta.url), 'utf8')
const metrics = readFileSync(new URL('../lib/metrics.mjs', import.meta.url), 'utf8')
// Die Regel steht an einer Stelle: `job-rules.isContractRejected`. `metrics.mjs`
// liest sie, statt sie ein zweites Mal zu formulieren. Der Test prueft deshalb
// die Zahl UND die Richtung des Zugriffs, nicht die Kopie.
ok('exit.95_is_contract',
  JOB_EXIT.contractInvalid === 95 && /JOB_EXIT\.contractInvalid/.test(rules) && /isContractRejected/.test(metrics))

// Fuenf Stellen fuehrten 95 als Zahl im Rumpf. `JOB_EXIT` ist der Besitzer; wo
// die Zahl steht, kann sie umgedeutet werden, ohne dass jemand die Tabelle
// anfasst. Der Test liest die Dateien, weil eine Zahl im Rumpf kein Export ist
// und von aussen nicht sichtbar waere.
const exitLiteralFiles = [
  'job-ledger.mjs', 'metrics.mjs', 'skill-quality.mjs', 'skill-telemetry.mjs',
  'orchestrator/turn/finish.mjs',
]
const exitLiterals = exitLiteralFiles.filter((rel) => /(=|:)\s*95\b/.test(readFileSync(new URL(`../lib/${rel}`, import.meta.url), 'utf8')))
ok('exit.95_no_literal_in_body', exitLiterals.length === 0, exitLiterals.join(', ') || 'keine Zahl')

// Die Wiederaufnahme nach einem Neustart: ein unterbrochener `runs`-Eintrag
// wird `crash` (99 bleibt der Code fuer Unbehandeltes), ein unterbrochener Job
// laeuft per Guard zurueck in die Queue und blockt nach dem Limit mit 92. Der
// Pump klassifiziert weiter ueber `exitForError`; beide Anker lesen die echte
// Kette in `orchestrator/restart.mjs`, nicht eine Zeilenform.
const restart = readFileSync(new URL('../lib/orchestrator/restart.mjs', import.meta.url), 'utf8')
const poolSource = readFileSync(new URL('../lib/orchestrator/pool.mjs', import.meta.url), 'utf8')
ok(
  'exit.restart_resume_chain',
  JOB_EXIT.unexpected === 99 && JOB_EXIT.blockedBeforeStart === 92 &&
    /outcome = 'crash'/.test(restart) && /transition\(row\.id, 'requeue'/.test(restart) &&
    /resume_limit_reached/.test(restart),
  'Run crash + Job requeue + Limit 92',
)
ok('exit.pump_uses_classifier', /const exit = exitForError\(error\)/.test(poolSource))

process.exit(done('exit-codes') ? 0 : 1)
