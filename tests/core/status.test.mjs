import { test, eq, ok, notOk, throws } from '../helpers/harness.mjs'
import {
  EXIT, ALLOWED_STATUS, TERMINAL_STATES, exitCodeForStatus, exitCodeForReason,
  isOpenJob, isFailedJob, isTerminalState,
} from '../../factory/core/status.mjs'

export const required = [
  'core.status.exit_complete',
  'core.status.exit_open',
  'core.status.unknown_status_rejected',
  'core.status.exit_reason_capacity',
  'core.status.exit_reason_unknown',
  'core.status.open_partial_not_failed',
  'core.status.open_blocked_is_failed',
  'core.status.cancelled_is_failed',
  'core.status.terminal_states',
  'core.status.exit_table',
]

test('core.status.exit_complete', () => {
  eq(exitCodeForStatus('complete'), 0)
  eq(exitCodeForStatus('complete_with_warnings'), 0)
})

test('core.status.exit_open', () => {
  eq(exitCodeForStatus('partial'), 96)
  eq(exitCodeForStatus('blocked'), 96)
  eq(exitCodeForStatus('invalid_input'), 96)
  eq(exitCodeForStatus('invalid_output'), 96)
})

test('core.status.unknown_status_rejected', () => {
  throws(() => exitCodeForStatus('bogus'), /unbekannt/i)
  throws(() => exitCodeForStatus(''), /unbekannt/i)
  throws(() => exitCodeForStatus(undefined), /unbekannt/i)
})

test('core.status.exit_reason_capacity', () => {
  eq(exitCodeForReason('no_key'), 3)
  eq(exitCodeForReason('keys_busy'), 3)
  eq(exitCodeForReason('contract_invalid'), 95)
  eq(exitCodeForReason('unknown_role'), 97)
  eq(exitCodeForReason('no_result'), 88)
  eq(exitCodeForReason('key_rejected'), 91)
  eq(exitCodeForReason('provider_unavailable'), 90)
  eq(exitCodeForReason('context_overflow'), 93)
  eq(exitCodeForReason('no_pool_model'), 94)
})

test('core.status.exit_reason_unknown', () => {
  eq(exitCodeForReason('irgendwas'), 99)
  eq(exitCodeForReason(undefined), 99)
  eq(exitCodeForReason(''), 99)
})

test('core.status.open_partial_not_failed', () => {
  ok(isOpenJob({ state: 'complete_with_errors', exit: 96 }))
  notOk(isFailedJob({ state: 'complete_with_errors', exit: 96 }))
})

test('core.status.open_blocked_is_failed', () => {
  notOk(isOpenJob({ state: 'blocked', exit: 96 }))
  ok(isFailedJob({ state: 'blocked', exit: 96 }))
})

test('core.status.cancelled_is_failed', () => {
  notOk(isOpenJob({ state: 'cancelled', exit: 98 }))
  ok(isFailedJob({ state: 'cancelled', exit: 98 }))
})

test('core.status.terminal_states', () => {
  for (const state of ['complete', 'failed', 'blocked', 'cancelled', 'complete_with_errors', 'retired']) {
    ok(isTerminalState(state), state)
  }
  notOk(isTerminalState('running'))
  notOk(isTerminalState('queued'))
  notOk(isTerminalState(''))
  eq(TERMINAL_STATES.size, 6)
})

test('core.status.exit_table', () => {
  eq(EXIT.ok, 0)
  eq(EXIT.noKeys, 3)
  eq(EXIT.noResult, 88)
  eq(EXIT.contractInvalid, 95)
  eq(EXIT.open, 96)
  eq(EXIT.unknownRole, 97)
  eq(EXIT.cancelled, 98)
  eq(EXIT.runtimeError, 99)
  eq(ALLOWED_STATUS.length, 6)
})

test('core.status.complete_is_not_failed', () => {
  ok(isTerminalState('complete'))
  notOk(isOpenJob({ state: 'complete', exit: 0 }))
  notOk(isFailedJob({ state: 'complete', exit: 0 }))
})

test('core.status.unknown_exit_is_failed', () => {
  notOk(isOpenJob({ state: 'running', exit: 99 }))
  ok(isFailedJob({ state: 'running', exit: 3 }))
})
