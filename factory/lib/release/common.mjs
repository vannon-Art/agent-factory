// Gemeinsame Bausteine des Release-Pfads: Konstanten, zwei Fehler-Fabriken und
// die JSON-Helfer. Bewusst ohne Logik und ohne Import der Geschwistermodule,
// damit `git/`, `store/`, `markers/` und `background/` nicht kreisen.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { TERMINAL_STATES } from '../domain/hierarchy.mjs'

export const CONFIG_KEY = 'release_config'
export const DIFF_LIMIT = 120000
// Obergrenze fuer den kompletten Snapshot (alle git-Aufrufe zusammen). Einzelne
// Timeouts pro Aufruf waren der Fehler: acht Aufrufe à 30 s blockieren den
// Event-Loop bis zu vier Minuten. Das Budget gilt fuer den ganzen Vorgang.
export const SNAPSHOT_BUDGET_MS = 20000
export const execFileAsync = promisify(execFile)
// Dieselbe Menge wie im Ledger, keine fuenfte Fassung. Vorher fehlten hier
// `cancelled` und `complete_with_errors` stand ohne `cancelled` daneben: ein
// abgebrochener Job galt im Release-Pfad als **aktiv**, also blockierte
// `prepareSessionRelease()` die Session mit "noch nicht fertig" fuer immer.
// `domain/hierarchy.mjs` hat keine Importe, die Kante kann nicht kreisen.
export const TERMINAL = TERMINAL_STATES

export const bad = (message) => Object.assign(new Error(message), { code: 'bad_request' })
export const blocked = (message) => Object.assign(new Error(message), { code: 'release_blocked' })

export function jsonArray(value) {
  try {
    const parsed = JSON.parse(value || '[]')
    return Array.isArray(parsed) ? parsed : []
  } catch { return [] }
}

export function jsonObject(value) {
  try {
    const parsed = JSON.parse(value || '{}')
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch { return {} }
}
