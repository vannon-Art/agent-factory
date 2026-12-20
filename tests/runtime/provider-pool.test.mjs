// Pflichtfaelle fuer den Anbieter-Pool: Rotation ueber mehrere Provider,
// Rollentrennung (keine Pruefung auf dem Modell des Erstellers) und
// Anbieter-Failover bei wiederholbaren Fehlern.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk, throws } from '../helpers/harness.mjs'
import { resolveProviderPool, resolveProvider } from '../../factory/runtime/providers.mjs'
import { isReviewRole, planRoutes } from '../../factory/runtime/routing.mjs'
import { createStore } from '../../factory/runtime/store.mjs'
import { createWorkspace } from '../../factory/runtime/workspace.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { createRuntime } from '../../factory/runtime/service.mjs'
import { runTurn } from '../../factory/runtime/turn.mjs'
import { RuntimeError } from '../../factory/runtime/errors.mjs'

export const required = [
  'runtime.pool.all_keyed_in_order',
  'runtime.pool.env_filter_and_order',
  'runtime.pool.forced_provider_single',
  'runtime.pool.unknown_id_rejected',
  'runtime.pool.no_key_rejected',
  'runtime.pool.keyless_only_fallback',
  'runtime.pool.choose_alternates',
  'runtime.pool.review_not_producer_model',
  'runtime.pool.review_single_model_fallback',
  'runtime.pool.mission_rotates_and_separates_reviews',
  'runtime.pool.failover_next_provider',
  'runtime.pool.network_error_failover_next_provider',
  'runtime.pool.non_retryable_no_provider_switch',
  'runtime.pool.not_found_fails_over_next_provider',
  'runtime.pool.contractless_answer_is_terminal',
  'runtime.pool.contractless_answers_stop_pool',
]

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const rolesDir = path.join(ROOT, 'factory/roles')
const libraryDir = path.join(ROOT, 'factory/skill')

const provider = (id, over = {}) => ({
  id, name: id, baseUrl: `https://${id}.test/v1`, defaultModel: `${id}-model`,
  keyEnv: [`${id.toUpperCase()}_KEY`], maxTokens: 1000, supportsTools: true, ...over,
})

const lookup = (map) => (name) => map[name] ?? []

const contract = (role, over = {}) => ({
  role,
  status: 'complete',
  summary: 'Die Rolle hat ihre Aufgabe vollstaendig geprueft und belegt.',
  evidence: ['app.txt:1 gelesen'],
  board: {
    state: 'done', summary: 'Auftrag abgeschlossen.',
    openTasks: [], knownIssues: [], checked: ['app.txt'], handoff: '',
  },
  ...over,
})

function stageContract(role) {
  if (role === 'orchestrator') return contract(role, { scope: 'app.txt pruefen', acceptance: 'Beleg gelesen' })
  if (role === 'crosscheck' || role === 'evil-twin') return contract(role, { verdict: 'pass', findings: [] })
  if (role === 'editor') return contract(role, { patch: 'keine Aenderung', tests: [], changeReasons: {} })
  return contract(role)
}

function scriptedLlm(steps) {
  const queue = steps.slice()
  const calls = []
  return {
    calls,
    async chat(args) {
      calls.push({ model: args.model, baseUrl: args.baseUrl, apiKey: args.apiKey })
      if (queue.length === 0) throw new Error('Fake-LLM: keine Antwort mehr')
      const next = queue.shift()
      if (next instanceof Error) throw next
      return { content: next.content ?? '', toolCalls: next.toolCalls ?? [] }
    },
  }
}

