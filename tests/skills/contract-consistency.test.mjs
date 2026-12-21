// Pflichtfaelle gegen Legacy-Widersprueche in der Skill-Bibliothek: Die
// Markdown-Skills werden in den Systemprompt injiziert und muessen denselben
// JSON-Ergebnisvertrag verlangen wie die Runtime. Kein altes CONTRACT:-Format,
// kein Markdown-Ergebnisformat, kein unvollstaendiges Review-Schema.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk, includes } from '../helpers/harness.mjs'
import { CHAIN_FIELDS, PLAN_FIELDS, validateContract } from '../../factory/core/contract.mjs'
import { CONTRACT_RULES } from '../../factory/runtime/turn.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const LIBRARY = path.join(ROOT, 'factory/skill')

export const required = [
  'skills.consistency.output_contract_json_only',
  'skills.consistency.unified_diff_json_write_file',
  'skills.consistency.adversarial_review_full_contract',
  'skills.consistency.evidence_and_acceptance_json',
  'skills.consistency.task_dossier_json_statuses',
  'skills.consistency.legacy_markers_gone',
  'skills.consistency.specialized_skills_envelope',
  'skills.consistency.plan_fields_match_validator',
]

const read = (name) => fs.readFileSync(path.join(LIBRARY, name), 'utf8')
const flat = (text) => text.replace(/\s+/g, ' ')

function markdownFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) markdownFiles(full, out)
    else if (entry.isFile() && entry.name.endsWith('.md')) out.push(full)
  }
  return out
}

const CONTRACT_FIELDS = ['`role`', '`status`', '`summary`', '`evidence`', '`board`']

test('skills.consistency.output_contract_json_only', () => {
  const text = read('output-contract.md')
  const normalized = flat(text)
  includes(normalized, 'genau einem JSON-Objekt (Ergebnisvertrag)')
  for (const field of CONTRACT_FIELDS) includes(text, field)
  includes(text, 'complete_with_warnings')
  includes(text, 'changeReasons')
  includes(text, 'tests')
  includes(text, '`board` ist Pflicht')
  notOk(text.includes('CONTRACT:'))
  notOk(text.includes('contractRetries'))
  notOk(text.includes('factory/contracts/output.json'))
})

test('skills.consistency.unified_diff_json_write_file', () => {
  const text = read('unified-diff.md')
  includes(flat(text), 'genau einem JSON-Objekt (Ergebnisvertrag)')
  includes(text, 'write_file')
  includes(text, 'changeReasons')
  includes(text, 'tests')
  includes(text, 'Unified Diff')
  notOk(text.includes('## Ergebnis'))
  notOk(text.includes('## Unified Diff'))
  notOk(text.includes('Keine vollständigen Dateien statt Diffs'))
})

test('skills.consistency.adversarial_review_full_contract', () => {
  const text = read('adversarial-review.md')
  includes(flat(text), 'genau einem JSON-Objekt (Ergebnisvertrag)')
  includes(text, '"role": "ROLLENNAME"')
  includes(text, '"status": "complete"')
  includes(text, '"evidence"')
  includes(text, '"board"')
  includes(text, '"verdict"')
  includes(text, '"findings"')
  includes(text, '`findings: []`')
  includes(text, 'kein Fehler')
  notOk(text.includes('{\n  "status": "complete",\n  "verdict"'))
})

test('skills.consistency.evidence_and_acceptance_json', () => {
  const names = [
    'execution-evidence.md', 'acceptance-contract.md', 'evidence-report.md',
    'context-compression.md', 'context-map.md', 'cross-source-synthesis.md',
  ]
  for (const name of names) {
    const text = read(name)
    const normalized = flat(text)
    includes(normalized, 'genau einem JSON-Objekt (Ergebnisvertrag)', name)
    for (const field of CONTRACT_FIELDS) includes(text, field, `${name}: ${field}`)
    notOk(/## (Status|Geprüft|Antwort|Belegt|Abnahmestatus|Kriterien|Verdichteter Kontext|Dateikarte)\b/.test(text), `${name} nutzt kein altes Markdown-Format`)
  }
  const evidence = read('execution-evidence.md')
  includes(evidence, '`tests`')
  includes(evidence, 'not_run')
  includes(evidence, 'blockedReason')
  notOk(evidence.includes('| Quelle | Kommando |'))
  const acceptance = read('acceptance-contract.md')
  includes(acceptance, '`scope` und `acceptance`')
  includes(acceptance, '`tests`')
  includes(acceptance, '`not_run`')
})

test('skills.consistency.task_dossier_json_statuses', () => {
  const text = read('task-dossier.md')
  includes(flat(text), 'genau einem JSON-Objekt (Ergebnisvertrag)')
  for (const field of CONTRACT_FIELDS) includes(text, field)
  includes(text, '`complete_with_warnings`')
  includes(text, '`partial`')
  includes(text, '`blocked`')
  includes(text, '`blockedReason`')
  notOk(text.includes('# Arbeitspaket:'))
  notOk(text.includes('`ready`'))
})

test('skills.consistency.legacy_markers_gone', () => {
  const markers = ['CONTRACT:', 'contractRetries', 'factory/contracts/output.json', '## Unified Diff', '## Ergebnis']
  const files = markdownFiles(LIBRARY)
  ok(files.length >= 22, `Skill-Bibliothek hat ${files.length} Markdown-Dateien`)
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8')
    for (const marker of markers) {
      notOk(text.includes(marker), `${path.basename(file)} enthaelt Legacy-Marker ${JSON.stringify(marker)}`)
    }
  }
})

