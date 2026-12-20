// Contract-Validierung fuer das optionale Delegationsfeld des Orchestrators:
// echte Rollen, echte Auftraege, keine Selbstdelegation, harte Obergrenze.
import { test, eq, ok, notOk } from '../helpers/harness.mjs'
import { DELEGATION_LIMIT, validateContract } from '../../factory/core/contract.mjs'

export const required = [
  'core.contract.delegation_valid',
  'core.contract.delegation_limit',
  'core.contract.delegation_invalid_role',
  'core.contract.delegation_self_and_fields',
]

const knownRoles = ['orchestrator', 'editor', 'kontext', 'crosscheck', 'team-lead']

const orchestrator = (over = {}) => ({
  role: 'orchestrator',
  status: 'complete',
  summary: 'Plan steht und ist delegiert.',
  evidence: ['Lage: 1 Workspace, 0 Blocker'],
  scope: 'Ansicht umbauen und pruefen',
  acceptance: 'Ansicht gebaut, Crosscheck bestanden',
  board: {
    state: 'done', summary: 'Delegation vorbereitet', openTasks: [], knownIssues: [], checked: ['Lage'], handoff: '',
  },
  plan: {
    steps: [{ id: 'delegate', title: 'Delegieren', purpose: 'Kinder starten', depends_on: [], expected_result: 'Ergebnisse', acceptance: 'Tests gruen' }],
    tests: ['Delegation startet Kinder'],
    chain: [
      { role: 'thinker', perspective: 'Struktur', contribution: 'Kinder in Reihenfolge gebracht' },
      { role: 'art-director', perspective: 'Wirkung', contribution: 'Ergebnis fuer den Nutzer beschrieben' },
    ],
  },
  ...over,
})

const codes = (result) => result.errors.map((entry) => entry.code)

test('core.contract.delegation_valid', () => {
  const result = validateContract(orchestrator({
    delegation: [
      { role: 'kontext', goal: 'Sammle Kontext in src/.' },
      { role: 'editor', goal: 'Baue die Ansicht in src/app.jsx.' },
      { role: 'crosscheck', goal: 'Pruefe die Ansicht gegen die Abnahme.' },
    ],
  }), { role: 'orchestrator', knownRoles })
  ok(result.ok, JSON.stringify(result.errors))
  const empty = validateContract(orchestrator({ delegation: [] }), { role: 'orchestrator', knownRoles })
  ok(empty.ok, JSON.stringify(empty.errors))
})

test('core.contract.delegation_limit', () => {
  const list = Array.from({ length: DELEGATION_LIMIT + 1 }, (_, index) => ({
    role: 'editor', goal: `Teil ${index} umsetzen.`,
  }))
  const result = validateContract(orchestrator({ delegation: list }), { role: 'orchestrator', knownRoles })
  notOk(result.ok)
  ok(codes(result).includes('delegation_too_large'))
  const atLimit = validateContract(orchestrator({ delegation: list.slice(0, DELEGATION_LIMIT) }), { knownRoles })
  ok(atLimit.ok, JSON.stringify(atLimit.errors))
  const notArray = validateContract(orchestrator({ delegation: { role: 'editor', goal: 'x' } }), { knownRoles })
  ok(codes(notArray).includes('delegation_invalid'))
})

test('core.contract.delegation_invalid_role', () => {
  const unknown = validateContract(orchestrator({
    delegation: [{ role: 'gibts-nicht', goal: 'Etwas tun.' }],
  }), { knownRoles })
  ok(codes(unknown).includes('delegation_role_unknown'))
  const missing = validateContract(orchestrator({
    delegation: [{ role: '  ', goal: 42 }, 'kaputt'],
  }), { knownRoles })
  const found = codes(missing)
  ok(found.includes('delegation_role_missing'))
  ok(found.includes('delegation_goal_missing'))
  ok(found.includes('delegation_invalid'))
})

test('core.contract.delegation_self_and_fields', () => {
  const self = validateContract(orchestrator({
    delegation: [{ role: 'orchestrator', goal: 'Delegiere an mich selbst.' }],
  }), { knownRoles })
  ok(codes(self).includes('delegation_self'))
  const noGoal = validateContract(orchestrator({
    delegation: [{ role: 'editor', goal: '   ' }],
  }), { knownRoles })
  ok(codes(noGoal).includes('delegation_goal_missing'))
  const nonOrch = validateContract({
    role: 'editor', status: 'complete', summary: 'Fertig.', evidence: ['x'],
    board: orchestrator().board,
    delegation: [{ role: 'editor', goal: 'Doppelt.' }],
  }, { role: 'editor', knownRoles })
  ok(nonOrch.ok, 'delegation ist optional und wird nicht still verworfen')
})
