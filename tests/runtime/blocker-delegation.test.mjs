// Pflichtfaelle fuer typisierte Delegation: Pflichtfelder, Schema-Pruefung vor
// dem Store, genau eine Funktion fuer Editor-Reparaturjobs, kein Freitext.
import { test, eq, ok, notOk, throws, includes } from '../helpers/harness.mjs'
import { createStore } from '../../factory/runtime/store.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import {
  BLOCKER_DELEGATION_FIELDS, validateBlockerDelegation, createBlockerDelegation,
  delegateBlockerToEditor, gateBlockerFor, delegationGoalText,
} from '../../factory/runtime/blocker-delegation.mjs'

export const required = [
  'runtime.delegation.fields_exact',
  'runtime.delegation.schema_rejects_missing_and_wrong',
  'runtime.delegation.no_editor_job_without_valid_schema',
  'runtime.delegation.single_function_builds_typed_goal',
  'runtime.delegation.gate_blocker_has_all_fields',
]

const blocker = (over = {}) => ({
  errorType: 'role_invalid', exactMessage: 'Rolle nicht in der Whitelist: student',
  affectedFile: 'src/coreLoop.js', jobId: 'job-1', deliveryId: 'delivery-1',
  exitCode: 95, expectedRole: 'editor', actualRole: 'student', ...over,
})

test('runtime.delegation.fields_exact', () => {
  eq([...BLOCKER_DELEGATION_FIELDS], [
    'errorType', 'exactMessage', 'affectedFile', 'jobId', 'deliveryId',
    'exitCode', 'expectedRole', 'actualRole',
  ])
})

test('runtime.delegation.schema_rejects_missing_and_wrong', () => {
  ok(validateBlockerDelegation(blocker()).ok)
  notOk(validateBlockerDelegation('Fehler als Freitext').ok)
  notOk(validateBlockerDelegation(null).ok)
  for (const field of BLOCKER_DELEGATION_FIELDS) {
    const copy = blocker()
    delete copy[field]
    const check = validateBlockerDelegation(copy)
    notOk(check.ok, `fehlendes Feld ${field} muss abgelehnt werden`)
    ok(check.errors.some((entry) => entry.field === field && entry.code === 'delegation_field_missing'))
  }
  for (const [field, value] of [['errorType', ' '], ['exactMessage', ''], ['jobId', 42], ['deliveryId', ''], ['exitCode', '95'], ['expectedRole', null]]) {
    notOk(validateBlockerDelegation(blocker({ [field]: value })).ok, `falscher Wert fuer ${field}`)
  }
  ok(validateBlockerDelegation(blocker({ deliveryId: null })).ok, 'deliveryId darf null sein')
  const error = throws(() => createBlockerDelegation({ ...blocker(), exactMessage: undefined }))
  eq(error.code, 'delegation_invalid')
  eq(error.exit, 95)
  ok(error.errors.some((entry) => entry.field === 'exactMessage'))
})

test('runtime.delegation.no_editor_job_without_valid_schema', () => {
  const store = createStore({ file: ':memory:' })
  const eventLog = createEventLog()
  const ctx = { store, eventLog }
  try {
    for (const bad of ['Blocker: PIXI board fehlt', { ...blocker(), exitCode: undefined }, { ...blocker(), expectedRole: '' }]) {
      const error = throws(() => delegateBlockerToEditor({ ctx, blocker: bad, newJobId: 'job-editor-1', now: () => 10 }))
      eq(error.code, 'delegation_invalid')
      eq(error.exit, 95)
    }
    eq(store.listJobs().length, 0, 'kein Editor-Job bei ungueltigem Blocker')
    eq(eventLog.list().length, 0, 'kein Event bei abgelehnter Delegation')
  } finally { store.close() }
})

test('runtime.delegation.single_function_builds_typed_goal', () => {
  const store = createStore({ file: ':memory:' })
  const eventLog = createEventLog()
  const source = store.createJob({ id: 'job-gate-1', role: 'gate', goal: 'Pruefe tests/cli-test.mjs.', now: 5 })
  const ctx = { store, eventLog }
  try {
    const created = delegateBlockerToEditor({
      ctx, blocker: blocker({ jobId: source.id, deliveryId: null }), newJobId: 'job-editor-2', now: () => 20,
      marker: '[gate-reparatur]', round: 1, limit: 2, replacesJobId: source.id, generation: 2,
    })
    eq(created.role, 'editor')
    eq(created.replacesJobId, source.id)
    eq(created.generation, 2)
    includes(created.goal, '[gate-reparatur] Runde 1/2')
    includes(created.goal, 'src/coreLoop.js')
    includes(created.goal, 'Exit 95')
    includes(created.goal, 'Rolle nicht in der Whitelist: student')
    const line = created.goal.split('\n').find((entry) => entry.startsWith('Delegation (schema-geprueft): '))
    ok(line, 'schema-geprueftes Delegationsobjekt steht im Goal')
    const parsed = JSON.parse(line.slice('Delegation (schema-geprueft): '.length))
    eq(parsed, {
      errorType: 'role_invalid', exactMessage: 'Rolle nicht in der Whitelist: student',
      affectedFile: 'src/coreLoop.js', jobId: source.id, deliveryId: null,
      exitCode: 95, expectedRole: 'editor', actualRole: 'student',
    })
    eq(store.listJobs().filter((job) => job.role === 'editor').length, 1)
    const text = delegationGoalText({ blocker: blocker(), marker: '[gate-reparatur]', round: 2, limit: 2 })
    includes(text, 'Runde 2/2')
    throws(() => delegationGoalText({ blocker: { errorType: 'x' }, marker: '[gate-reparatur]' }))
  } finally { store.close() }
})

test('runtime.delegation.gate_blocker_has_all_fields', () => {
  const job = {
    id: 'job-gate-9', role: 'gate', exit: 96, state: 'blocked',
    result: {
      code: 'gate_check_failed',
      contract: { role: 'gate', changeReasons: { 'src/game.js': 'Reparaturversuch' } },
      testProtocols: [{ path: 'tests/cli-test.mjs', exitCode: 1, ok: false, stdout: '', stderr: 'SyntaxError: Game fehlt' }],
    },
    deliverable: { id: 'delivery-9' },
  }
  const built = gateBlockerFor({ job, failures: job.result.testProtocols })
  ok(validateBlockerDelegation(built).ok, JSON.stringify(validateBlockerDelegation(built).errors))
  eq(built.jobId, 'job-gate-9')
  eq(built.deliveryId, 'delivery-9')
  eq(built.exitCode, 1)
  eq(built.affectedFile, 'tests/cli-test.mjs')
  includes(built.exactMessage, 'SyntaxError: Game fehlt')
  eq(built.expectedRole, 'gate')
  eq(built.actualRole, 'gate')
})
