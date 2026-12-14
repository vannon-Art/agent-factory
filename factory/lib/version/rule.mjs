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

// Pre-Release-Stand: `0.0.1-alpha` ist ein gueltiger Stand, aber kleiner als
// `0.0.1`. Ohne Suffix bleibt das alte Verhalten (x.y.z) unveraendert.
export const SEMVER = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/

export function parseVersion(text) {
  const version = String(text || '').trim()
  if (!SEMVER.test(version)) throw new Error(`"${version}" ist kein x.y.z (Pre-Release erlaubt)`)
  return version
}

// Zerlegt in Kern und Pre-Release-Kennungen. `parseVersion` wirft davor.
function versionParts(text) {
  const match = parseVersion(text).match(SEMVER)
  return {
    core: [Number(match[1]), Number(match[2]), Number(match[3])],
    pre: match[4] ? match[4].split('.') : [],
  }
}

// -1, 0 oder 1 nach Semver-Vorrang. Ungueltige Eingaben werfen, statt still 0
// zu liefern. Ein Stand ohne Suffix ist groesser als derselbe mit Suffix.
export function compareVersions(a, b) {
  const left = versionParts(a)
  const right = versionParts(b)
  for (let i = 0; i < 3; i += 1) {
    if (left.core[i] !== right.core[i]) return left.core[i] > right.core[i] ? 1 : -1
  }
  if (!left.pre.length && !right.pre.length) return 0
  if (!left.pre.length) return 1
  if (!right.pre.length) return -1
  const length = Math.max(left.pre.length, right.pre.length)
  for (let i = 0; i < length; i += 1) {
    if (left.pre[i] === undefined) return -1
    if (right.pre[i] === undefined) return 1
    const leftNumber = /^\d+$/.test(left.pre[i])
    const rightNumber = /^\d+$/.test(right.pre[i])
    if (leftNumber && rightNumber) {
      if (Number(left.pre[i]) !== Number(right.pre[i])) return Number(left.pre[i]) > Number(right.pre[i]) ? 1 : -1
    } else if (leftNumber !== rightNumber) {
      return leftNumber ? -1 : 1
    } else if (left.pre[i] !== right.pre[i]) {
      return left.pre[i] > right.pre[i] ? 1 : -1
    }
  }
  return 0
}

// Release-Zustand: eingefroren oder aufgetaut.
//
// `state` kommt aus `factory/release.json`. Fehlt die Datei, ist kein
// Einfrieren aktiv — Altbestand und Test-Repos bleiben damit gruen, ohne dass
// jemand eine Ausnahme eintragen muss. Im Release-Kontext gilt die Sperre
// nicht: dort steigt die Version absichtlich.
export function evaluateFreeze({ state, current, mode = '' }) {
  if (!state || mode === 'release') return { ok: true, code: 'freeze_off', message: '' }
  if (state.thawed) {
    if (compareVersions(current, state.released) <= 0) {
      return {
        ok: false,
        code: 'thawed_behind',
        message: `version: Release ${state.released} ist aufgetaut, aber die Version steht auf ${current} — der interne Bump muss ueber dem Release liegen.`,
        hint: `node factory/tools/release-state.mjs --thaw setzt den internen Stand (${state.internal || 'naechster Patch'}).`,
      }
    }
    return {
      ok: true,
      code: 'thawed',
      message: `Release ${state.released} ist aufgetaut; Version ${current} laeuft darueber (interner Bump bis zum naechsten Release).`,
    }
  }
  if (current !== state.released) {
    return {
      ok: false,
      code: 'frozen',
      message: `version: Die Version ist auf ${state.released} eingefroren, steht aber auf ${current}.`,
      hint: 'Erst "wir pushen den release" oeffnet den Bump: node factory/tools/release-state.mjs --thaw',
    }
  }
  return {
    ok: true,
    code: 'frozen_ok',
    message: `Version ${current} ist eingefroren (Release ${state.released}).`,
  }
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
