// Provider-/Key-Domaene: Validierung, Persistenz ins Overlay, Reload und
// Key-Test. HTTP-Origin und Response-Format bleiben in server.mjs; hier gibt
// es nur die fachlichen Uebergaenge und ihre Fehlercodes.
import { dataKeyList, envSource, effectiveEnv, removeEnvValue, writeEnvValue } from './env.mjs'
import { keyParts, MAX_PROVIDER_KEYS } from './keys.mjs'
import {
  activeProviderId, getProvider, providers, allKeyNames, modelIsValid, authHeaders, isRoutableModel, isTemplateModel,
  reloadProviders, templateModelIds,
} from './providers.mjs'
import { keyCount, keyValueFor, keyValue, reloadKeys, modelConfig } from './router.mjs'
import { assertCredentialTarget } from './provider-trust.mjs'
import {
  mergeFetchedModels, parseModelPayload, payloadLooksComplete, removeFromPool, upsertCatalogModel,
} from './model-catalog.mjs'
import { testKey } from './keycheck.mjs'
import { configView } from './config-view.mjs'
import { trace } from './trace.mjs'
import { badRequest as bad, conflict } from './domain/errors.mjs'

const VALUE_RE = /^[A-Za-z0-9._:/+=,-]{8,4096}$/
let keyTestRunning = false

// Zwei Strategien, mehr nicht. `spread` nutzt den Pool aller Provider,
// `pinned` haelt FACTORY_MODEL im aktiven Provider. Eine dritte Variante waere
// eine Behauptung ohne Routing-Pfad; deshalb wird sie abgelehnt, nicht geduldet.
export const ROUTE_STRATEGIES = Object.freeze(['spread', 'pinned'])

// Der Schalter war bisher nur lesbar: model-router und config-view lasen ihn,
// geschrieben hat ihn niemand. Die UI konnte den provideruebergreifenden Pool
// damit nicht wirklich umschalten.
export async function setRouteStrategy(body = {}) {
  const strategy = String(body.strategy || '').trim().toLowerCase()
  if (!ROUTE_STRATEGIES.includes(strategy)) {
    throw bad(`Router-Strategie unbekannt: ${strategy || '(leer)'} — erlaubt: ${ROUTE_STRATEGIES.join(', ')}`)
  }
  writeEnvValue('FACTORY_ROUTE_STRATEGY', strategy)
  reloadProviders()
  await trace('config.route_strategy', { strategy })
  const view = configView()
  // Ein gesetzter Prozesswert gewinnt gegen das Overlay. Das ist dieselbe
  // Shell-Semantik wie bei FACTORY_PROVIDER; sie wird benannt, nicht versteckt.
  const processValue = String(process.env.FACTORY_ROUTE_STRATEGY || '')
  return {
    ...view,
    saved: true,
    strategy: view.routeStrategy,
    blocked: Boolean(processValue) && processValue !== strategy,
  }
}

async function discoverLocalModel(provider) {
  const base = modelConfig(undefined, provider.id).baseUrl
  if (!base) throw bad(`${provider.name}: Base-URL fehlt`)
  let response
  try {
    response = await fetch(`${base}/models`, { signal: AbortSignal.timeout(5000) })
  } catch (error) {
    throw bad(`${provider.name}: Modell-Erkennung fehlgeschlagen (${error.message})`)
  }
  if (!response.ok) throw bad(`${provider.name}: /models antwortet HTTP ${response.status}`)
  let parsed = null
  // Sonde: eine nicht-JSON-Antwort wird als leere Modellliste gefuehrt, nicht als Absturz.
  try { parsed = await response.json() } catch {}
  const first = Array.isArray(parsed?.data) ? parsed.data[0] : null
  const id = first?.id || first?.name
  if (!id) throw bad(`${provider.name}: kein Modell geladen`)
  return String(id)
}

