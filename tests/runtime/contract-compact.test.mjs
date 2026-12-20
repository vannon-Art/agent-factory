// Pflichtfall fuer das Kontext-Sparen am Vertrag: die Prompt-Vorgabe verlangt
// kompaktes JSON, und die mechanische Normalisierung entschaerft Textwerte
// (doppelte Leerzeichen, Zeilenumbrueche), ohne Zahlen, Wahrheitswerte oder
// Struktur anzutasten.
import { test, eq, ok } from '../helpers/harness.mjs'
import { compactContractValue, compactText, extractContract } from '../../factory/runtime/contract-extract.mjs'
import { CONTRACT_RULES } from '../../factory/runtime/turn.mjs'

export const required = ['runtime.contract_compact.normalization_and_rule']

test('runtime.contract_compact.normalization_and_rule', () => {
  ok(CONTRACT_RULES.includes('kompakt'), 'Prompt verlangt kompaktes JSON')
  ok(CONTRACT_RULES.includes('eine Zeile'), 'Prompt verlangt eine Zeile')
  ok(CONTRACT_RULES.includes('keine Einrueckung'), 'Prompt verbietet Einrueckung')
  eq(compactText('  a   b\n\nc  '), 'a b c')
  eq(compactText(42), 42)
  const raw = {
    role: 'editor',
    status: 'complete',
    summary: 'Zeile eins.\n\nZeile   zwei.',
    evidence: ['  pfad/a.js:12 —\n   Beleg  ', { path: 'x', note: ' ein\n zwei ' }],
    board: { state: 'done', summary: 'Fertig\n.', openTasks: [], knownIssues: [], checked: ['a', ' b '], handoff: ' Naechste\tSchritte ' },
    tests: [{ name: 'unit', status: 'passed', evidence: 'exit 0\n' }],
    weight: 3,
    ok: true,
    missing: null,
  }
  const compact = compactContractValue(raw)
  eq(compact.summary, 'Zeile eins. Zeile zwei.')
  eq(compact.evidence, ['pfad/a.js:12 — Beleg', { path: 'x', note: 'ein zwei' }])
  eq(compact.board.summary, 'Fertig .')
  eq(compact.board.checked, ['a', 'b'])
  eq(compact.board.handoff, 'Naechste Schritte')
  eq(compact.tests[0].evidence, 'exit 0')
  eq(compact.weight, 3)
  eq(compact.ok, true)
  eq(compact.missing, null)
  ok(compact.summary.length < raw.summary.length + 8, 'Normalisierung verkleinert den Text')
  const parsed = extractContract('{"role":"editor","status":"complete","summary":"Kurz und   knapp.","board":{"state":"done","summary":"Fertig.","openTasks":[],"knownIssues":[],"checked":[],"handoff":""}}')
  eq(compactContractValue(parsed).summary, 'Kurz und knapp.')
})
