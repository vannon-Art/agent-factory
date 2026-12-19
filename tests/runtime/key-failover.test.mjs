// Pflichtfaelle fuer das echte Format-Muster der Keys-Datei und Key-Failover:
// synthetische Temp-Dateien mit flachem NAME=wert-Format, Kommentaren,
// Leerzeilen, 27 Namen (inkl. unbekannter Felder) und mehreren Key-Slots.
// Keine echte Keys-Datei, keine echten Key-Werte, keine echten Key-Praefixe.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk } from '../helpers/harness.mjs'
import { createStore } from '../../factory/runtime/store.mjs'
import { createWorkspace } from '../../factory/runtime/workspace.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { RuntimeError } from '../../factory/runtime/errors.mjs'
import { runTurn } from '../../factory/runtime/turn.mjs'
import { loadProviders, resolveProvider } from '../../factory/runtime/providers.mjs'

export const required = [
  'runtime.keyfail.format_pattern_candidates',
  'runtime.keyfail.401_switches_to_second_slot',
  'runtime.keyfail.429_rotates_to_third_slot',
  'runtime.keyfail.exhausted_secret_free',
  'runtime.keyfail.non_retryable_stops_immediately',
  'runtime.keyfail.network_error_switches_slot',
  'runtime.keyfail.keyless_provider_metadata',
]

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const rolesDir = path.join(ROOT, 'factory/roles')
const libraryDir = path.join(ROOT, 'factory/skill')

// Exakt die 27 Namen der echten factory/.env; NVIDIA-Slots zuerst mit 01-03,
// alle weiteren Namen erhalten Fantasiewerte 04-27.
const KEY_NAMES = [
  'NVIDIA_API_KEY', 'NVIDIA_API_KEY_2', 'CCR_NVIDIA_API_KEY',
  'AGNES_API_KEY', 'AGNES_API_KEY_2', 'OPENROUTER_API_KEY', 'OPENROUTER_API_KEY_2',
  'CCR_GROK_CLI_API_KEY', 'CCR_KEY_LOCAL_GATEWAY', 'CCR_KEY_PROFILE_CLAUDE_CODE_2',
  'CCR_KEY_PROFILE_CLAUDE_DESIGN', 'CCR_KEY_PROFILE_CODEX', 'CCR_KEY_PROFILE_GROK_CLI',
  'CLOUDFLARE_API_KEY', 'DSH_CREDENTIAL_SECRET', 'ELEVENLABS_API_KEY', 'EXA_API_KEY',
  'GITHUB_PAT', 'LIGHTRAG_TOKEN_SECRET', 'NINEROUTER_CLI_SECRET', 'NINEROUTER_GATEWAY_KEY',
  'NINEROUTER_JWT_SECRET', 'OPENCODE_SERVICE_PASSWORD', 'REMOTE9_EXT_RELAY_TOKEN',
  'REMOTE9_MCP_TOKEN', 'REMOTE9_MCP_TOKEN_2', 'ZEROLIMIT_API_KEY',
]

const fixtureValue = (name) => {
  const index = KEY_NAMES.indexOf(name)
  return `fixture-wert-${String(index + 1).padStart(2, '0')}`
}

const SECRETS = ['NVIDIA_API_KEY', 'NVIDIA_API_KEY_2', 'CCR_NVIDIA_API_KEY'].map(fixtureValue)

function makeFixture() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-keyfail-'))
  fs.mkdirSync(path.join(dir, 'factory'))
  fs.mkdirSync(path.join(dir, 'work'))
  const lines = [
    '# synthetische Fixture im Format der echten factory/.env',
    '# nur Fantasiewerte, keine echten Schluessel',
    '',
  ]
  for (const name of KEY_NAMES) lines.push(`${name}=${fixtureValue(name)}`)
  lines.push('', '# Ende der Fixture', '')
  fs.writeFileSync(path.join(dir, 'factory', '.env'), lines.join('\n'))
  return {
    dir,
    workspaceRoot: path.join(dir, 'work'),
    cleanup: () => fs.rmSync(dir, { recursive: true, force: true }),
  }
}

function editorContract() {
  return {
    role: 'editor',
    status: 'complete',
    summary: 'Die Aufgabe wurde im Auftrag erledigt.',
    evidence: ['Pruefung der Antwort: vollstaendig'],
    board: {
      state: 'done',
      summary: 'Auftrag abgeschlossen.',
      openTasks: [],
      knownIssues: [],
      checked: ['auftrag'],
      handoff: '',
    },
    patch: 'siehe Lieferung',
    tests: [],
    changeReasons: {},
  }
}

