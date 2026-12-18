// Pflichtfaelle fuer den Modellkatalog: Nemotron 120VL/Lightning und Agnes
// 3.0/2.5 Flash sind gelistet, waehlbar und die Routine-Modellwahl akzeptiert
// genau diese IDs. Keine Keys, keine erfundenen Modelle.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk, includes, throws } from '../helpers/harness.mjs'
import { loadProviders, resolveProvider, resolveProviderPool } from '../../factory/runtime/providers.mjs'
import { createEvolutionService } from '../../factory/evolution/service.mjs'
import { createStore } from '../../factory/runtime/store.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { scriptedLlm, testKeys } from './fake.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const rolesDir = path.join(ROOT, 'factory/roles')
const libraryDir = path.join(ROOT, 'factory/skill')
const NVIDIA_MODELS = ['nvidia/nemotron-3.5-super-vl-120b-a12b', 'nvidia/nemotron-3.5-lightning-30b-a3b']
const AGNES_MODELS = ['agnes-3.0-flash', 'agnes-2.5-flash']

export const required = [
  'runtime.models.catalog_nvidia_agnes',
  'runtime.models.evolution_selects_all_four',
  'runtime.models.agnes_flash_only',
  'runtime.models.pool_uses_catalog_defaults',
  'runtime.models.openrouter_default_super',
]

function makeService(providers) {
  const store = createStore({ file: ':memory:' })
  const eventLog = createEventLog({ now: () => 9000 })
  const service = createEvolutionService({
    store, eventLog, skillEngine: createSkillEngine({ libraryDir, rolesDir }), llm: scriptedLlm([]),
    providers, env: {}, getValues: testKeys({}), now: () => 10000,
  })
  return { store, eventLog, service }
}

test('runtime.models.catalog_nvidia_agnes', () => {
  const providers = loadProviders()
  const nvidia = providers.find((entry) => entry.id === 'nvidia')
  const agnes = providers.find((entry) => entry.id === 'agnes')
  ok(nvidia && agnes, 'nvidia und agnes muessen im Katalog stehen')
  const nvidiaIds = nvidia.models.map((model) => model.id)
  const agnesIds = agnes.models.map((model) => model.id)
  for (const id of NVIDIA_MODELS) includes(nvidiaIds, id)
  for (const id of AGNES_MODELS) includes(agnesIds, id)
  eq(nvidia.defaultModel, NVIDIA_MODELS[0])
  eq(agnes.defaultModel, 'agnes-3.0-flash')
  const lightning = nvidia.models.find((model) => model.id === NVIDIA_MODELS[1])
  ok(lightning.contextWindow >= 1000000, 'Lightning muss den grossen Kontext tragen')
  const agnes30 = agnes.models.find((model) => model.id === 'agnes-3.0-flash')
  eq(agnes30.contextWindow, 524288)
  eq(agnes30.capabilities.maxOutputTokens, 65536)
})

test('runtime.models.agnes_flash_only', () => {
  const agnes = loadProviders().find((entry) => entry.id === 'agnes')
  eq(agnes.models.map((model) => model.id).sort(), [...AGNES_MODELS].sort())
  for (const model of agnes.models) ok(/^agnes-\d+\.\d+-flash$/.test(model.id), `kein Flash-Modell: ${model.id}`)
  ok(agnes.notes.includes('agnes-3.0-flash') && agnes.notes.includes('agnes-2.5-flash'))
})

test('runtime.models.evolution_selects_all_four', () => {
  const providers = loadProviders()
  const h = makeService(providers)
  try {
    const pairs = [
      ['nvidia', NVIDIA_MODELS[0]], ['nvidia', NVIDIA_MODELS[1]],
      ['agnes', 'agnes-3.0-flash'], ['agnes', 'agnes-2.5-flash'],
    ]
    for (const [providerId, model] of pairs) {
      const config = h.service.setModel({ providerId, model })
      eq(config.providerId, providerId)
      eq(config.model, model)
      eq(config.source, 'settings')
      const entry = config.providers.find((provider) => provider.id === providerId)
      includes(entry.models, model)
    }
    const changed = h.eventLog.list().filter((event) => event.type === 'evolution.model.changed')
    eq(changed.length, 4)
    notOk(JSON.stringify(h.service.snapshot()).includes('test-key'), 'Snapshot darf keine Keys tragen')
    throws(() => h.service.setModel({ providerId: 'agnes', model: 'agnes-3.0-pro' }), /Modell/i)
    throws(() => h.service.setModel({ providerId: 'nvidia', model: 'nvidia/nemotron-3.5-super-vl' }), /Modell/i)
  } finally { h.store.close() }
})

test('runtime.models.openrouter_default_super', () => {
  const openrouter = loadProviders().find((entry) => entry.id === 'openrouter')
  ok(openrouter, 'openrouter muss im Katalog stehen')
  eq(openrouter.defaultModel, 'nvidia/nemotron-3.5-super-vl:free')
  eq(openrouter.models[0].id, 'nvidia/nemotron-3.5-super-vl:free')
  eq(openrouter.models[0].contextWindow, 1000000)
  eq(openrouter.contextWindow, 1000000)
  includes(openrouter.models.map((model) => model.id), 'nvidia/nemotron-3.5-lightning:free')
})

test('runtime.models.pool_uses_catalog_defaults', () => {
  const providers = loadProviders()
  const keys = testKeys({ NVIDIA_API_KEY: ['nv-key'], AGNES_API_KEY: ['ag-key'] })
  const pool = resolveProviderPool({ providers, env: {}, getValues: keys })
  const nvidia = pool.find((route) => route.provider.id === 'nvidia')
  const agnes = pool.find((route) => route.provider.id === 'agnes')
  eq(nvidia.model, NVIDIA_MODELS[0])
  eq(agnes.model, 'agnes-3.0-flash')
  const lightning = resolveProvider({ providers, env: {}, getValues: keys, requestedProvider: 'nvidia', requestedModel: NVIDIA_MODELS[1] })
  eq(lightning.model, NVIDIA_MODELS[1])
  const agnes25 = resolveProvider({ providers, env: {}, getValues: keys, requestedProvider: 'agnes', requestedModel: 'agnes-2.5-flash' })
  eq(agnes25.model, 'agnes-2.5-flash')
})
