#!/usr/bin/env node
// Automatisch gefuehrter Fehlerindex: scannt die Testlinien-Werkzeuge nach
// E_*-Codes, prueft sie gegen das Register und schreibt docs/FEHLERINDEX.md.
// Kein Handpflege-Index; --check ist bytegleich und rot bei Drift.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { FAILURE_CODES, formatFailure, sourceFailure, lineOfAnchor } from './failure-format.mjs'

export const INDEX_FILE = 'docs/FEHLERINDEX.md'
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const SCAN_DIRS = ['devtools/gates', 'devtools/catalog', 'devtools/tools']
const SCAN_FILES = ['tests/run.mjs', 'tests/helpers/run-file.mjs']
const EXCLUDE = new Set(['commit-gate.mjs', 'message-gate.mjs', 'failure-format.mjs'])
const CODE_RE = /\bE_[A-Z][A-Z0-9_]*\b/g
const SELF = 'devtools/gates/error-index.mjs'

function listSources(root) {
  const out = []
  for (const rel of SCAN_FILES) if (fs.existsSync(path.join(root, rel))) out.push(rel)
  for (const dir of SCAN_DIRS) {
    const abs = path.join(root, dir)
    if (!fs.existsSync(abs)) continue
    for (const name of fs.readdirSync(abs).sort()) {
      if (!name.endsWith('.mjs') || EXCLUDE.has(name)) continue
      out.push(`${dir}/${name}`)
    }
  }
  return out
}

export function scanFailureCodes(root, { codes = FAILURE_CODES } = {}) {
  const registered = new Set(Object.keys(codes))
  const found = new Map()
  const errors = []
  for (const rel of listSources(root)) {
    const lines = fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n').split('\n')
    lines.forEach((text, index) => {
      for (const match of text.matchAll(CODE_RE)) {
        const code = match[0]
        if (!found.has(code)) found.set(code, [])
        const location = `${rel}:${index + 1}`
        if (!found.get(code).includes(location)) found.get(code).push(location)
        if (!registered.has(code)) errors.push(`${location} E_INDEX_UNKNOWN unbekannter Fehlercode ${code}`)
      }
    })
  }
  for (const code of registered) {
    if (!found.has(code)) errors.push(`devtools/gates/failure-format.mjs:1 E_INDEX_UNUSED Fehlercode ${code} wird nirgends benutzt`)
  }
  const used = [...found.keys()].filter((code) => registered.has(code)).sort()
  return { codes, used, locations: found, errors }
}

export function renderErrorIndex(codes, locations) {
  const lines = [
    '# Fehlerindex',
    '',
    'Automatisch erzeugt durch `node devtools/gates/error-index.mjs --write` (Teil von `npm run docs:write`).',
    'Nicht von Hand bearbeiten; das Gate prueft Bytegleichheit und Registertreue.',
    '',
    'Jede Fehlerzeile der Testlinie hat das Format `datei:zeile CODE meldung`.',
    'Codes ausserhalb des Commit-/Nachrichten-Gates stehen hier mit ihren Fundstellen.',
    '',
    '| Code | Bedeutung | Fundstellen |',
    '|---|---|---|',
  ]
  for (const code of Object.keys(codes).sort()) {
    const where = (locations.get(code) || []).map((entry) => `\`${entry}\``).join(', ')
    lines.push(`| \`${code}\` | ${codes[code]} | ${where || '—'} |`)
  }
  lines.push('')
  return lines.join('\n')
}

export function generateErrorIndex(root, { codes = FAILURE_CODES } = {}) {
  const scan = scanFailureCodes(root, { codes })
  return {
    errors: scan.errors,
    text: renderErrorIndex(codes, scan.locations),
    used: scan.used,
  }
}

function parseArgs(argv) {
  const args = argv.slice(2)
  if (args.length !== 1 || !['--check', '--write'].includes(args[0])) {
    return { error: 'Aufruf: error-index.mjs --check | --write' }
  }
  return { mode: args[0].slice(2) }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  const parsed = parseArgs(process.argv)
  if (parsed.error) {
    console.error(`FAIL  ${formatFailure({ ...sourceFailure('E_INDEX_USAGE', SELF, 'function parseArgs', parsed.error) })}`)
    process.exit(2)
  }
  const result = generateErrorIndex(ROOT)
  if (result.errors.length > 0) {
    for (const line of result.errors) console.error(`FAIL  ${line}`)
    console.error(`FEHLERINDEX GATE fail — ${result.errors.length} Problem(e).`)
    process.exit(1)
  }
  const target = path.join(ROOT, INDEX_FILE)
  if (parsed.mode === 'write') {
    const existing = fs.existsSync(target) ? fs.readFileSync(target, 'utf8').replace(/\r\n/g, '\n') : null
    if (existing === result.text) {
      console.log(`unveraendert: ${INDEX_FILE} (${result.used.length} Codes)`)
      process.exit(0)
    }
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, result.text, 'utf8')
    console.log(`geschrieben: ${INDEX_FILE} (${result.used.length} Codes)`)
    process.exit(0)
  }
  const current = fs.existsSync(target) ? fs.readFileSync(target, 'utf8').replace(/\r\n/g, '\n') : null
  if (current !== result.text) {
    const line = lineOfAnchor(SELF, 'INDEX_FILE')
    console.error(`FAIL  ${formatFailure({ code: 'E_INDEX_DRIFT', file: SELF, line, message: `veraltet: ${INDEX_FILE} — npm run docs:write laufen lassen` })}`)
    console.error('FEHLERINDEX GATE fail — 1 Problem(e).')
    process.exit(1)
  }
  console.log(`FEHLERINDEX GATE gruen — ${result.used.length} Codes, ${INDEX_FILE} aktuell.`)
}
