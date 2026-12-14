// Portables Loeschen fuer die Test-Temp-Wurzeln.
//
// Auf Windows haelt der SQLite-/Antivirus-/Sync-Treiber frisch geschlossene
// Dateien kurz fest: `rm` scheitert dann mit EBUSY oder EPERM, obwohl niemand
// die Datei mehr benutzt. Im Pool (vier Starter) wird das haeufig genug, um
// `npm test` zufaellig rot zu machen — und ein flakiges Gate ist wertlos.
//
// Deshalb: begrenzte Wiederholung mit kurzer Pause. Das betrifft ausschliesslich
// das Aufraeumen nach dem Lauf, nie eine Assertion: eine Pruefung wird dadurch
// weder lockerer noch gruener. Scheitert das Loeschen auch nach allen
// Versuchen, wird der Fehler weitergeworfen.
import { rm } from 'node:fs/promises'

const RETRYABLE = new Set(['EBUSY', 'EPERM', 'EACCES', 'ENOTEMPTY'])

export async function removeTree(dir, attempts = 10) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await rm(dir, { recursive: true, force: true })
      return
    } catch (error) {
      if (!RETRYABLE.has(error.code) || attempt >= attempts) throw error
      await new Promise((resolve) => setTimeout(resolve, 25 * attempt))
    }
  }
}
