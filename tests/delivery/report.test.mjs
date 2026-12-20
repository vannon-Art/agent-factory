import { test, eq, ok, throws } from '../helpers/harness.mjs'
import { normalizeReport, validateReport, buildReport, DELIVERY_STATUSES, TEST_STATUSES } from '../../factory/delivery/report.mjs'

export const required = [
  'delivery.report.build_from_contract',
  'delivery.report.build_default_reason',
  'delivery.report.build_missing_contract_rejected',
  'delivery.report.build_invalid_files_rejected',
  'delivery.report.valid_accepted',
  'delivery.report.missing_file_rejected',
  'delivery.report.unknown_file_rejected',
  'delivery.report.empty_reason_rejected',
  'delivery.report.bad_test_status_rejected',
  'delivery.report.empty_summary_rejected',
  'delivery.report.complete_requires_passed_test',
]

function validReport() {
  return {
    summary: 'Der Status ist jetzt eindeutig geregelt.',
    changes: [{ file: 'factory/core/status.mjs', reason: 'Exit-Codes zentralisiert.' }],
    tests: [{ name: 'core', status: 'passed', evidence: 'node tests/run.mjs --scope core: 12/12' }],
    risks: [],
    nextActions: [],
  }
}

test('delivery.report.status_sets_named', () => {
  ok(DELIVERY_STATUSES.includes('complete'))
  ok(DELIVERY_STATUSES.includes('partial'))
  ok(DELIVERY_STATUSES.includes('blocked'))
  ok(!DELIVERY_STATUSES.includes('done'))
  ok(TEST_STATUSES.includes('passed'))
  ok(!TEST_STATUSES.includes('maybe'))
})

test('delivery.report.valid_accepted', () => {
  const result = validateReport(validReport(), { files: ['factory/core/status.mjs'], status: 'complete' })
  eq(result.ok, true)
  eq(result.errors, [])
  throws(() => normalizeReport(null), /Bericht|Objekt/i)
})

test('delivery.report.missing_file_rejected', () => {
  const report = validReport()
  report.changes = []
  const result = validateReport(report, { files: ['factory/core/status.mjs'], status: 'complete' })
  eq(result.ok, false)
  ok(result.errors.some((e) => /fehlt|change|aenderung/i.test(e)))
})

test('delivery.report.unknown_file_rejected', () => {
  const report = validReport()
  report.changes.push({ file: 'factory/extra.mjs', reason: 'Nicht im Patch.' })
  const result = validateReport(report, { files: ['factory/core/status.mjs'], status: 'complete' })
  eq(result.ok, false)
  ok(result.errors.some((e) => /extra\.mjs/.test(e)))
})

test('delivery.report.duplicate_file_rejected', () => {
  const report = validReport()
  report.changes.push({ file: 'factory/core/status.mjs', reason: 'Doppelt.' })
  const result = validateReport(report, { files: ['factory/core/status.mjs'], status: 'complete' })
  eq(result.ok, false)
  ok(result.errors.some((e) => /doppelt/i.test(e)))
})

test('delivery.report.empty_reason_rejected', () => {
  const report = validReport()
  report.changes[0].reason = '   '
  const result = validateReport(report, { files: ['factory/core/status.mjs'], status: 'complete' })
  eq(result.ok, false)
  ok(result.errors.some((e) => /Begruendung|reason/i.test(e)))
})

test('delivery.report.bad_test_status_rejected', () => {
  const report = validReport()
  report.tests[0].status = 'maybe'
  const result = validateReport(report, { files: ['factory/core/status.mjs'], status: 'complete' })
  eq(result.ok, false)
  ok(result.errors.some((e) => /status/i.test(e)))
  // Isoliert: nur der falsche Teststatus ist der Fehler, sonst nichts.
  const isolated = {
    summary: 'Der Bericht hat nur einen falschen Teststatus.',
    changes: [],
    tests: [{ name: 'core', status: 'maybe', evidence: 'exit 1' }],
  }
  eq(validateReport(isolated, { files: [], status: 'partial' }).ok, false)
  const noEvidence = validReport()
  noEvidence.tests[0].evidence = ''
  eq(validateReport(noEvidence, { files: ['factory/core/status.mjs'], status: 'complete' }).ok, false)
})

test('delivery.report.empty_summary_rejected', () => {
  const report = { changes: [], tests: [] }
  report.summary = ''
  eq(validateReport(report, { files: [], status: 'partial' }).ok, false)
  report.summary = 'ohne punkt am ende'
  eq(validateReport(report, { files: [], status: 'partial' }).ok, false)
  report.summary = 'Okay.'
  // Zu kurz fuer einen echten Satz (mindestens drei Woerter).
  eq(validateReport(report, { files: [], status: 'partial' }).ok, false)
  report.summary = 'Das ist ein vollstaendiger Satz.'
  eq(validateReport(report, { files: [], status: 'partial' }).ok, true)
})

