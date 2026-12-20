// Pflichtfaelle fuer die Review-Unabhaengigkeit (D4/M3): Familienregel,
// unabhaengiger Failover, Vermerk-Fallback und der Runtime-Nachweis.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk } from '../helpers/harness.mjs'
import { validateContract } from '../../factory/core/contract.mjs'
import {
  PROOF_FIELD, PROOF_FIELDS, modelFamily, isIndependentRoute, pickIndependentRoute,
  independenceProofFor, reviewIndependenceProblem,
} from '../../factory/core/review-independence.mjs'
import { REVIEW_ROLES, isReviewRole, planRoutes } from '../../factory/runtime/routing.mjs'
import { createStore } from '../../factory/runtime/store.mjs'
import { createWorkspace } from '../../factory/runtime/workspace.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { runTurn } from '../../factory/runtime/turn.mjs'
import { RuntimeError } from '../../factory/runtime/errors.mjs'

export const required = [
  'runtime.review.independent_route_avoids_family',
  'runtime.review.failover_stays_independent',
  'runtime.review.single_provider_fallback_note',
  'runtime.review.same_family_fallback_note',
  'runtime.review.no_submission_note',
  'runtime.review.proof_written_by_runtime',
  'runtime.review.forged_proof_rejected',
]

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const rolesDir = path.join(ROOT, 'factory/roles')
const libraryDir = path.join(ROOT, 'factory/skill')

const provider = (id, over = {}) => ({
  id, name: id, baseUrl: `https://${id}.test/v1`, defaultModel: `${id}-model`,
  keyEnv: [`${id.toUpperCase()}_KEY`], maxTokens: 1000, supportsTools: true, ...over,
})
const route = (id, model) => ({ provider: provider(id), model })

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
const reviewReply = (role = 'crosscheck', over = {}) => ({
  content: JSON.stringify(contract(role, { verdict: 'pass', findings: [], ...over })), toolCalls: [],
})

function scriptedLlm(steps) {
  const queue = steps.slice()
  const calls = []
  return {
    calls,
    async chat(args) {
      calls.push({ model: args.model, baseUrl: args.baseUrl })
      if (queue.length === 0) throw new Error('Fake-LLM: keine Antwort mehr')
      const next = queue.shift()
      if (next instanceof Error) throw next
      return { content: next.content ?? '', toolCalls: next.toolCalls ?? [] }
    },
  }
}

function turnHarness({ steps, providers, prior = [], jobRole = 'crosscheck', missionId = 'm1' }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-review-'))
  fs.writeFileSync(path.join(dir, 'app.txt'), 'alt\n')
  const store = createStore({ file: ':memory:' })
  const keys = {}
  for (const entry of providers) keys[`${entry.id.toUpperCase()}_KEY`] = [`k-${entry.id}`]
  let ts = 1000
  for (const entry of prior) {
    const priorId = entry.id ?? `prior-${ts}`
    store.createJob({ id: priorId, role: entry.role, goal: 'Erstelle app.txt.', missionId, now: ts++ })
    store.finishJob(priorId, {
      state: 'complete', exit: 0, result: { provider: { providerId: entry.providerId, model: entry.model, keyName: 'X' } }, now: ts++,
    })
  }
  const job = store.createJob({ id: 'j1', role: jobRole, goal: 'Pruefe app.txt.', missionId: missionId ?? undefined, now: ts++ })
  store.claimJob('j1')
  const eventLog = createEventLog({ now: () => 5000 })
  const workspace = createWorkspace({ root: dir })
  const skillEngine = createSkillEngine({ libraryDir, rolesDir })
  const llm = scriptedLlm(steps)
  let clock = 6000
  const run = () => runTurn({
    job,
    settings: { providers, env: {}, getValues: lookup(keys), maxSteps: 2, timeoutMs: 500 },
    store, eventLog, workspace, skillEngine, llm, rolesDir, now: () => (clock += 1),
  })
  const cleanup = () => { store.close(); fs.rmSync(dir, { recursive: true, force: true }) }
  return { run, llm, store, cleanup }
}

