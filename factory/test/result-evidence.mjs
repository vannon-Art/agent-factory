// Der Statuspfad als Regel: `partial` braucht einen Eingang, Erkundung braucht
// einen Diff oder eine Messung, ein fehlendes Ergebnis ist `failed` und
// eskaliert. Reine Regeln plus eine echte Temp-DB fuer den Trace-Beleg.
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { removeTree } from './lib/tmp-cleanup.mjs'

const dir = mkdtempSync(path.join(tmpdir(), 'factory-result-'))
process.env.FACTORY_DB = path.join(dir, 'result.db')
process.env.FACTORY_WORKERS = '0'

const { missingInputProblem, measurementProblem, resultEvidenceProblem } = await import('../lib/domain/result-evidence.mjs')
const { blockedWritesOf, successfulWritesOf } = await import('../lib/orchestrator/prompt.mjs')
const { outcomeFor } = await import('../lib/orchestrator/turn/finish.mjs')
const { run, closeDb, withWorkspace } = await import('../lib/db.mjs')
const { readFileSync } = await import('node:fs')

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

const ws = path.join(dir, 'ws')
mkdirSync(ws, { recursive: true })
writeFileSync(path.join(ws, 'messung.txt'), 'kopf\ntreffer: 42\nende\n')
writeFileSync(path.join(ws, 'vorhanden.txt'), 'da\n')

const partial = (extra = {}) => ({
  role: 'code-researcher',
  status: 'partial',
  summary: 'Welcher Massstab gilt denn?',
  evidence: ['messung.txt:1'],
  board: { state: 'working', summary: 'Frage offen', openTasks: [], knownIssues: [], checked: ['orchestrator'], handoff: '' },
  ...extra,
})
const complete = (extra = {}) => ({
  role: 'code-researcher',
  status: 'complete',
  summary: 'Erkundung fertig.',
  evidence: ['messung.txt:1'],
  board: { state: 'done', summary: 'fertig', openTasks: [], knownIssues: [], checked: ['orchestrator'], handoff: '' },
  ...extra,
})

// 1. Freitextfrage als Abschluss: kein Eingang, kein partial.
ok('result.free_text_partial_rejected',
  /Freitextfrage ist kein Eingang/.test(String(missingInputProblem(partial(), { env: {} }))),
  String(missingInputProblem(partial(), { env: {} })))
ok('result.partial_kind_mismatch',
  /passt nicht zu kind/.test(String(missingInputProblem(partial({ missing_input: { kind: 'secret', id: 'TOKEN', check: 'file:vorhanden.txt' } }), { env: {}, root: ws }))),
  String(missingInputProblem(partial({ missing_input: { kind: 'secret', id: 'TOKEN', check: 'file:vorhanden.txt' } }), { env: {}, root: ws })))
ok('result.partial_bad_id',
  /kein Bezeichner/.test(String(missingInputProblem(partial({ missing_input: { kind: 'secret', id: '', check: 'env:TOKEN' } }), { env: {} }))))

// 2. Ein echter fehlender Schluessel ist ein zulaessiger Eingang.
const keyInput = partial({ missing_input: { kind: 'secret', id: 'DEPLOY_TOKEN', check: 'env:DEPLOY_TOKEN' } })
ok('result.real_missing_key_allowed', missingInputProblem(keyInput, { env: {} }) === null, String(missingInputProblem(keyInput, { env: {} })))
ok('result.present_key_rejects',
  /ist vorhanden/.test(String(missingInputProblem(keyInput, { env: { DEPLOY_TOKEN: 'x' } }))),
  String(missingInputProblem(keyInput, { env: { DEPLOY_TOKEN: 'x' } })))
const fileInput = partial({ missing_input: { kind: 'artifact', id: 'bericht', check: 'file:fehlt.txt' } })
ok('result.missing_artifact_allowed', missingInputProblem(fileInput, { root: ws }) === null)
ok('result.present_artifact_rejects', /ist vorhanden/.test(String(missingInputProblem(fileInput, { root: ws, exists: () => true }))))
const permissionInput = partial({ missing_input: { kind: 'permission', id: 'deploy', check: 'permission:deploy' } })
ok('result.missing_permission_allowed', missingInputProblem(permissionInput, { permissionKnown: () => false }) === null)
ok('result.present_permission_rejects', /liegt vor/.test(String(missingInputProblem(permissionInput, { permissionKnown: () => true }))))
const decisionInput = partial({ missing_input: { kind: 'decision', id: 'D-17', check: 'decision:D-17' } })
ok('result.present_decision_rejects', /liegt vor/.test(String(missingInputProblem(decisionInput, { decisionKnown: () => true }))))

