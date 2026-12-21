// Evolution-Service: Routine nach jedem Projekt-Turn, Modellwahl, Prompt-
// Assembler und gelernte Skills. Ein Service je Workspace-Store; keine Keys
// verlassen den Prozess.
import { RuntimeError } from '../runtime/errors.mjs'
import { resolveProvider, resolveProviderPool } from '../runtime/providers.mjs'
import { composeLearnedSkills } from '../skills/blocks.mjs'
import { assemblePrompt } from './prompts.mjs'
import { promptBudgetForRole } from './prompt-budget.mjs'
import { runRoutine } from './routine.mjs'
import { dedupeEvolutionBlocks } from './duplicates.mjs'
import { hubBudgetBonus, hubSnapshot as readHubSnapshot, unlockHubUpgrade as unlockHub } from './hub.mjs'

const clean = (value) => (typeof value === 'string' ? value.trim() : '')
const isUsable = (entry) => Boolean(entry && entry.retired !== true && typeof entry.id === 'string' && entry.baseUrl && entry.defaultModel)

function modelIds(provider) {
  const ids = Array.isArray(provider.models)
    ? provider.models.map((model) => (typeof model === 'string' ? model : model?.id)).filter((id) => typeof id === 'string' && id.trim())
    : []
  if (!ids.includes(provider.defaultModel)) ids.unshift(provider.defaultModel)
  return [...new Set(ids)]
}

function cleanEnv(env) {
  const out = { ...(env || {}) }
  delete out.FACTORY_PROVIDER
  delete out.FACTORY_MODEL
  delete out.FACTORY_PROVIDER_POOL
  return out
}

