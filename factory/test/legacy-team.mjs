// Legacy-Team: stabile Runtime-Identitaet, Modellwechsel, Jobbindung und
// Retirement-Schutz. Eigene Temp-DB, kein Netz, kein LLM.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const dir = mkdtempSync(path.join(tmpdir(), 'factory-legacy-'))
process.env.FACTORY_DATA_DIR = dir
process.env.FACTORY_DB = path.join(dir, 'legacy.db')

const { get, all, run, closeDb } = await import('../lib/db.mjs')
const {
  LEGACY_TEAM, GIT_QA_TEAM, ensureLegacyTeam, ensureGitQaTeam, legacyAgentByKey, ensureAgent,
  retireAgentIn, spawnAgentIn,
} = await import('../lib/agent-repo.mjs')
const { ensureIdentity, identityFor } = await import('../lib/identities.mjs')
const { configureJobQueue, enqueue } = await import('../lib/job-queue.mjs')
const { guildSnapshot } = await import('../lib/guild.mjs')
const { agentFromRow } = await import('../lib/records.mjs')
const { saveAgentStatus } = await import('../lib/agent-state.mjs')

configureJobQueue({ pump: () => {}, runId: () => null, dynamicRoles: () => ({}) })

const results = []
const check = (name, ok, detail = '') => results.push({ name, ok, detail })

for (const spec of LEGACY_TEAM) ensureIdentity(spec.role)
const first = ensureLegacyTeam('test')
const firstIds = first.map((row) => row.id)
check('legacy.count', first.length === 5, `count=${first.length}`)
check('legacy.keys', LEGACY_TEAM.every((spec) => Boolean(legacyAgentByKey(spec.key))), 'missing key')
check('legacy.team', all("SELECT * FROM agents WHERE team = 'legacy'").length === 5, 'team mismatch')
check('legacy.names', LEGACY_TEAM.every((spec) => identityFor(spec.role)?.name === spec.name), 'identity name mismatch')
const snapshot = guildSnapshot()
check('legacy.snapshot', snapshot.legacy?.length === 5 && snapshot.legacyCount === 5, `legacy=${snapshot.legacy?.length}`)
check('legacy.snapshot_names', snapshot.legacy?.every((entry) => LEGACY_TEAM.some((spec) => spec.name === entry.name)), 'snapshot name mismatch')

const gitQa = ensureGitQaTeam()
check('gitqa.count', gitQa.length === 4, `count=${gitQa.length}`)
check('gitqa.keys', GIT_QA_TEAM.every((spec) => Boolean(get('SELECT 1 AS x FROM agents WHERE agent_key = ?', spec.key))), 'missing key')
const scout = await ensureAgent('git-scout')
check('gitqa.stable_agent', (scout.agentKey || scout.agent_key) === 'git-qa-scout' && scout.team === 'gitqa', JSON.stringify({ key: scout.agentKey || scout.agent_key, team: scout.team }))

const shinon = legacyAgentByKey('legacy-shinon')
run('UPDATE agents SET model = ?, provider = ? WHERE id = ?', 'test/model-a', 'test', shinon.id)
const second = ensureLegacyTeam('test')
check('legacy.stable_ids', second.map((row) => row.id).join(',') === firstIds.join(','), 'ids changed')
check('legacy.model_survives', legacyAgentByKey('legacy-shinon').model === 'test/model-a', 'model reset')

saveAgentStatus(agentFromRow(legacyAgentByKey('legacy-shinon')), {
  state: 'blocked',
  summary: 'Kein Modell',
  openTasks: '[]',
  knownIssues: '["kein Modell"]',
  checked: '[]',
  handoff: 'wartet',
})
ensureLegacyTeam('test')
const recovered = get('SELECT state FROM agent_status WHERE agent_id = ?', shinon.id)
check('legacy.blocked_recovers', recovered?.state === 'idle', `state=${recovered?.state}`)

let guarded = false
try { await spawnAgentIn({ role: 'legacy-shinon' }) } catch (error) { guarded = error.code === 'legacy_guard' }
check('legacy.no_spawn', guarded, 'spawn allowed')

let retirement = false
try { await retireAgentIn(shinon.id) } catch (error) { retirement = error.code === 'legacy_guard' }
check('legacy.no_retire', retirement, 'retire allowed')

const job = await enqueue({
  role: 'legacy-shinon',
  task: 'Prüfe den Ranglisten-Snapshot.',
  jobKind: 'legacy_system',
  targetAgentKey: 'legacy-shinon',
})
const stored = get('SELECT * FROM jobs WHERE id = ?', job.id)
check('legacy.job_binding', stored.target_agent_key === 'legacy-shinon' && stored.job_kind === 'legacy_system', JSON.stringify(stored))

const snakeJob = await enqueue({
  role: 'legacy-shinon',
  task: 'Prüfe den Ranglisten-Snapshot (snake).',
  job_kind: 'legacy_system',
  target_agent_key: 'legacy-shinon',
})
const snakeStored = get('SELECT * FROM jobs WHERE id = ?', snakeJob.id)
check('legacy.snake_binding', snakeStored.target_agent_key === 'legacy-shinon' && snakeStored.job_kind === 'legacy_system', JSON.stringify(snakeStored))

let rejected = false
try {
  await enqueue({ role: 'thinker', task: 'Projektarbeit.', targetAgentKey: 'legacy-shinon' })
} catch (error) { rejected = error.code === 'bad_request' }
check('legacy.project_cannot_target', rejected, 'project job accepted legacy target')

let roleRejected = false
try {
  await enqueue({ role: 'legacy-shinon', task: 'Ohne Ziel.', jobKind: 'legacy_system' })
} catch (error) { roleRejected = error.code === 'bad_request' }
check('legacy.target_required', roleRejected, 'legacy job without target accepted')

closeDb()
rmSync(dir, { recursive: true, force: true })

const failed = results.filter((entry) => !entry.ok)
for (const entry of results) console.log(`${entry.ok ? 'PASS  ' : 'FAIL  '}${entry.name}${entry.ok ? '' : ` — ${entry.detail}`}`)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
if (failed.length) process.exitCode = 1
