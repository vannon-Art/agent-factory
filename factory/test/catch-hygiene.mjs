// Testaufbau: Fehler absichtlich ignoriert
// Abnahme: kein stilles `catch {}` ohne Grund.
//
// Still ist erlaubt, unbegruendet nicht. Ein leerer Catch ist oft ein
// Aufraeumpfad (`try { db.exec('ROLLBACK') } catch {}`), aber genau deshalb
// muss der Grund dastehen: sonst sieht niemand, ob ein echter Fehler
// verschluckt wird. Regel: derselbe Zeile oder die Zeile darueber enthaelt
// einen Kommentar, der den Grund nennt (`//`, `// GEPRUEFT: ...`,
// `// Aufraeumen: ...`, `// Testaufbau: ...`).
//
// Nicht geprueft wird `factory/ui-dist/`: das ist Vite-Build-Ausgabe, ein
// Kommentar dort wuerde beim naechsten Build ueberschrieben. Die Quelle
// (`factory/ui/`) ist im Scan.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const SKIP_DIRS = new Set(['node_modules', '.git', 'ui-dist', '.cache', 'coverage'])
// Laufzeit: `factory/data/` haelt die geklonten Fremdrepos des Betriebs. Das ist
// kein Quellstand dieses Baums und hat unsere Catch-Regel nicht zu erfuellen;
// der Scan prueft, was hier geschrieben wird, nicht was ein Klon mitbringt.
const SKIP_SUBTREE = path.join(ROOT, 'factory', 'data')
const TARGET = /\.(mjs|js|jsx)$/
const CATCH = /catch\s*(?:\([A-Za-z_$][\w$]*\))?\s*\{\s*\}/g

let checks = 0
let failed = 0
const ok = (name, condition, detail = '') => {
  checks += 1
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

const files = []
function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') && entry.isDirectory()) continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue
      if (full === SKIP_SUBTREE || full.startsWith(SKIP_SUBTREE + path.sep)) continue
      walk(full)
      continue
    }
    if (TARGET.test(entry.name)) files.push(full)
  }
}
walk(ROOT)

// Der Grund steht im Kommentar, nicht in einem Pflichtwort: ein Kommentar mit
// Inhalt zaehlt, ein nacktes `//` nicht.
const explainedBy = (line) => {
  const text = String(line || '').trim()
  return text.startsWith('//') && text.replace(/^\/+/, '').trim().length >= 3
}
const found = []
const unexplained = []

for (const file of files) {
  let text
  try {
    text = readFileSync(file, 'utf8')
  } catch {
    continue
  }
  const lines = text.split('\n')
  for (const match of text.matchAll(CATCH)) {
    const line = text.slice(0, match.index).split('\n').length
    const rel = path.relative(ROOT, file).split(path.sep).join('/')
    found.push({ rel, line })
    const row = lines[line - 1] || ''
    const rest = row.slice(match.index - text.lastIndexOf('\n', match.index - 1) - 1)
    const sameLine = /\/\/\s*\S/.test(rest)
    if (!(sameLine || explainedBy(lines[line - 2]))) unexplained.push({ rel, line })
  }
}

ok('catch.scan', files.length > 100 && found.length > 100,
  `${files.length} Dateien, ${found.length} leere Catches`)

// Der Defekt, der den Scan still machte: ein kaputter Walk findet keine Datei,
// und "0 ohne Grund" ist dann gruen. Die vier Laufzeitordner muessen vertreten
// sein; fehlt einer, ist der Scan blind, nicht die Welt sauber.
const runtimeDirs = ['factory/lib/', 'factory/server/', 'factory/ui/', 'factory/web/']
const blind = runtimeDirs.filter((dir) => !files.some((file) => file.split(path.sep).join('/').includes(dir)))
ok('catch.coverage', blind.length === 0,
  blind.length ? `Scan blind fuer: ${blind.join(', ')}` : `Scan deckt ${runtimeDirs.length} Laufzeitordner` )
ok('catch.explained', unexplained.length === 0,
  unexplained.length
    ? `${unexplained.length} ohne Grund: ${unexplained.slice(0, 12).map((entry) => `${entry.rel}:${entry.line}`).join(', ')}${unexplained.length > 12 ? ` … +${unexplained.length - 12}` : ''}`
    : `alle ${found.length} Fundstellen begruendet`)

console.log(`catch-hygiene: ${checks} Pruefungen, ${failed} Fehler, ${found.length} Fundstellen`)
process.exitCode = failed ? 1 : 0
