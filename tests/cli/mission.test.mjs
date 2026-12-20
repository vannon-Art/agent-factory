// Pflichtfaelle fuer die Missions-CLI: kompletter 7-Stufen-Lauf mit Fake-LLM,
// getrenntes Ziel, secret-freie Zusammenfassung, Key-Rotation und Argumente.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
import { test, eq, ok, notOk, throws } from '../helpers/harness.mjs'
import { RuntimeError } from '../../factory/runtime/errors.mjs'
import { runMission, parseArgs } from '../../factory/cli/mission.mjs'
import { MISSION_STAGES, STAGE_ROLES } from '../../factory/runtime/missions.mjs'
import { contract, scriptedLlm, toolCall } from '../runtime/fake.mjs'

export const required = [
  'cli.mission.full_run_applies_to_target',
  'cli.mission.without_apply_leaves_target_untouched',
  'cli.mission.failover_summary_is_secret_free',
  'cli.mission.provider_failure_not_ok',
  'cli.mission.apply_missing_target_reports_error',
  'cli.mission.default_workspace_store_files',
  'cli.mission.legacy_runtime_db_migrated',
  'cli.mission.parse_args_validation',
  'cli.mission.parse_args_help',
]

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const BASE = 'Hallo Welt\n'
const NEXT = 'Hallo Welt\nDie Factory war hier.\n'
const GOAL = 'Schreibe greeting.txt neu mit einer kurzen Begruessung.'

function board() {
  return { state: 'done', summary: 'Schritt abgeschlossen.', openTasks: [], knownIssues: [], checked: ['greeting.txt'], handoff: '' }
}

function stageContract(role, over = {}) {
  return { role, status: 'complete', summary: 'Die Stufe wurde sauber abgeschlossen.', evidence: ['greeting.txt:1'], board: board(), ...over }
}

function reply(value) {
  return { content: JSON.stringify(value) }
}

function missionReplies() {
  return [
    reply(stageContract('orchestrator', { scope: 'greeting.txt neu schreiben', acceptance: 'Die Datei enthaelt die neue Begruessung.' })),
    reply(stageContract('crosscheck', { verdict: 'pass', findings: [] })),
    toolCall('write_file', { path: 'greeting.txt', content: NEXT }),
    reply(contract({
      tests: [{ name: 'Schreibkontrolle', status: 'passed', evidence: 'greeting.txt per read_file geprueft' }],
      changeReasons: { 'greeting.txt': 'Neuer Inhalt laut Auftrag.' },
      summary: 'Die Begruessung wurde neu geschrieben.',
    })),
    reply(stageContract('evil-twin', { verdict: 'pass', findings: [] })),
    reply(stageContract('test-agent')),
    reply(stageContract('gate')),
    reply(stageContract('publish')),
  ]
}

// SQLite-Commits im /tmp-Overlay warten auf fsync und reissen sonst den
// Runner-Timeout; /dev/shm (tmpfs) bietet dieselbe Datei-API ohne Disk-Wait.
function tempBase() {
  for (const base of ['/dev/shm', os.tmpdir()]) {
    try {
      if (!fs.statSync(base).isDirectory()) continue
      fs.accessSync(base, fs.constants.W_OK | fs.constants.X_OK)
      return base
    } catch {
      // Naechsten Kandidaten versuchen; os.tmpdir() bleibt der ehrliche Fallback.
    }
  }
  return os.tmpdir()
}

function setupDirs({ target = true } = {}) {
  const root = fs.mkdtempSync(path.join(tempBase(), 'factory-cli-'))
  const workspace = path.join(root, 'workspace')
  const targetDir = path.join(root, 'target')
  const dataDir = path.join(root, 'data')
  fs.mkdirSync(workspace, { recursive: true })
  fs.writeFileSync(path.join(workspace, 'greeting.txt'), BASE)
  if (target) {
    fs.mkdirSync(targetDir, { recursive: true })
    fs.writeFileSync(path.join(targetDir, 'greeting.txt'), BASE)
  }
  return { root, workspace, target: targetDir, dataDir, cleanup: () => fs.rmSync(root, { recursive: true, force: true }) }
}

const ollamaEnv = { FACTORY_PROVIDER: 'ollama', FACTORY_MODEL: 'test-model' }