test('delivery.report.complete_requires_passed_test', () => {
  const noTests = validReport()
  noTests.tests = []
  eq(validateReport(noTests, { files: ['factory/core/status.mjs'], status: 'complete' }).ok, false)
  const onlyFailed = validReport()
  onlyFailed.tests = [{ name: 'core', status: 'failed', evidence: 'exit 1' }]
  eq(validateReport(onlyFailed, { files: ['factory/core/status.mjs'], status: 'complete' }).ok, false)
  const partial = validReport()
  partial.tests = [{ name: 'core', status: 'failed', evidence: 'exit 1' }]
  partial.changes = [{ file: 'factory/core/status.mjs', reason: 'Angefangen.' }]
  eq(validateReport(partial, { files: ['factory/core/status.mjs'], status: 'partial' }).ok, true)
})

test('delivery.report.bad_status_rejected', () => {
  eq(validateReport(validReport(), { files: ['factory/core/status.mjs'], status: 'done' }).ok, false)
  eq(validateReport(validReport(), { files: ['factory/core/status.mjs'], status: 'complete_with_warnings' }).ok, true)
})

test('delivery.report.normalize_trims_and_defaults', () => {
  const normalized = normalizeReport({
    summary: '  Ein sauberer Satz steht hier.  ',
    changes: [{ file: '  src/a.mjs  ', reason: '  Grund.  ' }],
    tests: [{ name: '  t  ', status: 'passed', evidence: '  ok  ' }],
  })
  eq(normalized.summary, 'Ein sauberer Satz steht hier.')
  eq(normalized.changes, [{ file: 'src/a.mjs', reason: 'Grund.' }])
  eq(normalized.tests, [{ name: 't', status: 'passed', evidence: 'ok' }])
  eq(normalized.risks, [])
  eq(normalized.nextActions, [])
})

test('delivery.report.build_from_contract', () => {
  const contract = {
    summary: 'Die neue Datei erklaert den Ablauf.',
    changeReasons: { 'src/a.mjs': '  Neuer Ablauf.  ', 'src/b.mjs': 'Zweiter Grund.' },
    tests: [{ name: 'unit', status: 'passed', evidence: 'exit 0' }],
  }
  const report = buildReport(contract, ['src/a.mjs', 'src/b.mjs'])
  eq(report.summary, 'Die neue Datei erklaert den Ablauf.')
  eq(report.changes, [
    { file: 'src/a.mjs', reason: 'Neuer Ablauf.' },
    { file: 'src/b.mjs', reason: 'Zweiter Grund.' },
  ])
  eq(report.tests, [{ name: 'unit', status: 'passed', evidence: 'exit 0' }])
  eq(report.risks, [])
  eq(report.nextActions, [])
  eq(validateReport(report, { files: ['src/a.mjs', 'src/b.mjs'], status: 'complete' }).ok, true)
})

test('delivery.report.build_default_reason', () => {
  throws(() => buildReport({ summary: 'Ein Satz mit drei Woertern.' }, ['x.mjs']), /Begruendung fehlt fuer x\.mjs/)
  throws(() => buildReport({ summary: 'Ein Satz mit drei Woertern.', changeReasons: { 'x.mjs': '   ' } }, ['x.mjs']), /Begruendung fehlt fuer x\.mjs/)
  const report = buildReport({ summary: 'Ein Satz mit drei Woertern.', changeReasons: { 'x.mjs': 'Ehrlicher Grund.' } }, ['x.mjs'])
  eq(report.changes, [{ file: 'x.mjs', reason: 'Ehrlicher Grund.' }])
  eq(report.tests, [])
  // Ohne tests-Array darf kein Test erfunden werden.
  eq(validateReport(report, { files: ['x.mjs'], status: 'complete' }).ok, false)
})

test('delivery.report.build_missing_contract_rejected', () => {
  throws(() => buildReport(null, ['a.mjs']), /Vertrag|Objekt/i)
  throws(() => buildReport([], ['a.mjs']), /Vertrag|Objekt/i)
})

test('delivery.report.build_invalid_files_rejected', () => {
  throws(() => buildReport({ summary: 'Ein Satz mit drei Woertern.' }, null), /Dateien|Liste/i)
  throws(() => buildReport({ summary: 'Ein Satz mit drei Woertern.' }, ['ok.mjs', '']), /Dateien|Liste/i)
})

test('delivery.report.empty_risk_entries_rejected', () => {
  const report = validReport()
  report.risks = ['   ']
  report.nextActions = ['']
  const result = validateReport(report, { files: ['factory/core/status.mjs'], status: 'complete' })
  eq(result.ok, false)
})
