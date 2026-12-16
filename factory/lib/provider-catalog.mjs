// Provider-Template und Katalog-Overlay: der Load, die eine Routing-Regel und
// die Template-Herkunft. Keine Key-Aufloesung, keine Anfrageform — die liegen
// in `provider-keys.mjs` und `provider-model.mjs`.
import path from 'node:path'
import { readFileSync } from 'node:fs'
import { ROOT } from './store.mjs'
import { effectiveEnv } from './env.mjs'
import { all, run, tx } from './db.mjs'
import { isAgnesFlashModel } from './model-policy.mjs'
import { catalogRows, isFreeModelId, upsertCatalogModel } from './model-catalog.mjs'

const FILE = path.join(ROOT, 'factory', 'providers', 'index.json')
const AUTH_STYLES = new Set(['bearer', 'x-api-key', 'none'])
let cache = null
let templateIds = new Map()

// Die eine Routing-Wahrheit: nur ein vom Nutzer explizit ausgewaehltes,
// nicht stale Modell mit Gewicht > 0 ist routbar. Template-Modelle sind
// Kandidaten wie jedes Fetch-Modell; ohne Katalogzeile sind sie nicht im Pool.
export function isRoutableModel(model) {
  return Boolean(model) && model.pool === true && model.stale !== true && Number(model.weight ?? 1) > 0
}

export function routableModels(provider) {
  return (provider?.models || []).filter(isRoutableModel)
}

// Wo liegt dieses Modell im Pool? Ein Modellpin ist eine Aussage ueber das
// Modell, nicht ueber den aktiven Provider: `muse-ember-1.1:free` kann bei
// OpenRouter liegen, waehrend Agnes aktiv ist. Vorher prueften Anlage und
// Routing nur den aktiven Provider und meldeten "nicht im Template" bzw.
// "kein routbares Pool-Modell" fuer ein Modell, das sehr wohl im Pool lag.
export function pooledModelProviders(modelId) {
  const id = String(modelId || '').trim()
  if (!id) return []
  return providers()
    .filter((provider) => !provider.retired && (provider.models || []).some((model) => model.id === id && isRoutableModel(model)))
    .map((provider) => provider.id)
}

// Familie ist eine Lesesicht, keine Routing-Einheit: abgeleitet aus dem ersten
// Namensteil der Modell-ID, ohne Vendor-Pfad und ohne Version. Sie wird nie
// gespeichert, gewichtet oder geroutet; sie gruppiert nur die Anzeige.
export function modelFamily(modelId) {
  const id = String(modelId || '').trim().toLowerCase()
  if (!id) return ''
  const name = id.slice(id.lastIndexOf('/') + 1).replace(/:.*$/, '')
  return name.split(/[-_.]/).find(Boolean) || ''
}

// Ein Katalog-Eintrag aus der DB traegt Preis, Free-Status, Pool-Auswahl und
// Routing-Gewicht. `enabled` ist nur die abgeleitete Lesesicht derselben Regel;
// Entscheidungen laufen ueber isRoutableModel(). Nur fuer Modelle ausserhalb des
// Templates werden Context/Output zu Capability-Fakten.
function catalogFields(row) {
  const weight = Number(row.weight ?? 1)
  const pool = row.pool === 1
  const stale = row.stale === 1
  return {
    priceIn: row.price_in ?? null,
    priceOut: row.price_out ?? null,
    free: Boolean(row.free) || isFreeModelId(row.model),
    weight,
    pool,
    enabled: isRoutableModel({ pool, stale, weight }),
    stale,
    catalogSource: row.source,
    fetchedAt: row.fetched_at,
  }
}

function expiresFrom(fetchedAt, now = Date.now()) {
  const at = Date.parse(fetchedAt || '')
  const start = Number.isFinite(at) ? at : now
  return new Date(start + 30 * 24 * 60 * 60 * 1000).toISOString()
}

function catalogModel(row) {
  const capabilities = {}
  if (row.context_window) capabilities.contextWindow = row.context_window
  if (row.max_output_tokens) {
    capabilities.maxOutputTokens = row.max_output_tokens
    capabilities.outputReservation = row.max_output_tokens
  }
  if (row.source === 'fetch') {
    capabilities.source = `models:${row.provider}`
    capabilities.trust = 'provider-metadata'
    capabilities.updatedAt = row.fetched_at
    capabilities.expiresAt = expiresFrom(row.fetched_at)
    capabilities.profileVersion = 1
  } else {
    capabilities.source = 'catalog:manual'
    capabilities.trust = 'local-policy'
    capabilities.updatedAt = row.fetched_at
    capabilities.profileVersion = 1
  }
  return {
    id: row.model,
    ...(row.context_window ? { contextWindow: row.context_window } : {}),
    ...(row.max_output_tokens ? { maxTokens: row.max_output_tokens } : {}),
    capabilities,
    catalogOnly: true,
    ...catalogFields(row),
  }
}

