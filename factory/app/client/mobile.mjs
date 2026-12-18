// Reine Helfer fuer die mobile Leitstand-Navigation: Zielauswahl, Scroll-Verhalten
// und sichere Ausfuehrung. Keine erfundenen Daten, kein Scrollen auf Desktop.
export const MOBILE_MAX_WIDTH = 760

export function shouldScrollOnMobile(width = 0) {
  const value = Number(width)
  return Number.isFinite(value) && value > 0 && value <= MOBILE_MAX_WIDTH
}

export function mobileScrollSelector(kind, tab = '') {
  if (kind === 'thread') return '.chat-panel'
  const clean = typeof tab === 'string' ? tab.trim() : ''
  return clean ? `[data-pane="${clean}"]` : '[data-pane]'
}

export function scrollBehaviorFor(reducedMotion = false) {
  return reducedMotion ? 'auto' : 'smooth'
}

export function scrollTargetIntoView(kind, tab = '', env = {}) {
  const doc = env.document ?? (typeof document !== 'undefined' ? document : null)
  const win = env.window ?? (typeof window !== 'undefined' ? window : null)
  if (!doc || !win) return false
  const width = Number.isFinite(env.width) ? env.width : Number(win.innerWidth)
  if (!shouldScrollOnMobile(width)) return false
  const target = doc.querySelector(mobileScrollSelector(kind, tab))
  if (!target || typeof target.scrollIntoView !== 'function') return false
  const reduced = typeof env.reducedMotion === 'boolean'
    ? env.reducedMotion
    : Boolean(win.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)
  target.scrollIntoView({ behavior: scrollBehaviorFor(reduced), block: 'start' })
  return true
}

export function scheduleMobileScroll(kind, tab = '', env = {}) {
  const raf = env.requestAnimationFrame ?? (typeof requestAnimationFrame === 'function' ? requestAnimationFrame : null)
  if (typeof raf === 'function') {
    raf(() => scrollTargetIntoView(kind, tab, env))
    return true
  }
  if (typeof setTimeout === 'function') {
    setTimeout(() => scrollTargetIntoView(kind, tab, env), 0)
    return true
  }
  return false
}
