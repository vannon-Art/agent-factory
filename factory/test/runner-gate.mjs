// Die Gate-Entscheidung des Runners als reine Funktion. Sie kennt keine
// Prozesse und keine Uhr: nur das Ergebnis der Einzelpruefungen. Damit ist der
// gefaehrlichste Fall des Runners pruefbar — ein Lauf, der ohne echte
// Umgebungsluecke als "pass" durchgeht.
//
// Seit 13.12.2026 prueft das Gate Namen, keine Summen. Ein Sollwert wie
// "hooks: 71" sagt nur, dass irgendwann 71 Pruefungen gruen waren; er sagt
// nicht, welche. Faellt eine Pruefung weg und kommt eine andere dazu, bleibt
// die Summe gleich und der Verlust unsichtbar. Die Wahrheit ist die Menge der
// Namen (`factory/test/checks.mjs`, geschrieben von `checks:record`):
//
//   fehlt ein Name     -> rot, der Name steht in der Zeile
//   neuer Name         -> gelb (WARN), der Lauf bleibt gruen; er wird mit
//                         `npm run checks:record` bewusst aufgenommen
//   FAIL-Zeile         -> rot
//   Exit != 0          -> rot
//
// Es gibt genau drei Ausgaenge:
//
//   GATE pass             fail = 0, skip = 0, missing = 0
//   GATE incomplete       kein Fehler, aber skip oder missing > 0
//   GATE fail             irgendein Fehler, ein fehlender Name oder ein Budgetriss
//
// `missing` ist ein fehlender Pflichtfall, kein Umgebungsfall: die Umgebung
// wird vor dem Start geprobt (`probes.mjs`).

// Ein Teil ist nur sauber, wenn Ausfuehrung und Pflichtfaelle zusammenpassen.
// `separated=3/3` darf nicht aus einer PASS-Zahl allein entstehen: eine Suite,
// die alle PASS-Zeilen schreibt und danach mit Exit != 0 stirbt, ist rot.
export function isCleanUnit({ status, error = null, timedOut = false, fail = 0, missing = 0, hard = false }) {
  return status === 0 && !error && !timedOut && fail === 0 && missing === 0 && !hard
}

/**
 * Namensvergleich: Pflichtnamen rein, tatsaechliche PASS-Namen rein.
 * `missing` ist der Verlust, `fresh` der Zuwachs. Beide Listen sind sortiert
 * und vollstaendig — eine gekuerzte Liste zwingt beim Reparieren zum Raten.
 */
export function checkNames({ required = [], pass = [] } = {}) {
  const actual = new Set(pass)
  const wanted = new Set(required)
  return {
    missing: [...wanted].filter((name) => !actual.has(name)).sort(),
    fresh: [...actual].filter((name) => !wanted.has(name)).sort(),
    ok: [...wanted].every((name) => actual.has(name)),
  }
}

/**
 * Registry-Waechter: jede Suite hat ein Manifest, jedes Manifest eine Suite.
 * Eine umbenannte Suite verliert damit ihren Eintrag und wird rot, statt still
 * aus dem Lauf zu fallen.
 *
 * `requiredKeys` sind die Teile, die in dieser Linie laufen; fuer sie ist ein
 * fehlendes Manifest ein Fehler. `keys` ist der ganze Bestand (auch die
 * Tiefen-Teile), damit ein Manifest ohne Suite auffaellt.
 */
export function registryFaults({ required = {}, keys = [], requiredKeys = null } = {}) {
  const suiteKeys = new Set(keys)
  const mustHave = new Set(requiredKeys === null ? keys : requiredKeys)
  const faults = []
  for (const key of [...mustHave].sort()) {
    if (!Array.isArray(required[key]) || required[key].length === 0) {
      faults.push(`${key}: kein Prüfmanifest in factory/test/checks.mjs — \`npm run checks:record\``)
    }
  }
  for (const key of Object.keys(required).sort()) {
    if (!suiteKeys.has(key)) faults.push(`${key}: Manifest ohne Suite in factory/test/suites.mjs`)
  }
  return faults
}

/**
 * Eine fehlende Umgebung ist nur dann ein Skip, wenn sie keine Testaussage
 * verhindert. Fuer UI-Suiten ist ein fehlender Browser ein roter Fehler: ein
 * Test, der springt, weil Chromium fehlt, verschweigt die Wahrheit. Deshalb
 * traegt `chromium` kein Skip-Recht — die Suite wird als Fehler benannt.
 *
 * Rueckgabe `null` heisst: starten. `{hard: false}` heisst: Skip mit Sonde.
 * `{hard: true}` heisst: Fehler, kein Skip.
 */
