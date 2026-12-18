#!/usr/bin/env node
// Fuehrt genau eine Testdatei in einem eigenen Prozess aus und meldet das
// Ergebnis als JSON-Zeile mit Sentinel. So kann kein Test Zustand in einen
// anderen leaken, und ein haengender Fall wird vom Runner per Timeout beendet.
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const SENTINEL = '__FACTORY_TEST_RESULT__'
const argv = process.argv.slice(2)
const listOnly = argv.includes('--list')
const file = argv.find((arg) => !arg.startsWith('--'))

function emit(result) {
  process.stdout.write(`\n${SENTINEL}${JSON.stringify(result)}\n`)
  process.exitCode = result.ok ? 0 : 1
}

async function main() {
  if (!file) {
    emit({ file: null, ok: false, errors: ['Aufruf: node tests/helpers/run-file.mjs <testdatei>'], cases: [] })
    return
  }
  const absFile = path.resolve(file)
  const here = path.dirname(fileURLToPath(import.meta.url))
  const result = { file: absFile, ok: false, errors: [], cases: [] }
  let harness
  let mod
  try {
    harness = await import(pathToFileURL(path.join(here, 'harness.mjs')).href)
  } catch (error) {
    result.errors.push(`Harness nicht ladbar: ${error?.message ?? error}`)
    emit(result)
    return
  }
  try {
    mod = await import(pathToFileURL(absFile).href)
  } catch (error) {
    result.errors.push(`Importfehler: ${error?.message ?? error}`)
    emit(result)
    return
  }

  const { cases, duplicates } = harness.__collect()
  const ids = new Set(cases.map((entry) => entry.id))
  if (cases.length === 0) result.errors.push('keine Testfaelle registriert')
  if (duplicates.length > 0) result.errors.push(`doppelte Fall-ID: ${[...new Set(duplicates)].join(', ')}`)

  const required = mod?.required
  if (!Array.isArray(required) || required.length === 0) {
    result.errors.push('required fehlt oder ist leer (jede Testdatei muss ihre Pflichtfaelle nennen)')
  } else {
    const invalid = required.filter((id) => typeof id !== 'string' || !id.trim())
    if (invalid.length > 0) result.errors.push('required enthaelt ungueltige IDs')
    const unknown = required.filter((id) => typeof id === 'string' && id.trim() && !ids.has(id))
    if (unknown.length > 0) result.errors.push(`required-ID nicht registriert: ${unknown.join(', ')}`)
  }

  if (listOnly) {
    // Nur sammeln: kein Testfall wird ausgefuehrt, kein Zustand angefasst.
    result.required = Array.isArray(required) ? required : []
    result.caseIds = cases.map((entry) => entry.id)
    result.meta = mod?.meta ?? null
    result.ok = result.errors.length === 0
    emit(result)
    return
  }

  result.cases = await harness.__runAll()
  const after = harness.__collect()
  if (after.cases.length !== cases.length) {
    result.errors.push('Testfaelle wurden waehrend des Laufs registriert')
  }
  result.ok = result.errors.length === 0 && result.cases.every((entry) => entry.ok)
  emit(result)
}

main().catch((error) => {
  emit({ file, ok: false, errors: [`Runner-Absturz: ${error?.message ?? error}`], cases: [] })
})
