// Skill `execution-evidence` als Skript: `passed` braucht Kommando und
// Exit-Code. `not_run` ist kein PASS, und Exit 0 mit Fehlerausgabe ist kein
// Nachweis.
import { asText, result, section, sections, tableRows, violation } from './_shared.mjs'

export const meta = {
  id: 'execution-evidence',
  file: 'factory/skill/execution-evidence.md',
  purpose: 'Belegte Ausfuehrung: Kommando, Exit-Code, Originalausgabe, Urteil.',
  roles: ['basher', 'test-agent', 'preflight', 'gate', 'runner'],
}

const STATUS = ['complete', 'partial', 'blocked']
const VERDICT = ['passed', 'failed', 'not_run', 'inconclusive']
const ERROR_OUTPUT = /\b(error|failed|failing|traceback|exception|cannot find|not found|✗)\b/i

export function run(input = {}) {
  const text = asText(input)
  const out = []
  const map = sections(text)
  const status = (section(map, 'Status').split(/\r?\n/)[0] || '').trim().replace(/`/g, '')
  if (!STATUS.includes(status)) out.push(violation('execution-evidence', 'status', `Status ${status || '(leer)'}`))
  const rows = tableRows(section(map, 'Geprüft', 'Geprueft'))
  const runs = []
  for (const [index, row] of rows.entries()) {
    const where = `geprueft[${index + 1}]`
    const command = String(row.kommando || '').trim()
    const exitRaw = String(row['exit-code'] || '').trim()
    const exit = Number(exitRaw)
    const runStatus = String(row.status || '').trim()
    if (!command) out.push(violation('execution-evidence', 'command', where))
    if (!exitRaw || !Number.isInteger(exit)) out.push(violation('execution-evidence', 'exit_code', `${where}: ${exitRaw || '(leer)'}`))
    if (!runStatus) out.push(violation('execution-evidence', 'run_status', where))
    if (exit === 0 && runStatus && !/completed|complete|ok/i.test(runStatus)) {
      out.push(violation('execution-evidence', 'exit_zero_not_success', `${where}: exit 0 aber ${runStatus}`))
    }
    runs.push({ command, exit: Number.isInteger(exit) ? exit : null, status: runStatus, source: row.quelle || '' })
  }
  const judge = (section(map, 'Urteil').split(/\r?\n/)[0] || '').trim().replace(/`/g, '')
  const verdict = (judge.match(new RegExp(`\\b(${VERDICT.join('|')})\\b`)) || [''])[0]
  if (!verdict) out.push(violation('execution-evidence', 'verdict', `Urteil ${judge || '(leer)'}`))
  const evidence = section(map, 'Beleg')
  if (verdict === 'passed') {
    if (!runs.length) out.push(violation('execution-evidence', 'passed_without_run', 'passed ohne Lauf'))
    if (runs.some((run) => run.exit === null)) out.push(violation('execution-evidence', 'passed_without_exit', 'Lauf ohne Exit-Code'))
    if (!evidence.trim()) out.push(violation('execution-evidence', 'passed_without_output', 'passed ohne Belegausgabe'))
    if (ERROR_OUTPUT.test(evidence)) {
      out.push(violation('execution-evidence', 'error_output', 'Beleg nennt Fehler trotz passed'))
    }
  }
  if (verdict === 'not_run' && runs.some((run) => run.exit !== null)) {
    out.push(violation('execution-evidence', 'not_run_with_exit', 'not_run mit Exit-Code'))
  }
  if (status === 'blocked' && !String(section(map, 'Einschränkungen', 'Einschraenkungen')).trim()) {
    out.push(violation('execution-evidence', 'limitations', 'blocked ohne Einschraenkung'))
  }
  const protocol = section(map, 'Vollständiges Protokoll', 'Vollstaendiges Protokoll')
  if (verdict === 'passed' && !protocol.trim()) {
    out.push(violation('execution-evidence', 'protocol', 'Protokollverweis fehlt'))
  }
  return result('execution-evidence', { status, verdict: verdict || null, runs }, out)
}
