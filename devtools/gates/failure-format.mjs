// Einheitliche Fehlerzeile fuer die Testlinie: file:line CODE Meldung.
// Der Index in docs/FEHLERINDEX.md wird aus diesem Register und den
// Fundstellen im Code erzeugt; niemand zaehlt Fehlercodes von Hand.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

export const FAILURE_CODES = Object.freeze({
  E_TEST_ASSERT: 'Testfall ist gescheitert (Assertion oder Ausnahme).',
  E_TEST_FILE: 'Testdatei nicht ladbar oder Pflichtpruefung rot.',
  E_TEST_NO_FILES: 'Keine Testdateien gefunden oder Scope/Tier leer.',
  E_TEST_USAGE: 'Ungueltiger Aufruf des Test-Runners.',
  E_TEST_TIER: 'Tier-Schema fehlt, unlesbar oder unvollstaendig.',
  E_TEST_DIR: 'Testverzeichnis fehlt.',
  E_LOC_CAP: 'Datei ueberschreitet die Zeilengrenze oder Legacy ist gewachsen.',
  E_LOC_LEGACY: 'Legacy-Liste fehlt oder ist nicht lesbar.',
  E_CATALOG_INVALID: 'Katalog-Validierung: Schema, Tier, Scope oder Abdeckung rot.',
  E_CATALOG_DRIFT: 'Generierte Katalogdatei oder Doku-Marker ist veraltet.',
  E_CATALOG_USAGE: 'Ungueltiger Aufruf des Katalog-Gates.',
  E_CATALOG_COLLECT: 'Sammellauf fuer den Katalog lieferte kein gueltiges Ergebnis.',
  E_MUT_FATAL: 'Mutations-Gate bricht vor dem Lauf ab (Baseline, Filter, Manifest).',
  E_MUT_SURVIVED: 'Mutant ueberlebt: die zustaendige Suite blieb gruen.',
  E_MUT_INVALID: 'Mutant ist ungueltig (Pfad, find, replace oder scope).',
  E_MUT_ERROR: 'Mutant lieferte kein beweiskraeftiges Ergebnis (Timeout, JSON, Import).',
  E_MUT_USAGE: 'Ungueltiger Aufruf des Mutations-Gates.',
  E_MUT_REPORT: 'Mutationsreport ist nicht schreibbar.',
  E_AGG_GAP: 'Mutations-Aggregat: Shard fehlt, doppelt, unbekannt oder nicht getoetet.',
  E_AGG_USAGE: 'Ungueltiger Aufruf des Mutations-Aggregats.',
  E_MIGRATION_ERROR: 'Migrationsregister verletzt Abdeckung, Status oder Anker.',
  E_MIGRATION_USAGE: 'Ungueltiger Aufruf des Migrations-Gates.',
  E_INDEX_DRIFT: 'docs/FEHLERINDEX.md ist nicht auf dem Stand des Registers.',
  E_INDEX_UNKNOWN: 'Code im Code benutzt, aber im Fehlerregister unbekannt.',
  E_INDEX_UNUSED: 'Code im Fehlerregister, aber nirgends im Code benutzt.',
  E_INDEX_USAGE: 'Ungueltiger Aufruf des Fehlerindex-Gates.',
  E_AFFECTED_USAGE: 'Ungueltiger Aufruf der betroffenen Testauswahl.',
  E_CACHE_MERGE: 'Cache-Teile der CI-Matrix sind unlesbar oder ungueltig.',
  E_DOKU_ZAHL: 'Aktive Doku enthaelt eine handgepflegte Bestandszahl statt des erzeugten Markers.',
  E_DOKU_REGEL: 'Aktive Doku verletzt eine Doku-Regel (Testvorgabe oder ueberholter Befehl).',
  E_DOKU_USAGE: 'Ungueltiger Aufruf des Doku-Zahlen-Gates.',
})

export function formatFailure({ code, file, line = 1, message = '' }) {
  const cleanFile = String(file || '').replace(/\\/g, '/')
  const cleanLine = Number.isInteger(line) && line > 0 ? line : 1
  return `${cleanFile}:${cleanLine} ${code}${message ? ` ${message}` : ''}`
}

export function lineOfAnchor(rel, anchor) {
  try {
    const text = fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n')
    const index = text.split('\n').findIndex((line) => line.includes(anchor))
    return index === -1 ? 1 : index + 1
  } catch {
    return 1
  }
}

export function sourceFailure(code, rel, anchor, message) {
  return { code, file: rel, line: lineOfAnchor(rel, anchor), message }
}

export function lineFromText(text, needle, start = 1) {
  const lines = String(text || '').replace(/\r\n/g, '\n').split('\n')
  const index = lines.findIndex((line, i) => i + 1 >= start && line.includes(needle))
  return index === -1 ? null : index + 1
}

// Leitet die Zeile eines gescheiterten Testfalls aus dem Stack ab.
export function locationFromStack(stack, absFile, root = ROOT) {
  const rel = path.relative(root, absFile).split(path.sep).join('/')
  const href = (() => { try { return pathToFileURL(absFile).href } catch { return '' } })()
  const flattened = absFile.replace(/\\/g, '/')
  const lines = String(stack || '').split('\n')
  for (const frame of lines) {
    if (!frame.includes(href) && !frame.includes(flattened) && !frame.includes(absFile)) continue
    const match = frame.match(/:(\d+):\d+\)?$/)
    if (match) return { file: rel, line: Number(match[1]) }
  }
  return { file: rel, line: 1 }
}
