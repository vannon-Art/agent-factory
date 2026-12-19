#!/usr/bin/env node
// Fuehrt die Cache-Teile der CI-Matrix (Ubuntu/Windows) zu einer Datei
// zusammen. Die Schluessel tragen Plattform, Architektur und Node-Major,
// damit sich die Teile nicht gegenseitig ueberschreiben; geschrieben wird
// nur, wenn sich die Bytes aendern.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { CACHE_SCHEMA, nodeMajor as currentNodeMajor, saveCache } from '../../tests/helpers/test-cache.mjs'
import { formatFailure, sourceFailure } from '../gates/failure-format.mjs'

const SELF = 'devtools/tools/merge-test-cache.mjs'
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

function sourcePlatform(file) {
  const name = file.toLowerCase()
  if (name.includes('ubuntu') || name.includes('linux')) return 'linux'
  if (name.includes('windows') || name.includes('win32')) return 'win32'
  if (name.includes('macos') || name.includes('darwin')) return 'darwin'
  return ''
}

const partTier = (file) => (/(^|[-_.])hard($|[-_.])/i.test(path.basename(path.dirname(file))) ? 'hard' : 'fast')

const keyTier = (key, tiers) => {
  const rel = key.slice(key.indexOf(':') + 1)
  const testRel = rel.startsWith('tests/') ? rel.slice('tests/'.length) : rel
  return tiers.get(testRel) || ''
}

export function loadTierMap(root = ROOT) {
  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(root, 'tests', 'test-schema.json'), 'utf8').replace(/\r\n/g, '\n'))
    const map = new Map()
    for (const tier of ['fast', 'hard']) {
      for (const rel of Array.isArray(parsed?.tiers?.[tier]) ? parsed.tiers[tier] : []) {
        if (typeof rel === 'string') map.set(rel, tier)
      }
    }
    return map
  } catch {
    // Fixture-Laeufe ohne Schema: dann entscheidet nur die Plattform.
    return new Map()
  }
}

export function mergeCacheFiles(files, { nodeMajor = currentNodeMajor(), tiers = loadTierMap() } = {}) {
  const entries = {}
  const ranks = new Map()
  for (const file of files) {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (parsed?.schema !== CACHE_SCHEMA || !parsed.entries || typeof parsed.entries !== 'object' || Array.isArray(parsed.entries)) {
      throw new Error(`Cache-Teil ungueltig: ${file}`)
    }
    if (Object.keys(parsed.entries).length === 0) throw new Error(`Cache-Teil leer: ${file}`)
    const source = sourcePlatform(file)
    const part = partTier(file)
    for (const [key, entry] of Object.entries(parsed.entries)) {
      const platformKey = key.split(':')[0]
      const owner = platformKey.split('-')[0]
      const major = platformKey.split('-').pop()
      // Alte Node-Majors und fremde Plattformen aus dem Artefakt tragen sich
      // sonst ewig weiter; nur der eigene aktuelle Stand zaehlt.
      if (major !== String(nodeMajor)) continue
      if (source && owner !== source) continue
      const matches = Boolean(source && owner && source === owner)
      const wanted = keyTier(key, tiers)
      // Fast- und Hard-Artefakt tragen beide die Basis des anderen Tiers mit;
      // nur das Artefakt, das dieses Tier wirklich faehrt, darf es besetzen.
      const rank = (matches ? 2 : 0) + (wanted && part === wanted ? 1 : 0)
      if (!entries[key] || rank > (ranks.get(key) ?? -1)) {
        entries[key] = entry
        ranks.set(key, rank)
      }
    }
  }
  if (Object.keys(entries).length === 0) throw new Error('keine Cache-Eintraege nach Merge')
  return { schema: CACHE_SCHEMA, entries }
}

function partsFromDir(dir) {
  const base = path.resolve(dir)
  if (!fs.existsSync(base) || !fs.statSync(base).isDirectory()) throw new Error(`Cache-Ordner fehlt: ${dir}`)
  const parts = []
  for (const entry of fs.readdirSync(base, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isDirectory()) continue
    const file = path.join(base, entry.name, 'test-cache.json')
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) throw new Error(`Cache-Teil unvollstaendig: ${entry.name}`)
    parts.push(file)
  }
  if (parts.length === 0) throw new Error('keine Cache-Teile gefunden')
  return parts
}

// Der CI-Job kennt seine Artefakte beim Namen; fehlende oder fremde Teile
// wuerden sonst still einen halben Cache schreiben.
function checkExpectedParts(inputs, expected) {
  if (expected.length === 0) return
  const got = new Set(inputs.map((file) => path.basename(path.dirname(file))))
  const missing = expected.filter((name) => !got.has(name))
  const extra = [...got].filter((name) => !expected.includes(name))
  if (missing.length === 0 && extra.length === 0) return
  const detail = [
    missing.length > 0 ? `Cache-Teile fehlen: ${missing.join(', ')}` : '',
    extra.length > 0 ? `unerwartete Cache-Teile: ${extra.join(', ')}` : '',
  ].filter(Boolean).join('; ')
  throw new Error(detail)
}

function parseArgs(argv) {
  const args = argv.slice(2)
  let out = null
  let fromDir = ''
  let expected = []
  const inputs = []
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === '--out') {
      out = args[index + 1]
      if (!out) throw new Error('--out braucht einen Wert')
      index += 1
    } else if (args[index].startsWith('--out=')) {
      out = args[index].slice('--out='.length)
      if (!out) throw new Error('--out braucht einen Wert')
    } else if (args[index] === '--from-dir' || args[index].startsWith('--from-dir=')) {
      fromDir = args[index] === '--from-dir' ? args[index + 1] : args[index].slice('--from-dir='.length)
      if (!fromDir) throw new Error('--from-dir braucht einen Wert')
      if (args[index] === '--from-dir') index += 1
    } else if (args[index] === '--expect' || args[index].startsWith('--expect=')) {
      const value = args[index] === '--expect' ? args[index + 1] : args[index].slice('--expect='.length)
      if (!value) throw new Error('--expect braucht einen Wert')
      if (args[index] === '--expect') index += 1
      expected = value.split(',').map((name) => name.trim()).filter(Boolean)
    } else if (args[index].startsWith('--')) {
      throw new Error(`unbekannte Option: ${args[index]}`)
    } else {
      inputs.push(args[index])
    }
  }
  if (fromDir) inputs.unshift(...partsFromDir(fromDir))
  if (!out || inputs.length === 0) throw new Error('Aufruf: merge-test-cache.mjs --out <datei> [--from-dir <ordner>] <teil>...')
  return { out: path.resolve(out), inputs: inputs.map((file) => path.resolve(file)), expected }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  try {
    const parsed = parseArgs(process.argv)
    checkExpectedParts(parsed.inputs, parsed.expected)
    const cache = mergeCacheFiles(parsed.inputs)
    const changed = saveCache(parsed.out, cache)
    console.log(`${changed ? 'geschrieben' : 'unveraendert'}: ${path.relative(process.cwd(), parsed.out).split(path.sep).join('/')} (${Object.keys(cache.entries).length} Eintraege)`)
  } catch (error) {
    const failure = sourceFailure('E_CACHE_MERGE', SELF, 'function mergeCacheFiles', error.message)
    console.error(`FAIL  ${formatFailure(failure)}`)
    process.exitCode = 1
  }
}