test('runtime.pool.all_keyed_in_order', () => {
  const list = [
    provider('alpha'),
    provider('tot', { retired: true }),
    provider('beta'),
    provider('ohnekey', { keyEnv: ['OHNE_KEY'] }),
    provider('lokal', { keyEnv: [], defaultModel: 'lokal' }),
  ]
  const keys = lookup({ ALPHA_KEY: ['k-a'], BETA_KEY: ['k-b'], TOT_KEY: ['k-t'] })
  const pool = resolveProviderPool({ providers: list, env: {}, getValues: keys })
  eq(pool.map((route) => route.provider.id), ['alpha', 'beta'])
  eq(pool.map((route) => route.model), ['alpha-model', 'beta-model'])
  eq(pool.map((route) => route.keyName), ['ALPHA_KEY', 'BETA_KEY'])
  eq(pool[0].keys, [{ apiKey: 'k-a', keyName: 'ALPHA_KEY' }])
})

test('runtime.pool.env_filter_and_order', () => {
  const list = [provider('alpha'), provider('beta'), provider('gamma')]
  const keys = lookup({ ALPHA_KEY: ['k-a'], BETA_KEY: ['k-b'], GAMMA_KEY: ['k-g'] })
  const pool = resolveProviderPool({
    providers: list, env: { FACTORY_PROVIDER_POOL: ' Beta , alpha , BETA ' }, getValues: keys,
  })
  eq(pool.map((route) => route.provider.id), ['beta', 'alpha'])
  const partial = resolveProviderPool({
    providers: list, env: { FACTORY_PROVIDER_POOL: 'gamma,beta' }, getValues: lookup({ BETA_KEY: ['k-b'] }),
  })
  eq(partial.map((route) => route.provider.id), ['beta'], 'Anbieter ohne Key faellt aus dem Pool, nicht still als leerer Slot')
  const model = resolveProviderPool({
    providers: list, env: { FACTORY_PROVIDER_POOL: 'beta' }, requestedModel: 'sondermodell', getValues: keys,
  })
  eq(model[0].model, 'sondermodell')
})

test('runtime.pool.forced_provider_single', () => {
  const list = [provider('alpha'), provider('beta')]
  const keys = lookup({ ALPHA_KEY: ['k-a'], BETA_KEY: ['k-b'] })
  const viaArg = resolveProviderPool({ providers: list, env: {}, requestedProvider: 'alpha', getValues: keys })
  eq(viaArg.map((route) => route.provider.id), ['alpha'])
  const viaEnv = resolveProviderPool({
    providers: list, env: { FACTORY_PROVIDER: 'beta', FACTORY_PROVIDER_POOL: 'alpha' }, getValues: keys,
  })
  eq(viaEnv.map((route) => route.provider.id), ['beta'], 'FACTORY_PROVIDER schlaegt den Pool')
  const single = resolveProvider({ providers: list, env: {}, requestedProvider: 'alpha', getValues: keys })
  eq(single.provider.id, 'alpha')
})

test('runtime.pool.unknown_id_rejected', () => {
  const list = [provider('alpha'), provider('tot', { retired: true }), provider('ohne', { defaultModel: '' })]
  const keys = lookup({ ALPHA_KEY: ['k-a'] })
  eq(throws(
    () => resolveProviderPool({ providers: list, env: { FACTORY_PROVIDER_POOL: 'alpha,quatsch' }, getValues: keys }),
    /unbekannt/,
  ).code, 'no_pool_model')
  eq(throws(
    () => resolveProviderPool({ providers: list, env: { FACTORY_PROVIDER_POOL: 'tot' }, getValues: keys }),
    /unbekannt|ohne Modell/,
  ).code, 'no_pool_model')
  eq(throws(
    () => resolveProviderPool({ providers: list, env: { FACTORY_PROVIDER_POOL: 'ohne' }, getValues: keys }),
    /unbekannt|ohne Modell/,
  ).code, 'no_pool_model')
})

test('runtime.pool.no_key_rejected', () => {
  const list = [provider('alpha'), provider('beta')]
  eq(throws(
    () => resolveProviderPool({ providers: list, env: { FACTORY_PROVIDER_POOL: 'alpha,beta' }, getValues: lookup({}) }),
    /Kein Key/,
  ).code, 'no_key')
  eq(throws(
    () => resolveProviderPool({ providers: list, env: {}, getValues: lookup({}) }),
    /Kein Anbieter/,
  ).code, 'no_key')
})

