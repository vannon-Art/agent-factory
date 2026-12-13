// P8-B1: LoopContext + pure decideStep. Die Decision Table ist der Vertrag:
// jede Zeile nennt Eingabe und erwartete Aktion. Der Delegationstest faehrt
// denselben Pfad mit echter DB und Heartbeat; dieser Lauf braucht weder Daemon
// noch Netz noch Modell.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRunner } from './harness.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const { ok, done } = createRunner()
const { LOOP_ACTIONS, LOOP_TRIGGERS, createLoopContext, decideLoop, decideStep } = await import('../lib/loop.mjs')

const step = (ctx) => decideStep(ctx)
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

// --- 1. Kontext und geschlossene Aktionsliste ------------------------------
ok('loopDecide.actions_closed',
  LOOP_ACTIONS.length === 6 && new Set(LOOP_ACTIONS).size === 6,
  LOOP_ACTIONS.join(','))

const normalized = createLoopContext({
  kind: 'manager', activeChildren: '2', rounds: -1, maxRounds: 0,
  contractStatus: 'complete', contractError: 1, childFailure: 'kind kaputt',
})
ok('loopDecide.context_normalized',
  Object.isFrozen(normalized) &&
  normalized.activeChildren === 2 && normalized.rounds === 0 &&
  normalized.maxRounds === 0 && normalized.contractError === true &&
  normalized.childFailure === 'kind kaputt',
  `${normalized.activeChildren}/${normalized.rounds}/${normalized.maxRounds}`)

let unknownKind = null
try { createLoopContext({ kind: 'quatsch' }) } catch (error) { unknownKind = error }
ok('loopDecide.context_rejects_unknown_kind',
  /unbekannte Art/.test(String(unknownKind?.message || '')),
  unknownKind?.message || 'kein Fehler')

// --- 2. Wake-Guard (wakeParent) -------------------------------------------
ok('loopDecide.wake_unknown_parent',
  same(step({ kind: 'wake', parentState: null }), { action: 'ignore', reason: 'unknown_parent' }))
ok('loopDecide.wake_not_waiting',
  same(step({ kind: 'wake', parentState: 'running' }), { action: 'ignore', reason: 'not_waiting' }))
ok('loopDecide.wake_active_children',
  same(step({ kind: 'wake', parentState: 'waiting', activeChildren: 1 }), { action: 'wait', reason: 'active_children' }))
ok('loopDecide.wake_resume',
  same(step({ kind: 'wake', parentState: 'waiting', activeChildren: 0 }), { action: 'resume', reason: 'children_terminal' }))

// --- 3. Manager-Schritt (runJob) ------------------------------------------
ok('loopDecide.manager_non_manager',
  same(step({ kind: 'manager', manager: false, activeChildren: 3 }), { action: 'finish', reason: 'not_manager' }))
ok('loopDecide.manager_waits',
  same(step({ kind: 'manager', manager: true, activeChildren: 1, rounds: 0, maxRounds: 3 }),
    { action: 'wait', reason: 'active_children' }))
ok('loopDecide.manager_round_limit',
  same(step({ kind: 'manager', manager: true, activeChildren: 1, rounds: 3, maxRounds: 3 }),
    { action: 'block_rounds', reason: 'round_limit' }))
ok('loopDecide.manager_zero_limit',
  same(step({ kind: 'manager', manager: true, activeChildren: 1, rounds: 0, maxRounds: 0 }),
    { action: 'block_rounds', reason: 'round_limit' }))
ok('loopDecide.manager_rejects_complete_over_failure',
  same(step({
    kind: 'manager', manager: true, activeChildren: 0,
    contractStatus: 'complete', childFailure: 'Kind kaputt',
  }), { action: 'reject_complete', reason: 'failed_children' }))
ok('loopDecide.manager_complete_without_failure',
  same(step({ kind: 'manager', manager: true, activeChildren: 0, contractStatus: 'complete' }),
    { action: 'finish', reason: 'no_blocker' }))
ok('loopDecide.manager_contract_error_skips_reject',
  same(step({
    kind: 'manager', manager: true, activeChildren: 0,
    contractStatus: 'complete', contractError: true, childFailure: 'Kind kaputt',
  }), { action: 'finish', reason: 'no_blocker' }))
