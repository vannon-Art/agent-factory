// Test-API der neuen Suite: klein, streng, ohne Skip.
// Jeder Fall hat eine stabile ID; jede Testdatei nominiert ihre Pflichtfaelle
// ueber `export const required = [...]`. Faellt ein Pflichtfall weg, wird die
// Datei rot statt still gruen.

const registry = { cases: [], duplicates: [], closed: false }

export class AssertionError extends Error {
  constructor(message) {
    super(message)
    this.name = 'AssertionError'
  }
}

export function test(id, fn) {
  if (registry.closed) throw new Error('Testregistrierung ist nach dem Start gesperrt')
  if (typeof id !== 'string' || !id.trim()) throw new Error('test(id, fn): id fehlt oder ist leer')
  if (typeof fn !== 'function') throw new Error(`test(${id}): fn fehlt`)
  if (registry.cases.some((entry) => entry.id === id)) registry.duplicates.push(id)
  registry.cases.push({ id, fn })
}

function show(value) {
  if (typeof value === 'string') return JSON.stringify(value)
  if (typeof value === 'undefined') return 'undefined'
  if (typeof value === 'function') return '[Function]'
  try {
    const text = JSON.stringify(value)
    return typeof text === 'string' ? text : String(value)
  } catch {
    return String(value)
  }
}

function deepEq(a, b, seen = new Map()) {
  if (Object.is(a, b)) return true
  if (typeof a !== typeof b) return false
  if (a === null || b === null || typeof a !== 'object') return false
  if (a instanceof Date || b instanceof Date) {
    return a instanceof Date && b instanceof Date && a.getTime() === b.getTime()
  }
  if (Array.isArray(a) !== Array.isArray(b)) return false
  if (seen.get(a) === b) return true
  seen.set(a, b)
  if (Array.isArray(a)) {
    if (a.length !== b.length) return false
    return a.every((entry, index) => deepEq(entry, b[index], seen))
  }
  const keysA = Object.keys(a)
  const keysB = Object.keys(b)
  if (keysA.length !== keysB.length) return false
  return keysA.every((key) => Object.prototype.hasOwnProperty.call(b, key) && deepEq(a[key], b[key], seen))
}

const prefix = (message) => (message ? `${message}: ` : '')

export function eq(actual, expected, message) {
  if (!deepEq(actual, expected)) {
    throw new AssertionError(`${prefix(message)}erwartet ${show(expected)}, erhalten ${show(actual)}`)
  }
}

export function ok(value, message) {
  if (!value) throw new AssertionError(message || `erwartet wahr, erhalten ${show(value)}`)
}

export function notOk(value, message) {
  if (value) throw new AssertionError(message || `erwartet falsch, erhalten ${show(value)}`)
}

export function includes(haystack, needle, message) {
  let found
  if (typeof haystack === 'string') found = haystack.includes(String(needle))
  else if (Array.isArray(haystack)) found = haystack.some((entry) => deepEq(entry, needle))
  else throw new AssertionError(`includes: weder String noch Array (${show(haystack)})`)
  if (!found) {
    throw new AssertionError(`${prefix(message)}${show(haystack)} enthaelt nicht ${show(needle)}`)
  }
}

export function match(text, regex, message) {
  if (!(regex instanceof RegExp)) throw new AssertionError('match: Regex fehlt')
  if (!regex.test(String(text))) {
    throw new AssertionError(`${prefix(message)}${show(String(text))} passt nicht auf ${regex}`)
  }
}

function checkPattern(error, pattern) {
  if (!pattern) return
  const message = String(error?.message ?? error)
  const hit = pattern instanceof RegExp ? pattern.test(message) : message.includes(String(pattern))
  if (!hit) throw new AssertionError(`Fehlermeldung ${show(message)} passt nicht auf ${String(pattern)}`)
}

export function throws(fn, pattern) {
  let threw = false
  let error
  try {
    fn()
  } catch (caught) {
    threw = true
    error = caught
  }
  if (!threw) throw new AssertionError('erwartet ein Fehler, aber die Funktion kehrte zurueck')
  checkPattern(error, pattern)
  return error
}

export async function rejects(promise, pattern) {
  if (!promise || typeof promise.then !== 'function') {
    throw new AssertionError('rejects: erwartet ein Promise')
  }
  let threw = false
  let error
  try {
    await promise
  } catch (caught) {
    threw = true
    error = caught
  }
  if (!threw) throw new AssertionError('erwartet eine Ablehnung, aber das Promise wurde erfuellt')
  checkPattern(error, pattern)
  return error
}

// Nur fuer den Kindprozess (tests/helpers/run-file.mjs): Register lesen.
export function __collect() {
  return { cases: registry.cases.slice(), duplicates: registry.duplicates.slice() }
}

// Nur fuer den Kindprozess: alle Faelle nacheinander ausfuehren.
export async function __runAll() {
  registry.closed = true
  const results = []
  for (const entry of registry.cases) {
    try {
      await entry.fn()
      results.push({ id: entry.id, ok: true })
    } catch (error) {
      const text = String(error?.message ?? error)
      results.push({ id: entry.id, ok: false, error: text, stack: String(error?.stack ?? '').split('\n').slice(0, 4).join('\n') })
    }
  }
  return results
}
