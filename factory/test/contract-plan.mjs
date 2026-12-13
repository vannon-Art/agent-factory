// Plan- und Laufzeit-Contract sind zwei Aussagen ueber dieselben Stufen.
// Dieser Test haelt sie zusammen: die Stufenfolge aus `mission/stages.mjs`
// (Laufzeit) gegen `stagePlan`/`planStages` (Plan), die Rollen gegen den
// Prompt, den die Stufe tatsaechlich bekommt, und die fuenf Rollen-Templates
// gegen den Contract-Gate. Kein Daemon, keine DB.
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { MISSION_STAGES, promptFor } from '../lib/mission/stages.mjs'
import { roleTemplate, validateContract } from '../lib/domain/contract.mjs'
import { clearContractCatalogCache, contractFailureContext, loadContractCatalog } from '../lib/domain/project-contract.mjs'

const schema = JSON.parse(readFileSync(new URL('../contracts/output.json', import.meta.url), 'utf8'))
const results = []
const ok = (name, condition, detail = '') => {
  results.push({ name, ok: Boolean(condition) })
  console.log(`${condition ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`)
}

const stageIds = MISSION_STAGES.map((stage) => stage.id)

// (a) Plan steht in derselben Reihenfolge wie die Laufzeit.
ok('stageplan.ids_match_runtime', JSON.stringify(schema.stagePlan.map((stage) => stage.id)) === JSON.stringify(stageIds),
  JSON.stringify(schema.stagePlan.map((stage) => stage.id)))
ok('stageplan.planstages_are_ids', JSON.stringify(schema.planStages) === JSON.stringify(stageIds), JSON.stringify(schema.planStages))
ok('stageplan.every_stage_has_purpose', schema.stagePlan.every((stage) => typeof stage.purpose === 'string' && stage.purpose.trim().length > 10))

// (b) Die Rollen im Plan sind die Rollen, die der Stufenprompt nennt. Der
// Prompt ist die Laufzeitquelle; damit prueft der Test Verhalten, nicht eine
// zweite Kopie der Liste.
const mission = { id: 'contract-plan', goal: 'Contract-Test' }
for (let index = 0; index < MISSION_STAGES.length; index += 1) {
  const stage = schema.stagePlan[index]
  const prompt = promptFor(mission, index)
  const line = prompt.split('\n').find((entry) => entry.startsWith('Rollen fuer diese Stufe')) || ''
  const listed = line.includes(': keine (Gate-Stufe)') ? [] : line.replace(/^[^:]*:\s*/, '').replace(/\.$/, '').split(', ').filter(Boolean)
  ok(`stageplan.roles_match_prompt:${stage.id}`, JSON.stringify(stage.roles) === JSON.stringify(listed), `plan=${JSON.stringify(stage.roles)} prompt=${JSON.stringify(listed)}`)
}

// (b2) Die Arbeitsform steht im Prompt und ist keine zweite Stufenliste.
const shapedPrompt = promptFor({ id: 'contract-shape', goal: 'Kleine Aenderung', work_shape: 'small' }, 0)
ok('stageplan.work_shape_in_prompt', shapedPrompt.includes('ARBEITSFORM: small') && /1-3 Schritte/.test(shapedPrompt))

// (c) Jede der fuenf Rollen hat ein Template mit Scope und Abnahme.
const roles = Object.keys(schema.requiredByRole)
ok('roles.five', roles.length === 5, roles.join(', '))
for (const role of roles) {
  const template = roleTemplate(role, schema)
  ok(`role.template:${role}`, Boolean(template) &&
    typeof template.scope === 'string' && template.scope.trim().length > 0 &&
    typeof template.acceptance === 'string' && template.acceptance.trim().length > 0,
    template ? '' : 'fehlt')
}

// (d) Aus jedem Template laesst sich ein gueltiger Contract bauen.
for (const role of roles) {
  const template = roleTemplate(role, schema)
  const contract = {
    role,
    status: 'complete',
    summary: template.summary,
    evidence: template.evidence,
    scope: template.scope,
    acceptance: template.acceptance,
    board: template.board,
  }
  const problem = validateContract(schema, role, contract, [])
  ok(`role.template_valid:${role}`, problem === null, String(problem))
}

// (e) Ein kaputtes Template faellt am Gate auf, nicht erst im Lauf.
const broken = JSON.parse(JSON.stringify(schema))
delete broken.requiredByRole.thinker.template.acceptance
const template = roleTemplate('thinker', schema)
const withBrokenTemplate = validateContract(broken, 'thinker', {
  role: 'thinker', status: 'complete', summary: template.summary, evidence: [], scope: template.scope,
  acceptance: template.acceptance, board: template.board,
}, [])
ok('role.template_missing_acceptance_rejected', /Rollen-Template fuer thinker ohne acceptance/.test(String(withBrokenTemplate)), String(withBrokenTemplate))

