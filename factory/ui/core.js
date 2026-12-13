// Gemeinsame UI-Helfer. Kein Zustand, keine Renderlogik.
export const $ = (id) => document.getElementById(id)

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

// Ein Toast ist keine Anzeige, sondern eine Zusage: "du hast das gesehen".
// Vorher: ein Slot, feste 2400 ms, gleicher Text = gar keine erneute Ansage.
// Jetzt: Dauer nach Laenge, Fehler mit dringender Rolle, und derselbe Text
// wird durch Leeren und Wiederherstellen erneut angesagt. Anderer Text wird
// weiterhin sofort ersetzt; eine Warteschlange wuerde die bestehende
// Bedienung verzoegern und ist fuer Screenreader kein Gewinn.
const TOAST_MIN_MS = 2400
const TOAST_MS_PER_CHAR = 45
const TOAST_REPEAT_BLANK_MS = 60

function toastDuration(message) {
  return Math.max(TOAST_MIN_MS, String(message).length * TOAST_MS_PER_CHAR)
}

export function toast(message, { severity = 'info' } = {}) {
  const node = $('toast')
  const text = String(message ?? '')
  if (!node || !text) return text
  // Fehler bekommen die dringende Rolle, Hinweise bleiben polite. Ein fester
  // role="alert" auf allem macht jede Erfolgsmeldung zur Unterbrechung.
  node.setAttribute?.('role', severity === 'error' ? 'alert' : 'status')
  node.setAttribute?.('aria-live', severity === 'error' ? 'assertive' : 'polite')
  node.setAttribute?.('data-severity', severity)
  if (node.textContent === text) {
    // Gleicher Text: ohne Leeren sagt der Screenreader nichts, weil sich der
    // Inhalt nicht geaendert hat.
    node.textContent = ''
    clearTimeout(toast.repeatTimer)
    toast.repeatTimer = setTimeout(() => { node.textContent = text }, TOAST_REPEAT_BLANK_MS)
  } else {
    // Textwechsel: die offene Wiederansage des ALTEN Textes muss weg, sonst
    // feuert ihr 60-ms-Timer nach dem Wechsel und ueberschreibt den neuen
    // Text (A, A, B -> B, dann schreibt A's Timer wieder A). Genau das war
    // die Regression; der Testfall "neuer Text bricht offene Wiederansage ab"
    // macht sie rot, wenn dieser Clear fehlt.
    clearTimeout(toast.repeatTimer)
    toast.repeatTimer = null
    node.textContent = text
  }
  node.classList.add('show')
  clearTimeout(toast.timer)
  toast.timer = setTimeout(() => node.classList.remove('show'), toastDuration(text))
  return text
}

// Ein Fehler ohne naechsten Schritt ist eine Diagnose, keine Bedienung. Die
// Zuordnung steht hier genau einmal; die Aufrufer sollen nicht raten, ob 403
// ein Token- oder ein Origin-Problem ist. Die Texte nennen keinen Variablennamen
// und keine Route: der Benutzer liest eine Handlung, die Umgebung steht im Log.
const NEXT_ACTION_BY_STATUS = {
  400: 'Eingabe prüfen',
  401: 'Anmeldung prüfen',
  403: 'Zugang prüfen',
  404: 'Eintrag neu auswählen',
  409: 'Zustand neu laden, dann erneut versuchen',
  413: 'Eingabe verkleinern',
  429: 'kurz warten, dann erneut versuchen',
}
const NEXT_ACTION_BY_CODE = {
  forbidden: 'Zugang prüfen',
  not_found: 'Eintrag neu auswählen',
  unknown_role: 'Rolle neu auswählen',
  session_required: 'Session anlegen oder auswählen',
  session_closed: 'andere Session wählen',
  too_large: 'Eingabe verkleinern',
  patch_disabled: 'diese Änderung ist gesperrt',
}

function nextActionFor(status, code, feld) {
  if (feld) return `Feld "${feld}" korrigieren`
  return NEXT_ACTION_BY_CODE[code] || NEXT_ACTION_BY_STATUS[status] ||
    (status >= 500 ? 'erneut versuchen' : '')
}

// Fehler mit Status, Code, Feld und naechster Aktion. `status` ist 0, wenn der
// Server gar nicht geantwortet hat (fetch geworfen).
export function apiError(message, { status = 0, code = null, feld = null, nextAction = '' } = {}) {
  const error = new Error(message)
  error.status = status
  error.code = code
  error.feld = feld
  error.nextAction = nextAction || nextActionFor(status, code, feld)
  return error
}

export async function api(path, options) {
  let res
  try {
    res = await fetch(path, options)
  } catch {
    throw apiError('Server nicht erreichbar', { nextAction: 'Daemon starten oder Verbindung prüfen' })
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    // Der Server liefert {error, code, feld?, nextAction?}; ohne JSON-Body
    // bleibt wenigstens der Status und damit eine ehrliche Klasse.
    throw apiError(data.error || ('HTTP ' + res.status), {
      status: res.status,
      code: data.code || ('http_' + res.status),
      feld: data.feld || null,
      nextAction: data.nextAction || '',
    })
  }
  return data
}

// Eine Meldung, drei Teile: Kontext, Ursache, naechster Schritt. `prefix` haelt
// den Ort ("Akte", "Modell"), damit der Toast nicht bei jedem Aufrufer anders
// klingt. Rueckgabe ist der angezeigte Text (fuer Tests und Aufrufer).
export function showError(error, prefix = '') {
  const head = (prefix ? prefix + ': ' : '') + (error?.message || 'Unbekannter Fehler')
  // Ein Feldfehler ohne Feldnamen schickt den Nutzer suchen. Das Feld gehoert
  // in dieselbe Meldung wie Ursache und naechster Schritt.
  const feld = error?.feld ? ' [Feld: ' + error.feld + ']' : ''
  const next = error?.nextAction ? ' — ' + error.nextAction : ''
  const message = head + feld + next
  toast(message, { severity: 'error' })
  return message
}
