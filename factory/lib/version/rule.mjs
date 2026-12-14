// Die Versionsregel als reine Funktion: kein Git, keine Datei, keine Uhr.
//
// Anlass: `version:check` verlangte von JEDEM Merge einen Patch-Bump und
// verglich gegen den Basisstand (`HEAD~1`). Zwei Merges, die dieselbe Zahl
// trugen, machten `main` rot — nicht weil etwas kaputt war, sondern weil die
// Regel einen Wettlauf verlangte, den niemand gewinnen kann.
//
// Neue Regel, drei Kontexte:
//   main     — die Version darf nicht fallen. Gleich bleiben ist erlaubt,
//              deshalb bleibt ein Merge ohne Bump gruen.
//   release  — Tag `rc-*` oder Zweig `release/*`: die Version MUSS steigen und
//              im CHANGELOG als eigener Abschnitt `## <version>` stehen.
//   branch   — jeder andere Zweig: kein Bump verlangt.
// In allen Kontexten gilt: package.json, package-lock.json und CITATION.cff
// tragen dieselbe Zahl.

export const SEMVER = /^\d+\.\d+\.\d+$/

export function parseVersion(text) {
  const version = String(text || '').trim()
  if (!SEMVER.test(version)) throw new Error(`"${version}" ist kein x.y.z`)
  return version
}

// -1, 0 oder 1. Ungueltige Eingaben werfen, statt still 0 zu liefern.
export function compareVersions(a, b) {
  const left = parseVersion(a).split('.').map(Number)
  const right = parseVersion(b).split('.').map(Number)
  for (let i = 0; i < 3; i += 1) {
    if (left[i] !== right[i]) return left[i] > right[i] ? 1 : -1
  }
  return 0
}

// Welcher Kontext gilt? `forced` ist der Test- und Handventil-Schalter.
export function versionMode({ tag = '', branch = '', sourceBranch = '', defaultBranch = 'main', forced = '' } = {}) {
  if (forced === 'main' || forced === 'release') return { mode: forced, reason: `--mode ${forced}` }
  if (tag && /^rc-/.test(tag)) return { mode: 'release', reason: `Tag ${tag}` }
  for (const ref of [sourceBranch, branch]) {
    if (ref && /^release\//.test(ref)) return { mode: 'release', reason: `Release-Zweig ${ref}` }
  }
  if (branch && branch === defaultBranch) return { mode: 'main', reason: `main (${branch})` }
  return { mode: 'branch', reason: sourceBranch || branch || 'ohne Ref' }
}

// Das Urteil. `files` traegt die beiden mitgeschriebenen Dateien,
// `changelogVersion` sagt, ob es einen Abschnitt `## <version>` gibt.
export function evaluateVersion({ current, base, mode, reason = '', files = {}, changelogVersion = false }) {
  const said = reason ? ` (${reason})` : ''
  if (files.lock !== undefined && files.lock !== current) {
    return {
      ok: false,
      code: 'files',
      message: `version: package.json=${current}, aber package-lock.json=${files.lock}${said}.`,
      hint: 'node factory/tools/version-bump.mjs schreibt alle drei Dateien zusammen.',
    }
  }
  if (files.citation && files.citation !== current) {
    return {
      ok: false,
      code: 'files',
      message: `version: package.json=${current}, aber CITATION.cff=${files.citation}${said}.`,
      hint: 'node factory/tools/version-bump.mjs schreibt alle drei Dateien zusammen.',
    }
  }

  if (mode === 'release') {
    const cmp = compareVersions(current, base)
    if (cmp < 0) {
      return {
        ok: false,
        code: 'lower',
        message: `version: ${current} ist kleiner als ${base}${said} — eine Release-Version darf nicht fallen.`,
        hint: 'node factory/tools/version-bump.mjs',
      }
    }
    if (cmp === 0) {
      return {
        ok: false,
        code: 'equal',
        message: `version: ${current} ist nicht groesser als ${base}${said} — ein Release braucht einen neuen Stand.`,
        hint: 'node factory/tools/version-bump.mjs',
      }
    }
    if (!changelogVersion) {
      return {
        ok: false,
        code: 'changelog',
        message: `version: ${current} hat keinen CHANGELOG-Abschnitt "## ${current}"${said} — kein Sprung ohne Inhalt.`,
        hint: 'Eintrag in CHANGELOG.md anlegen, dann committen.',
      }
    }
    return {
      ok: true,
      code: 'release_bump',
      message: `version: ${base} -> ${current} (Release${said}) — Bump und CHANGELOG belegt.`,
    }
  }

  if (mode === 'main') {
    const cmp = compareVersions(current, base)
    if (cmp < 0) {
      return {
        ok: false,
        code: 'lower',
        message: `version: ${current} ist kleiner als ${base}${said} — die Version darf auf main nicht fallen.`,
        hint: 'Den Bump zuruecknehmen; Releases heben die Version, Merges nicht.',
      }
    }
    return {
      ok: true,
      code: cmp === 0 ? 'main_equal' : 'main_raised',
      message: cmp === 0
        ? `version: ${current} bleibt (Basis ${base})${said} — main verlangt nur "nicht kleiner".`
        : `version: ${base} -> ${current}${said} — auf main gestiegen.`,
    }
  }

  return {
    ok: true,
    code: 'no_release',
    message: `version: ${current} unveraendert, Ref ${reason || 'ohne Release-Bezug'} — kein Bump verlangt.`,
  }
}
