// Fokusfalle und Overlay-Helfer fuer die Figur-Detailakte: reine Logik ohne DOM.
import { test, eq, ok, notOk } from '../helpers/harness.mjs'
import {
  FOCUSABLE_SELECTOR,
  focusableIn,
  nextFocusIndex,
  overlayKeyAction,
} from '../../factory/app/client/overlay.mjs'

export const required = [
  'ui.stage_detail.focus_cycle_forward',
  'ui.stage_detail.focus_cycle_backward',
  'ui.stage_detail.key_actions',
  'ui.stage_detail.focusable_filter',
  'ui.stage_detail.selector_covers_controls',
]

test('ui.stage_detail.focus_cycle_forward', () => {
  eq(nextFocusIndex(0, 3), 1)
  eq(nextFocusIndex(1, 3), 2)
  eq(nextFocusIndex(2, 3), 0, 'letzter Fokus springt zum ersten')
  eq(nextFocusIndex(-1, 3), 0, 'Einstieg von aussen beginnt vorne')
  eq(nextFocusIndex(99, 3), 0)
  eq(nextFocusIndex(0, 0), -1)
  eq(nextFocusIndex(0, -2), -1)
  eq(nextFocusIndex(0, 1.5), -1)
})

test('ui.stage_detail.focus_cycle_backward', () => {
  eq(nextFocusIndex(0, 3, true), 2, 'Shift+Tab vom ersten springt zum letzten')
  eq(nextFocusIndex(2, 3, true), 1)
  eq(nextFocusIndex(1, 3, true), 0)
  eq(nextFocusIndex(-1, 3, true), 2)
  eq(nextFocusIndex(99, 3, true), 2)
  eq(nextFocusIndex(0, 0, true), -1)
})

test('ui.stage_detail.key_actions', () => {
  eq(overlayKeyAction('Escape'), { type: 'close' })
  eq(overlayKeyAction('Tab', { activeIndex: 0, count: 3 }), { type: 'focus', index: 1 })
  eq(overlayKeyAction('Tab', { shiftKey: true, activeIndex: 0, count: 3 }), { type: 'focus', index: 2 })
  eq(overlayKeyAction('Tab'), { type: 'focus', index: -1 })
  eq(overlayKeyAction('Enter', { activeIndex: 0, count: 3 }), null)
  eq(overlayKeyAction('a'), null)
  eq(overlayKeyAction(null), null)
})

test('ui.stage_detail.focusable_filter', () => {
  const make = (extra = {}) => ({ disabled: false, hidden: false, getAttribute: () => null, ...extra })
  const normal = make()
  const disabled = make({ disabled: true })
  const hidden = make({ hidden: true })
  const ariaHidden = make({ getAttribute: (name) => (name === 'aria-hidden' ? 'true' : null) })
  const root = { querySelectorAll: () => [normal, disabled, hidden, ariaHidden, null] }
  eq(focusableIn(root), [normal])
  eq(focusableIn(null), [])
  eq(focusableIn({}), [])
  eq(focusableIn({ querySelectorAll: () => [] }), [])
})

test('ui.stage_detail.selector_covers_controls', () => {
  ok(FOCUSABLE_SELECTOR.includes('button:not([disabled])'))
  ok(FOCUSABLE_SELECTOR.includes('summary'))
  ok(FOCUSABLE_SELECTOR.includes('[tabindex]:not([tabindex="-1"])'))
  notOk(FOCUSABLE_SELECTOR.includes('iframe'))
})