test('cli.mission.full_run_applies_to_target', async () => {
  const dirs = setupDirs()
  const summary = await runMission({
    goal: GOAL, root: ROOT, workspaceDir: dirs.workspace, applyDir: dirs.target, dataDir: dirs.dataDir,
    env: ollamaEnv, apply: true, llm: scriptedLlm(missionReplies()),
  })
  eq(summary.ok, true)
  eq(summary.mission.state, 'done')
  eq(summary.mission.stageIndex, 6)
  eq(summary.mission.stage, 'push')
  eq(summary.jobs.length, 7)
  eq(summary.jobs.map((job) => job.stage), MISSION_STAGES)
  eq(summary.jobs.map((job) => job.role), MISSION_STAGES.map((stage) => STAGE_ROLES[stage]))
  ok(summary.jobs.every((job) => job.state === 'complete' && job.exit === 0))
  ok(summary.jobs.every((job) => job.provider?.providerId === 'ollama' && job.provider?.keyName === 'keyless'))
  eq(summary.providerEvents.length, 7)
  ok(summary.providerEvents.every((event) => event.providerId === 'ollama' && event.keyName === 'keyless' && event.model === 'test-model'))
  eq(summary.deliverables.length, 1)
  const [item] = summary.deliverables
  eq(JSON.stringify(item.files), JSON.stringify(['greeting.txt']))
  eq(item.status, 'complete')
  eq(item.summary, 'Die Begruessung wurde neu geschrieben.')
  eq(JSON.stringify(item.tests), JSON.stringify([{ name: 'Schreibkontrolle', status: 'passed' }]))
  eq(item.applied, true)
  eq(item.appliedTo, dirs.target)
  ok(typeof item.appliedAt === 'string' && item.appliedAt.length > 0)
  eq(summary.applied.length, 1)
  eq(summary.applied[0].deliveryId, item.id)
  eq(JSON.stringify(summary.applied[0].applied), JSON.stringify(['greeting.txt']))
  eq(summary.applied[0].target, dirs.target)
  eq(summary.applyErrors, [])
  eq(fs.readFileSync(path.join(dirs.target, 'greeting.txt'), 'utf8'), NEXT)
  eq(fs.readFileSync(path.join(dirs.workspace, 'greeting.txt'), 'utf8'), NEXT)
  ok(summary.events.count > 0 && summary.events.lastSeq >= summary.events.count)
  dirs.cleanup()
})

test('cli.mission.without_apply_leaves_target_untouched', async () => {
  const dirs = setupDirs()
  const summary = await runMission({
    goal: GOAL, root: ROOT, workspaceDir: dirs.workspace, applyDir: dirs.target, dataDir: dirs.dataDir,
    env: ollamaEnv, llm: scriptedLlm(missionReplies()),
  })
  eq(summary.ok, true)
  eq(summary.applied, [])
  eq(summary.applyErrors, [])
  eq(summary.deliverables.length, 1)
  eq(summary.deliverables[0].applied, false)
  eq(summary.deliverables[0].appliedAt, null)
  eq(summary.deliverables[0].appliedTo, null)
  eq(fs.readFileSync(path.join(dirs.target, 'greeting.txt'), 'utf8'), BASE)
  dirs.cleanup()
})

const CLI_PROVIDER = Object.freeze({
  id: 'cliprov', name: 'CLI-Testanbieter', baseUrl: 'https://llm.test/v1', defaultModel: 'cli-modell',
  keyEnv: ['CLI_KEY', 'CLI_KEY_2'], maxTokens: 1000, auth: 'bearer',
})
const SYNTH = ['fixture-wert-cli-01', 'fixture-wert-cli-02']

