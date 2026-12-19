#!/usr/bin/env node
// Fuehrt die Cache-Teile der CI-Matrix (Ubuntu/Windows) zu einer Datei
// zusammen. Die Schluessel tragen Plattform, Architektur und Node-Major,
// damit sich die Teile nicht gegenseitig ueberschreiben; geschrieben wird
// nur, wenn sich die Bytes aendern.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { CACHE_SCHEMA, saveCache } from '../../tests/helpers/test-cache.mjs'
import { formatFailure, sourceFailure } from '../gates/failure-format.mjs'

const SELF = 'devtools/tools/merge-test-cache.mjs'

function sourcePlatform(file) {
  const name = file.toLowerCase()
  if (name.includes('ubuntu') || name.includes('linux')) return 'linux'
  if (name.includes('windows') || name.includes('win32')) return 'win32'
  if (name.includes('macos') || name.includes('darwin')) return 'darwin'
  return ''
}

export function mergeCacheFiles(files) {
  const entries = {}
  const owned = new Set()
  for (const file of files) {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
    if (parsed?.schema !== CACHE_SCHEMA || !parsed.entries || typeof parsed.entries !== 'object' || Array.isArray(parsed.entries)) {
      throw new Error(`Cache-Teil ungueltig: ${file}`)
    }
    const source = sourcePlatform(file)
    for (const [key, entry] of Object.entries(parsed.entries)) {
      const owner = key.split(':')[0].split('-')[0]
      const matches = Boolean(source && owner && source === owner)
      // Ein Matrix-Artefakt enthaelt die komplette Repo-Datei; nur der
      // passende Plattform-Job darf den Eintrag ueberschreiben.
      if (!entries[key] || (matches && !owned.has(key)) || (!owned.has(key) && !matches)) {
        entries[key] = entry
        if (matches) owned.add(key)
        else owned.delete(key)
      }
    }
  }
  return { schema: CACHE_SCHEMA, entries }
}

function parseArgs(argv) {
  const args = argv.slice(2)
  let out = null
  const inputs = []
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] === '--out') {
      out = args[index + 1]
      if (!out) throw new Error('--out braucht einen Wert')
      index += 1
    } else if (args[index].startsWith('--out=')) {
      out = args[index].slice('--out='.length)
      if (!out) throw new Error('--out braucht einen Wert')
    } else if (args[index].startsWith('--')) {
      throw new Error(`unbekannte Option: ${args[index]}`)
    } else {
      inputs.push(args[index])
    }
  }
  if (!out || inputs.length === 0) throw new Error('Aufruf: merge-test-cache.mjs --out <datei> <teil>...')
  return { out: path.resolve(out), inputs: inputs.map((file) => path.resolve(file)) }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  try {
    const parsed = parseArgs(process.argv)
    const cache = mergeCacheFiles(parsed.inputs)
    const changed = saveCache(parsed.out, cache)
    console.log(`${changed ? 'geschrieben' : 'unveraendert'}: ${path.relative(process.cwd(), parsed.out).split(path.sep).join('/')} (${Object.keys(cache.entries).length} Eintraege)`)
  } catch (error) {
    const failure = sourceFailure('E_CACHE_MERGE', SELF, 'function mergeCacheFiles', error.message)
    console.error(`FAIL  ${formatFailure(failure)}`)
    process.exitCode = 1
  }
}
