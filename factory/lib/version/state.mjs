// Der Release-Zustand als reine Lese-/Schreibhilfe: `factory/release.json`.
//
// Zwei Zustaende, eine Bedeutung:
//   thawed: false — die Version ist eingefroren. Der Stand ist der letzte
//                   Release (`released`), jeder Merge laesst ihn stehen.
//   thawed: true  — "wir pushen den release" hat den Bump geoeffnet. Der
//                   interne Stand laeuft ab dem naechsten Patch (`internal`)
//                   bis zum naechsten Release hoch.
// Zwischen Releases identifiziert sich ein Commit ueber seinen Hash, nicht
// ueber eine Version.
import fs from 'node:fs'
import path from 'node:path'
import { compareVersions, parseVersion } from './rule.mjs'

export const STATE_FILE = path.join('factory', 'release.json')

export function readReleaseState(root = '.') {
  const file = path.join(root, STATE_FILE)
  if (!fs.existsSync(file)) return null
  const data = JSON.parse(fs.readFileSync(file, 'utf8'))
  const released = parseVersion(data.released)
  return {
    released,
    thawed: data.thawed === true,
    internal: data.internal ? parseVersion(data.internal) : null,
  }
}

export function writeReleaseState(root, state) {
  const file = path.join(root, STATE_FILE)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const data = {
    released: state.released,
    thawed: state.thawed === true,
    internal: state.internal || null,
  }
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`)
  return data
}

// Naechster interner Stand nach einem Release: Patch +1, Pre-Release-Suffix
// `-alpha`, weil dieses Projekt den Alpha-Zweig fuehrt. `0.0.1-alpha` wird zu
// `0.0.2-alpha`.
export function nextInternal(released) {
  const version = parseVersion(released)
  const [major, minor, patch] = version.split('-')[0].split('.').map(Number)
  return `${major}.${minor}.${patch + 1}-alpha`
}

// Liegt der interne Stand ueber dem Release? Rein, ohne Datei.
export function internalAhead(current, released) {
  return compareVersions(current, released) > 0
}