ok('loopDecide.manager_blocked_status_finishes',
  same(step({
    kind: 'manager', manager: true, activeChildren: 0,
    contractStatus: 'blocked', childFailure: 'Kind kaputt',
  }), { action: 'finish', reason: 'no_blocker' }))

// --- 3b. Kanonischer Einstieg: ein Entscheider, sechs Ausloeser ----------
const WAKE_TRIGGERS = ['event.job.end', 'event.manager.wait', 'child_end', 'user_message', 'timeout', 'heartbeat']
ok('loopDecide.triggers_closed',
  same(Object.keys(LOOP_TRIGGERS).sort(), [...WAKE_TRIGGERS, 'manager_turn'].sort()),
  Object.keys(LOOP_TRIGGERS).join(','))
for (const trigger of WAKE_TRIGGERS) {
  const tag = trigger.replace(/[^a-z]/g, '_')
  ok(`loopDecide.trigger_${tag}_resume`,
    same(decideLoop(trigger, { parentState: 'waiting', activeChildren: 0 }), { action: 'resume', reason: 'children_terminal' }))
  ok(`loopDecide.trigger_${tag}_wait`,
    same(decideLoop(trigger, { parentState: 'waiting', activeChildren: 2 }), { action: 'wait', reason: 'active_children' }))
  ok(`loopDecide.trigger_${tag}_ignore`,
    same(decideLoop(trigger, { parentState: 'running' }), { action: 'ignore', reason: 'not_waiting' }))
}
ok('loopDecide.manager_turn_waits',
  same(decideLoop('manager_turn', { manager: true, activeChildren: 1, rounds: 0, maxRounds: 3 }), { action: 'wait', reason: 'active_children' }))
ok('loopDecide.manager_turn_rejects',
  same(decideLoop('manager_turn', { manager: true, activeChildren: 0, contractStatus: 'complete', childFailure: 'Kind kaputt' }), { action: 'reject_complete', reason: 'failed_children' }))
let unknownTrigger = null
try { decideLoop('quatsch', {}) } catch (error) { unknownTrigger = error }
ok('loopDecide.unknown_trigger_throws', /unbekannt/.test(String(unknownTrigger?.message || '')), unknownTrigger?.message || 'kein Fehler')

// --- 4. Reinheit und Verdrahtung ------------------------------------------
const input = {
  kind: 'manager', manager: true, activeChildren: 0,
  contractStatus: 'complete', childFailure: 'Kind kaputt',
}
const before = JSON.stringify(input)
const first = decideStep(input)
const second = decideStep(input)
ok('loopDecide.decision_is_pure',
  same(first, second) && JSON.stringify(input) === before,
  `${first.action}/${second.action}`)

const loopSource = readFileSync(path.join(ROOT, 'factory', 'lib', 'loop.mjs'), 'utf8')
// Seit dem Audit-Schnitt entscheidet BEIDES ueber den einen `decideLoop`:
// der Turn-Abschluss mit `manager_turn`, der Wake-Pfad mit seinem Ausloeser.
const orchestrator = readFileSync(path.join(ROOT, 'factory', 'lib', 'orchestrator', 'turn', 'finish.mjs'), 'utf8')
const manager = readFileSync(path.join(ROOT, 'factory', 'lib', 'orchestrator', 'manager', 'wake.mjs'), 'utf8')
ok('loopDecide.module_has_no_imports',
  !/^import\s/m.test(loopSource) && !/\bfrom\s+'/m.test(loopSource),
  'loop.mjs ist reine Funktion')
ok('loopDecide.wired_in_loop',
  /decideLoop\('manager_turn'/.test(orchestrator) &&
  /step\.action === 'block_rounds'/.test(orchestrator) &&
  /decideLoop\(source/.test(manager) &&
  /step\.action !== 'resume'/.test(manager) &&
  !/decideStep\(/.test(manager) &&
  !/decideStep\(\{/.test(orchestrator),
  'beide Pfade entscheiden ueber den einen decideLoop')

process.exit(done('loopDecide') ? 0 : 1)
