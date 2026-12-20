// Bericht einer Lieferung: was wurde geaendert, warum, und was belegt es.
//
// Der Bericht ist kein Anhang, sondern Teil des Vertrags. Jede Datei im Patch
// braucht eine Begruendung, jeder Test einen echten Status und Beleg. Ein
// "complete" ohne bestandenen Test ist kein Ergebnis, sondern eine Behauptung.

export const DELIVERY_STATUSES = ['complete', 'complete_with_warnings', 'partial', 'blocked']
export const TEST_STATUSES = ['passed', 'failed', 'not_run']

const trimmed = (value) => (typeof value === 'string' ? value.trim() : '')

export function normalizeReport(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Bericht ungueltig: Objekt erwartet')
  const list = (value) => (Array.isArray(value) ? value : [])
  return {
    summary: trimmed(input.summary),
    changes: list(input.changes).map((entry) => ({
      file: trimmed(entry?.file),
      reason: trimmed(entry?.reason),
    })),
    tests: list(input.tests).map((entry) => ({
      name: trimmed(entry?.name),
      status: trimmed(entry?.status),
      evidence: trimmed(entry?.evidence),
    })),
    risks: list(input.risks).map((entry) => trimmed(entry)),
    nextActions: list(input.nextActions).map((entry) => trimmed(entry)),
  }
}

function summaryProblem(summary) {
  if (!summary) return 'summary fehlt'
  const words = summary.split(/\s+/).filter(Boolean)
  if (words.length < 3) return 'summary braucht mindestens drei Woerter'
  if (!/[.!?]$/.test(summary)) return 'summary braucht ein Satzzeichen am Ende'
  return null
}

function typeProblems(input) {
  const errors = []
  for (const key of ['changes', 'tests', 'risks', 'nextActions']) {
    if (input[key] !== undefined && !Array.isArray(input[key])) errors.push(`${key} muss eine Liste sein`)
  }
  return errors
}

function changeProblems(report, files) {
  const errors = []
  const expected = new Set(files)
  const seen = new Set()
  for (const change of report.changes) {
    if (!change.file) { errors.push('Aenderung ohne Datei'); continue }
    if (seen.has(change.file)) errors.push(`Aenderung doppelt genannt: ${change.file}`)
    seen.add(change.file)
    if (!expected.has(change.file)) errors.push(`Datei im Bericht, aber nicht im Patch: ${change.file}`)
    if (!change.reason) errors.push(`Begruendung fehlt fuer ${change.file}`)
  }
  for (const file of expected) {
    if (!seen.has(file)) errors.push(`Aenderung fehlt im Bericht: ${file}`)
  }
  return errors
}

function testProblems(report) {
  const errors = []
  report.tests.forEach((entry, index) => {
    const label = entry.name || `#${index + 1}`
    if (!entry.name) errors.push(`Testname fehlt bei Test ${index + 1}`)
    if (!TEST_STATUSES.includes(entry.status)) {
      errors.push(`Teststatus ungueltig bei ${label}: ${entry.status || 'leer'} (erlaubt: ${TEST_STATUSES.join(', ')})`)
    }
    if (!entry.evidence) errors.push(`Testbeleg fehlt fuer ${label}`)
  })
  return errors
}

// Baut den Bericht aus dem Turn-Vertrag: jede geaenderte Datei braucht eine
// echte Begruendung aus changeReasons; einen Standardtext erfindet der Bericht
// nicht. Tests werden uebernommen, nie erfunden.
export function buildReport(contract, files) {
  if (!contract || typeof contract !== 'object' || Array.isArray(contract)) {
    throw new Error('Bericht ungueltig: Vertrag fehlt oder ist kein Objekt')
  }
  if (!Array.isArray(files) || files.some((file) => typeof file !== 'string' || !file)) {
    throw new Error('Dateien ungueltig: Liste nicht-leerer Pfade erwartet')
  }
  const reasons = contract.changeReasons && typeof contract.changeReasons === 'object' && !Array.isArray(contract.changeReasons)
    ? contract.changeReasons
    : {}
  const changes = files.map((file) => {
    const reason = trimmed(reasons[file])
    if (!reason) {
      const error = new Error(`Begruendung fehlt fuer ${file} (changeReasons)`)
      error.code = 'change_reasons_missing'
      throw error
    }
    return { file, reason }
  })
  const tests = Array.isArray(contract.tests)
    ? contract.tests.map((entry) => ({
      name: trimmed(entry?.name),
      status: trimmed(entry?.status),
      evidence: trimmed(entry?.evidence),
    }))
    : []
  return {
    summary: typeof contract.summary === 'string' ? contract.summary : '',
    changes,
    tests,
    risks: [],
    nextActions: [],
  }
}

export function validateReport(input, { files = [], status } = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, errors: ['Bericht ungueltig: Objekt erwartet'] }
  }
  if (!Array.isArray(files) || files.some((file) => typeof file !== 'string' || !file)) {
    throw new Error('files ungueltig: Liste nicht-leerer Pfade erwartet')
  }
  const errors = typeProblems(input)
  const report = normalizeReport(input)
  const problem = summaryProblem(report.summary)
  if (problem) errors.push(problem)
  errors.push(...changeProblems(report, files))
  errors.push(...testProblems(report))
  for (const key of ['risks', 'nextActions']) {
    if (report[key].some((entry) => !entry)) errors.push(`${key} enthaelt leere Eintraege`)
  }
  if (status !== undefined) {
    if (!DELIVERY_STATUSES.includes(status)) errors.push(`Lieferstatus ungueltig: ${status}`)
    else if (status === 'complete' && files.length > 0
      && !report.tests.some((entry) => entry.status === 'passed')) {
      errors.push('Status complete verlangt mindestens einen bestandenen Test')
    }
  }
  return { ok: errors.length === 0, errors }
}