test('cli.mission.failover_summary_is_secret_free', async () => {
  const dirs = setupDirs()
  const rejected = new RuntimeError('key_rejected', 'Anbieter lehnte den Key ab (HTTP 401)', { exit: 91, status: 401 })
  const replies = [rejected, ...missionReplies()]
  const summary = await runMission({
    goal: GOAL, root: ROOT, workspaceDir: dirs.workspace, applyDir: dirs.target, dataDir: dirs.dataDir,
    env: {}, providers: [CLI_PROVIDER], getValues: (name) => ({ CLI_KEY: [SYNTH[0]], CLI_KEY_2: [SYNTH[1]] }[name] ?? []),
    llm: scriptedLlm(replies),
  })
  eq(summary.ok, true)
  eq(summary.mission.state, 'done')
  eq(summary.jobs.length, 7)
  eq(summary.jobs[0].attempts, [{ keyName: 'CLI_KEY', code: 'key_rejected', status: 401 }])
  eq(summary.jobs[0].provider, { providerId: 'cliprov', model: 'cli-modell', keyName: 'CLI_KEY_2' })
  eq(summary.providerEvents[0], {
    providerId: 'cliprov', model: 'cli-modell', keyName: 'CLI_KEY', keyNames: ['CLI_KEY', 'CLI_KEY_2'],
  })
  const text = JSON.stringify(summary)
  for (const value of SYNTH) notOk(text.includes(value), 'Key-Wert darf nicht in der Zusammenfassung stehen')
  notOk(text.includes('apiKey'), 'apiKey-Feld darf nicht in der Zusammenfassung stehen')
  dirs.cleanup()
})

test('cli.mission.provider_failure_not_ok', async () => {
  const dirs = setupDirs()
  const failingLlm = {
    async chat() {
      throw new RuntimeError('key_rejected', 'Anbieter lehnte den Key ab (HTTP 401)', { exit: 91, status: 401 })
    },
  }
  const summary = await runMission({
    goal: GOAL, root: ROOT, workspaceDir: dirs.workspace, applyDir: dirs.target, dataDir: dirs.dataDir,
    env: {}, providers: [CLI_PROVIDER], getValues: (name) => ({ CLI_KEY: [SYNTH[0]], CLI_KEY_2: [SYNTH[1]] }[name] ?? []),
    llm: failingLlm,
  })
  eq(summary.ok, false)
  eq(summary.mission.state, 'failed')
  eq(summary.jobs.length, 1)
  eq(summary.jobs[0].state, 'failed')
  eq(summary.jobs[0].exit, 91)
  eq(summary.jobs[0].error.code, 'key_rejected')
  eq(summary.jobs[0].attempts.length, 2)
  eq(summary.jobs[0].provider.keyName, 'CLI_KEY_2')
  eq(summary.deliverables, [])
  const text = JSON.stringify(summary)
  for (const value of SYNTH) notOk(text.includes(value), 'Key-Wert darf nicht in der Zusammenfassung stehen')
  dirs.cleanup()
})

test('cli.mission.apply_missing_target_reports_error', async () => {
  const dirs = setupDirs({ target: false })
  const summary = await runMission({
    goal: GOAL, root: ROOT, workspaceDir: dirs.workspace, applyDir: dirs.target, dataDir: dirs.dataDir,
    env: ollamaEnv, apply: true, llm: scriptedLlm(missionReplies()),
  })
  eq(summary.mission.state, 'done')
  eq(summary.deliverables.length, 1)
  eq(summary.deliverables[0].applied, false)
  eq(summary.applied, [])
  eq(summary.applyErrors.length, 1)
  eq(summary.applyErrors[0].deliveryId, summary.deliverables[0].id)
  eq(summary.applyErrors[0].code, 'apply_target_missing')
  eq(summary.ok, false)
  ok(!fs.existsSync(dirs.target))
  dirs.cleanup()
})

test('cli.mission.default_workspace_store_files', async () => {
  const dirs = setupDirs()
  const summary = await runMission({
    goal: GOAL, root: ROOT, workspaceDir: dirs.workspace, applyDir: dirs.target, dataDir: dirs.dataDir,
    env: ollamaEnv, llm: scriptedLlm(missionReplies()),
  })
  eq(summary.ok, true)
  ok(fs.existsSync(path.join(dirs.dataDir, 'registry.db')))
  ok(fs.existsSync(path.join(dirs.dataDir, 'stores', 'default', 'runtime.db')))
  ok(fs.existsSync(path.join(dirs.dataDir, 'stores', 'default', 'events.jsonl')))
  notOk(fs.existsSync(path.join(dirs.dataDir, 'runtime.db')))
  notOk(fs.existsSync(path.join(dirs.dataDir, 'runtime-events.jsonl')))
  dirs.cleanup()
})

