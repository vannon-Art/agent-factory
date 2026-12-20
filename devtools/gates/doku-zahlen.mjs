#!/usr/bin/env node
// Doku-Zahlen-Gate: Bestandszahlen leben ausschliesslich im erzeugten Marker
// (docs:write); aktive Doku darf weder handgepflegte Bestandszahlen noch
// ueberholte Testregeln (gate:full, gate:local) enthalten. Geprueft wird jede
// aktive Markdown-Datei im Baum; generierte Kataloge und datierte Auswertungen
// unter docs/auswertungen/JJJJ-MM-TT-*.md sind ausgenommen.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { formatFailure, sourceFailure } from './failure-format.mjs'
import { MARKER_START, MARKER_END } from '../catalog/render.mjs'

export { MARKER_START, MARKER_END }
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const SELF = 'devtools/gates/doku-zahlen.mjs'
const GENERATED = new Set(['docs/TESTKATALOG.md', 'docs/FEHLERINDEX.md'])
const DATED_EVALUATION = /^docs\/auswertungen\/\d{4}-\d{2}-\d{2}-.+\.md$/
const SKIP_DIRS = new Set(['node_modules', '.git', '.freebuff', '.factory', '.github', '.githooks', 'artifacts', 'tests', 'ui-dist', 'ui', 'data', 'state', 'secrets', 'workspaces', 'targets'])

const NUMBER = String.raw`\d{1,3}(?:[.\u00a0 ]\d{3})+(?:,\d+)?|\d+(?:,\d+)?`
const NOUNS = [
  'Testdateien', 'Testf(?:ä|ae)lle', 'F(?:ä|ae)lle', 'Pflichtf(?:ä|ae)lle',
  'Mutationsmanifeste', 'Manifeste', 'Mutanten', 'Mutations-Scopes', 'Scopes',
  'Produktdateien', 'Werkzeugdateien', 'Werkzeug-/Testdateien', 'Zeilen',
  'Event-Typen', 'Typen', 'Leitstand-Tabs', 'Tabs', 'Rollen', 'Rollen-Prompts',
  'Skill-Dateien', 'Skills', 'Anbieter', 'Missionsstufen', 'Stufen',
  'Fehlercodes', 'Codes', 'Migrationspfade', 'Originalpfade', 'Pfade',
  'CI-Shards', 'CI-Mutationsshards', 'Shards', 'Knoten', 'Kanten',
  'Routenpaare', 'Routen', 'Dateien', 'Module', 'Bl(?:ö|oe)cke', 'Figuren',
  'Auftritte', 'Regeln', 'S(?:ä|ae)tze', 'Nachrichten', 'Jobs', 'Missionen',
  'Threads', 'Events', 'Deliverables', 'Tests', 'Kennzahlen', 'Assets',
]
const EXTRA_NOUNS = ['Eintr(?:ä|ae)ge', 'Bausteine', 'Schriften', 'Overlays', 'Zustandsbilder', 'Rollenportr(?:ä|ae)ts', 'Raumfassungen', 'Requisiten', 'FX-Dateien', 'Klangbausteine', 'St(?:ü|ue)ck', 'Tage', 'Generationen']
const NOUN = `(?:${[...NOUNS, ...EXTRA_NOUNS].join('|')})`
const COMPOUND = String.raw`(?:[A-Za-zÄÖÜäöüß0-9]+-)*`
const WORD_NUMBERS = '(?:zwei|drei|vier|f(?:ü|ue)nf|sechs|sieben|acht|neun|zehn|elf|zw(?:ö|oe)lf)'
const tableRe = () => new RegExp(`\\|\\s*${NOUN}\\s*\\|\\s*(?:${NUMBER})\\b`, 'gu')
const RULES = [
  { code: 'E_DOKU_ZAHL', re: new RegExp(`\\b(?:${NUMBER})\\s+${COMPOUND}${NOUN}\\b`, 'giu'), text: 'handgepflegte Bestandszahl' },
  { code: 'E_DOKU_ZAHL', re: new RegExp(`\\b${NOUN}\\s*:\\s*(?:${NUMBER})\\b`, 'giu'), text: 'handgepflegte Bestandszahl' },
  { code: 'E_DOKU_ZAHL', re: new RegExp(`\\b${WORD_NUMBERS}\\s+${COMPOUND}${NOUN}\\b`, 'giu'), text: 'handgepflegte Bestandszahl (Wortzahl)' },
  { code: 'E_DOKU_ZAHL', re: tableRe(), text: 'handgepflegte Bestandszahl (Tabelle)' },
  { code: 'E_DOKU_ZAHL', re: /\b(?:quick|balanced|thorough)\s+\d+(?:\s*,\s*(?:quick|balanced|thorough)\s+\d+)+/g, text: 'handgepflegte Grenzwertliste' },
  { code: 'E_DOKU_ZAHL', re: new RegExp(`\\b(?:${NUMBER})\\s*(?:PNG|WOFF2|WAV)\\b`, 'giu'), text: 'handgepflegte Asset-Zahl' },
  { code: 'E_DOKU_REGEL', re: /\bgate:(?:full|local)\b/g, text: 'ueberholter Befehl der Testlinie' },
]