export async function setProvider(body = {}) {
  const provider = getProvider(String(body.provider || ''))
  if (!provider) throw bad('Provider unbekannt')
  if (provider.retired) throw bad(`${provider.name} ist retired und nicht aktivierbar`)
  let model = String(body.model || '').trim()
  let baseUrl = String(body.baseUrl || '').trim().replace(/\/+$/, '')
  if (provider.id === 'custom') {
    const persisted = effectiveEnv()
    if (!baseUrl) baseUrl = String(persisted.CUSTOM_BASE_URL || '').trim().replace(/\/+$/, '')
    if (!model) model = String(persisted.CUSTOM_MODEL || '').trim()
  }
  if (provider.id === 'custom') {
    if (!/^https?:\/\/[^\s]+$/.test(baseUrl)) throw bad('Custom-Provider braucht eine http(s)-Base-URL')
    if (!model) throw bad('Custom-Provider braucht eine Modell-ID')
  } else if (baseUrl) {
    throw bad('Base-URL aendern nur beim Custom-Provider')
  }
  let chosen = model || provider.defaultModel
  if (!chosen && (provider.id === 'lmstudio' || provider.id === 'ollama')) chosen = await discoverLocalModel(provider)
  if (!chosen) throw bad('Modell fehlt')
  if (!modelIsValid(provider, chosen)) throw bad(`Modell nicht im Template: ${provider.id}`)
  // Aktivieren ist eine Auswahl: auch ein Template-Modell kommt dabei in den
  // Pool, sonst waere "aktiv" eine Anzeige ohne Routing.
  upsertCatalogModel(provider.id, { model: chosen, pool: true })
  writeEnvValue('FACTORY_PROVIDER', provider.id)
  writeEnvValue('FACTORY_MODEL', chosen)
  if (provider.id === 'custom') {
    writeEnvValue('CUSTOM_BASE_URL', baseUrl)
    writeEnvValue('CUSTOM_MODEL', chosen)
    writeEnvValue('FACTORY_BASE_URL', baseUrl)
  } else {
    removeEnvValue('FACTORY_BASE_URL')
  }
  reloadKeys(provider.id)
  reloadProviders()
  const chosenRow = getProvider(provider.id)?.models.find((model) => model.id === chosen)
  const routable = Boolean(chosenRow && isRoutableModel(chosenRow))
  await trace('config.provider_set', {
    provider: provider.id,
    model: chosen,
    base: provider.id === 'custom' ? (() => { try { return new URL(baseUrl).host } catch { return null } })() : null,
  })
  const view = configView()
  return {
    ...view,
    saved: true,
    providerId: provider.id,
    active: activeProviderId(),
    routable,
    blocked: view.provider.source === 'process' && view.provider.id !== provider.id,
  }
}

export async function fetchProviderModels(body = {}) {
  const provider = getProvider(String(body.provider || activeProviderId()))
  if (!provider) throw bad('Provider unbekannt')
  if (provider.retired) throw bad(`${provider.name} ist retired`)
  const model = modelConfig(undefined, provider.id)
  const base = String(model.baseUrl || '').replace(/\/+$/, '')
  if (!base) throw bad(`${provider.name}: Base-URL fehlt`)
  // Einige Provider liefern /models oeffentlich (OpenRouter, NVIDIA). Ohne Key
  // darf die Liste trotzdem abgerufen werden; erst ein 401/403 daraus ist ein
  // Key-Problem. Der Key bleibt optional und wird nie protokolliert.
  const key = provider.auth === 'none' ? '' : keyValueFor(provider.id, 0)
  // Ohne Key keinen leeren Bearer-Header senden: manche Gateways lehnen das ab,
  // obwohl die Liste oeffentlich waere. Mit Key gilt die Host-Freigabe.
  if (key) assertCredentialTarget(provider.id, base)
  const headers = key ? authHeaders(provider.auth, key, model.headers) : { ...model.headers }
  let response
  try {
    response = await fetch(`${base}/models`, {
      headers,
      signal: AbortSignal.timeout(12000),
    })
  } catch (error) {
    throw bad(`${provider.name}: /models nicht erreichbar (${error.message})`)
  }
  if (!response.ok) {
    if (!key && (response.status === 401 || response.status === 403)) {
      throw bad(`${provider.name}: /models verlangt einen Key (HTTP ${response.status})`)
    }
    throw bad(`${provider.name}: /models antwortet HTTP ${response.status}`)
  }
  let payload = null
  // Sonde: eine nicht-JSON-Antwort wird als leere Modellliste gefuehrt, nicht als Absturz.
  try { payload = await response.json() } catch {}
  const discovered = parseModelPayload(payload, { providerId: provider.id })
  if (!discovered.length) {
    if (provider.id === 'agnes') throw bad(`${provider.name}: /models liefert keine Flash-Modelle`)
    throw bad(`${provider.name}: /models liefert keine Modelle`)
  }
  // Paginierte Antworten duerfen nicht die nicht gelieferten Seiten als stale
  // abschalten; Template-Modelle sind ohnehin nicht stale-faehig.
  const merged = mergeFetchedModels(provider.id, discovered, {
    templateModels: templateModelIds(provider.id),
    markStale: payloadLooksComplete(payload),
  })
  reloadProviders()
  // Die Pool-Zahl kommt aus derselben Sicht wie die UI: ausgewaehlte
  // Template-Modelle haben eine Katalogzeile und zaehlen normal mit.
  const inPool = getProvider(provider.id)?.models.filter((model) => model.pool === true).length || 0
  await trace('config.models_fetched', {
    provider: provider.id,
    total: merged.total,
    added: merged.added,
    updated: merged.updated,
    stale: merged.stale,
    rejected: merged.rejected,
    pool: inPool,
  })
  return {
    ...configView(),
    fetched: {
      provider: provider.id, total: merged.total, added: merged.added, updated: merged.updated,
      stale: merged.stale, rejected: merged.rejected, pool: inPool, at: merged.at,
    },
  }
}

