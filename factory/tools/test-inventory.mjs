#!/usr/bin/env node
// Inventar der Testlinie. Misst, was ein Lauf wirklich gefahren hat, und
// ordnet jede Pruefdatei einem Einstieg zu. Keine Schaetzung: Pruefungen und
// Dauer kommen aus dem Log, die Zuordnung aus `suites.mjs` und `package.json`.
//
// Aufruf:
//   node factory/tools/test-inventory.mjs --log <datei> [--out <datei>]
//
// Das Log ist die Ausgabe von `verify.mjs` (`### <label> <ms>ms` je Teil).
// Ohne Log steht `—` in den Messspalten; die Zuordnung bleibt.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..', '..')
const abs = (rel) => path.join(ROOT, rel)

const argv = process.argv.slice(2)
const arg = (name) => {
  const at = argv.indexOf(name)
  return at !== -1 && argv[at + 1] ? argv[at + 1] : null
}
const LOG = arg('--log')
const OUT = arg('--out')

const pkg = JSON.parse(fs.readFileSync(abs('package.json'), 'utf8'))
const suites = await import(new URL('../test/suites.mjs', import.meta.url).href)
const { REQUIRED } = await import(new URL('../test/checks.mjs', import.meta.url).href)

// --- 1. Einstiege je Datei -------------------------------------------------
// Eine Datei kann von mehreren Stellen gestartet werden (Suite + npm-Skript).
const entries = new Map()
const add = (file, entry) => {
  const key = file.replace(/^.*\//, '')
  if (!entries.has(key)) entries.set(key, new Set())
  entries.get(key).add(entry)
}
for (const suite of suites.NATIVE_SUITES) add(suite.script, `suite:${suite.key}`)
for (const suite of suites.SELF_SUITES) add(suite.script, `suite:${suite.key}`)
add(suites.ROTATION_SUITE.script, 'rotation')
for (const [name, command] of Object.entries(pkg.scripts || {})) {
  for (const match of String(command).matchAll(/factory\/test\/([\w.-]+\.mjs)/g)) add(match[1], `script:${name}`)
  for (const match of String(command).matchAll(/docs\/audits\/[\w/.-]+\.mjs/g)) add(match[0], `script:${name}`)
}

// --- 2. Messung aus dem Log ------------------------------------------------
// Je Teil ein Block: `### <label> <ms>ms exit=<code>`, dann PASS-Zeilen.
// Rotation schreibt keinen eigenen Block je Fall im Gate; sie
// fehlen dann mit `—` und sind als nicht gefahren markiert.
const measured = new Map()
if (LOG && fs.existsSync(LOG)) {
  const text = fs.readFileSync(LOG, 'utf8')
  const blocks = text.split(/^### /m).slice(1)
  for (const block of blocks) {
    const head = block.split('\n', 1)[0].trim()
    const match = /^(\S+(?: .*?)?) (\d+)ms (?:exit=(\S+)|tool_fault|skip)/.exec(head)
    if (!match) continue
    const label = match[1].trim()
    const ms = Number(match[2])
    const exit = match[3] ?? 'skip'
    // Im Gate-Log steht je Teil nur der Blockkopf (die Kindausgabe bleibt im
    // Puffer). Dann ist die Zahl der PASS-Zeilen 0 und nicht null Pruefungen:
    // der Stand kommt aus dem Manifest, das aus einem echten Lauf entstand.
    const passLines = (block.match(/^PASS  /gm) || []).length
    const fail = (block.match(/^FAIL  /gm) || []).length
    const key = suites.NATIVE_SUITES.find((suite) => suite.key === label)
      || suites.SELF_SUITES.find((suite) => suite.key === label)
    const manifest = key ? (REQUIRED[key.key] || []).length : 0
    const pass = passLines || manifest || 0
    measured.set(key ? key.script : label, { label, ms, exit, pass, fail, fromManifest: !passLines })
  }
}

// --- 3. Zahlvergleiche im Quelltext ---------------------------------------
// Nicht "diese Suite zaehlt nur": gezaehlt wird, wie oft eine Pruefung eine
// Anzahl im Baum gegen eine Zahl haelt. Die Zahl der Fundstellen ist der
// Hinweis, den ein Reviewer braucht; die Bewertung steht im Bericht.
const COUNT_PATTERNS = [
  /\.length\s*(?:===|!==|>=|<=|>|<)\s*\d+/g,
  /\b\d+\s*(?:===|!==|>=|<=|>|<)\s*[\w.]*\.length\b/g,
  /lineCount\([^)]*\)\s*(?:===|!==)/g,
]

const files = []
const walk = (relDir) => {
  const dir = abs(relDir)
  if (!fs.existsSync(dir)) return
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const next = `${relDir}/${entry.name}`
    if (entry.isDirectory()) {
      if (!['lib', 'fixtures', 'node_modules'].includes(entry.name)) walk(next)
      continue
    }
    if (/\.(mjs|js|jsx)$/.test(entry.name)) files.push(next)
  }
}
walk('factory/test')

