// Ehrliche Fehlerdiagnose: abgelöste Läufe blockieren nicht mehr die Anzeige,
// Zeitpunkt und Wiederholungsnummer kommen aus echten Jobdaten.
import { test, eq, ok } from '../helpers/harness.mjs'
import { rootCauseFor } from '../../factory/app/client/root-cause.mjs'

export const required = [
  'ui.diagnosis.replaced_job_is_not_current_blocker',
  'ui.diagnosis.when_and_retry_from_job_data',
  'ui.diagnosis.real_blocker_still_shown',
]

test('ui.diagnosis.replaced_job_is_not_current_blocker', () => {
  const jobs = [
    { id: 'old', state: 'failed', updatedAt: 1000, result: { code: 'no_key' } },
    { id: 'new', state: 'running', replacesJobId: 'old', updatedAt: 2000 },
  ]
  eq(rootCauseFor({ jobs }), null)
})

test('ui.diagnosis.when_and_retry_from_job_data', () => {
  const at = Date.parse('2026-12-21T10:00:00.000Z')
  const cause = rootCauseFor({ jobs: [{ id: 'j1', state: 'blocked', updatedAt: at, replacesJobId: 'j0', result: { code: 'loop_guard', attempt: 2 } }] })
  ok(cause)
  eq(cause.when, '2026-12-21T10:00:00.000Z')
  eq(cause.isRetry, true)
  eq(cause.attempt, 2)
})

test('ui.diagnosis.real_blocker_still_shown', () => {
  const cause = rootCauseFor({ jobs: [{ id: 'j1', state: 'failed', updatedAt: 500, result: { code: 'no_key' } }] })
  ok(cause)
  eq(cause.isRetry, false)
  eq(cause.when, new Date(500).toISOString())
})
