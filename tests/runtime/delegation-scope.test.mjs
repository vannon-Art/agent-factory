// Pflichtfall fuer den Delegations-Scope-Guard: bereits erfolgreich bearbeitete
// oder per crosscheck gepruefte Pfade werden nicht erneut delegiert; Fehler-
// Digests sperren nichts, doppelte Eintraege ziehen zusammen.
import { test, eq, ok, notOk, includes } from '../helpers/harness.mjs'
import { jobDigest, planDelegation } from '../../factory/runtime/orchestrator.mjs'

export const required = ['runtime.delegation.scope_guard_skips_done_paths']

test('runtime.delegation.scope_guard_skips_done_paths', () => {
  const prior = [
    '- crosscheck (complete): Crosscheck gruen fuer src/game.js | Pfade: src/game.js',
    '- gate (failed): SyntaxError in src/game.js | Pfade: src/game.js',
  ].join(String.fromCharCode(10))
  const planned = planDelegation({
    contract: { delegation: [
      { role: 'kontext', goal: 'Sammle Kontext zu src/game.js.' },
      { role: 'editor', goal: 'Aendere src/game.js.' },
      { role: 'editor', goal: 'Aendere src/other.js.' },
      { role: 'editor', goal: 'Aendere src/other.js.' },
    ] },
    workspaceEmpty: false,
    knownRoles: ['kontext', 'editor', 'crosscheck'],
    prior,
  })
  eq(planned.map((entry) => entry.role), ['kontext', 'editor'])
  includes(planned[1].goal, 'src/other.js')
  notOk(planned.some((entry) => entry.goal.includes('src/game.js')), 'bereits gepruefte Pfade werden nicht erneut delegiert')
  ok(planned.length === 2, 'doppelte Delegation zieht zusammen')
  const digest = jobDigest({ role: 'editor', state: 'complete', result: { contract: { summary: 'Fertig.', changeReasons: { 'src/game.js': 'Export korrigiert.' } } } })
  includes(digest, 'Pfade: src/game.js')
})
