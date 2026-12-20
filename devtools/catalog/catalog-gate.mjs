#!/usr/bin/env node
// Testkatalog-Gate: erzeugt Katalog, Maschinen-JSON und Doku-Marker aus dem
// Baum und prueft Bytegleichheit. Handgepflegte Zahlen driften nicht mehr:
// --write bringt alles auf Stand, --check macht jede Abweichung rot. Jede
// Fehlerzeile nennt Datei, Zeile und Code aus dem Fehlerregister.
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { readManifests } from '../gates/mutation-gate.mjs'
import { buildCatalog, loadExemptions, loadTiers } from './build-catalog.mjs'
import { renderMarker, renderMarkdown, replaceMarker } from './render.mjs'
import { formatFailure, sourceFailure } from '../gates/failure-format.mjs'

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const SELF = 'devtools/catalog/catalog-gate.mjs'
const OUTPUTS = ['docs/TESTKATALOG.md', 'docs/testkatalog.json', 'AGENTS.md', 'docs/TESTGATE.md', 'README.md', 'docs/AUDIT_TESTLINIE.md']
const MARKER_DOCS = ['AGENTS.md', 'docs/TESTGATE.md', 'README.md', 'docs/AUDIT_TESTLINIE.md']

function collectList(root) {
  const run = spawnSync(process.execPath, ['tests/run.mjs', '--list', '--json'], {
    cwd: root, encoding: 'utf8', timeout: 180000, maxBuffer: 16 * 1024 * 1024,
  })
  if (run.error) return { ok: false, files: [], errors: [`Sammellauf nicht ausfuehrbar: ${run.error.message}`], collectFailed: true }
  let parsed
  try {
    parsed = JSON.parse(String(run.stdout || '').trim())
  } catch {
    return { ok: false, files: [], errors: [`Sammellauf liefert kein JSON (Exit ${run.status})`], collectFailed: true }
  }
  if (run.status !== 0 || parsed.ok !== true) {
    const errors = Array.isArray(parsed.errors) ? parsed.errors.map(String) : []
    return { ...parsed, ok: false, errors: errors.length ? errors : [`Sammellauf rot (Exit ${run.status})`], collectFailed: true }
  }
  return parsed
}

// Neue Testdateien landen beim Schreiben automatisch in fast; hard bleibt eine
// bewusste Entscheidung und wird nie ueberschrieben. Veraltete Eintraege fliegen
// raus, doppelte Zuordnungen loest hard deterministisch auf. So entfaellt das
// manuelle Nachpflegen der Tier-Liste, waehrend --check weiter streng bleibt.
export function syncTestSchema(root, list) {
  if (!list?.ok || !Array.isArray(list.files)) return { changed: false, error: 'Sammellauf rot' }
  const file = path.join(root, 'tests', 'test-schema.json')
  let current = null
  if (fs.existsSync(file)) {
    try {
      current = JSON.parse(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n'))
    } catch (error) {
      return { changed: false, error: `Test-Schema nicht lesbar: ${error.message}` }
    }
  }
  const testFiles = new Set(list.files.map((entry) => entry.file))
  const hardList = (Array.isArray(current?.tiers?.hard) ? current.tiers.hard : [])
    .filter((rel) => typeof rel === 'string' && testFiles.has(rel))
  const hardSet = new Set(hardList)
  const fastList = [...testFiles].filter((rel) => !hardSet.has(rel)).sort()
  const platforms = Array.isArray(current?.platforms) && current.platforms.length > 0
    ? current.platforms
    : ['win32', 'linux']
  const next = {
    schema: 'factory.test-schema.v1',
    platforms,
    tiers: { fast: fastList, hard: [...hardSet].sort() },
  }
  const text = `${JSON.stringify(next, null, 2)}\n`
  const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') : ''
  if (before === text) return { changed: false, error: '' }
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, text, 'utf8')
  return { changed: true, error: '' }
}

export function summarizeManifests(root) {
  const mutants = readManifests(root)
  const byManifest = new Map()
  for (const mutant of mutants) {
    if (!byManifest.has(mutant.manifest)) byManifest.set(mutant.manifest, { manifest: mutant.manifest, mutants: 0, scopes: new Set(), targets: new Set() })
    const item = byManifest.get(mutant.manifest)
    item.mutants += 1
    if (typeof mutant.scope === 'string' && mutant.scope.trim()) item.scopes.add(mutant.scope.trim())
    if (typeof mutant.file === 'string') item.targets.add(mutant.file)
  }
  return [...byManifest.values()].map((item) => ({
    manifest: item.manifest,
    mutants: item.mutants,
    scopes: [...item.scopes].sort(),
    targets: [...item.targets].sort(),
  }))
}

