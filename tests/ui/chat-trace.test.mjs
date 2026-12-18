// Chat-Trace-Helfer: Nachricht -> Job-Referenz, Fehler-/Versuchs-Zusammenfassung
// und Event-Korrelation. Reine Helfer, keine DOM-Abhaengigkeit; keine Keys oder
// erfundenen Werte in der Ausgabe.
import { test, eq, ok, notOk } from '../helpers/harness.mjs'
import {
  eventDetail, eventLabel, jobErrorSummary, messageJobReference, stageJobForRole,
} from '../../factory/app/client/leitstand.mjs'

export const required = [
  'ui.chat_trace.message_job_reference',
  'ui.chat_trace.message_job_reference_absent',
  'ui.chat_trace.message_job_reference_unknown',
  'ui.chat_trace.job_error_summary_error',
  'ui.chat_trace.job_error_summary_empty',
  'ui.chat_trace.job_error_summary_attempts',
  'ui.chat_trace.event_detail_correlation',
  'ui.chat_trace.event_labels_evolution',
  'ui.chat_trace.stage_job_selection',
]

test('ui.chat_trace.message_job_reference', () => {
  const jobs = [
    { id: 'j1', role: 'editor', state: 'failed', goal: 'Schreibe app.txt' },
    { id: 'j2', role: 'crosscheck', state: 'complete', goal: 'Pruefe' },
  ]
  const ref = messageJobReference({ id: 'm1', jobId: ' j1 ' }, jobs)
  eq(ref.jobId, 'j1')
  eq(ref.linked, true)
  eq(ref.status, 'failed')
  eq(ref.role, 'editor')
  eq(ref.goal, 'Schreibe app.txt')
  eq(ref.label, 'Job j1')
  const mapRef = messageJobReference({ jobId: 'j2' }, { j2: jobs[1] })
  eq(mapRef.status, 'complete')
  eq(mapRef.role, 'crosscheck')
  const withoutJobs = messageJobReference({ jobId: 'j1' })
  eq(withoutJobs.linked, true)
  eq(withoutJobs.status, null)
  eq(withoutJobs.role, null)
  eq(withoutJobs.goal, null)
  eq(withoutJobs.label, 'Job j1')
})

test('ui.chat_trace.message_job_reference_absent', () => {
  const expected = { jobId: null, linked: false, status: null, role: null, goal: null, label: 'kein Jobbezug' }
  eq(messageJobReference({ id: 'm1' }, [{ id: 'j1' }]), expected)
  eq(messageJobReference({ id: 'm2', jobId: '   ' }), expected)
  eq(messageJobReference(null), expected)
})

test('ui.chat_trace.message_job_reference_unknown', () => {
  const ref = messageJobReference({ jobId: 'j-x' }, [{ id: 'j1', role: 'editor', state: 'complete' }])
  eq(ref.jobId, 'j-x')
  eq(ref.linked, true)
  eq(ref.status, null)
  eq(ref.role, null)
  eq(ref.goal, null)
  eq(ref.label, 'Job j-x')
})

test('ui.chat_trace.job_error_summary_error', () => {
  const out = jobErrorSummary({ result: { code: 'provider_unavailable', error: 'Upstream 503' } })
  eq(out.hasError, true)
  eq(out.code, 'provider_unavailable')
  eq(out.error, 'Upstream 503')
  eq(out.attempts, [])
  const withoutResult = jobErrorSummary({ id: 'j1' })
  eq(withoutResult.hasError, false)
  eq(withoutResult.code, null)
  eq(withoutResult.error, null)
})

test('ui.chat_trace.job_error_summary_empty', () => {
  const expected = { hasError: false, code: null, error: null, attempts: [] }
  eq(jobErrorSummary(null), expected)
  eq(jobErrorSummary({ result: {} }), expected)
  eq(jobErrorSummary({ result: { error: '   ' } }), expected)
  eq(jobErrorSummary({ result: { code: 'contract_invalid' } }).hasError, true)
})

test('ui.chat_trace.job_error_summary_attempts', () => {
  const job = {
    result: {
      code: 'provider_unavailable',
      error: 'Alle Keys belegt',
      attempts: [
        { keyName: 'KEY_1', code: 'provider_unavailable', status: 503, apiKey: 'SECRET-1' },
        { keyName: 'KEY_2', status: 429 },
        'kein Objekt',
      ],
    },
  }
  const out = jobErrorSummary(job)
  eq(out.attempts, [
    { keyName: 'KEY_1', code: 'provider_unavailable', status: 503 },
    { keyName: 'KEY_2', code: null, status: 429 },
  ])
  const serialized = JSON.stringify(out)
  notOk(serialized.includes('SECRET-1'), 'Versuchsdaten duerfen keine Key-Werte tragen')
  ok(!Object.hasOwn(out.attempts[0], 'apiKey'))
})

test('ui.chat_trace.event_detail_correlation', () => {
  eq(
    eventDetail({ type: 'job.started', jobId: 'j1', threadId: 't1', payload: { role: 'editor' } }),
    'editor · Job j1 · Thread t1',
  )
  eq(
    eventDetail({ type: 'thread.message', jobId: 'j1', payload: { triggerJobId: 'j1', text: 'Hallo' } }),
    'Hallo · Job j1',
  )
  eq(
    eventDetail({ type: 'thread.created', threadId: 't9', payload: { role: 'editor', title: 'Plan' } }),
    'editor · Plan · Thread t9',
  )
})

test('ui.chat_trace.stage_job_selection', () => {
  const jobs = [
    { id: 'j1', role: 'editor', state: 'failed', goal: 'A' },
    { id: 'j2', role: 'editor', state: 'complete', goal: 'B' },
    { id: 'j3', role: 'main', state: 'complete', goal: 'C' },
  ]
  eq(stageJobForRole(jobs, 'editor', ' j1 ').id, 'j1')
  eq(stageJobForRole(jobs, 'editor').id, 'j2')
  eq(stageJobForRole(jobs, 'editor', 'fehlt'), null)
  eq(stageJobForRole({ a: jobs[0] }, 'editor', 'j1').id, 'j1')
  eq(stageJobForRole(null, 'editor', 'j1'), null)
})

test('ui.chat_trace.event_labels_evolution', () => {
  eq(eventLabel('evolution.routine.queued'), 'Routine eingereiht')
  eq(eventLabel('evolution.routine.completed'), 'Routine abgeschlossen')
  eq(eventLabel('evolution.routine.failed'), 'Routine gescheitert')
  eq(eventLabel('evolution.block.generated'), 'Baustein erzeugt')
  eq(eventLabel('evolution.intent.updated'), 'Intent aktualisiert')
  eq(eventLabel('evolution.model.changed'), 'Routine-Modell geaendert')
  eq(
    eventDetail({ type: 'evolution.routine.failed', jobId: 'j5', payload: { runId: 'run-1', code: 'routine_invalid_phase2' } }),
    'run-1 · routine_invalid_phase2 · Job j5',
  )
})
