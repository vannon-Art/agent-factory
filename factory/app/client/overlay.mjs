// Fokus- und Tastenhelfer fuer das Figur-Detail-Overlay. Reine Logik, damit
// Fokusfalle und Escape ohne DOM testbar bleiben.
export const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'textarea:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'summary',
  '[tabindex]:not([tabindex="-1"])',
].join(', ')

export function nextFocusIndex(currentIndex, count, backwards = false) {
  if (!Number.isInteger(count) || count <= 0) return -1
  const valid = Number.isInteger(currentIndex) && currentIndex >= 0 && currentIndex < count
  const current = valid ? currentIndex : (backwards ? 0 : -1)
  if (backwards) return current <= 0 ? count - 1 : current - 1
  return current >= count - 1 ? 0 : current + 1
}

export function overlayKeyAction(key, { shiftKey = false, activeIndex = -1, count = 0 } = {}) {
  if (key === 'Escape') return { type: 'close' }
  if (key === 'Tab') return { type: 'focus', index: nextFocusIndex(activeIndex, count, Boolean(shiftKey)) }
  return null
}

export function focusableIn(root) {
  if (!root || typeof root.querySelectorAll !== 'function') return []
  return [...root.querySelectorAll(FOCUSABLE_SELECTOR)].filter((el) => (
    el && el.disabled !== true && el.hidden !== true && el.getAttribute?.('aria-hidden') !== 'true'
  ))
}