test('runtime.review.independent_route_avoids_family', () => {
  eq(modelFamily('nvidia/nemotron-3.5-super-vl-120b-a12b'), 'nemotron')
  eq(modelFamily('nvidia/nemotron-3.5-super-vl:free'), 'nemotron')
  eq(modelFamily('openai/gpt-oss-20b'), 'gpt')
  eq(modelFamily('gpt-oss:20b'), 'gpt')
  eq(modelFamily('llama-3.3-70b-versatile'), 'llama')
  eq(modelFamily('agnes-3.0-flash'), 'agnes')
  eq(modelFamily('gemini-3.5-flash-lite'), 'gemini')
  eq([...REVIEW_ROLES], ['crosscheck', 'evil-twin', 'test-agent', 'gate', 'red-team'])
  ok(isReviewRole('crosscheck') && isReviewRole('red-team'))
  notOk(isReviewRole('editor'))
  const pool = [
    route('nvidia', 'nvidia/nemotron-3.5-super-vl-120b-a12b'),
    route('openrouter', 'nvidia/nemotron-3.5-super-vl:free'),
    route('groq', 'openai/gpt-oss-20b'),
    route('agnes', 'agnes-3.0-flash'),
  ]
  const history = [
    { role: 'orchestrator', providerId: 'nvidia', model: 'nvidia/nemotron-3.5-super-vl-120b-a12b' },
    { role: 'editor', providerId: 'openrouter', model: 'nvidia/nemotron-3.5-super-vl:free' },
  ]
  const plan = planRoutes(pool, { role: 'crosscheck', history })
  eq(plan.routes.map((entry) => entry.provider.id), ['groq', 'agnes'], 'gleiche Familie auf anderem Anbieter ist nicht unabhaengig')
  eq(plan.independence.diverse, true)
  eq(plan.independence.note, null)
  eq(plan.independence.submissions.length, 2)
  const submissions = plan.independence.submissions
  notOk(isIndependentRoute(pool[1], submissions), 'openrouter/nemotron teilt die Familie mit nvidia/nemotron')
  eq(pickIndependentRoute(pool, submissions), pool[2])
  const onlyFamily = planRoutes([pool[0], pool[1]], { role: 'evil-twin', history: [history[0]] })
  eq(onlyFamily.routes.length, 2, 'ohne unabhaengigen Kandidaten bleibt die Basis-Rangfolge')
  eq(onlyFamily.independence.note, 'no_independent_candidate')
})

test('runtime.review.failover_stays_independent', async () => {
  const a = route('alpha', 'alpha-model')
  const b = route('beta', 'beta-model')
  const c = route('gamma', 'gamma-model')
  const plan = planRoutes([a, b, c], {
    role: 'crosscheck',
    history: [{ role: 'orchestrator', providerId: 'alpha', model: 'alpha-model' }],
  })
  eq(plan.routes.map((entry) => entry.provider.id), ['beta', 'gamma'], 'Failover enthaelt nur unabhaengige Routen')
  const h = turnHarness({
    providers: [provider('alpha'), provider('beta'), provider('gamma')],
    prior: [{ id: 'p0', role: 'orchestrator', providerId: 'alpha', model: 'alpha-model' }],
    steps: [new RuntimeError('key_rejected', 'Key abgelehnt (HTTP 401)', { exit: 91, status: 401 }), reviewReply()],
  })
  try {
    const outcome = await h.run()
    eq(outcome.state, 'complete')
    eq(h.llm.calls.map((call) => call.model), ['beta-model', 'gamma-model'])
    notOk(h.llm.calls.some((call) => call.model === 'alpha-model'), 'kein stiller Rueckfall auf das Einreicher-Modell')
    const job = h.store.getJob('j1')
    eq(job.result.provider, { providerId: 'gamma', model: 'gamma-model', keyName: 'GAMMA_KEY' })
    eq(job.result.attempts, [{ keyName: 'BETA_KEY', code: 'key_rejected', status: 401 }])
    eq(job.result.contract.independence.reviewerProvider, 'gamma')
    eq(job.result.contract.independence.diverse, true)
  } finally {
    h.cleanup()
  }
})

