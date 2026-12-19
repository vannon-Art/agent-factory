#!/usr/bin/env node
// Neuer Test-Runner: jede Testdatei laeuft isoliert, Pflichtfaelle sind
// Pflicht, und ein Lauf ohne Testdateien ist rot. Kein Skip, kein stiller
// gruener Exit. Jede Fehlerzeile nennt Datei, Zeile und Fehlercode aus
// devtools/gates/failure-format.mjs; niemand fragt Fehler per Exit-Code ab.
//
//   node tests/run.mjs [--scope <name>]... [--json] [--timeout <ms>] [--tests-dir <dir>]
//     [--list] [--tier fast|hard|all] [--no-cache] [--cache-file <datei>]
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { formatFailure, locationFromStack, sourceFailure } from '../devtools/gates/failure-format.mjs'
import { buildSalt, cacheKey, fingerprintFor, loadMergedCache, resolveCacheFiles, saveCache } from './helpers/test-cache.mjs'

const SENTINEL = '__FACTORY_TEST_RESULT__'
const SELF = 'tests/run.mjs'
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SELF_ABS = path.join(ROOT, 'tests', 'run.mjs')
const RUN_FILE = path.join(ROOT, 'tests/helpers/run-file.mjs')

const failureLine = (code, file, line, message) => `FAIL  ${formatFailure({ code, file, line, message })}`

function parseTimeout(value) {
  const ms = Number(value)
  if (!Number.isFinite(ms) || ms <= 0) throw new Error(`--timeout ungueltig: ${value}`)
  return ms
}

function requiredEqualsValue(name, value) {
  if (!value) throw new Error(`${name} braucht einen Wert`)
  return value
}

function parseTier(value) {
  if (!['fast', 'hard', 'all'].includes(value)) throw new Error(`--tier ungueltig: ${value}`)
  return value
}

function parseArgs(argv) {
  const options = {
    scopes: [], json: false, timeoutMs: 30000, testsDir: path.join(ROOT, 'tests'), list: false, tier: 'all',
    cache: true, cacheFile: process.env.FACTORY_TEST_CACHE_FILE || null,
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
    } else if (arg === '--scope' || arg === '--tests-dir' || arg === '--timeout' || arg === '--tier') {
      const value = argv[index + 1]
      if (!value) throw new Error(`${arg} braucht einen Wert`)
      index += 1
      if (arg === '--scope') options.scopes.push(value)
      else if (arg === '--tests-dir') options.testsDir = path.resolve(value)
      else if (arg === '--tier') options.tier = parseTier(value)
      else options.timeoutMs = parseTimeout(value)
    } else if (arg.startsWith('--scope=')) {
      options.scopes.push(requiredEqualsValue('--scope', arg.slice('--scope='.length)))
    } else if (arg.startsWith('--tests-dir=')) {
      options.testsDir = path.resolve(requiredEqualsValue('--tests-dir', arg.slice('--tests-dir='.length)))
    } else if (arg.startsWith('--timeout=')) {
      options.timeoutMs = parseTimeout(arg.slice('--timeout='.length))
    } else if (arg.startsWith('--tier=')) {
      options.tier = parseTier(requiredEqualsValue('--tier', arg.slice('--tier='.length)))
    } else throw new Error(`unbekannte Option: ${arg}`)
  }
  return options
}

// Tier-Zuordnung kommt aus dem geprueften Schema, nicht aus Laufzeitraten.
// Jede Testdatei steht in genau einer Liste; fehlt sie, ist --tier rot.
function filterByTier(entries, tier, testsDir) {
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

function walk(dir, base = dir, found = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === '.git') continue
      walk(abs, base, found)
    } else if (entry.isFile() && entry.name.endsWith('.test.mjs')) {
      const rel = path.relative(base, abs).split(path.sep).join('/')
      if (rel.startsWith('meta/fixtures/')) continue
      found.push({ abs, rel })
    }
  }
  return found
}

