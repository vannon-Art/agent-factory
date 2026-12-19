#!/usr/bin/env node
// Aggregat ueber Mutations-Shards: kein Shard darf fehlen, doppelt sein oder
// ueberleben. Die erwartete Menge kommt aus den Manifesten, nie aus einer
// hartkodierten Zahl. Fehlerzeilen tragen Datei, Zeile und Fehlercode.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { readManifests } from './mutation-gate.mjs'
import { formatFailure, sourceFailure } from './failure-format.mjs'

export const AGGREGATE_SCHEMA = 'factory.mutation-aggregate.v1'
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const SELF = 'devtools/gates/mutation-aggregate.mjs'

export function aggregateReports(root, reports, { shards = null } = {}) {
  const errors = []
  let expected
  try {
    expected = readManifests(root)
  } catch (error) {
    return { ok: false, errors: [`Manifeste nicht lesbar: ${error.message}`], expected: 0, killed: 0 }
  }
  const expectedIds = new Set(expected.map((mutant) => mutant.id))
  if (shards !== null && reports.length !== shards) {
    errors.push(`Shard-Anzahl falsch: ${reports.length} Reports fuer ${shards} Shards`)
  }
  const seen = new Map()
  let killed = 0
  for (const report of reports) {
    if (!report || typeof report !== 'object') {
      errors.push('Report ist kein Objekt')
      continue
    }
    if (report.schema !== 'factory.mutation-report.v1') errors.push(`Report ${report.name || '?'} hat falsches Schema`)
    if (report.fatal) errors.push(`Report ${report.name || '?'} fatal: ${report.fatal}`)
    if (report.ok !== true) errors.push(`Report ${report.name || '?'} ist nicht gruen`)
    const results = Array.isArray(report.results) ? report.results : []
    if (results.length === 0) errors.push(`Report ${report.name || '?'} enthaelt keine Ergebnisse`)
    for (const entry of results) {
      const id = entry?.id
      if (typeof id !== 'string' || !id) { errors.push(`Report ${report.name || '?'} enthaelt Mutant ohne ID`); continue }
      if (seen.has(id)) errors.push(`Mutant doppelt: ${id} (${seen.get(id)} und ${report.name || '?'})`)
      else seen.set(id, report.name || '?')
      if (!expectedIds.has(id)) errors.push(`Unbekannter Mutant: ${id}`)
      if (entry.status === 'killed') killed += 1
      else errors.push(`Mutant nicht getoetet: ${id} (${entry.status})`)
    }
  }
  for (const id of expectedIds) {
    if (!seen.has(id)) errors.push(`Mutant fehlt in allen Shards: ${id}`)
  }
  const ok = errors.length === 0 && killed === expectedIds.size && expectedIds.size > 0
  return { ok, errors, expected: expectedIds.size, killed }
}

function parseArgs(argv) {
  const args = argv.slice(2)
  const dirIndex = args.indexOf('--dir')
  const shardsIndex = args.indexOf('--shards')
  if (dirIndex === -1 || !args[dirIndex + 1] || shardsIndex === -1) {
    return { error: 'Aufruf: mutation-aggregate.mjs --dir <ordner> --shards <n>' }
  }
  const shards = Number(args[shardsIndex + 1])
  if (!Number.isInteger(shards) || shards < 1) return { error: '--shards verlangt eine ganze Zahl >= 1' }
  return { dir: path.resolve(args[dirIndex + 1]), shards, error: '' }
}

export function loadReports(dir, shards) {
  const reports = []
  const errors = []
  for (let part = 1; part <= shards; part += 1) {
    const file = path.join(dir, `shard-${part}.json`)
    if (!fs.existsSync(file)) { errors.push(`Report fehlt: shard-${part}.json`); continue }
    try {
      const parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
      reports.push({ ...parsed, name: `shard-${part}.json` })
    } catch (error) {
      errors.push(`Report shard-${part}.json nicht lesbar: ${error.message}`)
    }
  }
  return { reports, errors }
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href
if (isMain) {
  const parsed = parseArgs(process.argv)
  if (parsed.error) {
    console.error(`FAIL  ${formatFailure(sourceFailure('E_AGG_USAGE', SELF, 'function parseArgs', parsed.error))}`)
    console.error(`MUTATION AGGREGATE fail — ${parsed.error}`)
    process.exit(2)
  }
  const loaded = loadReports(parsed.dir, parsed.shards)
  const result = aggregateReports(ROOT, loaded.reports, { shards: parsed.shards })
  const unique = [...new Set([...loaded.errors, ...result.errors])]
  if (unique.length > 0) {
    for (const error of unique) {
      console.error(`FAIL  ${formatFailure(sourceFailure('E_AGG_GAP', SELF, 'function aggregateReports', error))}`)
    }
    console.error(`MUTATION AGGREGATE fail — ${result.killed}/${result.expected} getoetet, ${unique.length} Problem(e).`)
    process.exit(1)
  }
  console.log(`MUTATION AGGREGATE pass — ${result.killed}/${result.expected} Mutanten in ${parsed.shards} Shards getoetet.`)
}