export function stripMarkers(text) {
  return String(text).replace(new RegExp(`${MARKER_START}[\\s\\S]*?${MARKER_END}`, 'g'), (match) => match.replace(/[^\n]/g, ' '))
}

export function isDatedEvaluation(rel) {
  return DATED_EVALUATION.test(rel)
}

export function findViolations(rel, text) {
  const violations = []
  if (GENERATED.has(rel)) return violations
  const lines = stripMarkers(text).split('\n')
  lines.forEach((line, index) => {
    const seen = new Set()
    for (const rule of RULES) {
      for (const match of line.matchAll(rule.re)) {
        const key = `${rule.code}:${match.index}`
        if (seen.has(key)) continue
        seen.add(key)
        violations.push({
          file: rel, line: index + 1, code: rule.code,
          message: `${rule.text}: "${match[0].trim()}"`,
        })
      }
    }
  })
  return violations
}

function walkMarkdown(dir, base, out = []) {
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) walkMarkdown(full, base, out)
    } else if (entry.name.endsWith('.md')) out.push(path.relative(base, full).split(path.sep).join('/'))
  }
  return out
}

export function activeDocs(root) {
  const files = []
  for (const rel of walkMarkdown(root, root)) {
    if (GENERATED.has(rel)) continue
    if (isDatedEvaluation(rel)) continue
    files.push(rel)
  }
  if (fs.existsSync(path.join(root, 'factory', 'keys.example'))) files.push('factory/keys.example')
  return [...new Set(files)].sort()
}

export function checkDocs(root = ROOT) {
  const files = activeDocs(root)
  const violations = []
  for (const rel of files) {
    const text = fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n')
    violations.push(...findViolations(rel, text))
  }
  return { ok: violations.length === 0, files, violations }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  const args = process.argv.slice(2)
  if (args.length > 0 && !(args.length === 1 && args[0] === '--check')) {
    console.error(`FAIL  ${formatFailure(sourceFailure('E_DOKU_USAGE', SELF, 'function findViolations', 'Aufruf: doku-zahlen.mjs [--check]'))}`)
    console.error('DOKU-ZAHLEN GATE fail — ungueltiger Aufruf.')
    process.exit(2)
  }
  const result = checkDocs(ROOT)
  if (!result.ok) {
    for (const violation of result.violations) console.error(`FAIL  ${formatFailure(violation)}`)
    console.error(`DOKU-ZAHLEN GATE fail — ${result.violations.length} Verstoss/Verstoesse in ${result.files.length} Datei(en).`)
    process.exit(1)
  }
  console.log(`DOKU-ZAHLEN GATE gruen — ${result.files.length} Datei(en) geprueft, 0 handgepflegte Zahlen.`)
}