export function skipVerdict(unit, probe) {
  if (!unit?.requires) return null
  if (probe.ok) return null
  if (probe.missing === false) {
    return { hard: true, key: unit.key, reason: `${unit.requires} ist da, funktioniert aber nicht: ${probe.detail}`, command: probe.command }
  }
  if (unit.requires === 'chromium') {
    return { hard: true, key: unit.key, reason: `Chromium fehlt: ${probe.detail} — ein UI-Test ohne Browser ist ein Fehler, kein Skip`, command: probe.command }
  }
  return { key: unit.key, reason: `${unit.requires} fehlt: ${probe.detail}`, command: probe.command }
}

// Prozessstart-Fehler von Windows (0xC0000142): das Kind ist nie gestartet,
// es hat keine Zeile Code gesehen. Genau dieser Fall darf einen zweiten
// Versuch bekommen — aber nur auf freiem Rechner. Unter Last wuerde der
// Retry dieselbe Ressourcenkonkurrenz erzeugen, die den Fehlstart verursacht
// hat, und einen Umgebungsfehler als späten Testfehler tarnen. Ein roter Test
// oder ein Timeout wird nie wiederholt; das entscheidet der Aufrufer.
export const RETRYABLE_SPAWN_STATUSES = new Set([3221225794, -1073741502])

export function shouldRetrySpawn(result, foreignRuns = 0) {
  if (!result || result.error || result.timedOut) return false
  if (!RETRYABLE_SPAWN_STATUSES.has(result.status)) return false
  if (result.stdout || result.stderr) return false
  return !(Number(foreignRuns) > 0)
}

// Ausweichen statt bremsen: laeuft auf dieser Maschine schon ein fremder
// Testlauf, nimmt dieser Lauf je fremdem Lauf einen Worker weniger
// (mindestens 1). Parallele Arbeit an der Maschine — Tests wie Nicht-Tests —
// wird dadurch nicht durch den naechsten Pool noch einmal langsamer.
export function effectiveJobs(requested, foreignRuns = 0) {
  const want = Math.max(1, Math.floor(Number(requested)) || 1)
  const foreign = Math.max(0, Math.floor(Number(foreignRuns)) || 0)
  return Math.max(1, want - foreign)
}

// Welche geplanten Teile nach einem Absturz noch offen sind: die sauber
// beendeten (`done`) fallen weg, alles andere bleibt dran. Ein Teil, der beim
// Absturz gerade lief, steht nicht in `done` und laeuft deshalb erneut.
export function pendingAfterResume(planned = [], done = []) {
  const finished = new Set(done)
  return planned.filter((key) => !finished.has(key))
}

/** Die Skip-Liste als ein Satz, damit die GATE-Zeile lesbar bleibt. */
export function describeSkips(skips = []) {
  return skips.map((entry) => (entry.reason ? `${entry.key} (${entry.reason})` : entry.key)).join(', ')
}

export function decideGate({
  failed,
  skipCount = 0,
  notRun = 0,
  missing = [],
  missingNames = [],
  skips = [],
  notRuns = [],
  hardExit = [],
  budgetBreaches = [],
}) {
  if (failed) {
    const names = [...new Set([...missing, ...hardExit, ...budgetBreaches])]
    return { failed: true, complete: false, line: `GATE    fail: ${names.join(', ') || 'siehe FAIL-Zeilen oben'}` }
  }
  // Kein Fehler, aber auch keine Messung: ein Skip oder ein fehlender Fall.
  if (skipCount > 0 || notRun > 0) {
    const parts = []
    if (skipCount > 0) parts.push(`skip=${skipCount} (${describeSkips(skips)})`)
    if (notRun > 0) {
      const reasons = notRuns
        .filter((entry) => entry.reason)
        .map((entry) => `${entry.key}: ${entry.reason}`)
        .join('; ')
      const names = missingNames.length ? `: ${missingNames.slice(0, 8).join(', ')}${missingNames.length > 8 ? ` … +${missingNames.length - 8}` : ''}` : ''
      parts.push(`not_run=${notRun}${names}${reasons ? ` (${reasons})` : ''}`)
    }
    return { failed: true, complete: false, line: `GATE    incomplete: ${parts.join(', ')}` }
  }
  return { failed: false, complete: true, line: null }
}
