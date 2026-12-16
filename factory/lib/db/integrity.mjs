// Integritaet einer einzelnen SQLite-Datei, ohne Schema oder Migration
// anzufassen. Die Datei wird nur gelesen: eine kaputte DB darf durch die
// Pruefung nicht weiter veraendert werden.
import { DatabaseSync } from 'node:sqlite'

export function checkDatabaseFile(file, { checkForeignKeys = true } = {}) {
  let handle = null
  try {
    handle = new DatabaseSync(file, { readOnly: true })
    const row = handle.prepare('PRAGMA integrity_check').get()
    const integrity = row?.integrity_check ?? 'unbekannt'
    // Workspace-Stores laufen bewusst mit foreign_keys = OFF: ihre Jobs zeigen
    // auf globale runs/repos, und ein FK ueber Dateigrenzen gibt es nicht.
    // `foreign_key_check` wuerde diese gewollten Verweise als Korruption
    // melden. Nur der globale Store wird deshalb auf FKs geprueft.
    const violations = checkForeignKeys ? handle.prepare('PRAGMA foreign_key_check').all() : null
    return {
      ok: integrity === 'ok' && (!checkForeignKeys || violations.length === 0),
      integrity,
      foreignKeys: checkForeignKeys ? 'geprueft' : 'aus (Workspace)',
      foreignKeyViolations: checkForeignKeys ? violations.length : null,
    }
  } catch (error) {
    return {
      ok: false,
      integrity: 'unlesbar',
      foreignKeys: 'unbekannt',
      foreignKeyViolations: null,
      error: error?.message || String(error),
    }
  } finally {
    // Aufraeumen: ein Schliessfehler aendert das Pruefergebnis nicht mehr.
    try { handle?.close() } catch {}
  }
}
