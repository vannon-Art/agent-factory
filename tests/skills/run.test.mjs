// Pflichtfaelle fuer den einen Validator-Runner: deklarative Pruefer liefern
// Befunde statt stiller Trace, unbekannte Typen und fehlende Custom-Pruefer
// sind Fehler, nicht Schweigen.
import { test, eq, ok, includes } from '../helpers/harness.mjs'
import { normalizeSkill } from '../../factory/skills/model.mjs'
import { runValidators, VALIDATOR_TYPES } from '../../factory/skills/run.mjs'
import { BUILTIN_SKILLS } from '../../factory/skills/builtins.mjs'

function skill(id, validators) {
  return normalizeSkill({ id, name: id, source: 'builtin', validators })
}

function codes(result) {
  return result.findings.map((finding) => `${finding.skill}:${finding.code}`)
}

export const required = [
  'skills.run.types_known', 'skills.run.good_output_ok',
  'skills.run.requires_fields_missing', 'skills.run.requires_fields_dotted',
  'skills.run.non_empty_array', 'skills.run.one_of_rejected',
  'skills.run.custom_pass_and_fail', 'skills.run.custom_missing',
  'skills.run.unknown_type_reported', 'skills.run.multi_skill_aggregated',
  'skills.run.invalid_output_reported',
  'skills.run.diff_guard_uses_change_reasons',
]

test('skills.run.types_known', () => {
  eq(VALIDATOR_TYPES, ['requires_fields', 'non_empty_array', 'one_of', 'custom'])
})

test('skills.run.good_output_ok', () => {
  const s = skill('guard', [
    { type: 'requires_fields', fields: ['role', 'status', 'summary', 'board.state'] },
    { type: 'non_empty_array', field: 'evidence' },
    { type: 'one_of', field: 'status', values: ['complete', 'partial'] },
  ])
  const result = runValidators([s], {
    role: 'editor', status: 'complete', summary: 'Fertig.', evidence: ['test: 4/4'], board: { state: 'closed' },
  })
  eq(result, { ok: true, findings: [] })
})

test('skills.run.requires_fields_missing', () => {
  const s = skill('guard', [{ type: 'requires_fields', fields: ['summary', 'evidence'] }])
  const result = runValidators([s], { summary: '' })
  eq(result.ok, false)
  eq(codes(result), ['guard:field_missing', 'guard:field_missing'])
  ok(result.findings.every((finding) => finding.validator === 'requires_fields'))
  eq(result.findings.map((finding) => finding.detail), ['summary', 'evidence'])
})

test('skills.run.requires_fields_dotted', () => {
  const s = skill('guard', [{ type: 'requires_fields', fields: ['board.handoff'] }])
  const missing = runValidators([s], { board: {} })
  eq(codes(missing), ['guard:field_missing'])
  const present = runValidators([s], { board: { handoff: 'naechster Schritt' } })
  eq(present.ok, true)
})

test('skills.run.non_empty_array', () => {
  const s = skill('guard', [{ type: 'non_empty_array', field: 'evidence' }])
  eq(codes(runValidators([s], { evidence: [] })), ['guard:array_not_empty'])
  eq(codes(runValidators([s], {})), ['guard:array_not_empty'])
  eq(codes(runValidators([s], { evidence: 'kein array' })), ['guard:array_not_empty'])
  eq(runValidators([s], { evidence: ['beleg'] }).ok, true)
})

test('skills.run.one_of_rejected', () => {
  const s = skill('guard', [{ type: 'one_of', field: 'status', values: ['complete', 'partial'] }])
  const bad = runValidators([s], { status: 'blocked' })
  eq(codes(bad), ['guard:value_not_allowed'])
  includes(bad.findings[0].detail, 'blocked')
  eq(runValidators([s], { status: 'partial' }).ok, true)
  eq(codes(runValidators([s], {})), ['guard:value_not_allowed'])
})

test('skills.run.custom_pass_and_fail', () => {
  const s = skill('guard', [{ type: 'custom', id: 'even-summary' }])
  const custom = {
    'even-summary': (output) => (String(output.summary || '').length % 2 === 0
      ? true
      : { ok: false, detail: 'summary ist ungerade lang' }),
  }
  eq(runValidators([s], { summary: 'gerade' }, { custom }).ok, true)
  const bad = runValidators([s], { summary: 'ungerade!' }, { custom })
  eq(bad.ok, false)
  eq(codes(bad), ['guard:custom_failed'])
  includes(bad.findings[0].detail, 'ungerade')
  const thrown = runValidators([s], { summary: 'x' }, { custom: { 'even-summary': () => { throw new Error('booom') } } })
  eq(codes(thrown), ['guard:custom_failed'])
  includes(thrown.findings[0].detail, 'booom')
})

test('skills.run.custom_missing', () => {
  const s = skill('guard', [{ type: 'custom', id: 'nicht-registriert' }])
  const result = runValidators([s], { summary: 'egal' }, { custom: {} })
  eq(result.ok, false)
  eq(codes(result), ['guard:custom_missing'])
  includes(result.findings[0].detail, 'nicht-registriert')
})

test('skills.run.unknown_type_reported', () => {
  const s = skill('guard', [{ type: 'zauberspruch' }])
  const result = runValidators([s], {})
  eq(result.ok, false)
  eq(codes(result), ['guard:validator_unknown'])
  includes(result.findings[0].detail, 'zauberspruch')
})

test('skills.run.multi_skill_aggregated', () => {
  const a = skill('alpha', [{ type: 'requires_fields', fields: ['summary'] }])
  const b = skill('beta', [{ type: 'non_empty_array', field: 'evidence' }])
  const result = runValidators([a, b], {})
  eq(result.ok, false)
  eq(result.findings.map((finding) => finding.skill), ['alpha', 'beta'])
  eq(result.findings.length, 2)
})

test('skills.run.invalid_output_reported', () => {
  const s = skill('guard', [{ type: 'requires_fields', fields: ['summary'] }])
  eq(codes(runValidators([s], null)), ['guard:output_invalid'])
  eq(codes(runValidators([s], 'text')), ['guard:output_invalid'])
  eq(codes(runValidators([s], [])), ['guard:output_invalid'])
})

test('skills.run.diff_guard_uses_change_reasons', () => {
  const diff = BUILTIN_SKILLS.find((entry) => entry.id === 'diff-guard')
  ok(diff, 'diff-guard fehlt')
  ok(!JSON.stringify(diff.validators).includes('"patch"'), 'diff-guard verlangt kein patch-Feld')
  eq(diff.validators, [], 'diff-guard ist reine Anleitung ohne Feldpflicht')
  includes(diff.guidance, 'changeReasons')
  includes(diff.triggers.roles, 'editor')
  // Auch ohne changeReasons entsteht hier kein Skill-Befund; die Lieferung
  // erzwingt die Begruendung, sobald eine Datei geaendert wurde (Exit 95).
  const out = runValidators([normalizeSkill(diff)], { evidence: ['x'] })
  eq(out.ok, true)
  eq(out.findings, [])
})
