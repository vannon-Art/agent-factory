// Zustand, den die Oberflaeche selbst haelt. Kein React, kein DOM, kein Netz:
// dieselben Entscheidungen gelten im Store, in den Panels und im Test.
//
// Hier stehen vier Dinge, die im Betrieb sonst nur im JSX stecken:
//   1. welcher Ordner beim Anlegen vorausgefuellt ist (und was gilt, wenn er weg ist),
//   2. wann die Workspace-Auswahl schliesst (Klick aussen ja, Ziehen innen nein),
//   3. was ein Sessionwechsel zuruecksetzt und was als Voreinstellung bleibt,
//   4. wie ein langer Status- oder Ereignistext kurz und trotzdem lesbar wird.

// --- 1. Letzter Elternpfad ------------------------------------------------
// Ein Speicher, der fehlt oder wirft, ist kein Fehlerfall der Bedienung: die
// Erinnerung ist eine Bequemlichkeit, keine Bedingung.
export const WORKSPACE_PARENT_KEY = 'factory.workspace.parentPath.v1'
export const WORKSPACE_STALE_NOTICE =
  'Der zuletzt gewählte Ordner ist nicht mehr erreichbar. Der Startwert gilt; der Pfad lässt sich neu wählen.'

export function readRememberedParent(storage) {
  try { return String(storage?.getItem?.(WORKSPACE_PARENT_KEY) || '').trim() } catch { return '' }
}

export function rememberParent(storage, value) {
  const clean = String(value || '').trim()
  if (!clean) return ''
  // Ein voller oder gesperrter Speicher ist kein Grund, den Dialog aufzuhalten:
  // die Erinnerung ist Bequemlichkeit, der gewaehlte Pfad gilt trotzdem.
  try { storage?.setItem?.(WORKSPACE_PARENT_KEY, clean) } catch { /* Speicher voll oder gesperrt */ }
  return clean
}

// Ein gezogener Ordner gewinnt gegen die Erinnerung: er ist die Absicht von
// jetzt. Danach der zuletzt gewaehlte Elternpfad, zuletzt der Server-Start.
export function workspaceStartPath({ seed = '', remembered = '' } = {}) {
  const pick = [seed, remembered].map((entry) => String(entry || '').trim()).find(Boolean)
  return pick || ''
}

// Wenn der gemerkte Pfad weg ist: sauber auf den Startwert fallen und das
// sagen, statt mit einem Fehler stehen zu bleiben.
export function workspaceStartFallback({ remembered = '', failed = false } = {}) {
  const clean = String(remembered || '').trim()
  if (!failed) return { path: clean, notice: '', retry: false }
  return { path: '', notice: WORKSPACE_STALE_NOTICE, retry: Boolean(clean) }
}

// --- 2. Workspace-Auswahl: wann sie schliesst ----------------------------
// Nur ein Druck, der auf dem Hintergrund beginnt, schliesst. Ein Ziehen, das
// innen startet und aussen endet, ist Textauswahl und kein Klick. Escape
// schliesst immer, Tab nie.
export function workspaceDialogAction({ kind = 'press', key = '', onBackdrop = false } = {}) {
  if (kind === 'key') return key === 'Escape' ? 'close' : null
  return onBackdrop ? 'close' : null
}

// --- 3. Sessionwechsel: Sicht zuruecksetzen ------------------------------
// Was hier steht, ist an die Session gebunden: hervorgehobener Zustand, offene
// Akte, Fokus. Verlauf und Eingabe werden an ihren eigenen Stellen geleert
// (selectSession, Panels); der zuletzt gewaehlte Elternpfad, Projektlabel und
// Workspace-Wahl sind Voreinstellungen und bleiben — sie gehoeren dem
// Benutzer, nicht der Session.
export function sessionViewReset() {
  return {
    healthFilter: null,
    focusAgent: null,
    focusKey: null,
    drawer: { open: false, kind: null, title: '', payload: null, returnToId: null },
  }
}

// --- 4. Status- und Ereignistexte ---------------------------------------
// Zwei Saetze statt eines Absatzes. Zahlen und Codes, die eine Entscheidung
// tragen, verschwinden nicht: sie wandern als Fakt neben den Satz. Der rohe
// Text bleibt unveraendert und gehoert in die Details.
const TECHNICAL_FACT = /\b(?:exit|job-|Baumfehler|Gatefehler|invalid_contract|Runtime-Parity|status|code)\b/i

function splitSentences(value) {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
    .split(/(?<=[.!?…])\s+/)
    .filter(Boolean)
}

export function condenseStatusText(raw, { maxSentences = 2, max = 220 } = {}) {
  const clean = String(raw ?? '').replace(/\s+/g, ' ').trim()
  if (!clean) return { text: '', facts: [], raw: '', truncated: false }

  const facts = []
  let prose = clean.replace(/\(([^()]*)\)/g, (whole, inner) => {
    if (!TECHNICAL_FACT.test(inner)) return whole
    facts.push(inner.trim())
    return ' '
  })
  prose = prose.replace(/\bjob-[a-z0-9-]{4,}\b/gi, (match) => {
    facts.push(match)
    return ' '
  })
  prose = prose.replace(/\s+([.,;:!?])/g, '$1').replace(/\s+/g, ' ').trim()

  const sentences = splitSentences(prose)
  let text = sentences.slice(0, Math.max(1, maxSentences)).join(' ').trim()
  if (!text) text = clean

  let truncated = sentences.length > maxSentences
  if (text.length > max) {
    const cut = text.lastIndexOf('. ', max)
    text = cut > 40 ? text.slice(0, cut + 1) : text.slice(0, max - 1).trimEnd() + '…'
    truncated = true
  }
  return { text, facts: [...new Set(facts)], raw: clean, truncated }
}

// Kopfzeile der Mission in einem Satz. Keine Feldnamen im Fliesstext; die
// Stufe bleibt, weil sie sagt, wo der Auftrag steht.
const MISSION_STATE_WORD = {
  blocked: 'Blockiert',
  running: 'Läuft',
  queued: 'Angereiht',
  complete: 'Abgeschlossen',
  failed: 'Gescheitert',
}

export function missionHeadline({ state = '', index = 0, total = 0, replanPending = false, revision = 1 } = {}) {
  const word = MISSION_STATE_WORD[String(state || '')] || ''
  const steps = Number(total) > 0 ? Number(total) : 0
  const step = steps ? `Stufe ${Math.min(Number(index) + 1, steps)} von ${steps}` : ''
  let line = ''
  if (word && step) line = state === 'complete' ? `${word} nach ${steps} Stufen` : `${word} in ${step}`
  else line = word || (step ? `In ${step}` : '')
  if (replanPending) line += ' — die Neuplanung läuft'
  if (Number(revision) > 1) line += ` — überarbeitet (Revision ${Number(revision)})`
  return line ? line + '.' : ''
}
