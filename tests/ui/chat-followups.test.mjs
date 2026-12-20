// Chat-UI: Beendete Jobs (fertig, blockiert, unvollstaendig, gescheitert)
// werden klar signalisiert; Follow-ups stammen nur aus echten Job-Daten.
import { test, eq, ok, notOk, includes } from '../helpers/harness.mjs'
import {
  chatJobOutcome,
  findJobForMessage,
  followUpsForJob,
  isTerminalChatState,
  threadOutcomeBadge,
} from '../../factory/app/client/chat-followups.mjs'

export const required = [
  'ui.followups.outcome_states_and_honesty',
  'ui.followups.running_is_not_terminal',
  'ui.followups.followups_done_from_contract',
  'ui.followups.followups_blocked_and_finding',
  'ui.followups.followups_partial_and_failed',
  'ui.followups.no_followups_for_running_or_missing',
  'ui.followups.find_job_and_thread_badge',
]

const board = (over = {}) => ({
  state: 'done', summary: '', openTasks: [], knownIssues: [], checked: [], handoff: '', ...over,
})

test('ui.followups.outcome_states_and_honesty', () => {
  const done = chatJobOutcome({ state: 'complete', result: { contract: { summary: 'Alles gruen.', board: board() } } })
  eq(done.key, 'done')
  eq(done.terminal, true)
  eq(done.label, 'Fertig')
  eq(done.tone, 'done')
  includes(done.detail, 'Alles gruen.')
  const warn = chatJobOutcome({ state: 'complete_with_warnings', result: { contract: { summary: 'Fast fertig.' } } })
  eq(warn.key, 'done_warn')
  eq(warn.terminal, true)
  includes(warn.label, 'Hinweis')
  const blocked = chatJobOutcome({ state: 'blocked', result: { contract: { blockedReason: 'Token fehlt.' } } })
  eq(blocked.label, 'Blockiert')
  eq(blocked.terminal, true)
  includes(blocked.detail, 'Token fehlt.')
  const partial = chatJobOutcome({ state: 'partial', result: { contract: { missingInput: 'Zugang noetig.' } } })
  eq(partial.label, 'Unvollstaendig')
  includes(partial.detail, 'Zugang noetig.')
  const failed = chatJobOutcome({ state: 'failed', result: { error: 'LLM weg', code: 'provider_error' } })
  eq(failed.label, 'Gescheitert')
  eq(failed.terminal, true)
  includes(failed.detail, 'LLM weg')
  notOk(failed.detail.includes('provider_error'), 'kein Code-Zitat in der Karte')
  eq(chatJobOutcome(null), null)
  const unknown = chatJobOutcome({ state: 'irgendwas' })
  eq(unknown.terminal, false)
  eq(unknown.label, 'irgendwas')
  notOk(unknown.terminal)
})

test('ui.followups.running_is_not_terminal', () => {
  for (const state of ['queued', 'running']) {
    const outcome = chatJobOutcome({ state })
    ok(outcome)
    eq(outcome.terminal, false)
    eq(outcome.key, state)
    notOk(outcome.detail)
  }
  ok(isTerminalChatState('blocked'))
  ok(isTerminalChatState('complete'))
  notOk(isTerminalChatState('running'))
  notOk(isTerminalChatState('quatsch'))
})

test('ui.followups.followups_done_from_contract', () => {
  const job = {
    id: 'j1', state: 'complete', goal: 'Baue die Ansicht um.',
    result: { contract: {
      summary: 'Ansicht umgebaut.', board: board({
        openTasks: ['Tests nachziehen'], handoff: 'Naechster Schritt: Doku pruefen.', knownIssues: [],
      }),
    } },
  }
  const list = followUpsForJob(job)
  eq(list.length, 3)
  eq(list.map((entry) => entry.id), ['review', 'next', 'context'])
  includes(list[0].text, 'Ansicht umgebaut.')
  includes(list[0].text, 'Tests nachziehen')
  includes(list[1].text, 'Naechster Schritt: Doku pruefen.')
  includes(list[2].text, 'Baue die Ansicht um.')
  for (const entry of list) {
    ok(entry.label.length > 0 && entry.text.length > 0)
    eq(entry.text.includes('undefined'), false)
  }
})

