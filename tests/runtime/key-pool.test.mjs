// Pflichtfaelle fuer parallele Agenten mit getrennten Key-Leases: zwei
// gleichzeitige Laeufe desselben Anbieters bekommen nie denselben Key, Rotation
// wartet auf freie Slots und gibt Leases auch im Fehlerfall frei.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk, includes, rejects } from '../helpers/harness.mjs'
import { createKeyRouter } from '../../factory/routing/router.mjs'
import { createRuntime } from '../../factory/runtime/service.mjs'
import { createStore } from '../../factory/runtime/store.mjs'
import { createWorkspace } from '../../factory/runtime/workspace.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { RuntimeError } from '../../factory/runtime/errors.mjs'
import { runRoutine } from '../../factory/evolution/routine.mjs'
import { contract } from './fake.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const rolesDir = path.join(ROOT, 'factory/roles')
const libraryDir = path.join(ROOT, 'factory/skill')
const KEYS = [
  { apiKey: 'secret-par-1', keyName: 'PAR_KEY_1' },
  { apiKey: 'secret-par-2', keyName: 'PAR_KEY_2' },
  { apiKey: 'secret-par-3', keyName: 'PAR_KEY_3' },
]
const PROVIDER = {
  id: 'par', name: 'Parallel', baseUrl: 'http://127.0.0.1:1/v1', defaultModel: 'par-model',
  models: [{ id: 'par-model' }], keyEnv: ['PAR_KEY_1', 'PAR_KEY_2', 'PAR_KEY_3'], maxTokens: 1024, free: true,
}

export const required = [
  'runtime.keypool.distinct_keys_for_parallel_leases',
  'runtime.keypool.waits_until_release',
  'runtime.keypool.exclude_and_keyless',
  'runtime.keypool.parallel_tick_uses_distinct_keys',
  'runtime.keypool.parallel_waits_for_two_keys',
  'runtime.keypool.rotation_releases_and_switches',
  'runtime.keypool.exhausted_keys_fail_cleanly',
  'runtime.keypool.routine_leases_and_releases',
]

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function delayedLlm({ delay = 35, failKeys = new Set() } = {}) {
  const calls = []
  let active = 0
  let maxActive = 0
  return {
    calls,
    get maxActive() { return maxActive },
    async chat(args) {
      calls.push({ apiKey: args.apiKey, model: args.model })
      active += 1
      maxActive = Math.max(maxActive, active)
      try {
        await sleep(delay)
        if (failKeys.has(args.apiKey)) {
          throw new RuntimeError('key_rejected', 'Key abgelehnt (HTTP 401)', { exit: 91, status: 401 })
        }
        return { content: JSON.stringify(contract({ tests: [], changeReasons: {} })), toolCalls: [] }
      } finally {
        active -= 1
      }
    },
  }
}

function makeRuntime({ keys = KEYS, workers = 3, llm } = {}) {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-keypool-'))
  const dir = path.join(baseDir, 'workspace')
  const targetDir = path.join(baseDir, 'target')
  fs.mkdirSync(dir, { recursive: true })
  fs.mkdirSync(targetDir, { recursive: true })
  const store = createStore({ file: ':memory:' })
  const eventLog = createEventLog({ now: () => 9000 })
  const workspace = createWorkspace({ root: dir })
  const map = {}
  for (const entry of keys) map[entry.keyName] = [entry.apiKey]
  let clock = 10000
  const runtime = createRuntime({
    store, eventLog, workspace, applyDir: targetDir,
    config: { maxSteps: 3, workers, budgets: { requestTimeoutMs: 1000 } },
    skillEngine: createSkillEngine({ libraryDir, rolesDir }), llm,
    providers: [PROVIDER], env: {}, getValues: (name) => map[name] || [],
    provider: 'par', rolesDir, root: baseDir, now: () => (clock += 1),
  })
  return {
    runtime, store, eventLog, llm,
    cleanup: () => { store.close(); fs.rmSync(baseDir, { recursive: true, force: true }) },
  }
}