export function createEvolutionService({
  store, eventLog, skillEngine, llm, settings = {}, providers, env = process.env, root, getValues, now = Date.now, keyPool = null, routine = true,
} = {}) {
  if (!store || !eventLog || !skillEngine || !llm) {
    throw new RuntimeError('runtime_error', 'Evolution-Service: Pflichtteile fehlen')
  }
  const clock = typeof now === 'function' ? now : () => now
  const providerList = Array.isArray(providers) ? providers : (Array.isArray(settings.providers) ? settings.providers : [])
  const baseEnv = cleanEnv(env)
  const setting = (key) => (typeof store.getSetting === 'function' ? store.getSetting(key) : null)
  // Altlasten einmal beim Start bereinigen; jede Routine prueft danach erneut.
  dedupeEvolutionBlocks({ store })

  function autoRoute() {
    try {
      return resolveProviderPool({ providers: providerList, env: baseEnv, root, getValues })[0] || null
    } catch {
      return null
    }
  }

  function resolveRoutineRoute() {
    const providerId = clean(setting('evolution.provider')) || clean(env?.FACTORY_ROUTINE_PROVIDER)
    const model = clean(setting('evolution.model')) || clean(env?.FACTORY_ROUTINE_MODEL)
    const routineEnv = { ...baseEnv }
    if (providerId) routineEnv.FACTORY_PROVIDER = providerId
    if (model) routineEnv.FACTORY_MODEL = model
    const route = resolveProviderPool({ providers: providerList, env: routineEnv, root, getValues })[0]
    if (!route) throw new RuntimeError('no_key', 'Kein Routine-Modell verfuegbar')
    return route
  }

  function getConfig() {
    const sProvider = clean(setting('evolution.provider'))
    const sModel = clean(setting('evolution.model'))
    const eProvider = clean(env?.FACTORY_ROUTINE_PROVIDER)
    const eModel = clean(env?.FACTORY_ROUTINE_MODEL)
    const source = sProvider || sModel ? 'settings' : (eProvider || eModel ? 'env' : 'auto')
    const auto = autoRoute()
    const providerId = sProvider || eProvider || auto?.provider?.id || null
    const model = sModel || eModel || auto?.model || null
    const providers = providerList.filter(isUsable).map((provider) => {
      let available = false
      let keyCount = 0
      try {
        // resolveProvider traegt die Gesamtzahl der Keys (totalKeys): jeder
        // Key ist eine eigene Budget-Einheit im Router-Pool.
        const route = resolveProvider({ providers: [provider], env: baseEnv, root, getValues, requestedProvider: provider.id })
        available = true
        keyCount = Number.isInteger(route?.totalKeys) ? route.totalKeys : 0
      } catch {
        available = false
      }
      return {
        id: provider.id, name: provider.name || provider.id, free: Boolean(provider.free),
        defaultModel: provider.defaultModel, models: modelIds(provider), available,
        keyCount, rpmLimit: Number.isInteger(provider.rpmLimit) ? provider.rpmLimit : null,
      }
    })
    return { providerId, model, source, providers }
  }

  function setModel({ providerId, model } = {}) {
    const wantedProvider = clean(providerId)
    const wantedModel = clean(model)
    if (!wantedProvider) throw new RuntimeError('bad_request', 'providerId fehlt')
    if (!wantedModel) throw new RuntimeError('bad_request', 'model fehlt')
    const provider = providerList.filter(isUsable).find((entry) => entry.id.toLowerCase() === wantedProvider.toLowerCase())
    if (!provider) throw new RuntimeError('bad_request', `Anbieter unbekannt: ${wantedProvider}`)
    if (!modelIds(provider).includes(wantedModel)) {
      throw new RuntimeError('bad_request', `Modell unbekannt bei ${provider.id}: ${wantedModel}`)
    }
    store.setSetting('evolution.provider', provider.id, { now: clock() })
    store.setSetting('evolution.model', wantedModel, { now: clock() })
    eventLog.append({ type: 'evolution.model.changed', payload: { providerId: provider.id, model: wantedModel } })
    return getConfig()
  }

  function afterTurn(job) {
    if (routine === false) return null
    if (!job || typeof job.id !== 'string' || !job.id.trim()) return null
    const run = store.createRoutineRun({ triggerJobId: job.id, now: clock() })
    eventLog.append({ type: 'evolution.routine.queued', payload: { runId: run.id, triggerJobId: job.id } })
    return run
  }

  async function runNext() {
    // Recovery: ein Lauf, der seit einer Stunde auf running haengt (Prozess-
    // Absturz zwischen Start und Abschluss), wird ehrlich fuer gescheitert
    // erklaert, statt die Warteschlange fuer immer zu blockieren.
    const staleBefore = clock() - 60 * 60 * 1000
    for (const stale of store.listRoutineRuns({ limit: 500 }).filter((entry) => entry.status === 'running' && entry.updatedAt < staleBefore)) {
      store.updateRoutineRun(stale.id, { status: 'failed', error: 'routine_recovered: Lauf hing ohne Abschluss, nach einer Stunde fuer gescheitert erklaert.', now: clock() })
      eventLog.append({ type: 'evolution.routine.failed', payload: { runId: stale.id, code: 'routine_recovered' } })
    }
    const queued = store.listRoutineRuns({ limit: 500 }).filter((entry) => entry.status === 'queued')
    if (queued.length === 0) return null
    const run = queued[queued.length - 1]
    let route
    try {
      route = resolveRoutineRoute()
    } catch (error) {
      const code = error?.code || 'routine_failed'
      const updated = store.updateRoutineRun(run.id, {
        status: 'failed', error: `${code}: ${error?.message || 'kein Modell'}`, now: clock(),
      })
      eventLog.append({ type: 'evolution.routine.failed', payload: { runId: run.id, code } })
      return updated
    }
    return runRoutine({ store, eventLog, llm, evolution: { skillEngine, learnedSkills }, run, route, now: clock, keyPool })
  }

  function assemble({ rolePrompt, job, selected } = {}) {
    const role = job?.role || ''
    const budget = promptBudgetForRole({ store, role, bonusPercent: hubBudgetBonus(store) })
    return assemblePrompt({
      rolePrompt,
      role,
      stage: job?.stage || 'implement',
      selectedSkills: Array.isArray(selected) ? selected : [],
      blocks: store.listPromptBlocks({ status: 'active' }),
      intents: store.listIntents({ status: 'active' }),
      budgetChars: budget.budgetChars,
      budgetLower: budget.lower,
      budgetUpper: budget.upper,
    })
  }

  function learnedSkills() {
    return composeLearnedSkills(store.listSkillBlocks({ status: 'active' }))
  }

  function snapshot() {
    return {
      config: getConfig(),
      runs: store.listRoutineRuns({ limit: 20 }),
      promptBlocks: store.listPromptBlocks({ status: 'active' }),
      skillBlocks: store.listSkillBlocks({ status: 'active' }),
      intents: store.listIntents({ status: 'active' }),
      notes: store.listRoutineNotes({ limit: 20 }),
    }
  }

  return {
    afterTurn, runNext, assemblePrompt: assemble, learnedSkills, getConfig, setModel, snapshot, skillEngine,
    dedupeBlocks: () => dedupeEvolutionBlocks({ store }),
    hubSnapshot: () => readHubSnapshot(store),
    unlockHubUpgrade: (upgradeId) => unlockHub({ store, upgradeId, now: clock() }),
  }
}