export function generate(root, { list = null } = {}) {
  const tierInfo = loadTiers(root)
  const exemptions = loadExemptions(root)
  let manifests = []
  let manifestError = ''
  try {
    manifests = summarizeManifests(root)
  } catch (error) {
    manifestError = `Manifeste nicht lesbar: ${error.message}`
  }
  const collected = list || collectList(root)
  const { catalog, errors } = buildCatalog({ root, list: collected, tierInfo, exemptions, manifests })
  if (manifestError) errors.push(manifestError)
  const marker = renderMarker(catalog)
  const files = {
    'docs/TESTKATALOG.md': `${renderMarkdown(catalog)}\n`,
    'docs/testkatalog.json': `${JSON.stringify(catalog, null, 2)}\n`,
  }
  for (const doc of MARKER_DOCS) {
    const file = path.join(root, doc)
    if (!fs.existsSync(file)) { errors.push(`${doc} fehlt`); continue }
    // CRLF aus Windows-Checkouts vor dem Vergleich auf LF ziehen: dieselben Bytes
    // auf Windows und Linux, ohne dass Zeilenenden das Gate rot machen.
    const current = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')
    const replaced = replaceMarker(current, marker)
    if (replaced === null) errors.push(`${doc}: Marker ${'<!-- testkatalog:start -->'} fehlt`)
    else files[doc] = replaced
  }
  return { catalog, errors, files, collectFailed: collected.collectFailed === true }
}

function parseArgs(argv) {
  const args = argv.slice(2)
  if (args.length !== 1 || !['--check', '--write'].includes(args[0])) {
    return { error: 'Aufruf: catalog-gate.mjs --check | --write' }
  }
  return { mode: args[0].slice(2) }
}

function errorCode(error, collectFailed) {
  if (collectFailed && error.includes('Sammellauf')) return 'E_CATALOG_COLLECT'
  if (error.includes('Marker') || error.includes('Manifeste')) return 'E_CATALOG_DRIFT'
  return 'E_CATALOG_INVALID'
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href
if (isMain) {
  const parsed = parseArgs(process.argv)
  if (parsed.error) {
    console.error(`FAIL  ${formatFailure(sourceFailure('E_CATALOG_USAGE', SELF, 'function parseArgs', parsed.error))}`)
    console.error(`TESTKATALOG GATE fail — ${parsed.error}`)
    process.exit(2)
  }
  let result
  if (parsed.mode === 'write') {
    const list = collectList(ROOT)
    if (list.ok) {
      const synced = syncTestSchema(ROOT, list)
      if (synced.error) {
        console.error(`FAIL  ${formatFailure(sourceFailure('E_CATALOG_INVALID', SELF, 'function syncTestSchema', synced.error))}`)
        console.error(`TESTKATALOG GATE fail — ${synced.error}`)
        process.exit(1)
      }
      if (synced.changed) console.log('geschrieben: tests/test-schema.json')
    }
    result = generate(ROOT, { list })
  } else {
    result = generate(ROOT)
  }
  if (result.errors.length > 0) {
    for (const error of result.errors) {
      const code = errorCode(error, result.collectFailed)
      console.error(`FAIL  ${formatFailure(sourceFailure(code, SELF, 'function generate', error))}`)
    }
    console.error(`TESTKATALOG GATE fail — ${result.errors.length} Problem(e).`)
    process.exit(1)
  }
  if (parsed.mode === 'write') {
    for (const rel of OUTPUTS) {
      const target = path.join(ROOT, rel)
      const current = fs.existsSync(target) ? fs.readFileSync(target, 'utf8').replace(/\r\n/g, '\n') : null
      if (current === result.files[rel]) {
        console.log(`unveraendert: ${rel}`)
        continue
      }
      fs.mkdirSync(path.dirname(target), { recursive: true })
      fs.writeFileSync(target, result.files[rel], 'utf8')
      console.log(`geschrieben: ${rel}`)
    }
    console.log(`TESTKATALOG GATE ok — ${result.catalog.totals.testFiles} Dateien, ${result.catalog.totals.cases} Faelle, ${result.catalog.totals.mutants} Mutanten.`)
    process.exit(0)
  }
  const drifted = []
  for (const rel of OUTPUTS) {
    const target = path.join(ROOT, rel)
    const current = fs.existsSync(target) ? fs.readFileSync(target, 'utf8').replace(/\r\n/g, '\n') : null
    if (current !== result.files[rel]) drifted.push(rel)
  }
  if (drifted.length > 0) {
    for (const rel of drifted) {
      console.error(`FAIL  ${formatFailure(sourceFailure('E_CATALOG_DRIFT', SELF, 'const drifted', `veraltet: ${rel}`))}`)
    }
    console.error('TESTKATALOG GATE fail — bitte npm run docs:write laufen lassen.')
    process.exit(1)
  }
  console.log(`TESTKATALOG GATE gruen — ${result.catalog.totals.testFiles} Dateien, ${result.catalog.totals.cases} Faelle, ${result.catalog.totals.mutants} Mutanten.`)
}