// 3. Messung: Zahl, Einheit, Zeile. Ohne Zeile keine Messung.
ok('result.measurement_missing', /measurement fehlt/.test(String(measurementProblem(undefined, ws))))
ok('result.measurement_bad_source', /kein datei:zeile/.test(String(measurementProblem({ value: 42, unit: 'treffer', source: 'messung.txt' }, ws))))
ok('result.measurement_outside', /ausserhalb/.test(String(measurementProblem({ value: 42, unit: 'treffer', source: 'messung.txt:99' }, ws))))
ok('result.measurement_value_absent',
  /enthaelt 42 nicht/.test(String(measurementProblem({ value: 42, unit: 'treffer', source: 'messung.txt:1' }, ws))),
  String(measurementProblem({ value: 42, unit: 'treffer', source: 'messung.txt:1' }, ws)))
ok('result.measurement_valid',
  measurementProblem({ value: 42, unit: 'treffer', source: 'messung.txt:2' }, ws) === null,
  String(measurementProblem({ value: 42, unit: 'treffer', source: 'messung.txt:2' }, ws)))

// 4. Erkundung und Editor: Diff, Messung oder belegter Fund. Ein Befund, den
// eine Rolle ohne Schreibrecht liefert, ist ein Datei:Zeile — nicht zwingend
// eine Zahl. Die Behauptung ohne Beleg faellt weiter.
ok('result.exploration_without_result_failed',
  /Erkundung ohne Beleg/.test(String(resultEvidenceProblem(complete({ evidence: ['fehlt.txt:1'] }), { role: 'code-researcher', writes: 0, children: 0, root: ws }))),
  String(resultEvidenceProblem(complete({ evidence: ['fehlt.txt:1'] }), { role: 'code-researcher', writes: 0, children: 0, root: ws })))
ok('result.exploration_with_evidence_ok',
  resultEvidenceProblem(complete(), { role: 'code-searcher', writes: 0, children: 0, root: ws }) === null,
  'Fund als datei:zeile ist ein Ergebnis, auch ohne Diff')
ok('result.exploration_evidence_line_outside',
  /Erkundung ohne Beleg|ausserhalb/.test(String(resultEvidenceProblem(complete({ evidence: ['messung.txt:99'] }), { role: 'code-searcher', writes: 0, children: 0, root: ws }))),
  String(resultEvidenceProblem(complete({ evidence: ['messung.txt:99'] }), { role: 'code-searcher', writes: 0, children: 0, root: ws })))
ok('result.exploration_with_measurement_ok',
  resultEvidenceProblem(complete({ measurement: { value: 42, unit: 'treffer', source: 'messung.txt:2' } }), { role: 'code-researcher', writes: 0, children: 0, root: ws }) === null)
ok('result.exploration_with_diff_ok',
  resultEvidenceProblem(complete(), { role: 'code-researcher', writes: 1, children: 0, root: ws }) === null)
ok('result.editor_without_worktree_reports',
  resultEvidenceProblem(complete(), { role: 'editor', writes: 0, children: 0, root: ws, writable: false }) === null)
ok('result.editor_with_worktree_needs_diff',
  /keinen Diff/.test(String(resultEvidenceProblem(complete(), { role: 'editor', writes: 0, children: 0, root: ws, writable: true }))))
ok('result.editor_with_diff_ok',
  resultEvidenceProblem(complete(), { role: 'editor', writes: 2, children: 0, root: ws, writable: true }) === null)
ok('result.manager_with_child_ok',
  resultEvidenceProblem(complete(), { role: 'team-lead', writes: 0, children: 1, root: ws }) === null)
ok('result.review_role_not_touched',
  resultEvidenceProblem(complete({ verdict: 'pass', findings: [] }), { role: 'crosscheck', writes: 0, children: 0, root: ws }) === null)
ok('result.partial_skips_result_rule',
  resultEvidenceProblem(partial({ missing_input: { kind: 'secret', id: 'X', check: 'env:X' } }), { role: 'code-researcher', writes: 0, children: 0, root: ws }) === null)