// Ein Hub je Runtime: cacht einen Service pro Workspace-Kontext und kapselt
// Snapshot, Modellwahl und das Abarbeiten der Routine-Warteschlange.
export function createEvolutionHub({
  config = {}, skillEngine, llm, settings = {}, providers, env = process.env, root, getValues, now = Date.now,
  readContext, writeContext, keyPool = null,
} = {}) {
  const services = new Map()
  function get(ctx) {
    const key = ctx.id || 'default'
    if (!services.has(key)) {
      services.set(key, createEvolutionService({
        store: ctx.store, eventLog: ctx.eventLog, skillEngine, llm, settings, providers, env, root, getValues, now, keyPool, ...config,
      }))
    }
    return services.get(key)
  }
  function snapshot({ workspace: workspaceId } = {}) {
    return get(readContext(workspaceId)).snapshot()
  }
  function setModel({ providerId, model, workspace: workspaceId } = {}) {
    return get(writeContext(workspaceId)).setModel({ providerId, model })
  }
  function hubSnapshot({ workspace: workspaceId } = {}) {
    return get(readContext(workspaceId)).hubSnapshot()
  }
  function unlockHubUpgrade({ upgradeId, workspace: workspaceId } = {}) {
    return get(writeContext(workspaceId)).unlockHubUpgrade(upgradeId)
  }
  async function drain(contexts) {
    for (const ctx of contexts) {
      for (let guard = 0; guard < 50; guard += 1) {
        const run = await get(ctx).runNext()
        if (!run) break
      }
    }
  }
  function dedupeBlocks({ workspace: workspaceId } = {}) {
    return get(writeContext(workspaceId)).dedupeBlocks()
  }
  return { get, snapshot, setModel, drain, hubSnapshot, unlockHubUpgrade, dedupeBlocks }
}

// Oeffentliche Runtime-Fassade: ohne Hub bleibt die Routine ehrlich aus.
export function evolutionApi(hub) {
  return {
    evolutionEnabled: Boolean(hub),
    evolutionSnapshot: (input = {}) => (hub ? hub.snapshot(input) : null),
    setEvolutionModel: (input = {}) => {
      if (!hub) throw new RuntimeError('evolution_disabled', 'Evolution-Routine ist nicht aktiv')
      return hub.setModel(input)
    },
    hubSnapshot: (input = {}) => (hub ? hub.hubSnapshot(input) : null),
    unlockHubUpgrade: (input = {}) => {
      if (!hub) throw new RuntimeError('hub_disabled', 'Hub ist ohne aktive Evolution-Routine nicht aktiv')
      return hub.unlockHubUpgrade(input)
    },
    dedupeEvolutionBlocks: (input = {}) => {
      if (!hub) throw new RuntimeError('evolution_disabled', 'Evolution-Routine ist nicht aktiv')
      return hub.dedupeBlocks(input)
    },
  }
}
