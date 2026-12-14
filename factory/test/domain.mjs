// Reine Domaenenschicht: Regeln ohne HTTP, DB und Browser.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  buildFlatSwarmTasks, clampCount, eventKind, jobState,
  sessionTurnState, swarmPolicy, wantsOrchestrator,
} from '../shared/domain.mjs'
import {
  extractContract, normalizeCheckedRoles, normalizeContract, statusToExit, validateContract,
} from '../lib/domain/contract.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
let failed = 0
function ok(name, condition, detail = '') {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

ok('domain.clamp', clampCount('99', 4, 1, 12) === 12 && clampCount('x', 4, 1, 12) === 4)
ok('domain.job_state', jobState({ state: 'running' }) === 'running' && jobState({ status: 'waiting' }) === 'waiting')
ok('domain.event_kind', eventKind('tool.call') === 'tool' && eventKind('routing.pick') === 'routing' && eventKind('board.post') === 'board' && eventKind('job.resume') === 'job')
ok('domain.session_turn', sessionTurnState({ status: 'blocked' }) === 'blocked')
ok('domain.wants_orchestrator', wantsOrchestrator({ role: 'orchestrator' }) && wantsOrchestrator({ hierarchical: 'true' }) && !wantsOrchestrator({ role: 'editor' }))

const policy = swarmPolicy({ collectors: 2, thinkers: 0, editors: 1, reviewers: 2 })
const tasks = buildFlatSwarmTasks('Ziel', policy)
ok('domain.swarm_policy', JSON.stringify(policy) === JSON.stringify({ collectors: 2, thinkers: 0, editors: 1, reviewers: 2 }), JSON.stringify(policy))
ok('domain.swarm_tasks', tasks.length === 5 && tasks.filter((t) => t.role === 'code-researcher').length === 2 && tasks.filter((t) => t.role === 'crosscheck').length === 2, JSON.stringify(tasks.map((t) => t.role)))
ok('domain.swarm_caps', buildFlatSwarmTasks('x', swarmPolicy({ collectors: 99, thinkers: 99, editors: 99, reviewers: 99 })).length === 12 + 2 + 6 + 8)

const schema = JSON.parse(readFileSync(path.join(ROOT, 'factory', 'contracts', 'output.json'), 'utf8'))
const contract = {
  role: 'orchestrator',
  status: 'complete',
  summary: 'fertig',
  evidence: ['factory/test/domain.mjs'],
  scope: 'Domaenenschicht',
  acceptance: 'Tests gruen',
  board: { state: 'done', summary: 'erledigt', openTasks: [], knownIssues: [], checked: ['orchestrator', 'editor'], handoff: '' },
}
ok('domain.extract_fenced', extractContract('Text\nCONTRACT:\n```json\n' + JSON.stringify(contract) + '\n```')?.role === 'orchestrator')
ok('domain.normalize_roles', normalizeCheckedRoles(['factory/lib/orchestrator.mjs'])[0] === 'orchestrator')
ok('domain.validate', validateContract(schema, 'orchestrator', contract, [{ role: 'editor' }]) === null)
ok('domain.validate_rejects', validateContract(schema, 'orchestrator', { ...contract, summary: '' }, []) === 'summary fehlt')
const normalized = { ...contract, status: 'pass', board: { ...contract.board, state: 'complete' } }
ok('domain.normalize_contract', normalizeContract(normalized, schema).length === 2 && normalized.status === 'complete' && normalized.board.state === 'done')
// Listen fuer scope/acceptance werden von normalizeContract zu Strings gefuegt.
// Ohne normalizeContract muss validateContract die Liste ablehnen — genau ein
// Toleranz-Pfad, sonst sehen nachgelagerte Verbraucher mal String, mal Liste.
const listContract = { ...contract, scope: ['Domäne', 'Tests'], acceptance: ['Satz exakt.', 'JSON gültig.'] }
ok('domain.validate_rejects_list', validateContract(schema, 'orchestrator', listContract, [{ role: 'editor' }]) === 'scope fehlt')
const listNormalized = { ...listContract }
const listChanged = normalizeContract(listNormalized, schema)
ok('domain.normalize_lists', listChanged.includes('scope:array->string') && listChanged.includes('acceptance:array->string') && listNormalized.scope === 'Domäne; Tests' && listNormalized.acceptance === 'Satz exakt.; JSON gültig.' && validateContract(schema, 'orchestrator', listNormalized, [{ role: 'editor' }]) === null, JSON.stringify(listChanged))
// Eine leere Liste bleibt leer: normalizeContract fasst sie nicht an, und die
// Validierung nennt den Fehler statt ihn zu verstecken.
const emptyList = { ...contract, acceptance: [] }
const emptyChanged = normalizeContract(emptyList, schema)
ok('domain.normalize_empty_list', !emptyChanged.includes('acceptance:array->string') && Array.isArray(emptyList.acceptance) && emptyList.acceptance.length === 0 && validateContract(schema, 'orchestrator', emptyList, [{ role: 'editor' }]) === 'acceptance fehlt', JSON.stringify(emptyChanged))
ok('domain.exit', statusToExit('complete') === 0 && statusToExit('blocked') === 96)

if (failed) process.exitCode = 1
else console.log('Domaenen-Pruefungen gruen')