export async function saveProviderModel(body = {}) {
  const provider = getProvider(String(body.provider || activeProviderId()))
  if (!provider) throw bad('Provider unbekannt')
  if (provider.retired) throw bad(`${provider.name} ist retired`)
  const model = String(body.model || body.id || '').trim()
  if (!model) throw bad('Modell-ID fehlt')
  const row = upsertCatalogModel(provider.id, {
    model,
    contextWindow: body.contextWindow,
    maxOutputTokens: body.maxOutputTokens,
    priceIn: body.priceIn,
    priceOut: body.priceOut,
    free: typeof body.free === 'boolean' ? body.free : undefined,
    weight: body.weight,
    pool: typeof body.pool === 'boolean' ? body.pool : undefined,
  })
  reloadProviders()
  await trace('config.model_saved', {
    provider: provider.id,
    model: row.model,
    weight: row.weight,
    enabled: row.enabled !== 0,
    source: row.source,
  })
  return {
    ...configView(),
    saved: true,
    model: row.model,
    weight: row.weight,
    pool: row.pool === 1,
    template: isTemplateModel(provider.id, row.model),
  }
}

export async function removeProviderModel(body = {}) {
  const provider = getProvider(String(body.provider || activeProviderId()))
  if (!provider) throw bad('Provider unbekannt')
  if (provider.retired) throw bad(`${provider.name} ist retired`)
  const model = String(body.model || '').trim()
  if (!model) throw bad('Modell-ID fehlt')
  const template = isTemplateModel(provider.id, model)
  const removed = removeFromPool(provider.id, model)
  // Remove ist idempotent: ein bereits nicht gewaehltes Modell ist kein
  // Fehler, solange es als Kandidat existiert (Template ohne Katalogzeile
  // oder Katalogzeile mit pool=0).
  if (!removed.row) {
    if (template) return { ...configView(), removed: false, model, template: true }
    throw bad('Modell nicht im Katalog')
  }
  if (!removed.removed) return { ...configView(), removed: false, model, template }
  reloadProviders()
  await trace('config.model_removed', { provider: provider.id, model, template })
  return { ...configView(), removed: true, model, template }
}

function providerForKey(name) {
  return providers().find((p) => (p.keyEnv || []).includes(name)) || null
}

function overlayTotal(provider) {
  return (provider?.keyEnv || []).reduce((n, keyName) => n + dataKeyList(keyName).length, 0)
}

// Sammel-Setzen bleibt fuer Rueckwaertskompatibilitaet, respektiert aber den
// providerweiten Cap. Einzelne Keys laufen ueber addKey/removeKeyAt.
export async function saveKey(body = {}) {
  const name = String(body.name || '')
  const value = String(body.value || '').trim()
  if (!allKeyNames().includes(name)) throw bad('Schluesselname nicht erlaubt')
  if (!VALUE_RE.test(value)) throw bad('Wert: 8-4096 Zeichen, keine Leerzeichen, keine Anfuehrungszeichen')
  const parts = keyParts(value, 1)
  const target = providerForKey(name)
  const others = target
    ? target.keyEnv.filter((keyName) => keyName !== name).reduce((n, keyName) => n + dataKeyList(keyName).length, 0)
    : 0
  if (target && others + parts.length > MAX_PROVIDER_KEYS) {
    throw conflict(`Maximal ${MAX_PROVIDER_KEYS} Keys pro Provider`)
  }
  writeEnvValue(name, parts.join(','))
  reloadKeys(target?.id)
  await trace('config.key_set', { name, laenge: value.length, anzahl: parts.length })
  return { ...configView(), saved: true, name }
}

export async function addKey(body = {}) {
  const name = String(body.name || '')
  const value = String(body.value || '').trim()
  if (!allKeyNames().includes(name)) throw bad('Schluesselname nicht erlaubt')
  if (value.includes(',')) throw bad('Ein Key pro Feld, keine Kommas')
  if (!VALUE_RE.test(value)) throw bad('Wert: 8-4096 Zeichen, keine Leerzeichen, keine Anfuehrungszeichen')
  const target = providerForKey(name)
  if (!target) throw bad(`Schluessel ${name} gehoert zu keinem Provider`)
  const parts = dataKeyList(name)
  if (parts.includes(value)) throw conflict('Key ist bereits in der Liste')
  if (overlayTotal(target) >= MAX_PROVIDER_KEYS) {
    throw conflict(`Maximal ${MAX_PROVIDER_KEYS} Keys pro Provider`)
  }
  writeEnvValue(name, [...parts, value].join(','))
  reloadKeys(target.id)
  // Nie den Wert protokollieren: nur Name und neue Laenge.
  await trace('config.key_added', { name, anzahl: parts.length + 1 })
  return { ...configView(), saved: true, name }
}

