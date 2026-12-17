#!/usr/bin/env node
// Neuer Test-Runner: jede Testdatei laeuft isoliert, Pflichtfaelle sind
// Pflicht, und ein Lauf ohne Testdateien ist rot. Kein Skip, kein stiller
// gruener Exit.
//
//   node tests/run.mjs [--scope <name>]... [--json] [--timeout <ms>] [--tests-dir <dir>]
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

function parseArgs(argv) {
  const options = { scopes: [], json: false, timeoutMs: 30000, testsDir: path.join(ROOT, 'tests') }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--json') options.json = true
    else if (arg === '--scope' || arg === '--tests-dir' || arg === '--timeout') {
      const value = argv[index + 1]
      if (!value) throw new Error(`${arg} braucht einen Wert`)
      index += 1
      if (arg === '--scope') options.scopes.push(value)
      else if (arg === '--tests-dir') options.testsDir = path.resolve(value)
      else options.timeoutMs = parseTimeout(value)
    } else if (arg.startsWith('--scope=')) {
      options.scopes.push(requiredEqualsValue('--scope', arg.slice('--scope='.length)))
    } else if (arg.startsWith('--tests-dir=')) {
      options.testsDir = path.resolve(requiredEqualsValue('--tests-dir', arg.slice('--tests-dir='.length)))
    } else if (arg.startsWith('--timeout=')) {
      options.timeoutMs = parseTimeout(arg.slice('--timeout='.length))
    } else throw new Error(`unbekannte Option: ${arg}`)
  }
  return options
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

function runFile(entry, options) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [RUN_FILE, entry.abs], {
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
  entries.sort((a, b) => a.rel.localeCompare(b.rel))
  if (entries.length === 0) {
    const failure = summarize([])
    failure.errors = ['keine Testdateien gefunden']
    if (options.json) console.log(JSON.stringify(failure, null, 2))
    else console.log('FAIL  keine Testdateien gefunden\nGATE fail: keine Testdateien')
    process.exitCode = 1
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