// Drift-Waechter: Was der Validator im plan verlangt, muessen CONTRACT_RULES,
// Orchestrator-Prompt, Skill und output.json ausdruecklich nennen.
test('skills.consistency.plan_fields_match_validator', () => {
  const step = { id: 'a', title: 'A', purpose: 'Z', expected_result: 'E', acceptance: 'A', depends_on: [] }
  const base = {
    role: 'orchestrator', status: 'complete', summary: 'Plan steht.', evidence: ['Lage gelesen'],
    scope: 'Projekt planen', acceptance: 'Schritte und Tests stehen',
    board: { state: 'working', summary: 'Plan', openTasks: [], knownIssues: [], checked: [], handoff: '' },
  }
  const errorsOf = (plan) => validateContract({ ...base, plan }, { role: 'orchestrator' }).errors
  const missingPlan = errorsOf({ steps: [step] }).map((entry) => entry.field).filter((field) => field?.startsWith('plan.'))
  const planFields = [...new Set(missingPlan.map((field) => field.replace(/^plan\./, '')))].sort()
  const chainErrors = [
    ...errorsOf({ steps: [step], tests: ['x'], chain: [{ role: 'thinker' }] }),
    ...errorsOf({ steps: [step], tests: ['x'], chain: [{ perspective: 'Struktur', contribution: 'x' }] }),
  ]
  const chainFields = [...new Set(chainErrors
    .map((entry) => entry.field)
    .filter((field) => /^plan\.chain\[\d+\]\./.test(field || ''))
    .map((field) => field.split('.').at(-1)))].sort()
  eq(planFields, [...PLAN_FIELDS].filter((name) => name !== 'steps').sort(), 'Validator-Pflichtfelder ausser steps')
  eq(chainFields, [...CHAIN_FIELDS].sort(), 'Validator-Pflichtfelder je Perspektive')
  const sources = {
    CONTRACT_RULES,
    'orchestrator.txt': fs.readFileSync(path.join(ROOT, 'factory/roles/orchestrator.txt'), 'utf8'),
    'output-contract.md': read('output-contract.md'),
  }
  for (const [name, text] of Object.entries(sources)) {
    for (const field of [...planFields, ...chainFields]) {
      ok(new RegExp(`\\b${field}\\b`).test(text), `${name} nennt Pflichtfeld ${field} nicht`)
    }
    const flatText = text.replace(/\s+/g, ' ')
    includes(flatText, 'plan.tests', `${name}: plan.tests fehlt`)
    includes(flatText, 'plan.chain', `${name}: plan.chain fehlt`)
    ok(/role\s*,\s*perspective\s*,\s*contribution/.test(flatText), `${name}: {role, perspective, contribution} fehlt`)
  }
  const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'factory/contracts/output.json'), 'utf8'))
  eq(catalog.plan.required, [...PLAN_FIELDS], 'output.json plan.required muss die Validator-Felder spiegeln')
  eq(catalog.plan.chain.fields, [...CHAIN_FIELDS], 'output.json plan.chain.fields muss CHAIN_FIELDS spiegeln')
  ok(Array.isArray(catalog.plan.chain.example) && catalog.plan.chain.example.length >= 2)
  for (const entry of catalog.plan.chain.example) {
    for (const field of CHAIN_FIELDS) ok(typeof entry[field] === 'string' && entry[field].trim(), `output.json Beispiel fehlt ${field}`)
  }
  const planFromCatalog = { steps: [step], tests: ['Testfall'], chain: catalog.plan.chain.example }
  ok(validateContract({ ...base, plan: planFromCatalog }, { role: 'orchestrator' }).ok, 'Katalog-Beispiel muss den Validator bestehen')
})

test('skills.consistency.specialized_skills_envelope', () => {
  const expected = {
    'paths-only.md': '"paths"',
    'search-hits.md': '"hits"',
    'export-inventory.md': '"modules"',
    'function-graph.md': '"nodes"',
  }
  for (const [name, field] of Object.entries(expected)) {
    const text = read(name)
    includes(text, '"role": "ROLLENNAME"', name)
    includes(text, '"status": "complete"', name)
    includes(text, '"board": {', name)
    includes(text, '"evidence": [', name)
    includes(text, field, name)
  }
  const daemon = read('factory-daemon/SKILL.md')
  includes(daemon, 'provider.resolved')
  includes(daemon, 'keyEnv')
  includes(daemon, 'Kandidaten')
})
