// Die Besetzung der Fabrik ist groesser als der Delegationsbaum. `board.checked`
// nennt die Rollen, die ein Manager befragt hat — darunter auch Rollen, die
// nicht sein direktes Kind sein duerfen, aber zur Fabrik gehoeren (Cast,
// Buehne, Guild lesen dieselbe Rollenliste: eine Datei je Rolle unter
// `factory/roles`). Vorher galt nur `HIERARCHY[rolle]`: ein Abteilungsleiter,
// der `editor` als geprueft eintrug, bekam "unbekannte Rolle", obwohl `editor`
// eine Rollendatei, ein Portraet und einen Auftraggeber hat. Die Sperre gegen
// erfundene Namen bleibt: nur die Besetzung zaehlt, kein Freitext.
import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const ROLE_DIR = fileURLToPath(new URL('../../roles/', import.meta.url))
let cache = null

export function roleCast() {
  if (cache) return cache
  try {
    cache = readdirSync(ROLE_DIR)
      .filter((file) => file.endsWith('.txt'))
      .map((file) => file.slice(0, -'.txt'.length))
  } catch {
    // Bestand: fehlt das Rollenverzeichnis (Tarball, Testfixture), zaehlt nur,
    // was Hierarchie und Statuslisten hergeben.
    cache = []
  }
  return cache
}

// Die Meldung nennt beide Seiten: was geliefert wurde und was erlaubt ist.
// Ohne die Liste kann das Modell den Fehler nicht gezielt beheben — es raten
// zu lassen war der zweite Fehler nach dem falschen "unbekannt".
export function checkedRoleProblem(checked, known, unknown) {
  const knownList = [...known].filter((entry) => typeof entry === 'string' && entry).sort()
  const delivered = (Array.isArray(checked) ? checked : []).map((entry) => String(entry))
  return `board.checked nennt unbekannte Rolle: ${unknown} (Feld: board.checked; geliefert: ${delivered.join(', ') || '-'}; bekannt: ${knownList.join(', ')})`
}
