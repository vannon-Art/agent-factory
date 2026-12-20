// Anbieter- und Modellwahl: eine Liste, eine Key-Quelle, kein Sonderweg.
// Es gewinnt der erste Anbieter mit Key (oder ein lokaler ohne keyEnv); ein
// ausdruecklich verlangter Anbieter wird nicht still durch einen anderen ersetzt.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { getKeyValues } from '../core/keys.mjs'
import { RuntimeError } from './errors.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
export const DEFAULT_PROVIDERS_FILE = path.join(ROOT, 'factory/providers/index.json')

export function loadProviders({ file = DEFAULT_PROVIDERS_FILE } = {}) {
  let raw
  try {
    raw = JSON.parse(fs.readFileSync(file, 'utf8'))
  } catch (error) {
    throw new RuntimeError('provider_config_invalid', `Providerliste ${file} nicht lesbar: ${error?.message || 'Fehler'}`)
  }
  if (!Array.isArray(raw)) {
    throw new RuntimeError('provider_config_invalid', `Providerliste ${file}: Array erwartet`)
  }
  return raw
}

function keyNamesOf(provider) {
  if (!Array.isArray(provider.keyEnv)) return []
  return provider.keyEnv.filter((name) => typeof name === 'string' && name.trim())
}

const isUsable = (entry) => Boolean(entry && entry.retired !== true && typeof entry.id === 'string' && entry.baseUrl && entry.defaultModel)

// Optionale Endpunkt-Overrides aus Prozess-Env oder Keys-Datei:
// <ID>_BASE_URL (z. B. NVIDIA_BASE_URL, OLLAMA_BASE_URL). Ungueltige Werte
// brechen benannt ab, statt still auf den Katalog-Endpunkt zurueckzufallen.
const baseUrlEnvName = (provider) => `${String(provider?.id ?? '').trim().toUpperCase().replace(/[^A-Z0-9]+/g, '_')}_BASE_URL`

function withBaseUrl(provider, lookup) {
  if (!provider || typeof provider.id !== 'string' || !provider.id.trim()) return provider
  const name = baseUrlEnvName(provider)
  const raw = lookup(name)
  const value = Array.isArray(raw) ? raw[0] : raw
  const clean = typeof value === 'string' ? value.trim() : ''
  if (!clean) return provider
  let parsed
  try {
    parsed = new URL(clean)
  } catch {
    throw new RuntimeError('provider_config_invalid', `Ungueltige Basis-URL in ${name}`)
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new RuntimeError('provider_config_invalid', `Basis-URL in ${name} muss http oder https sein`)
  }
  return { ...provider, baseUrl: clean }
}


// Alle nutzbaren Keys eines Anbieters in stabiler Reihenfolge: erst die
// keyEnv-Slots, je Slot alle Werte. Dedupe verhindert, dass derselbe Key
// mehrfach probiert wird; leere Slots zaehlen nicht.
function keyCandidates(names, lookup) {
  const out = []
  const seen = new Set()
  for (const name of names) {
    const values = lookup(name)
    const list = Array.isArray(values) ? values : typeof values === 'string' ? [values] : []
    for (const entry of list) {
      const apiKey = String(entry ?? '').trim()
      if (!apiKey || seen.has(apiKey)) continue
      seen.add(apiKey)
      out.push({ apiKey, keyName: name })
    }
  }
  return out
}