test('ui.followups.followups_blocked_and_finding', () => {
  const withFinding = {
    id: 'j2', state: 'blocked', goal: 'Repariere den Export.',
    result: { contract: {
      blockedReason: 'Export-Token fehlt.', board: board(),
      findings: [{ problem: 'Token wird nicht gelesen.', required_correction: 'Token aus ENV laden.' }],
    } },
  }
  const list = followUpsForJob(withFinding)
  eq(list.length, 3)
  eq(list.map((entry) => entry.id), ['unblock', 'finding', 'replan'])
  includes(list[0].text, 'Export-Token fehlt.')
  includes(list[1].text, 'Token wird nicht gelesen.')
  includes(list[1].text, 'Token aus ENV laden.')
  includes(list[2].text, 'Export-Token fehlt.')
  const plain = followUpsForJob({
    id: 'j3', state: 'blocked', goal: 'Analysiere den Import.',
    result: { contract: { blockedReason: 'Quelle kaputt.', findings: [] } },
  })
  eq(plain.map((entry) => entry.id), ['unblock', 'context', 'replan'])
  includes(plain[1].text, 'Analysiere den Import.')
})

test('ui.followups.followups_partial_and_failed', () => {
  const partial = followUpsForJob({
    id: 'j4', state: 'partial', goal: 'Lies das Log.',
    result: { contract: { missingInput: 'Log-Datei fehlt.', summary: 'Nur Teil eins.' } },
  })
  eq(partial.map((entry) => entry.id), ['missing', 'context', 'replan'])
  includes(partial[0].text, 'Log-Datei fehlt.')
  includes(partial[1].text, 'Lies das Log.')
  const failed = followUpsForJob({
    id: 'j5', state: 'failed', goal: 'Starte den Build.',
    result: { error: 'Netzwerk weg', code: 'provider_error' },
  })
  eq(failed.map((entry) => entry.id), ['retry', 'context', 'replan'])
  includes(failed[0].text, 'Netzwerk weg')
  includes(failed[0].text, 'Starte den Build.')
  notOk(failed[0].text.includes('provider_error'), 'Follow-up nennt keinen Code')
})

test('ui.followups.no_followups_for_running_or_missing', () => {
  eq(followUpsForJob({ id: 'j6', state: 'running' }), [])
  eq(followUpsForJob({ id: 'j7', state: 'queued' }), [])
  eq(followUpsForJob(null), [])
  eq(followUpsForJob('kaputt'), [])
})

test('ui.followups.find_job_and_thread_badge', () => {
  const jobs = [
    { id: 'j1', state: 'complete', result: { contract: { summary: 'Fertig.' } } },
    { id: 'j2', state: 'blocked', result: { contract: { blockedReason: 'Blocker.' } } },
  ]
  eq(findJobForMessage({ jobId: 'j2' }, jobs).id, 'j2')
  eq(findJobForMessage({ jobId: 'fehlt' }, jobs), null)
  eq(findJobForMessage({}, jobs), null)
  eq(findJobForMessage({ jobId: 'j1' }, null), null)
  const thread = { messages: [
    { id: 'm1', jobId: 'j1' }, { id: 'm2', jobId: 'j2' }, { id: 'm3', text: 'ohne Job' },
  ] }
  eq(threadOutcomeBadge(thread, jobs).key, 'blocked')
  eq(threadOutcomeBadge({ messages: [{ jobId: 'j1' }] }, jobs).key, 'done')
  eq(threadOutcomeBadge({ messages: [{ jobId: 'fehlt' }] }, jobs), null)
  eq(threadOutcomeBadge(null, jobs), null)
})