function applyCatalog(provider) {
  // Auch eine alte DB-Zeile ist kein Agnes-Modell, wenn sie nicht Flash ist.
  // Der Load ist die letzte gemeinsame Tuer fuer Status, Pool und Router.
  const rows = catalogRows(provider.id)
    .filter((row) => provider.id !== 'agnes' || isAgnesFlashModel(row.model))
  const byModel = new Map(rows.map((row) => [row.model, row]))
  const seen = new Set()
  const models = provider.models.map((model) => {
    seen.add(model.id)
    const row = byModel.get(model.id)
    // Auch Template-Modelle ohne Pool-Zeile brauchen die Free-Kategorie:
    // OpenRouters Default ist z. B. ein :free-Modell. Ohne Katalogzeile ist
    // ein Template-Modell ein Kandidat, keine stille Routing-Auswahl; erst
    // + Pool oder eine positive Gewichtsangabe erzeugt die Katalogzeile.
    const base = {
      ...model,
      free: Boolean(model.free) || isFreeModelId(model.id),
      pool: false,
      enabled: false,
      stale: false,
      weight: 1,
    }
    const merged = row ? { ...base, ...catalogFields(row) } : base
    merged.enabled = isRoutableModel(merged)
    return merged
  })
  for (const row of rows) {
    if (!seen.has(row.model)) models.push(catalogModel(row))
  }
  return { ...provider, models }
}

function cleanHeaders(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const out = {}
  for (const [name, headerValue] of Object.entries(value)) {
    if (/^[A-Za-z0-9-]+$/.test(name) && typeof headerValue === 'string' && headerValue.length < 200) {
      out[name] = headerValue
    }
  }
  return out
}

// Einmalige Migration fuer Bestandsinstallationen: Die frueher implizite
// Template-Auswahl wird als normale Katalogzeile mit pool=1 materialisiert.
// Danach ist sie abwaehlbar; frische DBs haben den Marker bereits auf 'done'.
function seedLegacyTemplates(templates) {
  const state = all("SELECT value FROM meta WHERE key = 'template_pool_seed'")[0]?.value
  if (state !== 'pending') return
  tx(() => {
    for (const provider of templates) {
      if (provider.retired || !provider.models.length) continue
      const known = new Set(catalogRows(provider.id).map((row) => row.model))
      for (const model of provider.models) {
        if (!known.has(model.id)) upsertCatalogModel(provider.id, { model: model.id, pool: true })
      }
    }
    run("UPDATE meta SET value = 'done' WHERE key = 'template_pool_seed'")
  })
}

function load() {
  if (cache) return cache
  let raw = []
  try {
    raw = JSON.parse(readFileSync(FILE, 'utf8'))
  } catch {
    raw = []
  }
  cache = raw
    .filter((p) => p && typeof p.id === 'string' && p.id)
    .map((p) => {
      const models = Array.isArray(p.models)
        ? p.models.filter((m) => m && m.id).map((m) => ({
            ...m,
            capabilities: m.capabilities && typeof m.capabilities === 'object' ? m.capabilities : {},
          }))
        : []
      const allowedModels = p.id === 'agnes'
        ? models.filter((model) => isAgnesFlashModel(model.id))
        : models
      const defaultModel = p.id === 'agnes'
        ? (isAgnesFlashModel(p.defaultModel) ? p.defaultModel : allowedModels[0]?.id || '')
        : p.defaultModel || ''
      return {
        id: p.id,
        name: p.name || p.id,
        baseUrl: p.baseUrl || '',
        defaultModel,
        models: allowedModels,
        keyEnv: Array.isArray(p.keyEnv) ? p.keyEnv.filter(Boolean) : [],
        auth: AUTH_STYLES.has(p.auth) ? p.auth : 'bearer',
        supportsTools: p.supportsTools !== false,
        free: Boolean(p.free),
        maxTokens: Number(p.maxTokens) || 8192,
        contextWindow: Number(p.contextWindow) || 32768,
        rpmLimit: Number(p.rpmLimit) || 0,
        capabilities: p.capabilities && typeof p.capabilities === 'object' ? p.capabilities : {},
        docs: p.docs || '',
        // Direkte Key-Seite des Anbieters fuer die Uebersicht; leer heisst:
        // kein Link anzeigen, nie einen erfinden.
        keyUrl: typeof p.keyUrl === 'string' ? p.keyUrl : '',
        notes: p.notes || '',
        retired: Boolean(p.retired),
        allowAnyModel: Boolean(p.allowAnyModel),
        headers: cleanHeaders(p.headers),
      }
    })
  // Vor dem Overlay festhalten, was wirklich im Template steht: diese IDs
  // bleiben als Template-Modelle erkennbar (Free-Kategorie, Stale-Schutz);
  // Pool und Entfernen laufen fuer alle ueber denselben Katalog.
  templateIds = new Map(cache.map((p) => [p.id, new Set(p.models.map((m) => m.id))]))
  seedLegacyTemplates(cache)
  cache = cache.map(applyCatalog)
  return cache
}

// Die UI schreibt den Pool; danach muss die Allowlist neu gelesen werden.
export function reloadProviders() {
  cache = null
  return providers()
}

export function isTemplateModel(providerId, modelId) {
  load()
  return Boolean(templateIds.get(providerId)?.has(modelId))
}

export function templateModelIds(providerId) {
  load()
  return [...(templateIds.get(providerId) || [])]
}

export const providers = () => load()

export function getProvider(id) {
  return providers().find((p) => p.id === id) || null
}

export function activeProviderId() {
  const wanted = effectiveEnv().FACTORY_PROVIDER
  const candidate = getProvider(wanted)
  return candidate && !candidate.retired ? wanted : 'nvidia'
}

export function activeProvider() {
  return getProvider(activeProviderId()) || providers()[0]
}
