// Der Vertrag gegen den Pruefer: jedes Pflichtfeld aus `contracts/output.json`
// muss im Pruefer eine Entsprechung haben. `purpose` stand seit immer im
// Katalog und wurde nie gelesen — ein Plan-Schritt ohne Zweck bestand jede
// Abnahme. Diese Suite prueft die Regel, nicht nur das eine Feld: sie baut die
// Schritt-Felder aus dem Katalog und verlangt fuer jedes ein FAIL.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { planProblem, planStepFields, validateContract } from '../lib/domain/contract.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const SCHEMA = JSON.parse(readFileSync(path.join(ROOT, 'factory', 'contracts', 'output.json'), 'utf8'))

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

const step = (extra = {}) => ({
  id: 'implement:api',
  title: 'API bauen',
  purpose: 'Der Endpunkt antwortet mit 202 und der Job-ID.',
  depends_on: [],
  expected_result: 'POST /api/x liefert 202.',
  acceptance: 'Test x-api ist gruen.',
  ...extra,
})
const plan = (patch = {}) => ({ steps: [step(patch)] })
const stages = SCHEMA.planStages

// --- 1. purpose: fehlt, leer, vorhanden -------------------------------------
const missing = planProblem(plan({ purpose: undefined }), stages)
ok('plan.purpose_required',
  typeof missing === 'string' && missing.includes('plan.steps[0].purpose'),
  missing || 'kein Fehler')

const blank = planProblem(plan({ purpose: '   ' }), stages)
ok('plan.purpose_not_blank',
  typeof blank === 'string' && blank.includes('plan.steps[0].purpose'),
  blank || 'kein Fehler')

ok('plan.purpose_ok', planProblem(plan(), stages) === null, planProblem(plan(), stages) || 'gueltig')

// --- 2. Jedes Feld, das der Katalog nennt, ist geprueft ----------------------
const fields = planStepFields()
const ungeprueft = fields.filter((field) => {
  if (field === 'id') return !String(planProblem(plan({ id: ' ' }), stages)).includes('.id')
  return !String(planProblem(plan({ [field]: undefined }), stages)).includes(field)
})
ok('plan.catalog_fields_enforced',
  ungeprueft.length === 0,
  `${fields.length} Felder aus dem Katalog: ${fields.join(', ')}${ungeprueft.length ? ` · ungeprueft: ${ungeprueft.join(', ')}` : ''}`)

// Die Regel muss auch fuer ein Feld gelten, das erst morgen im Katalog steht:
// sonst waere sie eine Liste im Code und keine Regel aus dem Vertrag.
const extended = planProblem(plan(), stages, [...fields, 'rollback'])
ok('plan.new_catalog_field_enforced',
  typeof extended === 'string' && extended.includes('rollback'),
  extended || 'neues Feld blieb ungeprueft')

// Der Katalog-Cache darf nicht bis zum Prozessende gelten: aendert sich die
// Datei im laufenden Prozess, muss der naechste Aufruf die neue Liste lesen.
const tmp = mkdtempSync(path.join(os.tmpdir(), 'catalog-'))
const catalogFile = path.join(tmp, 'output.json')
writeFileSync(catalogFile, JSON.stringify({ ...SCHEMA, plan: { ...SCHEMA.plan, step: { ...SCHEMA.plan.step, rollback: 'string' } } }))
const firstRead = planStepFields(catalogFile)
writeFileSync(catalogFile, JSON.stringify({ ...SCHEMA, plan: { ...SCHEMA.plan, step: { ...SCHEMA.plan.step, rollback: 'string', retry: 'string' } } }))
const secondRead = planStepFields(catalogFile)
ok('plan.catalog_cache_invalidates',
  firstRead.includes('rollback') && !firstRead.includes('retry') && secondRead.includes('retry'),
  `${firstRead.length} -> ${secondRead.length} Felder`)
rmSync(tmp, { recursive: true, force: true })

const unknownStage = planProblem({ steps: [step({ id: 'deploy:api' })] }, stages)
ok('plan.stage_prefix_known',
  typeof unknownStage === 'string' && unknownStage.includes('deploy'),
  unknownStage || 'unbekannte Stufe passierte')