const emptyTemplate = JSON.parse(JSON.stringify(schema))
emptyTemplate.requiredByRole.thinker.template.scope = '   '
const empty = validateContract(emptyTemplate, 'thinker', {
  role: 'thinker', status: 'complete', summary: template.summary, evidence: [], scope: template.scope,
  acceptance: template.acceptance, board: template.board,
}, [])
ok('role.template_empty_scope_rejected', /ohne scope/.test(String(empty)), String(empty))
ok('role.template_unknown_is_null', roleTemplate('gibt-es-nicht', schema) === null)

// Ein Contract, der scope/acceptance selbst nicht traegt, bleibt ein Fehler —
// das Template ersetzt die Pflichtfelder nicht.
const missing = validateContract(schema, 'orchestrator', {
  role: 'orchestrator', status: 'complete', summary: 'x', evidence: [],
  board: { state: 'done', summary: 'x', openTasks: [], knownIssues: [], checked: ['orchestrator'], handoff: '' },
}, [])
ok('role.scope_still_required', /scope fehlt/.test(String(missing)), String(missing))

// (f) Projekt-Contracts: automatische Erkennung, Version und JSON-Schema.
// Zwei Fixtures mit unterschiedlichen Schema-Versionen, dazu die drei
// Fehlerpfade. Der Factory-Katalog bleibt nur Fallback.
const fixture = (name) => fileURLToPath(new URL(`./fixtures/contracts/${name}`, import.meta.url))
clearContractCatalogCache()
const projectA = loadContractCatalog(fixture('project-a'))
const projectB = loadContractCatalog(fixture('project-b'))
ok('project_contracts.discovered_v1',
  projectA.fallback === false && projectA.schemaVersion === 1 &&
  projectA.source.endsWith('project-a/contracts/project.contract.json') &&
  projectA.catalog.allowedStatus.includes('complete') && !projectA.catalog.allowedStatus.includes('reviewed'),
  `${projectA.source} v${projectA.schemaVersion}`)
ok('project_contracts.discovered_v2',
  projectB.fallback === false && projectB.schemaVersion === 2 &&
  projectB.source.endsWith('project-b/contracts/project.contract.json') &&
  projectB.catalog.allowedStatus.includes('reviewed') && projectB.catalog.boardStates.includes('review'),
  `${projectB.source} v${projectB.schemaVersion}`)
const projectBContract = {
  role: 'editor', version: 2, status: 'complete', summary: 'Projekt B',
  evidence: [], scope: 'nur B', acceptance: 'B geprueft',
  board: { state: 'done', summary: 'B', openTasks: [], knownIssues: [], checked: ['editor'], handoff: '' },
}
ok('project_contracts.runtime_accepts_v2',
  validateContract(projectB.catalog, 'editor', projectBContract, []) === null,
  String(validateContract(projectB.catalog, 'editor', projectBContract, [])))
ok('project_contracts.runtime_rejects_version_drift',
  /erwartet 2/.test(String(validateContract(projectB.catalog, 'editor', { ...projectBContract, version: 1 }, []))),
  String(validateContract(projectB.catalog, 'editor', { ...projectBContract, version: 1 }, [])))
ok('project_contracts.versions_are_distinct',
  projectA.schemaVersion !== projectB.schemaVersion &&
  JSON.stringify(projectA.catalog.allowedStatus) !== JSON.stringify(projectB.catalog.allowedStatus),
  `A=${projectA.schemaVersion} B=${projectB.schemaVersion}`)
const contractError = (name) => {
  try { loadContractCatalog(fixture(name)); return null } catch (error) { return error }
}
clearContractCatalogCache()
const unknown = contractError('project-unknown-version')
ok('project_contracts.unknown_version_rejected',
  unknown?.code === 'contract_schema_version_unknown' && /unbekannt/.test(unknown.message), unknown?.message || 'kein Fehler')
const failure = contractFailureContext(unknown, schema)
ok('project_contracts.failure_context_names_project_source',
  failure.fallback === true &&
  failure.source === unknown?.source &&
  failure.source.endsWith('project-unknown-version/contracts/project.contract.json') &&
  failure.schemaVersion === 99 &&
  failure.errorCode === 'contract_schema_version_unknown' &&
  /unbekannt/.test(failure.error),
  `${failure.source} v${failure.schemaVersion} ${failure.errorCode}`)
const invalid = contractError('project-invalid')
ok('project_contracts.invalid_catalog_rejected',
  invalid?.code === 'contract_invalid' && /allowedStatus/.test(invalid.message), invalid?.message || 'kein Fehler')
const missingSchema = contractError('project-missing-schema')
ok('project_contracts.missing_schema_rejected',
  missingSchema?.code === 'contract_schema_missing' && /Schema fehlt/.test(missingSchema.message), missingSchema?.message || 'kein Fehler')
const factory = loadContractCatalog(fileURLToPath(new URL('../..', import.meta.url)))
ok('project_contracts.factory_is_fallback',
  factory.fallback === true && factory.schemaVersion === 1 && factory.source === 'factory/contracts/output.json' &&
  Array.isArray(factory.catalog.allowedStatus),
  `${factory.source} v${factory.schemaVersion}`)

const failed = results.filter((entry) => !entry.ok).length
console.log(`\nContract-Plan-Pruefungen: ${results.length - failed}/${results.length} gruen`)
process.exit(failed ? 1 : 0)