test('runtime.keypool.distinct_keys_for_parallel_leases', async () => {
  const pool = createKeyRouter()
  const a = await pool.acquire({ providerId: 'par', keys: KEYS })
  const b = await pool.acquire({ providerId: 'par', keys: KEYS })
  ok(a.apiKey !== b.apiKey, 'zwei parallele Leases duerfen nicht denselben Key tragen')
  eq(new Set([a.apiKey, b.apiKey]).size, 2)
  eq(pool.stats('par').busy, 2)
  a.release()
  eq(pool.stats('par').busy, 1, 'release darf nur den eigenen Key freigeben')
  const c = await pool.acquire({ providerId: 'par', keys: KEYS })
  eq(c.apiKey, KEYS[2].apiKey, 'Round-Robin nimmt den naechsten freien Slot')
  b.release(); c.release()
  eq(pool.stats('par').busy, 0)
  const pair = createKeyRouter()
  const first = await pair.acquire({ providerId: 'par', keys: KEYS.slice(0, 2) })
  eq(first.apiKey, KEYS[0].apiKey)
  first.release()
  const next = await pair.acquire({ providerId: 'par', keys: KEYS.slice(0, 2) })
  eq(next.apiKey, KEYS[1].apiKey, 'Round-Robin muss nach Freigabe weiterdrehen')
  next.release()
  notOk(JSON.stringify(pool.stats('par')).includes('secret-par'), 'stats darf keine Key-Werte zeigen')
})

test('runtime.keypool.waits_until_release', async () => {
  const pool = createKeyRouter()
  const a = await pool.acquire({ providerId: 'par', keys: KEYS.slice(0, 2) })
  const b = await pool.acquire({ providerId: 'par', keys: KEYS.slice(0, 2) })
  let third = null
  const pending = pool.acquire({ providerId: 'par', keys: KEYS.slice(0, 2) }).then((lease) => { third = lease; return lease })
  await sleep(25)
  eq(third, null, 'dritter Lauf muss warten, solange beide Keys belegt sind')
  eq(pool.stats('par').waiting, 1)
  a.release()
  const c = await pending
  eq(c.apiKey, a.apiKey, 'Wartender bekommt den freigegebenen Key, nicht den belegten')
  eq(pool.stats('par').busy, 2)
  b.release(); c.release()
  eq(pool.stats('par').busy, 0)
})

test('runtime.keypool.exclude_and_keyless', async () => {
  const pool = createKeyRouter()
  const a = await pool.acquire({ providerId: 'par', keys: KEYS.slice(0, 2) })
  const b = await pool.acquire({ providerId: 'par', keys: KEYS.slice(0, 2), exclude: [a.apiKey] })
  eq(b.apiKey, KEYS[1].apiKey)
  a.release(); b.release()
  const error = await rejects(pool.acquire({ providerId: 'par', keys: KEYS.slice(0, 2), exclude: [KEYS[0].apiKey, KEYS[1].apiKey] }), /Kein freier Key/)
  eq(error.code, 'no_key')
  const keyless = await pool.acquire({ providerId: 'local', keys: [] })
  eq(keyless.keyless, true)
  eq(keyless.apiKey, null)
  keyless.release()
  eq(pool.stats('local').busy, 0)
})

test('runtime.keypool.parallel_tick_uses_distinct_keys', async () => {
  const llm = delayedLlm()
  const h = makeRuntime({ llm })
  try {
    for (let index = 1; index <= 3; index += 1) h.runtime.submitJob({ role: 'editor', goal: `Paralleler Job ${index}.` })
    const outcomes = await h.runtime.tick({ max: 10 })
    eq(outcomes.length, 3)
    eq(outcomes.every((entry) => entry.state === 'complete'), true)
    eq(h.llm.calls.length, 3)
    eq(new Set(h.llm.calls.map((call) => call.apiKey)).size, 3, 'drei parallele Jobs brauchen drei verschiedene Keys')
    ok(h.llm.maxActive >= 2, `Jobs liefen nicht parallel (maxActive=${h.llm.maxActive})`)
    const resolved = h.eventLog.list().filter((event) => event.type === 'provider.resolved')
    eq(resolved.length, 3)
    eq(resolved.every((event) => event.payload.keyNames.length === 3), true)
    notOk(JSON.stringify(h.eventLog.list()).includes('secret-par'), 'Events duerfen keine Key-Werte tragen')
    notOk(JSON.stringify(h.store.listJobs()).includes('secret-par'), 'Jobs duerfen keine Key-Werte tragen')
  } finally { h.cleanup() }
})

test('runtime.keypool.parallel_waits_for_two_keys', async () => {
  const llm = delayedLlm({ delay: 45 })
  const h = makeRuntime({ keys: KEYS.slice(0, 2), llm })
  try {
    for (let index = 1; index <= 3; index += 1) h.runtime.submitJob({ role: 'editor', goal: `Wartender Job ${index}.` })
    const outcomes = await h.runtime.tick({ max: 10 })
    eq(outcomes.length, 3)
    eq(outcomes.every((entry) => entry.state === 'complete'), true)
    eq(h.llm.calls.length, 3)
    eq(new Set(h.llm.calls.map((call) => call.apiKey)).size, 2)
    ok(h.llm.maxActive <= 2, `mehr parallele Laeufe als Keys: ${h.llm.maxActive}`)
    ok(h.llm.maxActive >= 2, `zu wenig Parallelitaet: ${h.llm.maxActive}`)
  } finally { h.cleanup() }
})

