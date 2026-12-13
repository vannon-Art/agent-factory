// Vorher/Nachher: Prompt-Groesse und Aufbauzeit, vollstaendige Rollenliste
// gegen die vom Capability-Resolver gefilterte Liste.
// Kommando: npm run benchmark:prompt   (N=500, Rolle editor, kein Netz/DB)
import { existsSync } from 'node:fs'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { toolDefsFor, resolveCapabilities } from './lib/tools/defs.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const N = 500
const SAMPLES = {
  editor: { system: 'Du bist die Editor-Rolle. Antworte mit CONTRACT.', user: 'Repariere die Status-Tabelle in factory/lib/llm/status.mjs.' },
  'team-lead': { system: 'Du bist Team-Lead. Koordiniere den Auftrag und antworte mit CONTRACT.', user: 'Pruefe den Kind-Job und liefere den Abschlussbericht.' },
  orchestrator: { system: 'Du bist der Orchestrator. Antworte mit CONTRACT.', user: 'Pruefe die Queue und den naechsten Auftrag.' },
}
const sampleFor = (role) => SAMPLES[role] || SAMPLES.editor

function measure(defs, iterations, sample = sampleFor('editor')) {
  // Median aus 7 Staffeln: ein einzelner Lauf ist bei ~10 µs reines Rauschen
  // und wuerde einen Vorher/Nachher-Vergleich zur Muenze werfen.
  const batches = []
  let bytes = 0
  for (let round = 0; round < 7; round += 1) {
    const started = performance.now()
    for (let i = 0; i < iterations; i += 1) {
      bytes = Buffer.byteLength(JSON.stringify({ messages: [sample], tools: defs }), 'utf8')
    }
    batches.push((performance.now() - started) / iterations)
  }
  batches.sort((a, b) => a - b)
  return { bytes, ms: batches[Math.floor(batches.length / 2)], count: defs.length }
}

export function measurePrompt({ role = 'editor', iterations = N, baselineTools = null, baselineLabel = null } = {}) {
  const sample = sampleFor(role)
  const full = measure(toolDefsFor(role, { phase: 'work' }), iterations, sample)
  const filtered = measure(toolDefsFor(role, { contract: { status: 'planned', version: 2 } }), iterations, sample)
  const result = {
    role, iterations, full, filtered,
    saving: (1 - filtered.bytes / full.bytes) * 100,
    timeSaving: (1 - filtered.ms / full.ms) * 100,
    capabilities: resolveCapabilities({ role, contract: { status: 'planned', version: 2 } }),
  }
  if (Array.isArray(baselineTools)) {
    const baseline = measure(baselineTools, iterations, sample)
    result.baseline = { ...baseline, label: baselineLabel || null }
    result.baselineSaving = (1 - full.bytes / baseline.bytes) * 100
    result.baselineTimeSaving = (1 - full.ms / baseline.ms) * 100
  }
  return result
}

export function printPromptTable(result) {
  console.log('\nPrompt-Vergleich, Rolle=%s, N=%d', result.role, result.iterations)
  console.log('| Variante | Tools | Prompt-Bytes | ms/Aufbau |')
  console.log('| --- | ---: | ---: | ---: |')
  console.log(`| voll (work) | ${result.full.count} | ${result.full.bytes} | ${result.full.ms.toFixed(3)} |`)
  console.log(`| capability-gefiltert (plan) | ${result.filtered.count} | ${result.filtered.bytes} | ${result.filtered.ms.toFixed(3)} |`)
  console.log(`| Ersparnis | ${result.full.count - result.filtered.count} Tools | ${result.saving.toFixed(1)} % | ${result.timeSaving.toFixed(1)} % |`)
  if (result.baseline) {
    console.log(`| Basis ${result.baseline.label || ''} (work) | ${result.baseline.count} | ${result.baseline.bytes} | ${result.baseline.ms.toFixed(3)} |`)
    console.log(`| Ersparnis gegen Basis | ${result.baseline.count - result.full.count} Tools | ${result.baselineSaving.toFixed(1)} % | ${result.baselineTimeSaving.toFixed(1)} % |`)
  }
}

const isCli = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href
if (isCli) {
  const arg = (name) => {
    const index = process.argv.indexOf(name)
    return index > -1 ? process.argv[index + 1] : null
  }
  const role = arg('--role') || 'editor'
  let baselineTools = null
  let baselineLabel = null
  const baselineRoot = arg('--baseline')
  if (baselineRoot) {
    const root = path.resolve(process.cwd(), baselineRoot)
    const mod = await import(pathToFileURL(path.join(root, 'factory', 'lib', 'tools', 'defs.mjs')).href)
    baselineTools = mod.toolDefsFor(role, { phase: 'work' })
    baselineLabel = baselineRoot
  }
  printPromptTable(measurePrompt({ role, baselineTools, baselineLabel }))
  const dbArg = process.argv.indexOf('--events')
  const dbFile = dbArg > -1 ? process.argv[dbArg + 1] : path.join(ROOT, 'factory', 'data', 'factory.db')
  if (!existsSync(dbFile)) {
    console.log('\nStufen: keine DB unter %s — kein Lauf, keine Zahlen.', dbFile)
  } else {
    const { DatabaseSync } = await import('node:sqlite')
    const db = new DatabaseSync(dbFile, { readOnly: true })
    const rows = db.prepare("SELECT json_extract(data,'$.stage') AS stage, COUNT(*) AS n, ROUND(AVG(json_extract(data,'$.ms')),2) AS avg_ms, ROUND(MAX(json_extract(data,'$.ms')),2) AS max_ms FROM events WHERE type='stage.timing' GROUP BY stage ORDER BY stage").all()
    db.close()
    console.log('\nStufen aus echten Laeufen (%s):', dbFile)
    if (!rows.length) console.log('(keine stage.timing-Events — Runtime noch nicht gelaufen)')
    else {
      console.log('| Stufe | Events | avg ms | max ms |')
      console.log('| --- | ---: | ---: | ---: |')
      for (const row of rows) console.log(`| ${row.stage} | ${row.n} | ${row.avg_ms} | ${row.max_ms} |`)
    }
  }
}
