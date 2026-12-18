// Pflichtfaelle fuer die mobile Leitstand-Navigation: Breiten-Grenze,
// Scroll-Ziele, Reduced Motion und sichere Ausfuehrung ohne DOM.
import { test, eq, ok, notOk } from '../helpers/harness.mjs'
import {
  MOBILE_MAX_WIDTH,
  shouldScrollOnMobile,
  mobileScrollSelector,
  scrollBehaviorFor,
  scrollTargetIntoView,
  scheduleMobileScroll,
} from '../../factory/app/client/mobile.mjs'

export const required = [
  'ui.mobile.width_guard',
  'ui.mobile.scroll_selector',
  'ui.mobile.reduced_motion_behavior',
  'ui.mobile.scroll_target_mobile',
  'ui.mobile.scroll_target_desktop_noop',
  'ui.mobile.scroll_target_missing_safe',
  'ui.mobile.schedule_raf',
]

function fakeEnv(width, { reduced = false, target = true } = {}) {
  const queries = []
  const scrolls = []
  const element = target === true
    ? { scrollIntoView: (options) => scrolls.push(options) }
    : target
  const document = { querySelector: (selector) => { queries.push(selector); return element } }
  const window = { innerWidth: width, matchMedia: () => ({ matches: reduced }) }
  return { env: { document, window, width }, queries, scrolls }
}

test('ui.mobile.width_guard', () => {
  eq(MOBILE_MAX_WIDTH, 760)
  ok(shouldScrollOnMobile(390))
  ok(shouldScrollOnMobile(760))
  notOk(shouldScrollOnMobile(761))
  notOk(shouldScrollOnMobile(0))
  notOk(shouldScrollOnMobile(-1))
  notOk(shouldScrollOnMobile('kaputt'))
  ok(shouldScrollOnMobile('390'))
})

test('ui.mobile.scroll_selector', () => {
  eq(mobileScrollSelector('thread', 'chat'), '.chat-panel')
  eq(mobileScrollSelector('tab', 'graph'), '[data-pane="graph"]')
  eq(mobileScrollSelector('tab', '  chat  '), '[data-pane="chat"]')
  eq(mobileScrollSelector('tab', ''), '[data-pane]')
  eq(mobileScrollSelector('tab', null), '[data-pane]')
})

test('ui.mobile.reduced_motion_behavior', () => {
  eq(scrollBehaviorFor(false), 'smooth')
  eq(scrollBehaviorFor(true), 'auto')
  eq(scrollBehaviorFor(undefined), 'smooth')
})

test('ui.mobile.scroll_target_mobile', () => {
  const { env, queries, scrolls } = fakeEnv(390)
  eq(scrollTargetIntoView('tab', 'graph', env), true)
  eq(queries, ['[data-pane="graph"]'])
  eq(scrolls, [{ behavior: 'smooth', block: 'start' }])
  const reduced = fakeEnv(390, { reduced: true })
  eq(scrollTargetIntoView('thread', 'chat', reduced.env), true)
  eq(reduced.queries, ['.chat-panel'])
  eq(reduced.scrolls, [{ behavior: 'auto', block: 'start' }])
})

test('ui.mobile.scroll_target_desktop_noop', () => {
  const { env, queries, scrolls } = fakeEnv(1024)
  eq(scrollTargetIntoView('tab', 'graph', env), false)
  eq(queries, [])
  eq(scrolls, [])
})

test('ui.mobile.scroll_target_missing_safe', () => {
  const missing = fakeEnv(390, { target: null })
  eq(scrollTargetIntoView('tab', 'graph', missing.env), false)
  const broken = fakeEnv(390, { target: { scrollIntoView: 'kaputt' } })
  eq(scrollTargetIntoView('tab', 'graph', broken.env), false)
  eq(scrollTargetIntoView('tab', 'graph', { document: null, window: null }), false)
})

test('ui.mobile.schedule_raf', () => {
  const { env, scrolls } = fakeEnv(390)
  let scheduled = 0
  const rafEnv = { ...env, requestAnimationFrame: (fn) => { scheduled += 1; fn(); return scheduled } }
  eq(scheduleMobileScroll('thread', 'chat', rafEnv), true)
  eq(scheduled, 1)
  eq(scrolls, [{ behavior: 'smooth', block: 'start' }])
  const noRaf = { ...env, requestAnimationFrame: null }
  eq(scheduleMobileScroll('tab', 'graph', noRaf), true)
})