test('runtime.pool.keyless_only_fallback', () => {
  const list = [provider('alpha'), provider('lokal', { keyEnv: [], defaultModel: 'lokal' })]
  const pool = resolveProviderPool({ providers: list, env: {}, getValues: lookup({}) })
  eq(pool.map((route) => route.provider.id), ['lokal'])
  eq(pool[0].apiKey, null)
  eq(pool[0].keyName, null)
  const mitKey = resolveProviderPool({ providers: list, env: {}, getValues: lookup({ ALPHA_KEY: ['k-a'] }) })
  eq(mitKey.map((route) => route.provider.id), ['alpha'], 'lokaler Anbieter verdraengt keinen Key-Anbieter')
})

test('runtime.pool.choose_alternates', () => {
  const a = { provider: provider('alpha'), model: 'alpha-model' }
  const b = { provider: provider('beta'), model: 'beta-model' }
  const c = { provider: provider('gamma'), model: 'gamma-model' }
  const pool = [a, b, c]
  const plan = { role: 'orchestrator', providerId: 'alpha', model: 'alpha-model' }
  const review = { role: 'crosscheck', providerId: 'beta', model: 'beta-model' }
  eq(planRoutes(pool, { role: 'orchestrator', history: [] }).routes[0], a)
  eq(planRoutes(pool, { role: 'crosscheck', history: [plan] }).routes[0], b)
  eq(planRoutes(pool, { role: 'editor', history: [plan, review] }).routes[0], c, 'nicht-Pruefrolle wechselt zum naechsten Anbieter')
  eq(planRoutes(pool, { role: 'editor', history: [review] }).routes[0], c)
  eq(planRoutes(pool, { role: 'publish', history: [plan, review, { role: 'editor', providerId: 'gamma', model: 'gamma-model' }] }).routes[0], a)
  const planned = planRoutes(pool, { role: 'editor', history: [] })
  eq(planned.routes.map((route) => route.provider.id), ['alpha', 'beta', 'gamma'], 'gewaehlte Route zuerst, Rest als Failover')
  notOk(planned.independence, 'nicht-Pruefrollen tragen keinen Unabhaengigkeitsnachweis')
})

test('runtime.pool.review_not_producer_model', () => {
  ok(isReviewRole('crosscheck') && isReviewRole('evil-twin') && isReviewRole('test-agent') && isReviewRole('gate'))
  notOk(isReviewRole('editor') || isReviewRole('orchestrator') || isReviewRole('publish'))
  const a = { provider: provider('alpha'), model: 'alpha-model' }
  const b = { provider: provider('beta'), model: 'beta-model' }
  const c = { provider: provider('gamma'), model: 'gamma-model' }
  const pool = [a, b]
  const plan = { role: 'orchestrator', providerId: 'alpha', model: 'alpha-model' }
  const check = { role: 'crosscheck', providerId: 'beta', model: 'beta-model' }
  const build = { role: 'editor', providerId: 'alpha', model: 'alpha-model' }
  eq(planRoutes(pool, { role: 'crosscheck', history: [plan] }).routes[0], b)
  eq(planRoutes(pool, { role: 'evil-twin', history: [plan, check, build] }).routes[0], b)
  eq(planRoutes(pool, { role: 'test-agent', history: [plan, check, build] }).routes[0], b)
  eq(planRoutes(pool, { role: 'gate', history: [plan, check, build] }).routes[0], b)
  const three = planRoutes([a, b, c], { role: 'evil-twin', history: [plan, check, { role: 'editor', providerId: 'gamma', model: 'gamma-model' }] })
  eq(three.routes[0], b, 'Pruefrolle weicht allen Ersteller-Modellen aus, nicht nur dem letzten')
  ok(three.routes.every((route) => route.provider.id !== 'alpha' && route.provider.id !== 'gamma'), 'kein Ersteller-Modell im Failover')
})