test('cli.mission.legacy_runtime_db_migrated', async () => {
  const dirs = setupDirs()
  fs.mkdirSync(dirs.dataDir, { recursive: true })
  const legacy = new DatabaseSync(path.join(dirs.dataDir, 'runtime.db'))
  legacy.exec(`
    CREATE TABLE jobs (id TEXT PRIMARY KEY, state TEXT NOT NULL, role TEXT NOT NULL, goal TEXT NOT NULL,
      mission_id TEXT, stage TEXT, exit INTEGER, result TEXT, deliverable TEXT, replaces_job_id TEXT,
      generation INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE TABLE missions (id TEXT PRIMARY KEY, goal TEXT NOT NULL, stage_index INTEGER NOT NULL,
      state TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE TABLE skill_progress (role TEXT NOT NULL, skill_id TEXT NOT NULL, xp INTEGER NOT NULL,
      level INTEGER NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (role, skill_id));
  `)
  legacy.prepare(`INSERT INTO jobs (id, state, role, goal, mission_id, stage, exit, result, deliverable,
    replaces_job_id, generation, created_at, updated_at) VALUES ('job-legacy', 'complete', 'editor', 'Alt',
    'mission-legacy', 'implement', 0, NULL, NULL, NULL, 1, 1, 1)`).run()
  legacy.close()
  fs.writeFileSync(path.join(dirs.dataDir, 'runtime-events.jsonl'), `${JSON.stringify({
    id: 'ev-legacy', type: 'job.assigned', at: 1, seq: 1, jobId: 'job-legacy', payload: { state: 'queued' },
  })}\n`)
  const summary = await runMission({
    goal: GOAL, root: ROOT, workspaceDir: dirs.workspace, applyDir: dirs.target, dataDir: dirs.dataDir,
    env: ollamaEnv, llm: scriptedLlm(missionReplies()),
  })
  eq(summary.ok, true)
  notOk(fs.existsSync(path.join(dirs.dataDir, 'runtime.db')))
  notOk(fs.existsSync(path.join(dirs.dataDir, 'runtime-events.jsonl')))
  const storeFile = path.join(dirs.dataDir, 'stores', 'default', 'runtime.db')
  ok(fs.existsSync(storeFile))
  ok(fs.existsSync(path.join(dirs.dataDir, 'stores', 'default', 'events.jsonl')))
  const migrated = new DatabaseSync(storeFile)
  const row = migrated.prepare("SELECT id FROM jobs WHERE id = 'job-legacy'").get()
  const version = migrated.prepare('PRAGMA user_version').get()
  migrated.close()
  eq(row.id, 'job-legacy')
  eq(Number(version.user_version), 4, 'Legacy-DB wandert direkt auf das aktuelle Schema v4')
  ok(summary.events.count > 1)
  dirs.cleanup()
})

test('cli.mission.parse_args_validation', () => {
  const parsed = parseArgs(['--goal', 'Ziel', '--workspace', 'w', '--target=t', '--data-dir', 'd', '--provider', 'p', '--model', 'm', '--max-ticks', '12', '--apply', '--json'])
  eq(parsed.goal, 'Ziel')
  eq(parsed.workspaceDir, 'w')
  eq(parsed.applyDir, 't')
  eq(parsed.dataDir, 'd')
  eq(parsed.provider, 'p')
  eq(parsed.model, 'm')
  eq(parsed.maxTicks, 12)
  eq(parsed.apply, true)
  eq(parsed.json, true)
  eq(throws(() => parseArgs([]), /--goal fehlt/).message.includes('--goal'), true)
  eq(throws(() => parseArgs(['--goal', '   ']), /--goal/).message.includes('--goal'), true)
  eq(throws(() => parseArgs(['--goal', 'x', '--zauber']), /unbekannte Option/).message.includes('unbekannte'), true)
  eq(throws(() => parseArgs(['--goal']), /braucht einen Wert/).message.includes('Wert'), true)
  eq(throws(() => parseArgs(['--goal', 'x', '--max-ticks', '0']), /max-ticks/).message.includes('max-ticks'), true)
})

test('cli.mission.parse_args_help', () => {
  const long = parseArgs(['--help'])
  eq(long.help, true)
  eq(long.goal, '')
  const short = parseArgs(['-h'])
  eq(short.help, true)
  ok(typeof parseArgs === 'function' && typeof runMission === 'function')
})
