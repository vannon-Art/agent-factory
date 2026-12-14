// Ein Bootstrap für die Suiten: Zähler, Ausgabeformat, Exit-Code. Vorher hatte
// praktisch jede Testdatei ihre eigene `ok()`-Kopie — 69 Varianten derselben
// fünf Zeilen, jede mit eigener Zählweise. Das Format hier ist das, was
// `verify.mjs` zählt (`PASS  <name>`), die Bilanz beginnt mit `OK`, damit sie
// nicht als Prüfung mitgezählt wird.
export function createRunner() {
  let checks = 0
  let failed = 0

  const ok = (name, condition, detail = '') => {
    checks += 1
    if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
    else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
  }

  // Für Suiten, die Probleme sammeln statt Bedingungen zu prüfen: leere Liste
  // heisst grün, sonst wird jedes Problem im Detail genannt.
  const check = (name, problems = [], detail = '') => {
    const list = Array.isArray(problems) ? problems.filter(Boolean) : []
    ok(name, list.length === 0, list.length ? list.join('; ') : detail)
  }

  const done = (label, extra = '') => {
    console.log(
      failed === 0
        ? `\nOK    ${label} (${checks} Pruefungen, 0 Fehler)${extra}`
        : `\nFAIL  ${label} (${checks} Pruefungen, ${failed} Fehler)${extra}`,
    )
    return failed === 0
  }

  return { ok, check, done, get checks() { return checks }, get failed() { return failed } }
}
