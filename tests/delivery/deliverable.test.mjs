import { test, eq, ok, throws } from '../helpers/harness.mjs'
import { createDeliverable, validateDeliverable } from '../../factory/delivery/deliverable.mjs'

export const required = [
  'delivery.deliverable.create_roundtrip',
  'delivery.deliverable.empty_patch_complete_rejected',
  'delivery.deliverable.report_missing_change_rejected',
  'delivery.deliverable.complete_requires_passing_test',
  'delivery.deliverable.patch_must_reproduce_result',
  'delivery.deliverable.validate_detects_tampered_patch',
]

const NOW = '2026-12-16T10:00:00.000Z'

function baseline() {
  return { 'src/a.mjs': 'export const wert = 1\n', 'src/b.mjs': 'alt\n' }
}

function result() {
  return { 'src/a.mjs': 'export const wert = 2\n', 'src/b.mjs': null }
}

function report() {
  return {
    summary: 'Der Wert ist jetzt zwei und die alte Datei ist weg.',
    changes: [
      { file: 'src/a.mjs', reason: 'Wert auf zwei gesetzt.' },
      { file: 'src/b.mjs', reason: 'Datei wird nicht mehr gebraucht.' },
    ],
    tests: [{ name: 'delivery', status: 'passed', evidence: '12 Faelle gruen.' }],
  }
}

test('delivery.deliverable.create_roundtrip', () => {
  const deliverable = createDeliverable({ baseline: baseline(), result: result(), report: report(), status: 'complete', now: NOW })
  eq(deliverable.status, 'complete')
  eq(deliverable.files, ['src/a.mjs', 'src/b.mjs'])
  eq(deliverable.createdAt, NOW)
  ok(String(deliverable.id).startsWith('dlv-'))
  ok(deliverable.patch.includes('--- a/src/a.mjs'))
  ok(deliverable.patch.includes('+++ /dev/null'))
  const check = validateDeliverable(deliverable, { baseline: baseline(), result: result() })
  eq(check.ok, true)
  eq(check.errors, [])
})

test('delivery.deliverable.id_is_deterministic', () => {
  const a = createDeliverable({ baseline: baseline(), result: result(), report: report(), status: 'complete', now: NOW })
  const b = createDeliverable({ baseline: baseline(), result: result(), report: report(), status: 'complete', now: NOW })
  eq(a.id, b.id)
  ok(a.id !== createDeliverable({ baseline: baseline(), result: result(), report: report(), status: 'complete', now: '2026-12-16T10:00:01.000Z' }).id)
})

test('delivery.deliverable.empty_patch_complete_rejected', () => {
  const same = { 'src/a.mjs': 'gleich\n' }
  throws(() => createDeliverable({
    baseline: same,
    result: same,
    report: { summary: 'Nichts ist passiert und das ist der Punkt.', changes: [], tests: [] },
    status: 'complete',
    now: NOW,
  }), /leer|Patch/i)
})

test('delivery.deliverable.empty_patch_partial_allowed', () => {
  const same = { 'src/a.mjs': 'gleich\n' }
  const deliverable = createDeliverable({
    baseline: same,
    result: same,
    report: { summary: 'Noch ist nichts geaendert worden.', changes: [], tests: [] },
    status: 'partial',
    now: NOW,
  })
  eq(deliverable.patch, '')
  eq(deliverable.files, [])
  eq(validateDeliverable(deliverable).ok, true)
})

test('delivery.deliverable.report_missing_change_rejected', () => {
  const rep = report()
  rep.changes = [{ file: 'src/a.mjs', reason: 'Nur eine Datei genannt.' }]
  throws(() => createDeliverable({ baseline: baseline(), result: result(), report: rep, status: 'complete', now: NOW }), /Bericht/i)
})

test('delivery.deliverable.complete_requires_passing_test', () => {
  const rep = report()
  rep.tests = []
  throws(() => createDeliverable({ baseline: baseline(), result: result(), report: rep, status: 'complete', now: NOW }), /Test/i)
})

test('delivery.deliverable.patch_must_reproduce_result', () => {
  const deliverable = createDeliverable({ baseline: baseline(), result: result(), report: report(), status: 'complete', now: NOW })
  const other = result()
  other['src/a.mjs'] = 'export const wert = 99\n'
  const check = validateDeliverable(deliverable, { baseline: baseline(), result: other })
  eq(check.ok, false)
  ok(check.errors.some((e) => /reproduziert|Ergebnis/i.test(e)))
})

test('delivery.deliverable.validate_detects_tampered_patch', () => {
  const deliverable = createDeliverable({ baseline: baseline(), result: result(), report: report(), status: 'complete', now: NOW })
  const tampered = { ...deliverable, patch: deliverable.patch.replace('+export const wert = 2', '+export const wert = 3') }
  const check = validateDeliverable(tampered, { baseline: baseline(), result: result() })
  eq(check.ok, false)
  ok(check.errors.length > 0)
})

test('delivery.deliverable.validate_detects_bad_shape', () => {
  eq(validateDeliverable(null).ok, false)
  eq(validateDeliverable({}).ok, false)
  const deliverable = createDeliverable({ baseline: baseline(), result: result(), report: report(), status: 'complete', now: NOW })
  const badFiles = { ...deliverable, files: [...deliverable.files, 'extra.txt'] }
  eq(validateDeliverable(badFiles).ok, false)
  const badStatus = { ...deliverable, status: 'done' }
  eq(validateDeliverable(badStatus).ok, false)
})

test('delivery.deliverable.unchanged_files_ignored', () => {
  const base = { 'src/a.mjs': 'eins\n', 'src/gleich.mjs': 'gleich\n' }
  const res = { 'src/a.mjs': 'zwei\n', 'src/gleich.mjs': 'gleich\n' }
  const deliverable = createDeliverable({
    baseline: base,
    result: res,
    report: {
      summary: 'Nur eine Datei hat sich wirklich geaendert.',
      changes: [{ file: 'src/a.mjs', reason: 'Neuer Wert.' }],
      tests: [{ name: 'delivery', status: 'passed', evidence: 'gruen' }],
    },
    status: 'complete',
    now: NOW,
  })
  eq(deliverable.files, ['src/a.mjs'])
  eq(validateDeliverable(deliverable, { baseline: base, result: res }).ok, true)
})