export function resolveProvider({
  providers,
  env = process.env,
  root,
  requestedProvider,
  requestedModel,
  getValues,
} = {}) {
  const list = Array.isArray(providers) ? providers : loadProviders()
  const lookup = getValues ?? ((name) => getKeyValues(name, { env, root }))
  const wantedId = String(requestedProvider || env.FACTORY_PROVIDER || '').trim().toLowerCase()
  const wantedModel = String(requestedModel || env.FACTORY_MODEL || '').trim()
  // Stillgelegte Anbieter fliegen zentral raus, damit Default-Wahl und
  // ausdrueckliche Anfrage denselben Bestand sehen.
  const usable = list.filter(isUsable)
  let candidates = usable
  if (wantedId) {
    const wanted = usable.find((entry) => entry.id.toLowerCase() === wantedId)
    if (!wanted) throw new RuntimeError('no_pool_model', `Anbieter unbekannt oder ohne Modell: ${wantedId}`)
    candidates = [wanted]
  }
  for (const provider of candidates) {
    const chosen = withBaseUrl(provider, lookup)
    const names = keyNamesOf(provider)
    const keys = keyCandidates(names, lookup)
    if (keys.length > 0) {
      const [first] = keys
      return { provider: chosen, model: wantedModel || chosen.defaultModel, apiKey: first.apiKey, keyName: first.keyName, keys }
    }
    if (names.length === 0) {
      return { provider: chosen, model: wantedModel || chosen.defaultModel, apiKey: null, keyName: null, keys: [] }
    }
  }
  if (wantedId) throw new RuntimeError('no_key', `Kein Key fuer Anbieter ${wantedId}`)
  throw new RuntimeError('no_key', 'Kein Anbieter mit Key gefunden')
}

// Anbieter-Pool fuer Missionen: alle nutzbaren Anbieter mit Key in Listenfolge.
// Ein expliziter Anbieter oder FACTORY_PROVIDER_POOL (kommagetrennt) begrenzt
// und ordnet den Pool; ohne Key-Pool bleibt ein lokaler Anbieter ohne keyEnv
// als letzter Ausweg, genau wie bei resolveProvider.
export function resolveProviderPool({
  providers,
  env = process.env,
  root,
  requestedProvider,
  requestedModel,
  getValues,
} = {}) {
  const list = Array.isArray(providers) ? providers : loadProviders()
  const lookup = getValues ?? ((name) => getKeyValues(name, { env, root }))
  const wantedId = String(requestedProvider || env.FACTORY_PROVIDER || '').trim().toLowerCase()
  const wantedModel = String(requestedModel || env.FACTORY_MODEL || '').trim()
  const usable = list.filter(isUsable)
  const routeOf = (provider, keys) => {
    const chosen = withBaseUrl(provider, lookup)
    return {
      provider: chosen, model: wantedModel || chosen.defaultModel,
      apiKey: keys.length > 0 ? keys[0].apiKey : null,
      keyName: keys.length > 0 ? keys[0].keyName : null, keys,
    }
  }
  const poolIds = String(env.FACTORY_PROVIDER_POOL || '').split(',').map((id) => id.trim().toLowerCase()).filter(Boolean)
  if (wantedId) {
    const wanted = usable.find((entry) => entry.id.toLowerCase() === wantedId)
    if (!wanted) throw new RuntimeError('no_pool_model', `Anbieter unbekannt oder ohne Modell: ${wantedId}`)
    const names = keyNamesOf(wanted)
    const keys = keyCandidates(names, lookup)
    if (keys.length === 0 && names.length > 0) throw new RuntimeError('no_key', `Kein Key fuer Anbieter ${wantedId}`)
    return [routeOf(wanted, keys)]
  }
  if (poolIds.length > 0) {
    const seen = new Set()
    const routes = []
    for (const id of poolIds) {
      if (seen.has(id)) continue
      seen.add(id)
      const provider = usable.find((entry) => entry.id.toLowerCase() === id)
      if (!provider) throw new RuntimeError('no_pool_model', `Anbieter unbekannt oder ohne Modell: ${id}`)
      const names = keyNamesOf(provider)
      const keys = keyCandidates(names, lookup)
      if (keys.length > 0 || names.length === 0) routes.push(routeOf(provider, keys))
    }
    if (routes.length === 0) throw new RuntimeError('no_key', `Kein Key fuer Anbieter-Pool ${poolIds.join(',')}`)
    return routes
  }
  const routes = []
  let local = null
  for (const provider of usable) {
    const names = keyNamesOf(provider)
    const keys = keyCandidates(names, lookup)
    if (keys.length > 0) routes.push(routeOf(provider, keys))
    else if (names.length === 0 && !local) local = routeOf(provider, keys)
  }
  if (routes.length > 0) return routes
  if (local) return [local]
  throw new RuntimeError('no_key', 'Kein Anbieter mit Key gefunden')
}