function fakeLlm(steps) {
  const queue = steps.slice()
  const calls = []
  return {
    calls,
    async chat(args) {
      calls.push({ apiKey: args.apiKey, model: args.model })
      const next = queue.shift()
      if (next instanceof Error) throw next
      if (!next) throw new Error('Fake-LLM: keine Antwort mehr geskriptet')
      return { content: next, toolCalls: [] }
    },
  }
}

const rejection = (status) => new RuntimeError(
  'key_rejected',
  `Anbieter lehnte den Key ab (HTTP ${status})`,
  { exit: 91, status },
)
const unavailable = (status) => new RuntimeError(
  'provider_unavailable',
  status ? `Anbieter nicht verfuegbar (HTTP ${status})` : 'Anbieter nicht erreichbar: Netzwerkfehler',
  status ? { exit: 90, status } : { exit: 90 },
)

function turnHarness({ steps, providers = loadProviders(), provider = 'nvidia' }) {
  const fixture = makeFixture()
  const store = createStore({ file: ':memory:' })
  const job = store.createJob({ id: 'j1', role: 'editor', goal: 'Aendere app.txt.', now: 1000 })
  store.claimNextJob({ now: 1001 })
  const eventLog = createEventLog({ now: () => 2000 })
  const workspace = createWorkspace({ root: fixture.workspaceRoot })
  const skillEngine = createSkillEngine({ libraryDir, rolesDir })
  const llm = fakeLlm(steps)
  let clock = 5000
  const settings = {
    providers, env: {}, root: fixture.dir, provider,
    maxSteps: 2, timeoutMs: 500,
  }
  const run = () => runTurn({
    job, settings, store, eventLog, workspace,
    skillEngine, llm, rolesDir, now: () => (clock += 1),
  })
  const cleanup = () => {
    store.close()
    fixture.cleanup()
  }
  return { fixture, store, eventLog, llm, run, cleanup }
}

const noKeyLeak = (value, label) => {
  const text = JSON.stringify(value)
  for (const secret of SECRETS) notOk(text.includes(secret), `${label} enthaelt einen Key-Wert`)
  notOk(text.includes('fixture-wert-0'), `${label} enthaelt ein Key-Wert-Muster`)
}

test('runtime.keyfail.format_pattern_candidates', () => {
  const fixture = makeFixture()
  try {
    const providers = loadProviders()
    const nvidia = providers.find((entry) => entry.id === 'nvidia')
    const route = resolveProvider({
      providers, env: {}, root: fixture.dir, requestedProvider: 'nvidia',
    })
    eq(route.provider.id, 'nvidia')
    eq(route.apiKey, 'fixture-wert-01')
    eq(route.keyName, 'NVIDIA_API_KEY')
    eq(route.model, nvidia.defaultModel)
    eq(route.keys, [
      { apiKey: 'fixture-wert-01', keyName: 'NVIDIA_API_KEY' },
      { apiKey: 'fixture-wert-02', keyName: 'NVIDIA_API_KEY_2' },
      { apiKey: 'fixture-wert-03', keyName: 'CCR_NVIDIA_API_KEY' },
    ])
  } finally {
    fixture.cleanup()
  }
})

test('runtime.keyfail.401_switches_to_second_slot', async () => {
  const h = turnHarness({ steps: [rejection(401), JSON.stringify(editorContract())] })
  try {
    const outcome = await h.run()
    eq(outcome.state, 'complete')
    eq(h.llm.calls.length, 2)
    eq(h.llm.calls[0].apiKey, 'fixture-wert-01')
    eq(h.llm.calls[1].apiKey, 'fixture-wert-02')
    eq(h.llm.calls[1].model, 'nvidia/nemotron-3.5-super-vl-120b-a12b')
    const job = h.store.getJob('j1')
    eq(job.result.provider, {
      providerId: 'nvidia',
      model: 'nvidia/nemotron-3.5-super-vl-120b-a12b',
      keyName: 'NVIDIA_API_KEY_2',
    })
    eq(job.result.attempts, [{ keyName: 'NVIDIA_API_KEY', code: 'key_rejected', status: 401 }])
    const resolved = h.eventLog.list().filter((event) => event.type === 'provider.resolved')
    ok(resolved.length >= 1, 'provider.resolved fehlt')
    eq(resolved[0].payload.providerId, 'nvidia')
    eq(resolved[0].payload.model, 'nvidia/nemotron-3.5-super-vl-120b-a12b')
    eq(resolved[0].payload.keyName, 'NVIDIA_API_KEY')
    eq(resolved[0].jobId, 'j1')
    noKeyLeak(job, 'Job')
    noKeyLeak(h.eventLog.list(), 'EventLog')
  } finally {
    h.cleanup()
  }
})

