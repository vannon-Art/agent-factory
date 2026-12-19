// Optionen und Tier-Filter des Test-Runners. Ausgelagert, damit tests/run.mjs
// unter der Zeilengrenze bleibt; Meldungen und Exit-Codes bleiben gleich.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export function defaultJobs() {
  const cpus = typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length
  return Math.max(1, Math.min(4, cpus))
}

export function requiredEqualsValue(name, value) {
  if (!value) throw new Error(`${name} braucht einen Wert`)
  return value
}

export function parseTimeout(value) {
  const ms = Number(value)
  if (!Number.isFinite(ms) || ms <= 0) throw new Error(`--timeout ungueltig: ${value}`)
  return ms
}

export function parseJobs(value) {
  const count = Number(value)
  if (!Number.isInteger(count) || count < 1) throw new Error(`--jobs ungueltig: ${value}`)
  return count
}

export function parseTier(value) {
  if (!['fast', 'hard', 'all'].includes(value)) throw new Error(`--tier ungueltig: ${value}`)
  return value
}

export function parseArgs(argv, { root = process.cwd(), env = process.env } = {}) {
  const options = {
    scopes: [], json: false, timeoutMs: 30000, testsDir: path.join(root, 'tests'), list: false, tier: 'all',
    cache: true, cacheFile: env.FACTORY_TEST_CACHE_FILE || null, jobs: defaultJobs(),
  }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--json') options.json = true
    else if (arg === '--list') options.list = true
    else if (arg === '--no-cache') options.cache = false
    else if (arg === '--cache-file') {
      const value = argv[index + 1]
      if (!value) throw new Error('--cache-file braucht einen Wert')
      options.cacheFile = path.resolve(value)
      index += 1
    } else if (arg.startsWith('--cache-file=')) {
      options.cacheFile = path.resolve(requiredEqualsValue('--cache-file', arg.slice('--cache-file='.length)))
    } else if (arg === '--scope' || arg === '--tests-dir' || arg === '--timeout' || arg === '--tier' || arg === '--jobs') {
      const value = argv[index + 1]
      if (!value) throw new Error(`${arg} braucht einen Wert`)
      index += 1
      if (arg === '--scope') options.scopes.push(value)
      else if (arg === '--tests-dir') options.testsDir = path.resolve(value)
      else if (arg === '--tier') options.tier = parseTier(value)
      else if (arg === '--jobs') options.jobs = parseJobs(value)
      else options.timeoutMs = parseTimeout(value)
    } else if (arg.startsWith('--scope=')) {
      options.scopes.push(requiredEqualsValue('--scope', arg.slice('--scope='.length)))
    } else if (arg.startsWith('--tests-dir=')) {
      options.testsDir = path.resolve(requiredEqualsValue('--tests-dir', arg.slice('--tests-dir='.length)))
    } else if (arg.startsWith('--timeout=')) {
      options.timeoutMs = parseTimeout(arg.slice('--timeout='.length))
    } else if (arg.startsWith('--tier=')) {
      options.tier = parseTier(requiredEqualsValue('--tier', arg.slice('--tier='.length)))
    } else if (arg.startsWith('--jobs=')) {
      options.jobs = parseJobs(requiredEqualsValue('--jobs', arg.slice('--jobs='.length)))
    } else throw new Error(`unbekannte Option: ${arg}`)
  }
  return options
}

// Tier-Zuordnung kommt aus dem geprueften Schema, nicht aus Laufzeitraten.
// Jede Testdatei steht in genau einer Liste; fehlt sie, ist --tier rot.
export function filterByTier(entries, tier, testsDir) {
  if (tier === 'all') return { entries, errors: [] }
  const schemaFile = path.join(testsDir, 'test-schema.json')
  let schema
  try {
    schema = JSON.parse(fs.readFileSync(schemaFile, 'utf8'))
  } catch (error) {
    return { entries: [], errors: [`Test-Schema nicht lesbar: ${error.message}`] }
  }
  const fast = new Set(Array.isArray(schema?.tiers?.fast) ? schema.tiers.fast : [])
  const hard = new Set(Array.isArray(schema?.tiers?.hard) ? schema.tiers.hard : [])
  const errors = []
  const wanted = []
  for (const entry of entries) {
    const inFast = fast.has(entry.rel)
    const inHard = hard.has(entry.rel)
    if (inFast && inHard) errors.push(`Testdatei in beiden Tiers: ${entry.rel}`)
    else if (!inFast && !inHard) errors.push(`Testdatei ohne Tier: ${entry.rel}`)
    if ((tier === 'fast' && inFast && !inHard) || (tier === 'hard' && inHard && !inFast)) wanted.push(entry)
  }
  if (errors.length === 0 && wanted.length === 0) errors.push(`keine Testdateien fuer Tier ${tier}`)
  return { entries: wanted, errors }
}