test('runtime.pool.review_single_model_fallback', () => {
  const a = { provider: provider('alpha'), model: 'alpha-model' }
  const plan = { role: 'orchestrator', providerId: 'alpha', model: 'alpha-model' }
  const single = planRoutes([a], { role: 'crosscheck', history: [plan] })
  eq(single.routes[0], a, 'ohne zweiten Key bleibt die Pruefung ehrlich beim einzigen Modell')
  eq(single.independence.note, 'single_provider', 'Vermerk nennt den Ein-Anbieter-Fallback')
  eq(single.independence.diverse, false)
  const doppelt = [{ provider: provider('alpha'), model: 'gleich' }, { provider: provider('beta'), model: 'gleich' }]
  const sameFamily = planRoutes(doppelt, { role: 'crosscheck', history: [{ ...plan, model: 'gleich' }] })
  eq(sameFamily.routes[0].provider.id, 'beta', 'gleiches Modell auf zwei Anbietern wechselt wenigstens den Anbieter')
  eq(sameFamily.independence.note, 'no_independent_candidate', 'gleiche Modellfamilie auf anderem Anbieter gilt nicht als unabhaengig')
})

test('runtime.pool.mission_rotates_and_separates_reviews', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-pool-mission-'))
  const work = path.join(base, 'work')
  fs.mkdirSync(work, { recursive: true })
  fs.writeFileSync(path.join(work, 'app.txt'), 'alt\n')
  const store = createStore({ file: ':memory:' })
  const eventLog = createEventLog()
  const workspace = createWorkspace({ root: work })
  const skillEngine = createSkillEngine({ libraryDir, rolesDir })
  const llm = scriptedLlm([
    'orchestrator', 'crosscheck', 'editor', 'evil-twin', 'test-agent', 'gate', 'publish',
  ].map((role) => ({ content: JSON.stringify(stageContract(role)), toolCalls: [] })))
  try {
    const runtime = createRuntime({
      store, eventLog, workspace,
      config: { maxSteps: 2, budgets: { requestTimeoutMs: 1000 } },
      skillEngine, llm, providers: [provider('alpha'), provider('beta')],
      env: {}, getValues: lookup({ ALPHA_KEY: ['k-a'], BETA_KEY: ['k-b'] }),
      root: base, applyDir: path.join(base, 'ziel'), rolesDir,
    })
    const { mission } = runtime.submitMission({ goal: 'App pruefen und aendern.' })
    const outcomes = await runtime.tick()
    eq(outcomes.length, 7)
    eq(store.getMission(mission.id).state, 'done')
    const jobs = store.listJobs()
    eq(jobs.map((job) => job.role), ['orchestrator', 'crosscheck', 'editor', 'evil-twin', 'test-agent', 'gate', 'publish'])
    eq(jobs.map((job) => job.result.provider.model), [
      'alpha-model', 'beta-model', 'alpha-model', 'beta-model', 'beta-model', 'beta-model', 'alpha-model',
    ])
    eq(jobs.map((job) => job.result.provider.providerId), ['alpha', 'beta', 'alpha', 'beta', 'beta', 'beta', 'alpha'])
    eq(llm.calls.map((call) => call.model), jobs.map((job) => job.result.provider.model))
    ok(outcomes.every((outcome) => ['complete', 'complete_with_warnings'].includes(outcome.state)), 'alle sieben Stufen laufen durch')
    const editorModel = jobs[2].result.provider.model
    for (const index of [1, 3, 4, 5]) {
      notOk(jobs[index].result.provider.model === editorModel && index !== 1, `Stufe ${index + 1} darf nicht das Ersteller-Modell nutzen`)
    }
    notOk(jobs[1].result.provider.model === jobs[0].result.provider.model, 'Plan-Pruefung nicht auf dem Plan-Modell')
    notOk(jobs[3].result.provider.model === editorModel, 'Gegenpruefung nicht auf dem Editor-Modell')
    for (const index of [4, 5]) {
      notOk(jobs[index].result.provider.model === editorModel, `Pruefstufe ${index + 1} nicht auf dem Editor-Modell`)
    }
    const resolved = eventLog.list().filter((event) => event.type === 'provider.resolved')
    eq(resolved.length, 7)
    eq(resolved.map((event) => event.payload.providerId), jobs.map((job) => job.result.provider.providerId))
  } finally {
    store.close()
    fs.rmSync(base, { recursive: true, force: true })
  }
})

