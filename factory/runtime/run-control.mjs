// Laufsteuerung: verbindet die Effort-Einstellung (settings > env > config >
// Default) mit dem Loop-Guard. Fortsetzungen erben das Profil des Vorgaengers;
// der Loop-Guard kann jederzeit frueher stoppen, Effort hebt ihn nie aus.
import { RuntimeError } from './errors.mjs'
import { chainJobs, detectRepeatedFailure } from './loop-guard.mjs'
import { describeEffort, normalizeEffortMode, resolveEffort } from './effort.mjs'

const MANUAL = new Set(['quick', 'balanced', 'thorough'])
const clean = (value) => (typeof value === 'string' ? value.trim() : '')

function inheritedEffort(parent, effort) {
  if (!parent || !effort || typeof effort !== 'object') return null
  if (!MANUAL.has(effort.profile)) return null
  if (!Number.isInteger(effort.maxSteps) || effort.maxSteps < 1) return null
  if (!Number.isInteger(effort.maxGenerations) || effort.maxGenerations < 1) return null
  if (!Number.isInteger(effort.chainSteps) || effort.chainSteps < 1) return null
  if (!Number.isInteger(effort.timeoutMs) || effort.timeoutMs < 1000) return null
  return { ...effort, inheritedFrom: parent.id }
}

export function createRunControl({ config = {}, env = {}, clock = Date.now, base = {} } = {}) {
  const now = typeof clock === 'function' ? clock : () => clock
  const envMode = clean(env?.FACTORY_RUN_EFFORT) ? normalizeEffortMode(env.FACTORY_RUN_EFFORT, { fallback: null }) : null
  const configMode = clean(config?.runEffort) ? normalizeEffortMode(config.runEffort, { fallback: null }) : null
  const fallbackMode = envMode || configMode || 'balanced'
  const fallbackSource = envMode ? 'env' : (configMode ? 'config' : 'default')

  function modeInfo(store) {
    const stored = store && typeof store.getSetting === 'function' ? store.getSetting('runtime.effort') : null
    if (clean(stored)) return { mode: normalizeEffortMode(stored, { fallback: null }), source: 'settings' }
    return { mode: fallbackMode, source: fallbackSource }
  }

  function configFor({ store } = {}) {
    const info = modeInfo(store)
    return { mode: info.mode, source: info.source, ...describeEffort(base) }
  }

  function setMode({ store, mode, now: at } = {}) {
    if (!store || typeof store.setSetting !== 'function') {
      throw new RuntimeError('bad_request', 'Store fuer Effort-Einstellung fehlt')
    }
    const normalized = normalizeEffortMode(mode, { fallback: null })
    store.setSetting('runtime.effort', normalized, { now: at ?? now() })
    return configFor({ store })
  }

  function forJob({ store, job } = {}) {
    if (job?.replacesJobId && store && typeof store.getJob === 'function') {
      const parent = store.getJob(job.replacesJobId)
      const inherited = inheritedEffort(parent, parent?.result?.effort)
      if (inherited) return inherited
    }
    const info = modeInfo(store)
    return resolveEffort({
      mode: info.mode,
      goal: job?.goal ?? '',
      role: job?.role ?? '',
      stage: job?.stage ?? '',
      mission: Boolean(job?.missionId),
      base,
    })
  }

  function stopLoop({ store, job, effort } = {}) {
    if (!store || !job?.id) return false
    const stored = store.getJob(job.id)
    if (!stored) return false
    const chain = chainJobs(store.listJobs(), job.id)
    const detection = detectRepeatedFailure(chain)
    let marker = null
    if (detection.repeated) {
      marker = { stopped: true, reason: detection.reason, evidence: detection.evidence }
    } else if (effort && Number.isInteger(effort.chainSteps) && effort.chainSteps >= 1) {
      const usedSteps = chain.reduce((sum, entry) => {
        const result = entry?.result
        if (result && Number.isInteger(result.steps)) return sum + result.steps
        return sum + (result ? 1 : 0)
      }, 0)
      if (usedSteps >= effort.chainSteps) {
        marker = {
          stopped: true, reason: 'step_budget_exceeded',
          evidence: chain.map((entry) => entry.id), usedSteps, budget: effort.chainSteps,
        }
      }
    }
    if (!marker) return false
    const baseResult = stored.result && typeof stored.result === 'object' ? stored.result : {}
    const result = { ...baseResult, ...(effort ? { effort } : {}), loopGuard: marker }
    store.finishJob(stored.id, {
      state: stored.state, exit: stored.exit, result, deliverable: stored.deliverable, now: now(),
    })
    return true
  }

  return { config: configFor, setMode, forJob, stopLoop }
}
