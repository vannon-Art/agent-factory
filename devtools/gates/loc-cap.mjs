#!/usr/bin/env node
// LOC-Cap als Gate: neue Produktdateien bleiben klein, Altlast darf nur
// schrumpfen. Der Ratchet ist die eingefrorene Liste devtools/legacy-loc.json:
// eine gelistete Datei darf ihre Zeilenzahl nicht ueberschreiten; jede andere
// Datei unter factory/ muss unter der Produktgrenze bleiben. devtools/ und
// tests/ haben eine eigene, feste Grenze. Kein stiller Ausweg: --write nimmt
// nur Schrumpfungen an und verweigert jeden Zuwachs.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { formatFailure, sourceFailure } from './failure-format.mjs'

export const PRODUCT_MAX = 300
export const TOOLING_MAX = 400
export const LEGACY_FILE = 'devtools/legacy-loc.json'
export const NEW_PRODUCT_DIRS = ['factory/core', 'factory/skills', 'factory/delivery']
const EXT = new Set(['.mjs', '.js', '.jsx', '.css'])
const SKIP_DIRS = new Set(['node_modules', '.git', 'ui-dist', 'data', 'state', 'secrets', 'workspaces', 'targets', '.freebuff'])

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const SELF = 'devtools/gates/loc-cap.mjs'
const fail = (code, anchor, message) => `FAIL  ${formatFailure(sourceFailure(code, SELF, anchor, message))}`

export function countLines(text) {
  if (!text) return 0
  const parts = String(text).split('\n')
  return text.endsWith('\n') ? parts.length - 1 : parts.length
}

function walk(dir, base = dir, out = []) {
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isSymbolicLink()) continue
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue
      walk(full, base, out)
    } else if (EXT.has(path.extname(entry.name))) {
      out.push(path.relative(base, full).split(path.sep).join('/'))
    }
  }
  return out
}

const isNewProduct = (rel) => NEW_PRODUCT_DIRS.some((dir) => rel === dir || rel.startsWith(`${dir}/`))

// Reine Urteilsfunktion: Dateiliste {pfad -> zeilen}, Legacy-Karte {pfad -> zeilen}.
export function judgeFiles(files, legacy) {
  const violations = []
  for (const [rel, lines] of Object.entries(files)) {
    if (rel.startsWith('factory/')) {
      if (Object.hasOwn(legacy, rel)) {
        if (lines > legacy[rel]) {
          violations.push(`${rel}: ${lines} > ${legacy[rel]} (Legacy gewachsen)`)
        }
        continue
      }
      if (isNewProduct(rel)) {
        if (lines > PRODUCT_MAX) violations.push(`${rel}: ${lines} > ${PRODUCT_MAX} (neues Produkt)`)
      } else if (lines > PRODUCT_MAX) {
        violations.push(`${rel}: ${lines} > ${PRODUCT_MAX} (nicht in der Legacy-Liste)`)
      }
    } else if (rel.startsWith('devtools/') || rel.startsWith('tests/')) {
      if (lines > TOOLING_MAX) violations.push(`${rel}: ${lines} > ${TOOLING_MAX} (Werkzeug/Test)`)
    }
  }
  return violations
}

export function collect(root) {
  const files = {}
  for (const dir of ['factory', 'devtools', 'tests']) {
    for (const rel of walk(path.join(root, dir), root)) {
      files[rel] = countLines(fs.readFileSync(path.join(root, rel), 'utf8'))
    }
  }
  return files
}

function legacyCandidates(files) {
  const out = {}
  for (const [rel, lines] of Object.entries(files)) {
    if (!rel.startsWith('factory/') || isNewProduct(rel) || rel.startsWith('factory/ui-dist/')) continue
    if (lines > PRODUCT_MAX) out[rel] = lines
  }
  return out
}

function readLegacy(root) {
  const file = path.join(root, LEGACY_FILE)
  if (!fs.existsSync(file)) return null
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('kein Objekt')
    return data
  } catch (error) {
    console.error(fail('E_LOC_LEGACY', 'function readLegacy', `${LEGACY_FILE} nicht lesbar: ${error.message}`))
    console.error('LOC GATE fail — Legacy-Liste unlesbar.')
    process.exit(2)
  }
}

function writeLegacy(root, data) {
  const sorted = Object.fromEntries(Object.entries(data).sort(([a], [b]) => a.localeCompare(b)))
  fs.writeFileSync(path.join(root, LEGACY_FILE), `${JSON.stringify(sorted, null, 2)}\n`)
}

