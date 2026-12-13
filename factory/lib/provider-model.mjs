// Anfrageform eines Provider-Modells: Aufloesung von Modell, Basis-URL und
// Auth-Headern. Liest den Katalog, schreibt nichts.
import { effectiveEnv } from './env.mjs'
import { isAgnesFlashModel } from './model-policy.mjs'
import { resolveCapability } from './model-capabilities.mjs'
import { cachedCapability } from './capability-cache.mjs'
import { activeProvider, isRoutableModel } from './provider-catalog.mjs'
import { credentialTargetAllowed, hostOf } from './provider-trust.mjs'

export function capabilityFor(p, modelId) {
  const profile = resolveCapability(p, modelId)
  // Ein frischer Provider-Metadata-Snapshot gewinnt gegen das statische Profil;
  // ohne Snapshot bleibt die Auflösung rein und testbar.
  return cachedCapability(p.id, modelId, profile)
}

export function normalizeBaseUrl(url) {
  return String(url || '').trim().replace(/\/+$/, '')
}

export function modelIsValid(provider, id) {
  if (!provider || provider.retired) return false
  if (!id) return false
  // Die Provider-Politik schlaegt allowAnyModel und den Template-Pool. Eine
  // Non-Flash-Agnes-ID ist auch dann ungueltig, wenn sie im Katalog liegt.
  if (provider.id === 'agnes' && !isAgnesFlashModel(id)) return false
  if (provider.allowAnyModel || !provider.models.length) return true
  return provider.models.some((model) => model.id === id)
}

export function providerModel(provider, wanted, env = effectiveEnv(), allowGlobalBase = true) {
  const p = provider || activeProvider()
  const models = p.models.length ? p.models : []
  const defaultModel = p.id === 'agnes' && !isAgnesFlashModel(p.defaultModel) ? '' : p.defaultModel
  const fallback = defaultModel || models.find((model) => p.id !== 'agnes' || isAgnesFlashModel(model.id))?.id || ''
  const scopedModel = env[`${p.id.toUpperCase().replace(/-/g, '_')}_MODEL`]
  const requested = String(wanted || env.FACTORY_MODEL || scopedModel || fallback || '')
  const valid = modelIsValid(p, requested)
  const id = valid ? requested : fallback
  const record = models.find((model) => model.id === id) || null
  const capability = capabilityFor(p, id)
  const scopedBase = env[`${p.id.toUpperCase().replace(/-/g, '_')}_BASE_URL`]
  const globalBase = allowGlobalBase ? env.FACTORY_BASE_URL : ''
  const baseUrl = normalizeBaseUrl(globalBase || scopedBase || p.baseUrl)
  return {
    id,
    requested,
    valid,
    provider: p.id,
    providerName: p.name,
    baseUrl,
    // Der Aufrufer darf einen Key nur an einen freigegebenen Host haengen.
    credentialAllowed: p.auth === 'none' ? true : credentialTargetAllowed(p.id, baseUrl, env),
    credentialHost: hostOf(baseUrl),
    // contextWindow/maxTokens bleiben als Legacy-Felder erhalten; die
    // Registry-Werte sind die aufgeloeste, konservative Wahrheit.
    contextWindow: capability.contextWindow,
    maxInputTokens: capability.maxInputTokens,
    maxOutputTokens: capability.maxOutputTokens,
    outputReservation: capability.outputReservation,
    rpmLimit: capability.rpmLimit ?? (p.rpmLimit || 0),
    auth: p.auth,
    supportsTools: p.supportsTools,
    maxTokens: capability.maxOutputTokens,
    capability,
    free: p.free,
    // Modell-Ebene, nicht Provider-Tier: nur so kann der Router ein :free-Modell
    // in einem kostenpflichtigen Provider bevorzugen.
    modelFree: Boolean(record?.free),
    priceIn: record?.priceIn ?? null,
    priceOut: record?.priceOut ?? null,
    weight: Number(record?.weight ?? 1),
    pool: record ? record.pool === true : false,
    stale: record?.stale === true,
    enabled: record ? isRoutableModel(record) : false,
    catalogSource: record?.catalogSource || 'template',
    retired: p.retired,
    docs: p.docs,
    headers: { ...p.headers },
  }
}

// Header fuer LLM-Aufrufe und Key-Test. Der Wert bleibt in diesem Prozess.
export function authHeaders(auth, value, extra = {}) {
  const headers = { ...extra }
  if (auth === 'bearer') headers.Authorization = `Bearer ${value}`
  else if (auth === 'x-api-key') headers['x-api-key'] = value
  return headers
}
