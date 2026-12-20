// Pflichtfall fuer Mikro-Deltas und Status-Texte: nur echte Zustandswechsel
// gelten als Delta, der erste Snapshot pulsiert nie, und Rohmeldungen werden
// zu klaren Status-Saetzen ohne Code-Token.
import { test, eq, ok, notOk, includes } from '../helpers/harness.mjs'
import {
  LIVE_DELTA_MS, changedIds, jobSignature, missionSignature, signaturesOf,
} from '../../factory/app/client/live-deltas.mjs'
import { humanStatusText } from '../../factory/app/client/status-text.mjs'

export const required = ['ui.live_deltas.signatures_changes_and_status_text']

test('ui.live_deltas.signatures_changes_and_status_text', () => {
  eq(LIVE_DELTA_MS, 1400)
  eq(jobSignature({ state: 'complete', exit: 0 }), 'complete|0')
  eq(jobSignature({ state: 'running' }), 'running|')
  eq(jobSignature(null), '')
  eq(missionSignature({ state: 'active', stageIndex: 2, stage: 'implement' }), 'active|2|implement')
  eq(missionSignature({}), '||')
  const jobs = [
    { id: 'j1', state: 'running', exit: null },
    { id: 'j2', state: 'complete', exit: 0 },
    { id: 'j3', state: 'queued' },
    { id: '   ' },
  ]
  const before = signaturesOf(jobs, jobSignature)
  eq(before.get('j1'), 'running|')
  const next = [
    { id: 'j1', state: 'complete', exit: 0 },
    { id: 'j2', state: 'complete', exit: 0 },
    { id: 'j3', state: 'queued' },
    { id: 'j4', state: 'failed', exit: 95 },
  ]
  eq(changedIds(before, next, jobSignature), ['j1'], 'nur der echte Wechsel, kein neuer Job, kein gleicher Zustand')
  eq(changedIds(new Map(), next, jobSignature), [], 'ohne Vorzustand kein Puls')
  eq(changedIds(before, next.map((job) => ({ ...job, state: job.id === 'j2' ? 'failed' : job.state })), jobSignature).sort(), ['j1', 'j2'])
  eq(humanStatusText('contract_invalid · blocked braucht blockedReason'), 'braucht einen Grund fuer den Stopp')
  eq(humanStatusText('blocked_reason_required · blocked braucht blockedReason'), 'braucht einen Grund fuer den Stopp')
  eq(humanStatusText('partial braucht missingInput'), 'braucht noch eine Eingabe')
  eq(humanStatusText('provider_error · LLM weg'), 'LLM weg')
  eq(humanStatusText('runtime_error'), 'Der Lauf ist nicht durchgekommen.')
  eq(humanStatusText('', 'Job gescheitert.'), 'Job gescheitert.')
  eq(humanStatusText('invalid_output braucht reason'), 'braucht eine Begruendung')
  notOk(humanStatusText('contract_invalid · blocked braucht blockedReason').includes('contract_invalid'))
  ok(humanStatusText('irgendwas').length > 0)
  includes(humanStatusText('zwei   Woerter'), 'zwei Woerter')
})