test('runtime.review.single_provider_fallback_note', async () => {
  const a = route('alpha', 'alpha-model')
  const plan = planRoutes([a], {
    role: 'gate',
    history: [{ role: 'orchestrator', providerId: 'alpha', model: 'alpha-model' }],
  })
  eq(plan.routes, [a])
  eq(plan.independence, {
    submissions: [{ providerId: 'alpha', model: 'alpha-model' }],
    diverse: false,
    note: 'single_provider',
  })
  const h = turnHarness({
    providers: [provider('alpha')],
    prior: [{ id: 'p0', role: 'orchestrator', providerId: 'alpha', model: 'alpha-model' }],
    jobRole: 'gate',
    steps: [reviewReply('gate')],
  })
  try {
    const outcome = await h.run()
    eq(outcome.state, 'complete', 'Ein-Anbieter-Pool bricht die Pruefung nicht ab')
    eq(outcome.exit, 0)
    const job = h.store.getJob('j1')
    const proof = job.result.contract[PROOF_FIELD]
    eq(proof.decidedBy, 'runtime')
    eq(proof.diverse, false)
    eq(proof.note, 'single_provider')
    eq(proof.submitterProvider, 'alpha')
    eq(proof.submitterModel, 'alpha-model')
    eq(proof.reviewerFamily, 'alpha')
    eq(reviewIndependenceProblem(job.result.contract, { actualProvider: 'alpha', actualModel: 'alpha-model' }), null)
  } finally {
    h.cleanup()
  }
})

test('runtime.review.same_family_fallback_note', () => {
  const nvidia = route('nvidia', 'nvidia/nemotron-3.5-super-vl-120b-a12b')
  const openrouter = route('openrouter', 'nvidia/nemotron-3.5-super-vl:free')
  const groq = route('groq', 'openai/gpt-oss-20b')
  const ollama = route('ollama', 'gpt-oss:20b')
  notOk(isIndependentRoute(ollama, [{ providerId: 'groq', model: 'openai/gpt-oss-20b' }]))
  notOk(isIndependentRoute(openrouter, [{ providerId: 'nvidia', model: 'nvidia/nemotron-3.5-super-vl-120b-a12b' }]))
  const submissions = [{ providerId: 'nvidia', model: 'nvidia/nemotron-3.5-super-vl-120b-a12b' }]
  const plan = planRoutes([nvidia, openrouter], {
    role: 'test-agent',
    history: [{ role: 'orchestrator', providerId: 'nvidia', model: 'nvidia/nemotron-3.5-super-vl-120b-a12b' }],
  })
  eq(plan.routes.length, 2)
  eq(plan.independence.diverse, false)
  eq(plan.independence.note, 'no_independent_candidate')
  const proof = independenceProofFor({
    reviewer: { providerId: 'openrouter', model: 'nvidia/nemotron-3.5-super-vl:free' },
    submissions,
    pool: [nvidia, openrouter],
  })
  eq(proof.diverse, false)
  eq(proof.note, 'no_independent_candidate')
  eq(proof.reviewerFamily, 'nemotron')
  eq(proof.submittedFamilies, ['nemotron'])
  eq(proof.submitterProvider, 'nvidia')
})

test('runtime.review.no_submission_note', () => {
  const a = route('alpha', 'alpha-model')
  const b = route('beta', 'beta-model')
  const plan = planRoutes([a, b], { role: 'crosscheck', history: [] })
  eq(plan.routes, [a, b])
  eq(plan.independence, { submissions: [], diverse: false, note: 'no_submission' })
  const proof = independenceProofFor({
    reviewer: { providerId: 'alpha', model: 'alpha-model' },
    submissions: [],
    pool: [a, b],
  })
  eq(proof.diverse, false)
  eq(proof.note, 'no_submission')
  eq(proof.submitterProvider, '')
  eq(proof.submitterModel, '')
  eq(proof.submittedProviders, [])
  eq(proof.submittedModels, [])
  eq(proof.submittedFamilies, [])
  const check = validateContract(contract('crosscheck', {
    verdict: 'pass', findings: [], independence: proof,
  }), { role: 'crosscheck' })
  ok(check.ok, JSON.stringify(check.errors))
})

