// Temp-Baum loeschen, ohne den Lauf zu toeten.
//
// Windows gibt Dateihandles nach `close()` nicht sofort frei: OneDrive,
// Defender und der Indexer halten die SQLite-Datei kurz fest. Ein einzelnes
// `rm` scheitert dann mit EBUSY/EPERM und macht aus einem gruenen Lauf einen
// Absturz im `finally` — genau das passierte `route-provenance`,
// `routing-fallback` und `routing-keyless`.
//
// Loeschen ist Buchhaltung, kein Testergebnis. Deshalb: begrenzt erneut
// versuchen, Fehler nicht verschlucken, Ergebnis zurueckgeben.
import { rm } from 'node:fs/promises'

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const TRANSIENT = new Set(['EBUSY', 'EPERM', 'ENOTEMPTY', 'EACCES'])

export async function rmWithRetry(dir, { tries = 20, delayMs = 150 } = {}) {
  for (let attempt = 0; attempt < tries; attempt += 1) {
    try {
      await rm(dir, { recursive: true, force: true })
      return true
    } catch (error) {
      if (!TRANSIENT.has(error?.code)) throw error
      await sleep(delayMs)
    }
  }
  // Nach dem letzten Versuch bleibt der Baum liegen. Das ist kein Testfehler,
  // aber auch kein stiller Erfolg: der Aufrufer kann es melden.
  return false
}
