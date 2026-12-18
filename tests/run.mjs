#!/usr/bin/env node
// Neuer Test-Runner: jede Testdatei laeuft isoliert, Pflichtfaelle sind
// Pflicht, und ein Lauf ohne Testdateien ist rot. Kein Skip, kein stiller
// gruener Exit.
//
//   node tests/run.mjs [--scope <name>]... [--json] [--timeout <ms>] [--tests-dir <dir>]
//     [--list] [--tier fast|hard|all]
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SENTINEL = '__FACTORY_TEST_RESULT__'
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const RUN_FILE = path.join(ROOT, 'tests/helpers/run-file.mjs')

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
  const options = { scopes: [], json: false, timeoutMs: 30000, testsDir: path.join(ROOT, 'tests'), list: false, tier: 'all' }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--json') options.json = true
    else if (arg === '--list') options.list = true
    else if (arg === '--scope' || arg === '--tests-dir' || arg === '--timeout' || arg === '--tier') {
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

function runFile(entry, options, { list = false } = {}) {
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
      resolve({ file: entry.rel, ok: false, errors: [`Prozessfehler: ${error.message}`], cases: [] })
    })
    child.on('close', (code, signal) => {
      clearTimeout(timer)
      if (timedOut) {
        resolve({ file: entry.rel, ok: false, errors: [`Timeout nach ${options.timeoutMs}ms`], cases: [] })
        return
      }
      const line = stdout.split('\n').reverse().find((text) => text.startsWith(SENTINEL))
      if (!line) {
        const detail = (stderr || stdout).trim().split('\n').slice(-3).join(' | ').slice(0, 300)
        resolve({ file: entry.rel, ok: false, errors: [`kein Ergebnis (exit=${code}, signal=${signal}): ${detail}`], cases: [] })
        return
      }
      let parsed
      try {
        parsed = JSON.parse(line.slice(SENTINEL.length))
      } catch (error) {
        resolve({ file: entry.rel, ok: false, errors: [`Ergebnis unlesbar: ${error.message}`], cases: [] })
        return
      }
      resolve({
        file: entry.rel,
        ok: Boolean(parsed.ok) && code === 0,
        errors: Array.isArray(parsed.errors) ? parsed.errors : [],
        cases: Array.isArray(parsed.cases) ? parsed.cases : [],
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
  return { ok, files, totals, duplicates }
}

function printHuman(summary) {
  for (const file of summary.files) {
    if (file.errors.length > 0) {
      console.log(`FAIL  ${file.file} — ${file.errors.join('; ')}`)
    }
    for (const entry of file.cases) {
      if (entry.ok) console.log(`PASS  ${entry.id}`)
      else console.log(`FAIL  ${entry.id} — ${entry.error}`)
    }
  }
  if (summary.duplicates?.length) {
    console.log(`FAIL  doppelte Fall-ID ueber Dateien: ${summary.duplicates.join(', ')}`)
  }
  const { files, cases, passed, failed } = summary.totals
  console.log(`tests: ${files} Dateien, ${cases} Faelle, ${passed} bestanden, ${failed} gescheitert`)
  if (summary.ok) console.log('GATE gruen')
  else console.log('GATE fail: mindestens eine Datei oder Pflichtpruefung ist rot')
}

async function main() {
  let options
  try {
    options = parseArgs(process.argv.slice(2))
  } catch (error) {
    console.error(`tests/run.mjs: ${error.message}`)
    process.exitCode = 2
    return
  }
  if (!fs.existsSync(options.testsDir) || !fs.statSync(options.testsDir).isDirectory()) {
    const failure = summarize([])
    failure.errors = [`Testverzeichnis fehlt: ${options.testsDir}`]
    if (options.json) console.log(JSON.stringify(failure, null, 2))
    else console.log(`FAIL  ${failure.errors[0]}\nGATE fail: keine Testdateien`)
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
      else console.log(`FAIL  ${failure.errors[0]}\nGATE fail: keine Testdateien`)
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
    else console.log(`FAIL  ${tiered.errors.join('; ')}\nGATE fail: Tier-Zuordnung unvollstaendig`)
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
    else console.log('FAIL  keine Testdateien gefunden\nGATE fail: keine Testdateien')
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
      for (const item of listed) console.log(`${item.ok ? 'LIST' : 'FAIL'}  ${item.file} (${item.caseIds?.length || 0} Faelle)`)
      console.log(`tests: ${summary.totals.files} Dateien, ${summary.totals.cases} Faelle`)
    }
    process.exitCode = summary.ok ? 0 : 1
    return
  }
  const files = []
  for (const entry of entries) files.push(await runFile(entry, options))
  const summary = summarize(files)
  if (options.json) console.log(JSON.stringify(summary, null, 2))
  else printHuman(summary)
  process.exitCode = summary.ok ? 0 : 1
}

main()