test('runtime.review.proof_written_by_runtime', async () => {
  const forged = {
    decidedBy: 'model', reviewerProvider: 'fake', reviewerModel: 'fake-model',
    submitterProvider: 'nobody', submitterModel: 'nothing',
    submittedProviders: [], submittedModels: [], reviewerFamily: 'fake',
    submittedFamilies: [], diverse: true, note: null,
  }
  const h = turnHarness({
    providers: [provider('alpha'), provider('beta')],
    prior: [{ id: 'p0', role: 'orchestrator', providerId: 'alpha', model: 'alpha-model' }],
    steps: [reviewReply('crosscheck', { independence: forged })],
  })
  try {
    const outcome = await h.run()
    eq(outcome.state, 'complete')
    const job = h.store.getJob('j1')
    eq(job.result.provider, { providerId: 'beta', model: 'beta-model', keyName: 'BETA_KEY' })
    const proof = job.result.contract.independence
    eq(proof.decidedBy, 'runtime', 'Runtime ueberschreibt jede Modellangabe im Nachweis')
    eq(proof.reviewerProvider, 'beta')
    eq(proof.reviewerModel, 'beta-model')
    eq(proof.reviewerFamily, 'beta')
    eq(proof.submitterProvider, 'alpha')
    eq(proof.submitterModel, 'alpha-model')
    eq(proof.submittedProviders, ['alpha'])
    eq(proof.submittedModels, ['alpha-model'])
    eq(proof.submittedFamilies, ['alpha'])
    eq(proof.diverse, true)
    eq(proof.note, null)
    eq(Object.keys(proof).sort(), [...PROOF_FIELDS].sort(), 'Nachweis traegt genau die Pflichtfelder')
  } finally {
    h.cleanup()
  }
})

test('runtime.review.forged_proof_rejected', () => {
  const base = contract('red-team', { verdict: 'pass', findings: [] })
  notOk(validateContract(base, { role: 'red-team' }).ok)
  eq(validateContract(base, { role: 'red-team' }).errors[0].code, 'independence_missing')
  const good = independenceProofFor({
    reviewer: { providerId: 'beta', model: 'beta-model' },
    submissions: [{ providerId: 'alpha', model: 'alpha-model' }],
    pool: [route('alpha', 'alpha-model'), route('beta', 'beta-model')],
  })
  ok(validateContract({ ...base, independence: good }, { role: 'red-team' }).ok)
  const forged = { ...good, decidedBy: 'model' }
  eq(validateContract({ ...base, independence: forged }, { role: 'red-team' }).errors[0].code, 'independence_inconsistent')
  const lying = { ...good, reviewerProvider: 'alpha', reviewerModel: 'alpha-model', reviewerFamily: 'alpha' }
  eq(validateContract({ ...base, independence: lying }, { role: 'red-team' }).errors[0].code, 'independence_inconsistent')
  const otherRoute = validateContract({ ...base, independence: good }, {
    role: 'red-team', actualProvider: 'gamma', actualModel: 'gamma-model',
  })
  eq(otherRoute.errors[0].code, 'independence_inconsistent', 'Nachweis muss zur tatsaechlichen Route passen')
  const missingField = { ...good }
  delete missingField.submittedFamilies
  eq(validateContract({ ...base, independence: missingField }, { role: 'red-team' }).errors[0].code, 'independence_incomplete')
  ok(validateContract(contract('editor'), { role: 'editor' }).ok, 'nicht-Pruefrollen brauchen keinen Nachweis')
})