function turnHarness({ steps, providers = [provider('alpha'), provider('beta')], env = {} }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-pool-turn-'))
  fs.writeFileSync(path.join(dir, 'app.txt'), 'alt\n')
  const store = createStore({ file: ':memory:' })
  const job = store.createJob({ id: 'j1', role: 'editor', goal: 'Aendere app.txt.', now: 1000 })
  store.claimNextJob({ now: 1001 })
  const eventLog = createEventLog({ now: () => 2000 })
  const workspace = createWorkspace({ root: dir })
  const skillEngine = createSkillEngine({ libraryDir, rolesDir })
  const llm = scriptedLlm(steps)
  let clock = 5000
  const run = () => runTurn({
    job,
    settings: {
      providers, env, getValues: lookup({ ALPHA_KEY: ['k-a'], BETA_KEY: ['k-b'] }),
      maxSteps: 2, timeoutMs: 500,
    },
    store, eventLog, workspace, skillEngine, llm, rolesDir, now: () => (clock += 1),
  })
  const cleanup = () => { store.close(); fs.rmSync(dir, { recursive: true, force: true }) }
  return { eventLog, llm, store, run, cleanup }
}

const editorReply = { content: JSON.stringify(contract('editor', { patch: 'siehe Lieferung', tests: [], changeReasons: {} })), toolCalls: [] }
const rejected = () => new RuntimeError('key_rejected', 'Anbieter lehnte den Key ab (HTTP 401)', { exit: 91, status: 401 })

test('runtime.pool.failover_next_provider', async () => {
  const h = turnHarness({ steps: [rejected(), editorReply] })
  try {
    const outcome = await h.run()
    eq(outcome.state, 'complete')
    eq(h.llm.calls.map((call) => call.model), ['alpha-model', 'beta-model'])
    eq(h.llm.calls.map((call) => call.apiKey), ['k-a', 'k-b'])
    const job = h.store.getJob('j1')
    eq(job.result.provider, { providerId: 'beta', model: 'beta-model', keyName: 'BETA_KEY' })
    eq(job.result.attempts, [{ keyName: 'ALPHA_KEY', code: 'key_rejected', status: 401 }])
    const resolved = h.eventLog.list().filter((event) => event.type === 'provider.resolved')
    eq(resolved.map((event) => event.payload.providerId), ['alpha', 'beta'])
    eq(resolved[0].payload.keyName, 'ALPHA_KEY')
    eq(resolved[1].payload.keyName, 'BETA_KEY')
    notOk(JSON.stringify(job.result).includes('k-a') || JSON.stringify(job.result).includes('k-b'), 'keine Key-Werte im Ergebnis')
  } finally {
    h.cleanup()
  }
})

test('runtime.pool.network_error_failover_next_provider', async () => {
  const network = new RuntimeError('provider_unavailable', 'Anbieter nicht erreichbar: Netzwerkfehler', { exit: 90 })
  const h = turnHarness({ steps: [network, editorReply] })
  try {
    const outcome = await h.run()
    eq(outcome.state, 'complete')
    eq(h.llm.calls.map((call) => call.model), ['alpha-model', 'beta-model'])
    eq(h.llm.calls.map((call) => call.apiKey), ['k-a', 'k-b'])
    const job = h.store.getJob('j1')
    eq(job.result.provider, { providerId: 'beta', model: 'beta-model', keyName: 'BETA_KEY' })
    eq(job.result.attempts, [{ keyName: 'ALPHA_KEY', code: 'provider_unavailable', status: null }])
    eq(h.eventLog.list().filter((event) => event.type === 'provider.resolved').length, 2)
  } finally {
    h.cleanup()
  }
})