function inScope(rel, scope) {
  const clean = String(scope).replace(/^\.?\//, '').replace(/\/$/, '')
  return rel === clean || rel.startsWith(`${clean}/`) || rel.startsWith(`${clean}.`)
}

function displayPath(abs) {
  const rel = path.relative(ROOT, abs).split(path.sep).join('/')
  return rel.startsWith('..') ? abs.split(path.sep).join('/') : rel
}

function runFile(entry, options, { list = false } = {}) {
  const shown = displayPath(entry.abs)
  return new Promise((resolve) => {
    const args = list ? [RUN_FILE, '--list', entry.abs] : [RUN_FILE, entry.abs]
    const child = spawn(process.execPath, args, {
      cwd: ROOT,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      child.kill('SIGKILL')
    }, options.timeoutMs)
    child.stdout.on('data', (chunk) => { stdout += chunk })
    child.stderr.on('data', (chunk) => { stderr += chunk })
    child.on('error', (error) => {
      clearTimeout(timer)
      resolve({ file: entry.rel, displayFile: shown, ok: false, errors: [`Prozessfehler: ${error.message}`], cases: [] })
    })
    child.on('close', (code, signal) => {
      clearTimeout(timer)
      if (timedOut) {
        resolve({ file: entry.rel, displayFile: shown, ok: false, errors: [`Timeout nach ${options.timeoutMs}ms`], cases: [] })
        return
      }
      const line = stdout.split('\n').reverse().find((text) => text.startsWith(SENTINEL))
      if (!line) {
        const detail = (stderr || stdout).trim().split('\n').slice(-3).join(' | ').slice(0, 300)
        resolve({ file: entry.rel, displayFile: shown, ok: false, errors: [`kein Ergebnis (exit=${code}, signal=${signal}): ${detail}`], cases: [] })
        return
      }
      let parsed
      try {
        parsed = JSON.parse(line.slice(SENTINEL.length))
      } catch (error) {
        resolve({ file: entry.rel, displayFile: shown, ok: false, errors: [`Ergebnis unlesbar: ${error.message}`], cases: [] })
        return
      }
      const cases = (Array.isArray(parsed.cases) ? parsed.cases : []).map((item) => {
        if (!item || item.ok) return item
        const lineNumber = locationFromStack(item.stack, entry.abs, ROOT).line || 1
        return { ...item, file: shown, line: lineNumber, code: 'E_TEST_ASSERT' }
      })
      resolve({
        file: entry.rel,
        displayFile: shown,
        ok: Boolean(parsed.ok) && code === 0,
        errors: Array.isArray(parsed.errors) ? parsed.errors : [],
        cases,
        ...(Array.isArray(parsed.caseIds) ? {
          required: Array.isArray(parsed.required) ? parsed.required : [],
          caseIds: parsed.caseIds,
          meta: parsed.meta ?? null,
        } : {}),
      })
    })
  })
}

// Jede Datei prueft Duplikate nur in sich; erst der Runner sieht alle IDs.
function crossFileDuplicates(files) {
  const seen = new Set()
  const duplicates = new Set()
  for (const file of files) {
    for (const entry of file.cases) {
      const id = entry && typeof entry.id === 'string' ? entry.id : null
      if (!id) continue
      if (seen.has(id)) duplicates.add(id)
      seen.add(id)
    }
  }
  return [...duplicates].sort()
}

function summarize(files) {
  const totals = { files: files.length, cases: 0, passed: 0, failed: 0 }
  for (const file of files) {
    for (const entry of file.cases) {
      totals.cases += 1
      if (entry.ok) totals.passed += 1
      else totals.failed += 1
    }
  }
  const duplicates = crossFileDuplicates(files)
  const ok = files.length > 0 && files.every((file) => file.ok && file.errors.length === 0) && duplicates.length === 0
  const cached = files.filter((file) => file.cached === true).length
  return { ok, files, totals, duplicates, cached }
}

function printHuman(summary) {
  for (const file of summary.files) {
    const shown = file.displayFile || file.file
    for (const error of file.errors) {
      console.log(failureLine('E_TEST_FILE', shown, 1, error))
    }
    for (const entry of file.cases) {
      if (entry.ok) console.log(`PASS  ${entry.id}`)
      else console.log(failureLine(entry.code || 'E_TEST_ASSERT', entry.file || shown, entry.line || 1, `${entry.id} — ${entry.error}`))
    }
  }
  if (summary.duplicates?.length) {
    console.log(failureLine('E_TEST_FILE', ...sourceObject('E_TEST_FILE', 'function crossFileDuplicates', `doppelte Fall-ID ueber Dateien: ${summary.duplicates.join(', ')}`)))
  }
  const { files, cases, passed, failed } = summary.totals
  console.log(`tests: ${files} Dateien, ${cases} Faelle, ${passed} bestanden, ${failed} gescheitert`)
  if (summary.cached > 0) console.log(`cache: ${summary.cached} Datei(en) aus Cache, ${files - summary.cached} ausgefuehrt`)
  if (summary.ok) console.log('GATE gruen')
  else console.log('GATE fail: mindestens eine Datei oder Pflichtpruefung ist rot')
}

function sourceObject(code, anchor, message) {
  const failure = sourceFailure(code, SELF, anchor, message)
  return [failure.file, failure.line, message]
}

async function main() {
  let options
  try {
    options = parseArgs(process.argv.slice(2))
  } catch (error) {
    const line = locationFromStack(error?.stack, SELF_ABS, ROOT).line || 1
    console.error(failureLine('E_TEST_USAGE', SELF, line, error.message))
    process.exitCode = 2
    return
  }
  if (!fs.existsSync(options.testsDir) || !fs.statSync(options.testsDir).isDirectory()) {
    const failure = summarize([])
    failure.errors = [`Testverzeichnis fehlt: ${options.testsDir}`]
    if (options.json) console.log(JSON.stringify(failure, null, 2))
    else {
      console.log(failureLine('E_TEST_DIR', ...sourceObject('E_TEST_DIR', 'function main', failure.errors[0])))
      console.log('GATE fail: keine Testdateien')
    }
    process.exitCode = 1
    return
  }
  const allEntries = walk(options.testsDir)
  let entries = allEntries
  if (options.scopes.length > 0) {
    // Jeder angefragte Scope muss echte Dateien treffen; ein Tippfehler
    // zwischen gueltigen Scopes darf nicht still unter den Tisch fallen.
    const missingScopes = options.scopes.filter((scope) => !allEntries.some((entry) => inScope(entry.rel, scope)))
    if (missingScopes.length > 0) {
      const failure = summarize([])
      failure.errors = [`keine Testdateien gefunden fuer Scope: ${missingScopes.join(', ')}`]
      if (options.json) console.log(JSON.stringify(failure, null, 2))
      else {
        console.log(failureLine('E_TEST_NO_FILES', ...sourceObject('E_TEST_NO_FILES', 'const missingScopes', failure.errors[0])))
        console.log('GATE fail: keine Testdateien')
      }
      process.exitCode = 1
      return
    }
    entries = allEntries.filter((entry) => options.scopes.some((scope) => inScope(entry.rel, scope)))
  }
  const tiered = filterByTier(allEntries, options.tier, options.testsDir)
  if (tiered.errors.length > 0) {
    const failure = summarize([])
    failure.errors = tiered.errors
    if (options.json) console.log(JSON.stringify(failure, null, 2))
    else {
      for (const error of tiered.errors) console.log(failureLine('E_TEST_TIER', ...sourceObject('E_TEST_TIER', 'function filterByTier', error)))
      console.log('GATE fail: Tier-Zuordnung unvollstaendig')
    }
    process.exitCode = 1
    return
  }
  if (options.tier !== 'all') {
    const allowed = new Set(tiered.entries.map((entry) => entry.rel))
    entries = entries.filter((entry) => allowed.has(entry.rel))
  }
  entries.sort((a, b) => a.rel.localeCompare(b.rel))
  if (entries.length === 0) {
    const failure = summarize([])
    failure.errors = ['keine Testdateien gefunden']
    if (options.json) console.log(JSON.stringify(failure, null, 2))
    else {
      console.log(failureLine('E_TEST_NO_FILES', ...sourceObject('E_TEST_NO_FILES', 'entries.length === 0', failure.errors[0])))
      console.log('GATE fail: keine Testdateien')
    }
    process.exitCode = 1
    return
  }
  if (options.list) {
    const listed = []
    const ids = new Set()
    const duplicates = new Set()
    for (const entry of entries) {
      const item = await runFile(entry, options, { list: true })
      for (const id of item.caseIds || []) {
        if (ids.has(id)) duplicates.add(id)
        ids.add(id)
      }
      listed.push(item)
    }
    const summary = {
      ok: listed.length > 0 && listed.every((item) => item.ok && item.errors.length === 0) && duplicates.size === 0,
      totals: { files: listed.length, cases: listed.reduce((sum, item) => sum + (item.caseIds?.length || 0), 0) },
      duplicates: [...duplicates].sort(),
      files: listed,
    }
    if (options.json) console.log(JSON.stringify(summary, null, 2))
    else {
      for (const item of listed) {
        if (!item.ok) for (const error of item.errors) console.log(failureLine('E_TEST_FILE', item.displayFile || item.file, 1, error))
        else console.log(`LIST  ${item.file} (${item.caseIds?.length || 0} Faelle)`)
      }
      console.log(`tests: ${summary.totals.files} Dateien, ${summary.totals.cases} Faelle`)
    }
    process.exitCode = summary.ok ? 0 : 1
    return
  }
  // Lokal ist der versionierte Repo-Cache nur die lesbare Basis; neue gruene
  // Laeufe landen im gitignorierten Overlay. CI setzt --cache-file bzw.
  // FACTORY_TEST_CACHE_FILE und schreibt damit den versionierten Stand.
  const defaultTestsDir = path.join(ROOT, 'tests')
  const cacheFiles = options.cache && !options.list
    ? resolveCacheFiles({ explicitFile: options.cacheFile, testsDir: options.testsDir, defaultTestsDir })
    : null
  const useCache = Boolean(cacheFiles)
  const cache = useCache ? loadMergedCache(cacheFiles.read) : { schema: '', entries: {} }
  const salt = useCache ? buildSalt(ROOT) : ''
  const memo = new Map()
  let cacheDirty = false
  let pending = 0
  const flush = () => {
    if (useCache && cacheDirty) {
      saveCache(cacheFiles.write, cache)
      cacheDirty = false
      pending = 0
    }
  }
  process.on('SIGINT', () => { flush(); process.exit(130) })
  process.on('SIGTERM', () => { flush(); process.exit(143) })
  const files = []
  for (const entry of entries) {
    let item = null
    let fingerprint = ''
    const key = cacheKey(entry.abs, ROOT)
    if (useCache) {
      fingerprint = fingerprintFor({ entryAbs: entry.abs, root: ROOT, testsDir: options.testsDir, salt, memo })
      const hit = cache.entries[key]
      if (hit && hit.fingerprint === fingerprint && hit.result && hit.result.ok === true) {
        item = { ...hit.result, cached: true }
      }
    }
    if (!item) {
      item = await runFile(entry, options)
      if (useCache) {
        if (item.ok) {
          cache.entries[key] = { fingerprint, result: item }
          cacheDirty = true
        } else if (cache.entries[key]) {
          delete cache.entries[key]
          cacheDirty = true
        }
      }
    }
    files.push(item)
    if (cacheDirty && ++pending >= 10) flush()
  }
  flush()
  const summary = summarize(files)
  if (options.json) console.log(JSON.stringify(summary, null, 2))
  else printHuman(summary)
  process.exitCode = summary.ok ? 0 : 1
}

main()
