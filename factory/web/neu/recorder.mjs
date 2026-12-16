// In-Page-Recorder: zeichnet Klicks/Tippen in der Editor-Preview auf und
// macht daraus ein Playwright-Skript, das ich headless reproduzierbar
// abspielen kann. Nur aktiv, wenn ?record=1 in der URL steht. Kein Autoplay,
// kein Tracking: Aufzeichnung startet erst auf deine Geste (URL-Parameter).
// Eingabewerte werden NIE aufgezeichnet — Chat- und Formulartexte sind
// Inhalte des Nutzers, keine Klickspuren. Das Skript markiert nur, dass
// ein Feld gefuellt wurde (Platzhalter), ohne den Wert zu speichern.
const SCRIPT_KEY = 'factory.ui.record.script'

function selectorFor(el) {
  if (!el || el === document.body) return null
  const role = el.getAttribute?.('role')
  const label = el.getAttribute?.('aria-label')
  const text = (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40)
  const tag = el.tagName.toLowerCase()
  if (label) return `page.getByRole('${role || 'button'}', { name: '${label.replace(/'/g, "\\'")}' })`
  if (tag === 'button' && text) return `page.getByRole('button', { name: '${text.replace(/'/g, "\\'")}' })`
  if (el.id) return `page.locator('#${el.id}')`
  if (tag === 'textarea' || tag === 'input') {
    const id = el.id ? `#${el.id}` : null
    return id ? `page.locator('${id}')` : `page.locator('${tag}')`
  }
  if (text) return `page.getByText('${text.replace(/'/g, "\\'")}', { exact: false }).first()`
  return `page.locator('${tag}')`
}

export function recorderEnabled(search = '') {
  try {
    return new URLSearchParams(search).get('record') === '1'
  } catch {
    return false
  }
}

export function buildScript(actions = []) {
  const lines = actions.map((a) => a.line).filter(Boolean)
  return [
    '// Playwright-Aufnahme aus der Editor-Preview (recorder.mjs).',
    '// Wiedergabe: node artifacts/recordings/<name>.spec.js',
    "const { chromium } = require('@playwright/test');",
    '(async () => {',
    "  const browser = await chromium.launch({ headless: true });",
    "  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });",
    "  await page.goto('http://127.0.0.1:7717/', { waitUntil: 'domcontentloaded' });",
    "  await page.waitForSelector('.n-app');",
    ...lines.map((line) => '  ' + line),
    "  await page.screenshot({ path: 'artifacts/recordings/letzter-schritt.png' });",
    '  await browser.close();',
    '})();',
    '',
  ].join('\n')
}

export function startRecorder({ onAction } = {}) {
  if (typeof document === 'undefined') return null
  const actions = []
  const push = (line) => {
    const action = { at: new Date().toISOString(), line }
    actions.push(action)
    try { localStorage.setItem(SCRIPT_KEY, JSON.stringify(actions)) } catch { /* privater Modus */ }
    onAction?.(action, actions)
  }
  const onClick = (event) => {
    const el = event.target.closest?.('button, a, [role="button"], textarea, input, select')
    if (!el) return
    const sel = selectorFor(el)
    if (!sel) return
    if (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT') {
      push(`await ${sel}.click();`)
    } else {
      push(`await ${sel}.click();`)
    }
  }
  const onChange = (event) => {
    const el = event.target
    if (el.tagName !== 'TEXTAREA' && el.tagName !== 'INPUT') return
    const sel = selectorFor(el)
    if (!sel || !el.value) return
    // Wert nie speichern: nur markieren, dass gefuellt wurde. Das Skript
    // bleibt ausfuehrbar (Platzhalter), der Inhalt bleibt beim Nutzer.
    push(`await ${sel}.fill(''); // Wert nicht aufgezeichnet`)
  }
  document.addEventListener('click', onClick, true)
  document.addEventListener('change', onChange, true)
  return {
    actions,
    stop() {
      document.removeEventListener('click', onClick, true)
      document.removeEventListener('change', onChange, true)
      return buildScript(actions)
    },
    script: () => buildScript(actions),
  }
}

export function readRecordedScript(storage = null) {
  try {
    const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null)
    const raw = store?.getItem(SCRIPT_KEY)
    if (!raw) return ''
    return buildScript(JSON.parse(raw))
  } catch {
    return ''
  }
}