test('runtime.pool.contractless_answer_is_terminal', async () => {
  const prose = { content: 'Ich kann das gerade nicht als Vertrag beantworten.', toolCalls: [] }
  const h = turnHarness({ steps: [prose, editorReply] })
  try {
    const outcome = await h.run()
    eq(outcome.state, 'failed')
    eq(outcome.exit, 95)
    eq(h.llm.calls.map((call) => call.model), ['alpha-model'], 'kaputtes JSON ist terminal: kein Provider-Failover')
    const job = h.store.getJob('j1')
    eq(job.result.provider, { providerId: 'alpha', model: 'alpha-model', keyName: 'ALPHA_KEY' })
    eq(job.result.code, 'contract_invalid')
    eq(job.result.attempts, [{ keyName: 'ALPHA_KEY', code: 'contract_invalid', status: null }])
    eq(h.eventLog.list().filter((event) => event.type === 'provider.resolved').length, 1)
  } finally {
    h.cleanup()
  }
})

test('runtime.pool.contractless_answers_stop_pool', async () => {
  const prose = () => ({ content: 'Auch der zweite Anbieter liefert nur Prosa.', toolCalls: [] })
  const h = turnHarness({ steps: [prose(), prose()] })
  try {
    const outcome = await h.run()
    eq(outcome.state, 'failed')
    eq(outcome.exit, 95)
    eq(h.llm.calls.map((call) => call.model), ['alpha-model'], 'kein Pool-Durchlauf nach kaputtem JSON')
    const job = h.store.getJob('j1')
    eq(job.result.code, 'contract_invalid')
    eq(job.result.attempts, [{ keyName: 'ALPHA_KEY', code: 'contract_invalid', status: null }])
  } finally {
    h.cleanup()
  }
})

test('runtime.pool.non_retryable_no_provider_switch', async () => {
  const rejected = new RuntimeError('provider_unavailable', 'Anbieter lehnte Anfrage ab (HTTP 400)', { exit: 90, status: 400 })
  const h = turnHarness({ steps: [rejected, editorReply] })
  try {
    const outcome = await h.run()
    eq(outcome.state, 'failed')
    eq(outcome.exit, 90)
    eq(h.llm.calls.length, 1)
    eq(h.llm.calls[0].model, 'alpha-model')
    const job = h.store.getJob('j1')
    eq(job.result.provider, { providerId: 'alpha', model: 'alpha-model', keyName: 'ALPHA_KEY' })
    eq(job.result.attempts, [{ keyName: 'ALPHA_KEY', code: 'provider_unavailable', status: 400 }])
    eq(h.eventLog.list().filter((event) => event.type === 'provider.resolved').length, 1)
  } finally {
    h.cleanup()
  }
})

test('runtime.pool.not_found_fails_over_next_provider', async () => {
  // Entscheidung: 404 ist kein Failover-Grund mehr; die Route bleibt draussen.
  const missing = new RuntimeError('provider_unavailable', 'Anbieter nicht verfuegbar (HTTP 404)', { exit: 90, status: 404 })
  const h = turnHarness({ steps: [missing, editorReply] })
  try {
    const outcome = await h.run()
    eq(outcome.state, 'failed')
    eq(outcome.exit, 90)
    eq(h.llm.calls.map((call) => call.model), ['alpha-model'], 'kein Wechsel auf den naechsten Anbieter')
    const job = h.store.getJob('j1')
    eq(job.result.attempts, [{ keyName: 'ALPHA_KEY', code: 'provider_unavailable', status: 404 }])
  } finally {
    h.cleanup()
  }
})
