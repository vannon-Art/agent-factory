// Exit 93 ist keine Sackgasse: einmal halbieren, erneut versuchen, erst dann
// aufgeben. Der Test prueft die reine Planung, den Einmal-Merker, die
// Untergrenze und die Verdrahtung im Pump.
import { readFileSync } from 'node:fs'
import { planContextRecovery, resetContextRecovery, CONTEXT_RECOVERY_FLOOR_BYTES } from '../lib/context-recovery.mjs'
import { exitForError, JOB_EXIT } from '../lib/job-exit.mjs'

let failed = 0
let checks = 0
const ok = (name, condition, detail = '') => {
  checks += 1
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

resetContextRecovery()
const big = 'x'.repeat(20000)
const first = planContextRecovery('job-rec-1', big)
ok('recovery.plan_exists', Boolean(first), JSON.stringify(first && { von: first.fromBytes, nach: first.toBytes }))
ok('recovery.halves_budget', first && first.budgetBytes === 10000 && first.toBytes < first.fromBytes, `${first?.fromBytes} → ${first?.toBytes} (Budget ${first?.budgetBytes})`)
ok('recovery.keeps_hint', Boolean(first) && /read_job_result/.test(first.context), first?.context.slice(-80))
ok('recovery.once_per_run', planContextRecovery('job-rec-1', big) === null)
ok('recovery.floor_blocks_tiny', planContextRecovery('job-rec-2', 'y'.repeat(CONTEXT_RECOVERY_FLOOR_BYTES - 1)) === null)
resetContextRecovery()
ok('recovery.reset_allows_again', Boolean(planContextRecovery('job-rec-1', big)))

ok('recovery.exit_unchanged', exitForError(Object.assign(new Error('x'), { code: 'context_overflow' })) === JOB_EXIT.contextOverflow && JOB_EXIT.contextOverflow === 93)

// Seit dem Schnitt vom 11.12.2026 wired der Pump die Recovery;
// `orchestrator.mjs` ist nur noch die Fassade.
const orchestrator = readFileSync(new URL('../lib/orchestrator/pool.mjs', import.meta.url), 'utf8')
// Die Verdrahtung ist eine Reihenfolge, keine Zeilenform: nach der Halbierung
// muss der Pump den Job per `transition(..., 'requeue', { context })`
// zuruecksetzen und ihn danach wieder als `queued` fuehren. Die frueher
// gepruefte Objektform (`state: 'queued', context: …`) steht so nicht mehr im
// Code — sie war nach dem Umbau auf `transition()` falsch-negativ.
ok(
  'recovery.pump_wired',
  /planContextRecovery\(job\.id, job\.context/.test(orchestrator) &&
    /'context\.recovery'/.test(orchestrator) &&
    /transition\(job\.id, 'requeue', \{\s*context: recovery\.context\s*\}\)[\s\S]{0,800}?job\.state = 'queued'/.test(orchestrator),
  'planContextRecovery + transition(requeue, context) + job.state = queued + trace context.recovery'
)

// Simulierter Lauf: erster Versuch ueberschreitet, Recovery greift, zweiter
// Versuch scheitert erneut → 93, kein dritter Versuch.
resetContextRecovery()
let attempts = 0
let exit = null
while (attempts < 5) {
  attempts += 1
  const recovery = planContextRecovery('job-rec-3', big)
  if (!recovery) { exit = exitForError(Object.assign(new Error('Kontextbudget'), { code: 'context_overflow' })); break }
}
ok('recovery.one_retry_then_93', attempts === 2 && exit === 93, `Versuche=${attempts} exit=${exit}`)

console.log(failed === 0 ? `\nPASS  context-recovery (${checks} Pruefungen, 0 Fehler)` : `\nFAIL  context-recovery (${checks} Pruefungen, ${failed} Fehler)`)
process.exit(failed === 0 ? 0 : 1)
