// Zeitlimits aus Messung, nicht aus einer Konstante.
//
// `estMs` in `suites.mjs` ist die gemessene Wandzeit der Suite. Das Limit ist
// das Doppelte dieses Messwerts. Es gibt keine feste Untergrenze, keinen Deckel
// und keinen festen Wert fuer ungemessene Teile: ein Teil ohne Messung bekommt
// den Median der gemessenen Teile als Fallback (`measuredFallbackMs`). Damit ist
// ein Timeout eine Aussage ueber die Grenze ("falsch bemessen"), nicht ueber den
// Code, und ein langsamer Teil bekommt eine langsame Grenze statt eines Deckels,
// der ihn nie fertig werden laesst.
//
// Reine Funktionen, kein Zustand: die Probe `gate-budget-scope.mjs` rechnet
// dieselben Faelle ohne Prozessstart nach. Die eine Ausnahme ist der letzte
// gemessene Gate-Wert, der maschinenlokal in `.tmp` liegt.
import fs from 'node:fs'

// Faktor 2: der Messwert ist die gemessene Wandzeit derselben Maschine. Das
// Doppelte deckt Lastspitzen; ein 3-facher Aufschlag war keine Reserve, sondern
// drei Schaetzungen uebereinander. Ein Timeout heisst "falsch bemessen".
export const BUDGET_FACTOR = 2
export const TOTAL_FACTOR = 2

// Median der gemessenen `estMs`-Werte. Er ist der Fallback fuer ein Teil ohne
// eigene Messung: gemessen an den Teilen, die wirklich liefen, nicht geraten.
// Ohne jede Messung ist der Fallback 0, und `suiteBudget` sagt dann 0 statt
// einer erfundenen Zahl.
export function measuredFallbackMs(estMsList = []) {
  const measured = estMsList.map((value) => Number(value)).filter((value) => Number.isFinite(value) && value > 0).sort((a, b) => a - b)
  if (!measured.length) return 0
  const middle = Math.floor(measured.length / 2)
  return measured.length % 2 ? measured[middle] : Math.round((measured[middle - 1] + measured[middle]) / 2)
}

// Die Basis ist der groessere der beiden gemessenen Werte: die eigene Messung
// der Suite und der Median des Bestands. Die eigene Messung allein waere fuer
// einen 100-ms-Teil eine 200-ms-Grenze — der Prozessstart im Pool frisst das
// unter Last, bevor eine Pruefung laeuft. Der Median ist die gemessene
// Untergrenze des Bestands, keine Konstante.
export function suiteBudget(estMs, fallbackMs = 0) {
  const measured = Math.max(Number(estMs) > 0 ? Number(estMs) : 0, Number(fallbackMs) > 0 ? Number(fallbackMs) : 0)
  if (measured <= 0) return 0
  return Math.round(measured * BUDGET_FACTOR)
}

// Gesamtbudget fuer den Pool: die gemessene Summe, verteilt auf die Worker,
// mit Reserve. Auf einem langsamen Host waechst die Zahl mit den Messwerten,
// statt bei einer festen 240 zu reissen, die niemand mehr begruenden kann.
export function totalBudget(estMsList = [], jobs = 1, lastGateMs = 0, fallbackMs = 0) {
  const unknown = Number(fallbackMs) > 0 ? Number(fallbackMs) : 0
  const sum = estMsList.reduce((total, estMs) => total + (Number(estMs) > 0 ? Number(estMs) : unknown), 0)
  const parallel = Math.max(1, Number(jobs) || 1)
  // Der laengste Teil bestimmt die Wanduhr; der Rest verteilt sich auf die
  // Worker. Summe/Worker allein unterschaetzt genau diesen Schwanz.
  const tail = estMsList.reduce((top, estMs) => Math.max(top, Number(estMs) || 0), 0)
  const critical = Math.round((tail + (sum - tail) / parallel) * TOTAL_FACTOR)
  // Die ehrlichste Grundlage ist der letzte vollstaendige Gate-Lauf auf dieser
  // Maschine. Ohne ihn bleibt die Untergrenze.
  const fromLast = Number(lastGateMs) > 0 ? Math.round(Number(lastGateMs) * TOTAL_FACTOR) : 0
  return Math.max(critical, fromLast)
}

// Maschinenlokal, nicht versioniert: die Messung gilt fuer diese Kiste.
const STATE_DIR = new URL('./.tmp/', import.meta.url)
export const GATE_STATE_FILE = new URL('gate-budget.json', STATE_DIR)

export function readGateMs(file = GATE_STATE_FILE) {
  try {
    const state = JSON.parse(fs.readFileSync(file, 'utf8'))
    return Number(state.gateMs) || 0
  // Testaufbau: keine oder kaputte Messdatei heisst "noch nicht gemessen"
  } catch {
    return 0
  }
}

export function writeGateMs(gateMs, file = GATE_STATE_FILE) {
  const value = Math.round(Number(gateMs) || 0)
  if (value <= 0) return 0
  try {
    fs.mkdirSync(STATE_DIR, { recursive: true })
    fs.writeFileSync(file, JSON.stringify({ gateMs: value, at: new Date().toISOString() }))
  // Testaufbau: ein nicht schreibbarer Temp-Pfad darf den Lauf nicht kippen
  } catch {
    return 0
  }
  return value
}

// Eine Zeile fuer den Bericht: gemessen, Limit und Grund in einer Aussage.
export function budgetNote(estMs, fallbackMs = 0) {
  const measured = Number(estMs) > 0 ? Number(estMs) : 0
  const basis = measured || (Number(fallbackMs) > 0 ? Number(fallbackMs) : 0)
  const budget = suiteBudget(measured, fallbackMs)
  if (!basis) return `0 ms (keine Messung und kein Fallback)`
  if (!measured) return `${budget} ms (${BUDGET_FACTOR}x Median ${basis} ms, ohne eigene Messung)`
  return `${budget} ms (${BUDGET_FACTOR}x ${measured} ms)`
}