function cmdWrite(root, files, legacy) {
  const candidates = legacyCandidates(files)
  if (legacy === null) {
    writeLegacy(root, candidates)
    console.log(`LOC GATE write — ${Object.keys(candidates).length} Legacy-Datei(en) erstmals eingefroren.`)
    return
  }
  const previous = legacy
  const growth = []
  for (const [rel, lines] of Object.entries(candidates)) {
    if (!Object.hasOwn(previous, rel)) growth.push(`${rel}: neu mit ${lines} Zeilen (> ${PRODUCT_MAX})`)
    else if (lines > previous[rel]) growth.push(`${rel}: ${lines} > ${previous[rel]}`)
  }
  if (growth.length) {
    console.error('LOC GATE fail — --write verweigert Zuwachs:')
    for (const line of growth) console.error(fail('E_LOC_CAP', 'function cmdWrite', line))
    process.exit(1)
  }
  writeLegacy(root, candidates)
  console.log(`LOC GATE write — ${Object.keys(candidates).length} Legacy-Datei(en) eingefroren.`)
}

export function selfTest() {
  const cases = []
  const check = (name, files, legacy, expectViolation) => {
    const violations = judgeFiles(files, legacy)
    const ok = expectViolation ? violations.length > 0 : violations.length === 0
    cases.push({ name, ok, violations })
  }
  check('legacy_growth_red', { 'factory/lib/a.mjs': 401 }, { 'factory/lib/a.mjs': 400 }, true)
  check('new_monster_red', { 'factory/core/big.mjs': 301 }, {}, true)
  check('at_limit_green', { 'factory/core/ok.mjs': 300 }, {}, false)
  check('legacy_shrink_green', { 'factory/lib/a.mjs': 350 }, { 'factory/lib/a.mjs': 400 }, false)
  check('legacy_deleted_green', {}, { 'factory/lib/gone.mjs': 400 }, false)
  check('unlisted_legacy_red', { 'factory/lib/new.mjs': 301 }, {}, true)
  check('tooling_400_green', { 'devtools/x.mjs': 400, 'tests/y.mjs': 400 }, {}, false)
  check('tooling_401_red', { 'devtools/x.mjs': 401 }, {}, true)
  return cases
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href
if (isMain) {
  const root = ROOT
  if (process.argv.includes('--self-test')) {
    const cases = selfTest()
    for (const c of cases) console.log(`${c.ok ? 'PASS' : 'FAIL'}  loc.selftest.${c.name}${c.violations.length ? ` — ${c.violations.join('; ')}` : ''}`)
    const failed = cases.filter((c) => !c.ok)
    if (failed.length) { console.error(`LOC GATE fail — Selbsttest ${failed.length} rot.`); process.exit(1) }
    console.log(`LOC GATE pass — Selbsttest ${cases.length} Faelle.`)
    process.exit(0)
  }
  const files = collect(root)
  const legacy = readLegacy(root)
  if (process.argv.includes('--write')) {
    cmdWrite(root, files, legacy)
    process.exit(0)
  }
  const violations = judgeFiles(files, legacy || {})
  const productFiles = Object.keys(files).filter((rel) => rel.startsWith('factory/')).length
  const toolFiles = Object.keys(files).filter((rel) => rel.startsWith('devtools/') || rel.startsWith('tests/')).length
  console.log(`INFO  loc.scope — ${productFiles} Produktdatei(en), ${toolFiles} Werkzeug-/Testdatei(en), ${Object.keys(legacy || {}).length} Legacy-Eintrag/Eintraege.`)
  if (!legacy) console.error(fail('E_LOC_LEGACY', 'function readLegacy', `${LEGACY_FILE} fehlt — Legacy-Liste mit --write einfrieren.`))
  for (const v of violations) {
    const rel = v.split(':')[0]
    const line = Number((v.slice(rel.length + 1).match(/^\s*(\d+)/) || [])[1] || 1)
    console.error(`FAIL  ${formatFailure({ code: 'E_LOC_CAP', file: rel, line, message: v })}`)
  }
  if (violations.length || !legacy) {
    console.error(`LOC GATE fail — ${violations.length} Verletzung(en).`)
    process.exit(1)
  }
  console.log('PASS  loc.product — neue Produktdateien <= 300, Legacy nicht gewachsen')
  console.log('PASS  loc.tooling — devtools/ und tests/ <= 400')
  console.log(`LOC GATE pass — Grenze ${PRODUCT_MAX}/${TOOLING_MAX}, ${Object.keys(legacy).length} Legacy-Datei(en).`)
}