const subject = (rel) => {
  const text = fs.readFileSync(abs(rel), 'utf8')
  // Der fachliche Gegenstand steht im Kopfkommentar. Die erste Zeile, die
  // nicht nur ein Dateiname oder "Testaufbau" ist, ist die Aussage.
  for (const raw of text.split('\n').slice(0, 14)) {
    const line = raw.replace(/^\s*\/\/\s?/, '').trim()
    if (!line || /^(Testaufbau|Aufruf|Eigenstaendig|Laeuft|Im Gate)/i.test(line)) continue
    if (/^[A-Za-z0-9_./-]+\.mjs$/.test(line)) continue
    return line.length > 110 ? `${line.slice(0, 107)}…` : line
  }
  return '—'
}

const rows = []
for (const rel of files.sort()) {
  const base = rel.replace(/^.*\//, '')
  const refs = [...(entries.get(base) || [])]
  const text = fs.readFileSync(abs(rel), 'utf8')
  let counts = 0
  for (const pattern of COUNT_PATTERNS) counts += (text.match(pattern) || []).length
  const result = measured.get(base) || null
  // Pflichtfaelle aus dem Manifest (Namen, kein Sollwert): auch fuer Teile,
  // die dieser Lauf nicht gefahren hat.
  let manifest = 0
  for (const suite of [...suites.NATIVE_SUITES, ...suites.SELF_SUITES]) {
    if (suite.script === base) manifest = (REQUIRED[suite.key] || []).length
  }
  if (!manifest && base === 'run-all-self.mjs') manifest = (REQUIRED['run-all-self'] || []).length
  const fast = suites.NATIVE_SUITES.some((suite) => suite.script === base && suite.fast)
  // Ein Hilfsmodul ist keine Suite: es schreibt keine PASS-Zeile. Ohne diese
  // Unterscheidung sieht jeder Helfer wie eine Suite aus, die niemand startet.
  const looksLikeSuite = /console\.(?:log|error)\(\s*`?PASS {2}/.test(text) || /^\.ok\(|\bok\('/m.test(text)
  rows.push({
    rel,
    refs,
    looksLikeSuite,
    fast,
    manifest,
    checks: result ? result.pass : null,
    measured: result ? !result.fromManifest : false,
    fail: result ? result.fail : null,
    ms: result ? result.ms : null,
    exit: result ? result.exit : null,
    subject: subject(rel),
    counts,
  })
}

// --- 4. Ausgabe ------------------------------------------------------------
const fmt = (value) => (value === null || value === undefined ? '—' : String(value))
const table = [
  '| Datei | Einstieg | Linie | Pflichtfälle | Prüfungen im Lauf | Dauer | Zahlvergleiche | Gegenstand |',
  '|---|---|---|---:|---:|---:|---:|---|',
  ...rows.map((row) => `| \`${row.rel.replace('factory/test/', '')}\` | ${row.refs.length ? row.refs.join(', ') : row.looksLikeSuite ? '**keine Suite**' : 'Hilfsmodul'} | ${row.refs.length && row.fast ? 'Standard' : row.refs.length ? 'Tiefe' : '—'} | ${fmt(row.manifest || null)} | ${row.checks === null ? '—' : `${row.checks}${row.measured ? '' : ' (Manifest)'}`} | ${row.ms === null ? '—' : `${row.ms} ms${row.exit === 'timeout' ? ' (Timeout)' : ''}`} | ${row.counts} | ${row.subject.replace(/\|/g, '\\|')} |`),
]

const orphanSuites = rows.filter((row) => row.refs.length === 0 && row.looksLikeSuite)
const helpers = rows.filter((row) => row.refs.length === 0 && !row.looksLikeSuite)
const failed = rows.filter((row) => row.fail > 0)
const lines = [
  `Dateien: ${rows.length} · gefahren: ${rows.filter((row) => row.ms !== null).length} · Suiten ohne Einstieg: ${orphanSuites.length} · Hilfsmodule: ${helpers.length} · mit FAIL: ${failed.length}`,
  '',
  ...table,
]
const text = `${lines.join('\n')}\n`
if (OUT) fs.writeFileSync(path.isAbsolute(OUT) ? OUT : abs(OUT), text)
else process.stdout.write(text)
