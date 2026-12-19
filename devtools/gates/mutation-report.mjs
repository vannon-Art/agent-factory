// Persistenter Report des Mutations-Gates: zaehlt nur echte Status aus den
// Ergebnissen, nie Wunschwerte. Ein falscher Report-Pfad darf nie still gruen
// enden. Getrennt vom Gate, damit dessen Ablauflogik unter der Zeilengrenze
// bleibt.
import fs from 'node:fs'
import path from 'node:path'

export const REPORT_SCHEMA = 'factory.mutation-report.v1'

export function buildReport(result, { now = new Date(), argv = process.argv.slice(2) } = {}) {
  const results = Array.isArray(result?.results) ? result.results : []
  const counts = { killed: 0, survived: 0, invalid: 0, error: 0 }
  for (const entry of results) {
    if (entry && Object.hasOwn(counts, entry.status)) counts[entry.status] += 1
  }
  const fatal = typeof result?.fatal === 'string' && result.fatal ? result.fatal : null
  const ok = result?.ok === true && !fatal && results.length > 0 && counts.killed === results.length
  const generatedAt = now instanceof Date ? now.toISOString() : new Date(now).toISOString()
  const manifests = [...new Set(results.map((entry) => entry?.manifest).filter(Boolean))].sort()
  const args = Array.isArray(argv) ? argv.map(String) : []
  return {
    schema: REPORT_SCHEMA,
    generatedAt,
    command: ['node', 'devtools/gates/mutation-gate.mjs', ...args].join(' '),
    argv: args,
    ok,
    exitCode: ok ? 0 : 1,
    fatal,
    totals: {
      total: results.length,
      killed: counts.killed,
      survived: counts.survived,
      invalid: counts.invalid,
      error: counts.error,
    },
    manifests,
    results,
  }
}

export function parseReportArg(argv) {
  const args = Array.isArray(argv) ? argv.map(String) : []
  const index = args.indexOf('--report')
  if (index === -1) return { path: '', error: '' }
  const value = args[index + 1]
  if (typeof value !== 'string' || !value.trim() || value.trim().startsWith('--')) {
    return { path: '', error: '--report verlangt einen Dateipfad.' }
  }
  return { path: value, error: '' }
}

export function writeReport(file, report) {
  if (typeof file !== 'string' || !file.trim()) throw new Error('Report-Pfad fehlt.')
  if (!report || typeof report !== 'object') throw new Error('Report-Inhalt fehlt.')
  const target = path.resolve(file)
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.writeFileSync(target, `${JSON.stringify(report, null, 2)}\n`, 'utf8')
  return target
}