test('runtime.keyfail.429_rotates_to_third_slot', async () => {
  const steps = [unavailable(429), rejection(401), JSON.stringify(editorContract())]
  const h = turnHarness({ steps })
  try {
    const outcome = await h.run()
    eq(outcome.state, 'complete')
    eq(h.llm.calls.length, 3)
    eq(h.llm.calls.map((call) => call.apiKey), SECRETS)
    const job = h.store.getJob('j1')
    eq(job.result.provider.keyName, 'CCR_NVIDIA_API_KEY')
    eq(job.result.attempts, [
      { keyName: 'NVIDIA_API_KEY', code: 'provider_unavailable', status: 429 },
      { keyName: 'NVIDIA_API_KEY_2', code: 'key_rejected', status: 401 },
    ])
    noKeyLeak(job, 'Job')
  } finally {
    h.cleanup()
  }
})

test('runtime.keyfail.exhausted_secret_free', async () => {
  const h = turnHarness({ steps: [rejection(401), rejection(401), rejection(401)] })
  try {
    const outcome = await h.run()
    eq(outcome.state, 'failed')
    eq(outcome.exit, 91)
    eq(h.llm.calls.length, 3)
    const job = h.store.getJob('j1')
    eq(job.result.code, 'key_rejected')
    eq(job.result.attempts.length, 3)
    eq(job.result.attempts.map((entry) => entry.keyName), [
      'NVIDIA_API_KEY', 'NVIDIA_API_KEY_2', 'CCR_NVIDIA_API_KEY',
    ])
    eq(job.result.provider.keyName, 'CCR_NVIDIA_API_KEY')
    noKeyLeak(job, 'Job')
    noKeyLeak(h.eventLog.list(), 'EventLog')
    notOk(JSON.stringify(h.eventLog.list()).includes('fixture-wert-0'), 'EventLog enthaelt Wertmuster')
  } finally {
    h.cleanup()
  }
})

test('runtime.keyfail.non_retryable_stops_immediately', async () => {
  const h = turnHarness({ steps: [unavailable(400), JSON.stringify(editorContract())] })
  try {
    const outcome = await h.run()
    eq(outcome.state, 'failed')
    eq(outcome.exit, 90)
    eq(h.llm.calls.length, 1)
    const job = h.store.getJob('j1')
    eq(job.result.code, 'provider_unavailable')
    eq(job.result.attempts.length, 1)
    eq(job.result.attempts[0].keyName, 'NVIDIA_API_KEY')
    eq(job.result.attempts[0].code, 'provider_unavailable')
    eq(job.result.attempts[0].status, 400)
    noKeyLeak(job, 'Job')
  } finally {
    h.cleanup()
  }
})

test('runtime.keyfail.network_error_switches_slot', async () => {
  const h = turnHarness({ steps: [unavailable(null), JSON.stringify(editorContract())] })
  try {
    const outcome = await h.run()
    eq(outcome.state, 'complete')
    eq(h.llm.calls.length, 2)
    eq(h.llm.calls[0].apiKey, 'fixture-wert-01')
    eq(h.llm.calls[1].apiKey, 'fixture-wert-02')
    const job = h.store.getJob('j1')
    eq(job.result.provider, {
      providerId: 'nvidia',
      model: 'nvidia/nemotron-3.5-super-vl-120b-a12b',
      keyName: 'NVIDIA_API_KEY_2',
    })
    eq(job.result.attempts, [{ keyName: 'NVIDIA_API_KEY', code: 'provider_unavailable', status: null }])
    noKeyLeak(job, 'Job')
  } finally {
    h.cleanup()
  }
})

test('runtime.keyfail.keyless_provider_metadata', async () => {
  const local = {
    id: 'local', name: 'Lokal', baseUrl: 'http://127.0.0.1:11434/v1',
    defaultModel: 'lokal-modell', keyEnv: [], maxTokens: 100,
  }
  const h = turnHarness({
    steps: [JSON.stringify(editorContract())], providers: [local], provider: 'local',
  })
  try {
    const outcome = await h.run()
    eq(outcome.state, 'complete')
    eq(h.llm.calls.length, 1)
    eq(h.llm.calls[0].apiKey, null)
    const job = h.store.getJob('j1')
    eq(job.result.provider, { providerId: 'local', model: 'lokal-modell', keyName: 'keyless' })
    const resolved = h.eventLog.list().find((event) => event.type === 'provider.resolved')
    ok(resolved, 'provider.resolved fehlt beim lokalen Anbieter')
    eq(resolved.payload.providerId, 'local')
    eq(resolved.payload.model, 'lokal-modell')
    eq(resolved.payload.keyName, 'keyless')
  } finally {
    h.cleanup()
  }
})
