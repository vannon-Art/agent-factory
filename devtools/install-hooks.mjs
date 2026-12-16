// Setzt `core.hooksPath` auf `.githooks`, damit die Gates im Klon aktiv sind.
// Aktivierung erfolgt manuell ueber `npm run hooks:install`; `package.json`
// hat derzeit kein `prepare`-Skript, das dies automatisch bei `npm ci` oder
// `npm install` einschaltet. Ein Gate, das niemand einschaltet, ist keins.
//
// Robust heisst: dieser Schritt bricht nie ab. Vier Faelle enden mit Exit 0
// und einer Zeile Grund — kein Git-Binary, kein Arbeitsbaum (Tarball ohne
// `.git`), ein fremder Wert in `core.hooksPath` (wird benannt, nicht
// ueberschrieben) und ein Schreibfehler. Angefasst wird nur die lokale Config
// des Klons, nie `--global`.
import { spawnSync } from 'node:child_process'

const say = (line) => console.log(`[install-hooks] ${line}`)
const git = (args) => spawnSync('git', args, { encoding: 'utf8' })

const inside = git(['rev-parse', '--is-inside-work-tree'])
if (inside.error) {
  say(`kein Git-Binary (${inside.error.code || inside.error.message}) — Hook nicht gesetzt, npm laeuft weiter.`)
  process.exit(0)
}
if (inside.status !== 0 || inside.stdout.trim() !== 'true') {
  say('kein Arbeitsbaum (.git fehlt) — Hook nicht gesetzt, npm laeuft weiter.')
  process.exit(0)
}

const current = git(['config', '--get', 'core.hooksPath'])
const value = current.status === 0 ? current.stdout.trim() : ''
if (value === '.githooks') {
  say('aktiv: core.hooksPath = .githooks')
  process.exit(0)
}
// Eine fremde Wahl ist eine Entscheidung des Klons, nicht ein Fehler hier.
// Ueberschreiben waere still, benennen ist ehrlich.
if (value) {
  say(`core.hooksPath zeigt auf ${value} — nicht ueberschrieben. Fuer das Gate \`npm run hooks:install\` ausfuehren.`)
  process.exit(0)
}

const set = git(['config', 'core.hooksPath', '.githooks'])
if (set.status === 0) say('gesetzt: core.hooksPath = .githooks')
else say(`nicht gesetzt: ${String(set.stderr || '').trim()} — \`npm run hooks:install\` manuell ausfuehren.`)
// Ein Installationsfehler darf `npm ci` nicht abbrechen; verify meldet ihn.
process.exit(0)