export async function removeKeyAt(body = {}) {
  const name = String(body.name || '')
  const index = Number(body.index)
  if (!allKeyNames().includes(name)) throw bad('Schluesselname nicht erlaubt')
  if (!Number.isInteger(index) || index < 0) throw bad('Index ungueltig')
  const parts = dataKeyList(name)
  if (index >= parts.length) throw bad('Index ausserhalb der Overlay-Liste')
  const target = providerForKey(name)
  const rest = parts.filter((_, i) => i !== index)
  // Leere Overlay-Zeile statt Loeschen: sonst wuerde ein Projekt-/Prozesswert
  // wieder durchschlagen und "entfernt" waere eine Luege.
  writeEnvValue(name, rest.join(','))
  reloadKeys(target?.id)
  await trace('config.key_removed_at', { name, index, anzahl: rest.length })
  return { ...configView(), removed: true, name }
}

export async function deleteKey(name) {
  if (!allKeyNames().includes(name)) throw bad('Schluesselname nicht erlaubt')
  // Leere Overlay-Zeile statt Zeilenloeschung: sonst schlaegt ein Projekt-Key
  // wieder durch und "Slot geleert" waere eine Luege. Die Datei bleibt die
  // sichtbare, absichtliche Sperre.
  writeEnvValue(name, '')
  const target = providerForKey(name)
  reloadKeys(target?.id)
  await trace('config.key_removed', { name, entfernt: true })
  return { ...configView(), name, removed: true }
}

export async function testProviderKey(body = {}) {
  if (keyTestRunning) throw conflict('Key-Test laeuft bereits')
  keyTestRunning = true
  try {
    // Der Aufrufer uebergibt eine Reader-Funktion. Die Sperre steht dadurch
    // vor dem ersten Lesen des Requests, nicht erst nach dem Parsen.
    body = typeof body === 'function' ? await body() : await body
    const providerId = String(body.provider || activeProviderId())
    const provider = getProvider(providerId)
    if (!provider) throw bad('Provider unbekannt')
    if (provider.retired) throw bad(`${provider.name} ist retired`)
    const wantedModel = String(body.model || '').trim()
    const testModel = wantedModel || provider.defaultModel
    if (!testModel) throw bad('Modell fehlt')
    if (!modelIsValid(provider, testModel)) throw bad(`Modell nicht im Template: ${provider.id}`)
    const requestedName = String(body.name || '')
    if (requestedName && !allKeyNames().includes(requestedName)) throw bad('Schluesselname nicht erlaubt')
    if (requestedName && !provider.keyEnv.includes(requestedName)) {
      throw bad(`Schluessel ${requestedName} gehoert nicht zu ${provider.id}`)
    }
    const envName = provider.keyEnv.find((keyName) => keyValue(keyName)) || ''
    const name = requestedName || envName || provider.keyEnv[0] || ''
    const typed = String(body.value || '').trim()
    if (typed && !VALUE_RE.test(typed)) throw bad('Wert: 8-4096 Zeichen, keine Leerzeichen, keine Anfuehrungszeichen')
    const typedFirst = typed.split(',').map((part) => part.trim()).filter(Boolean)[0] || ''
    const stored = requestedName
      ? keyValue(requestedName)
      : envName
        ? keyValue(envName)
        : provider.auth === 'none'
          ? null
          : keyValueFor(provider.id, 0) || null
    const value = typedFirst || stored || (provider.auth === 'none' ? 'local' : null)
    if (!value) throw bad(`Kein Wert gesetzt: ${name || provider.id}`)
    const source = typed ? 'input' : provider.auth === 'none' ? 'provider' : envSource(name) || (keyCount(provider.id) ? 'file' : null)
    const result = await testKey({ name: name || provider.id, value, providerId, model: String(body.model || '') || undefined })
    await trace('config.key_test', {
      name: name || provider.id,
      provider: provider.id,
      source,
      verdict: result.verdict,
      checks: result.checks.map((c) => ({ check: c.check, status: c.status, ok: c.ok, ms: c.ms })),
    })
    return { ...result, source }
  } finally {
    keyTestRunning = false
  }
}