test('runtime.keypool.rotation_releases_and_switches', async () => {
  const llm = delayedLlm({ delay: 5, failKeys: new Set([KEYS[0].apiKey]) })
  const h = makeRuntime({ keys: KEYS.slice(0, 2), llm, workers: 1 })
  try {
    h.runtime.submitJob({ role: 'editor', goal: 'Rotation nach 401.' })
    const outcomes = await h.runtime.tick({ max: 5 })
    eq(outcomes.length, 1)
    eq(outcomes[0].state, 'complete')
    eq(h.llm.calls.map((call) => call.apiKey), [KEYS[0].apiKey, KEYS[1].apiKey])
    const job = h.store.listJobs()[0]
    eq(job.result.attempts, [{ keyName: 'PAR_KEY_1', code: 'key_rejected', status: 401 }])
    eq(job.result.provider.keyName, 'PAR_KEY_2')
    const resolved = h.eventLog.list().find((event) => event.type === 'provider.resolved')
    eq(resolved.payload.keyNames, ['PAR_KEY_1', 'PAR_KEY_2'])
    notOk(JSON.stringify(h.eventLog.list()).includes('secret-par'))
  } finally { h.cleanup() }
})

test('runtime.keypool.exhausted_keys_fail_cleanly', async () => {
  const llm = delayedLlm({ delay: 5, failKeys: new Set([KEYS[0].apiKey, KEYS[1].apiKey]) })
  const h = makeRuntime({ keys: KEYS.slice(0, 2), llm, workers: 1 })
  try {
    h.runtime.submitJob({ role: 'editor', goal: 'Alle Keys abgelehnt.' })
    const outcomes = await h.runtime.tick({ max: 5 })
    eq(outcomes.length, 1)
    eq(outcomes[0].state, 'failed')
    eq(outcomes[0].exit, 91)
    eq(h.llm.calls.length, 2)
    const job = h.store.listJobs()[0]
    eq(job.result.code, 'key_rejected')
    eq(job.result.attempts.length, 2)
    notOk(JSON.stringify(job).includes('secret-par'))
  } finally { h.cleanup() }
})

test('runtime.keypool.routine_leases_and_releases', async () => {
  const store = createStore({ file: ':memory:' })
  const eventLog = createEventLog({ now: () => 9000 })
  const skillEngine = createSkillEngine({ libraryDir, rolesDir })
  const pool = createKeyRouter()
  const calls = []
  let active = 0
  let maxActive = 0
  const llm = {
    async chat(args) {
      calls.push(args.apiKey)
      active += 1
      maxActive = Math.max(maxActive, active)
      try {
        await sleep(25)
        const user = JSON.parse(args.messages[1].content)
        if (user.mode === 'phase1') {
          return { content: JSON.stringify({ summary: 'Lauf geprueft.', task: 'Erweitere den Skill-Block.' }) }
        }
        return {
          content: JSON.stringify({
            promptBlocks: [{ role: 'editor', part: 'guidance', title: 'Kurz', body: 'Kurz und pruefbar.', weight: 1 }],
            skillBlocks: [{ skillId: 'learned-par', title: 'Parallel', body: 'Pruefe den Key-Slot.', roles: ['editor'], weight: 1 }],
            intents: [],
          }),
        }
      } finally { active -= 1 }
    },
  }
  try {
    const route = {
      provider: { id: 'par', baseUrl: 'http://127.0.0.1:1/v1' }, model: 'par-model',
      apiKey: KEYS[0].apiKey, keyName: KEYS[0].keyName, keys: KEYS.slice(0, 2),
    }
    const runs = ['j1', 'j2'].map((jobId) => store.createRoutineRun({ triggerJobId: jobId, now: 1000 }))
    const results = await Promise.all(runs.map((run) => runRoutine({
      store, eventLog, llm, evolution: { skillEngine, learnedSkills: () => [] }, run, route, keyPool: pool, now: () => 2000,
    })))
    eq(results.every((run) => run.status === 'complete'), true)
    eq(calls.length, 4)
    eq(new Set(calls).size, 2, 'zwei parallele Routinen brauchen zwei verschiedene Keys')
    ok(maxActive >= 2, `Routinen liefen nicht parallel (maxActive=${maxActive})`)
    eq(pool.stats('par').busy, 0, 'Routine muss ihre Lease freigeben')
    includes(JSON.stringify(results), 'complete')
  } finally { store.close() }
})