// 5. Der Diff kommt aus dem Trace, nicht aus dem Bericht.
const at = new Date().toISOString()
const call = (id, werkzeug, ziel, okFlag, fehler = '') => run(
  'INSERT INTO events(at, type, data) VALUES (?, ?, ?)',
  at, 'tool.call', JSON.stringify({ jobId: id, role: 'editor', werkzeug, ziel, ok: okFlag, ...(fehler ? { fehler } : {}) }),
)
call('job-w1', 'write_file', 'a.txt', true)
call('job-w1', 'write_file', 'a.txt', true)
call('job-w1', 'replace_in_file', 'b.txt', true)
call('job-w1', 'write_file', 'c.txt', false)
call('job-w1', 'read_file', 'd.txt', true)
call('job-w2', 'write_file', 'fremd.txt', true)
const writes = successfulWritesOf('job-w1')
ok('result.trace_counts_real_writes', JSON.stringify(writes) === JSON.stringify(['a.txt', 'b.txt']), JSON.stringify(writes))
ok('result.trace_ignores_other_job', successfulWritesOf('job-unbekannt').length === 0)
// Ein korrigierter Editierfehler ist keine Guard-Sperre. Sonst scheitert ein
// Lauf, obwohl die Datei spaeter geschrieben wurde und die Tests gruen sind.
call('job-w3', 'replace_in_file', 'tests/x.py', false, 'oldString kommt in der Datei nicht vor')
call('job-w3', 'replace_in_file', 'tests/x.py', false, 'oldString kommt 2x vor; replaceAll oder eindeutigen Text waehlen')
call('job-w3', 'replace_in_file', 'tests/x.py', false, 'Werkzeug replace_in_file blockiert (fabrik-arbeitsbaum): Pfad ausserhalb des Fabrik-Arbeitsbaums')
call('job-w3', 'write_file', 'tests/x.py', false, 'Werkzeug write_file blockiert (rolle-werkzeug): cwd ausserhalb des Workspaces')
const blocked = blockedWritesOf('job-w3')
ok('result.trace_ignores_edit_input_errors',
  blocked.length === 2 && blocked.every((item) => /blockiert/.test(item.fehler)),
  JSON.stringify(blocked))
// Events leben im globalen Store. Ein Workspace-Job, der im Store seines
// Workspace laeuft, muss seine Schreibbelege trotzdem im globalen Stream sehen.
const workspaceWrites = withWorkspace('result-ws', () => successfulWritesOf('job-w1'))
ok('result.trace_counts_writes_in_workspace', JSON.stringify(workspaceWrites) === JSON.stringify(['a.txt', 'b.txt']), JSON.stringify(workspaceWrites))

// 6. Eskalation statt Block: Ein Battle nimmt dem Fehlschlag den Grabstein.
const noMission = outcomeFor({ contractError: 'kein Ergebnis', resultFailure: 'kein Diff und keine Messung', contractStatus: 'complete' })
ok('result.missing_result_failed', noMission.status === 'failed' && noMission.jobState === 'failed' && noMission.exit === 88 && noMission.error === 'kein Diff und keine Messung', JSON.stringify(noMission))
// 6b. Eine Rueckfrage ohne maschinellen Eingang ist kein Grabstein: der Job
// steht auf `partial` und wartet auf den Nutzer, statt als `failed` zu enden.
const question = outcomeFor({ contractError: 'status partial ohne Eingang', contractStatus: 'partial', needsInput: true })
ok('result.partial_without_input_waits_for_user',
  question.status === 'partial' && question.exit === 96 && question.jobState === 'complete_with_errors' && question.error === null,
  JSON.stringify(question))
const escalated = outcomeFor({ resultFailure: 'kein Diff und keine Messung', contractStatus: 'complete', battleStarted: true })
ok('result.escalation_keeps_failure', escalated.status === 'failed' && escalated.jobState === 'failed' && escalated.exit === 88 && escalated.error === 'kein Diff und keine Messung', JSON.stringify(escalated))
const both = outcomeFor({ resultFailure: 'x', contractError: 'y', contractStatus: 'complete', battleStarted: true })
ok('result.missing_result_keeps_priority', both.status === 'failed' && both.exit === 88 && both.error === 'x', JSON.stringify(both))

// 7. Verdrahtung im Status-/Vertragspfad, nicht nur im Missions-Gate.
const exchange = readFileSync(new URL('../lib/orchestrator/turn/exchange.mjs', import.meta.url), 'utf8')
ok('result.wired_in_contract_path',
  exchange.includes('missingInputProblem(turn.contract') && exchange.includes('resultEvidenceProblem(turn.contract') &&
  exchange.includes('turn.inputFailure = evidenceInput') && exchange.includes('|| turn.resultFailure || turn.inputFailure'),
  'exchange.mjs ruft beide Regeln im Contract-Pfad und trennt die Ausgaenge')
const finish = readFileSync(new URL('../lib/orchestrator/turn/finish.mjs', import.meta.url), 'utf8')
const escalateAt = finish.indexOf('await escalateResultFailure(turn)')
const outcomeAt = finish.indexOf('const outcome = computeOutcome(turn)')
ok('result.escalation_before_terminal', escalateAt > 0 && outcomeAt > escalateAt && finish.includes('escalateForJob(turn'), `${escalateAt} < ${outcomeAt}`)

closeDb()
removeTree(dir)
if (failed) {
  console.error(`${failed} Ergebnis-Pruefung(en) rot`)
  process.exit(1)
}
console.log('Ergebnis-Pruefungen gruen')
