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
  const usable = list.filter((entry) => entry && entry.retired !== true && typeof entry.id === 'string' && entry.baseUrl && entry.defaultModel)
  let candidates = usable
  if (wantedId) {
    const wanted = usable.find((entry) => entry.id.toLowerCase() === wantedId)
    if (!wanted) throw new RuntimeError('no_pool_model', `Anbieter unbekannt oder ohne Modell: ${wantedId}`)
    candidates = [wanted]
  }
  for (const provider of candidates) {
    const names = keyNamesOf(provider)
    const keys = keyCandidates(names, lookup)
    if (keys.length > 0) {
      const [first] = keys
      return { provider, model: wantedModel || provider.defaultModel, apiKey: first.apiKey, keyName: first.keyName, keys }
    }
    if (names.length === 0) {
      return { provider, model: wantedModel || provider.defaultModel, apiKey: null, keyName: null, keys: [] }
    }
  }
  if (wantedId) throw new RuntimeError('no_key', `Kein Key fuer Anbieter ${wantedId}`)
  throw new RuntimeError('no_key', 'Kein Anbieter mit Key gefunden')
}