// --- 2b. Stufenrang: ein Schritt darf nur auf fruehere oder gleiche Stufe zeigen.
// nextStage laeuft nur vorwaerts; eine Rueckwaerts-Abhaengigkeit ist im
// Executor nie bereit und blockierte die Mission erst im Advance, statt im
// Contract abgelehnt zu werden.
const backward = planProblem({
  steps: [
    step({ id: 'implement:a', depends_on: ['harden:b'] }),
    step({ id: 'harden:b', depends_on: [] }),
  ],
}, stages)
ok('plan.backward_stage_dep_rejected',
  typeof backward === 'string' && backward.includes('implement:a') && backward.includes('harden:b'),
  backward || 'Rueckwaerts-Abhaengigkeit passierte')

const forward = planProblem({
  steps: [
    step({ id: 'implement:a', depends_on: [] }),
    step({ id: 'harden:b', depends_on: ['implement:a'] }),
  ],
}, stages)
ok('plan.forward_stage_dep_ok', forward === null, forward || 'gueltig')

const sameStage = planProblem({
  steps: [
    step({ id: 'implement:a', depends_on: [] }),
    step({ id: 'implement:b', depends_on: ['implement:a'] }),
  ],
}, stages)
ok('plan.same_stage_dep_ok', sameStage === null, sameStage || 'gueltig')

// Ohne Praefix gehoert der Schritt zur Implementierung (DEFAULT_STEP_STAGE):
// er darf nicht von harden abhaengen, harden darf von ihm abhaengen.
const noPrefixBackward = planProblem({
  steps: [
    step({ id: 'api', depends_on: ['harden:fix'] }),
    step({ id: 'harden:fix', depends_on: [] }),
  ],
}, stages)
const noPrefixForward = planProblem({
  steps: [
    step({ id: 'api', depends_on: [] }),
    step({ id: 'harden:fix', depends_on: ['api'] }),
  ],
}, stages)
ok('plan.no_prefix_counts_as_implement',
  typeof noPrefixBackward === 'string' && noPrefixBackward.includes('api') && noPrefixForward === null,
  `${noPrefixBackward || 'kein Fehler'} · vorwaerts: ${noPrefixForward || 'gueltig'}`)

// --- 3. Befunde: Vokabular ist nicht Pflicht ---------------------------------
const baseContract = (patch = {}) => ({
  version: 1,
  role: 'red-team',
  status: 'complete',
  summary: 'Review gelaufen',
  evidence: ['factory/README.md:1'],
  verdict: 'pass_with_notes',
  findings: [{ id: 'F1', severity: 'high', problem: 'X ist offen', required_correction: 'X schliessen' }],
  independence: {
    reviewerModel: 'm-review',
    reviewerProvider: 'p-review',
    submitterModel: 'm-submit',
    submitterProvider: 'p-submit',
  },
  board: { state: 'working', summary: 'ok', openTasks: [], knownIssues: [], checked: ['orchestrator'], handoff: 'fertig' },
  ...patch,
})
ok('findings.valid_contract',
  validateContract(SCHEMA, 'red-team', baseContract()) === null,
  validateContract(SCHEMA, 'red-team', baseContract()) || 'gueltig')

const ohneProblem = validateContract(SCHEMA, 'red-team', baseContract({ findings: [{ severity: 'high' }] }))
ok('findings.problem_required',
  typeof ohneProblem === 'string' && ohneProblem.includes('findings[0].problem'),
  ohneProblem || 'Befund ohne Aussage passierte')

ok('findings.required_from_catalog',
  Array.isArray(SCHEMA.findingRequired) && SCHEMA.findingRequired.includes('problem'),
  `findingRequired=${JSON.stringify(SCHEMA.findingRequired)}`)

// --- 4. Ein Feld, das der Katalog verlangt, wird generisch geprueft ---------
const extendedSchema = { ...SCHEMA, required: { ...SCHEMA.required, ticket: { type: 'string', minLength: 1 } } }
const ohneTicket = validateContract(extendedSchema, 'red-team', baseContract())
ok('required.new_field_enforced',
  typeof ohneTicket === 'string' && ohneTicket.includes('ticket'),
  ohneTicket || 'neues Pflichtfeld blieb ungeprueft')

// --- 5. Zwei Listen derselben Stufen ---------------------------------------
const stagePlanIds = (SCHEMA.stagePlan || []).map((entry) => entry.id)
ok('catalog.plan_stages_match_stage_plan',
  stagePlanIds.length === SCHEMA.planStages.length && stagePlanIds.every((id, index) => SCHEMA.planStages[index] === id),
  `planStages=${SCHEMA.planStages.join(', ')} · stagePlan=${stagePlanIds.join(', ')}`)

if (failed) {
  console.error(`${failed} Vertrags-Pruefung(en) rot`)
  process.exit(1)
}
console.log('Vertrag und Pruefer nennen dieselben Pflichtfelder')
