// Persistenter Snapshot der Capability-Registry. Die Laufzeitauflösung bleibt
// in model-capabilities.mjs; diese Tabelle macht Profile, Quelle, Trust und
// Ablauf fuer API/Audit sichtbar und ueberlebt Neustarts. model_scores bleibt
// eine getrennte Tabelle fuer gelernte Qualitaet/Effizienz.
import { all, get, run, tx } from './db.mjs'
import { nowIso } from './store.mjs'
import { authHeaders, providerKeys, providerModel, providers } from './providers.mjs'
import { metadataForModel, resolveCapability } from './model-capabilities.mjs'
import { assertCredentialTarget } from './provider-trust.mjs'
import { capabilityFromRow, preferCachedCapability } from './capability-cache.mjs'

function modelIds(provider) {
  const ids = [...new Set((provider.models || []).map((model) => model.id).filter(Boolean))]
  if (ids.length) return ids
  return [provider.defaultModel || '__default__']
}

function rowFromCapability(capability, checkedAt) {
  return {
    provider: capability.provider,
    model: capability.model,
    contextWindow: capability.contextWindow,
    maxInputTokens: capability.maxInputTokens,
    maxOutputTokens: capability.maxOutputTokens,
    outputReservation: capability.outputReservation,
    tokenizer: capability.tokenizer,
    tokenCountMethod: capability.tokenCountMethod,
    bytesPerToken: capability.bytesPerToken,
    supportsThinking: capability.supportsThinking,
    embeddingDimensions: capability.embeddingDimensions,
    supportsRerank: capability.supportsRerank,
    maxBatchSize: capability.maxBatchSize,
    rpmLimit: capability.rpmLimit,
    tpmLimit: capability.tpmLimit,
    inflightLimit: capability.inflightLimit,
    freeTier: capability.freeTier,
    source: capability.source,
    updatedAt: capability.updatedAt,
    expiresAt: capability.expiresAt,
    trust: capability.trust,
    profileVersion: capability.profileVersion,
    expired: capability.expired,
    stale: capability.stale,
    unknownFields: capability.unknownFields,
    checkedAt,
  }
}

function upsertRows(rows) {
  tx(() => {
    for (const row of rows) {
      run(
        `INSERT INTO model_capabilities(
           provider, model, context_window, max_input_tokens, max_output_tokens,
           output_reservation, tokenizer, token_count_method, bytes_per_token,
           supports_thinking, embedding_dimensions, supports_rerank, max_batch_size,
           rpm_limit, tpm_limit, inflight_limit, free_tier, source, profile_updated_at,
           expires_at, trust, profile_version, expired, stale, unknown_fields, checked_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(provider, model) DO UPDATE SET
           context_window = excluded.context_window,
           max_input_tokens = excluded.max_input_tokens,
           max_output_tokens = excluded.max_output_tokens,
           output_reservation = excluded.output_reservation,
           tokenizer = excluded.tokenizer,
           token_count_method = excluded.token_count_method,
           bytes_per_token = excluded.bytes_per_token,
           supports_thinking = excluded.supports_thinking,
           embedding_dimensions = excluded.embedding_dimensions,
           supports_rerank = excluded.supports_rerank,
           max_batch_size = excluded.max_batch_size,
           rpm_limit = excluded.rpm_limit,
           tpm_limit = excluded.tpm_limit,
           inflight_limit = excluded.inflight_limit,
           free_tier = excluded.free_tier,
           source = excluded.source,
           profile_updated_at = excluded.profile_updated_at,
           expires_at = excluded.expires_at,
           trust = excluded.trust,
           profile_version = excluded.profile_version,
           expired = excluded.expired,
           stale = excluded.stale,
           unknown_fields = excluded.unknown_fields,
           checked_at = excluded.checked_at`,
        row.provider,
        row.model,
        row.contextWindow,
        row.maxInputTokens,
        row.maxOutputTokens,
        row.outputReservation,
        row.tokenizer,
        row.tokenCountMethod,
        row.bytesPerToken,
        row.supportsThinking === null ? null : row.supportsThinking ? 1 : 0,
        row.embeddingDimensions,
        row.supportsRerank === null ? null : row.supportsRerank ? 1 : 0,
        row.maxBatchSize,
        row.rpmLimit,
        row.tpmLimit,
        row.inflightLimit,
        JSON.stringify(row.freeTier),
        row.source,
        row.updatedAt,
        row.expiresAt,
        row.trust,
        row.profileVersion,
        row.expired ? 1 : 0,
        row.stale ? 1 : 0,
        JSON.stringify(row.unknownFields),
        row.checkedAt,
      )
    }
  })
  return rows.map((row) => ({
    ...row,
    freeTier: { ...row.freeTier },
    unknownFields: [...row.unknownFields],
  }))
}

function pruneRemovedModels(catalog) {
  const current = new Set()
  for (const provider of catalog) {
    for (const modelId of modelIds(provider)) current.add(`${provider.id}:${modelId}`)
  }
  const dynamic = new Set(
    catalog
      .filter((provider) => provider.allowAnyModel || !(provider.models || []).length)
      .map((provider) => provider.id),
  )
  tx(() => {
    for (const row of all('SELECT provider, model FROM model_capabilities')) {
      if (dynamic.has(row.provider)) continue
      if (current.has(`${row.provider}:${row.model}`)) continue
      run('DELETE FROM model_capabilities WHERE provider = ? AND model = ?', row.provider, row.model)
    }
  })
}

export function syncCapabilityRegistry({ catalog = null, now = new Date() } = {}) {
  const checkedAt = nowIso()
  const rows = []
  const providerCatalog = catalog || providers()
  for (const provider of providerCatalog) {
    for (const modelId of modelIds(provider)) {
      const profileCapability = resolveCapability(provider, modelId, { now })
      const row = rowFromCapability(profileCapability, checkedAt)
      // Ein frischer Provider-Metadata-Eintrag ist die neuere Wahrheit und darf
      // beim Neustart nicht durch das aeltere statische Profil ersetzt werden.
      // Die Auswahlregel (Version, dann updatedAt, dann Expiry) lebt genau
      // einmal in capability-cache.mjs.
      const existing = get(
        'SELECT * FROM model_capabilities WHERE provider = ? AND model = ?',
        row.provider,
        row.model,
      )
      const existingCapability = capabilityFromRow(existing)
      const keepExisting = preferCachedCapability(existingCapability, profileCapability) === existingCapability
      if (!keepExisting) rows.push(row)
    }
  }
  pruneRemovedModels(providerCatalog)
  upsertRows(rows)
  return capabilitySnapshot()
}

/**
 * Schreibt einen offiziellen Provider-Metadata-Payload in den Snapshot. Der
 * Aufrufer holt die Daten (z. B. aus `/models`) und uebergibt sie hier; ohne
 * Payload bleibt das versionierte Profil die Quelle. Nur wirklich gemeldete
 * Felder werden ersetzt, alle anderen bleiben unangetastet.
 */
export function updateCapabilityFromMetadata(providerId, modelId, metadata, { now = new Date() } = {}) {
  const provider = providers().find((entry) => entry.id === providerId)
  if (!provider) throw Object.assign(new Error(`Provider unbekannt: ${providerId}`), { code: 'not_found' })
  const capability = resolveCapability(provider, modelId, { metadata, now })
  const row = rowFromCapability(capability, nowIso())
  upsertRows([row])
  return row
}

/**
 * Echter Provider-Abgleich fuer die Profile, deren /models-Endpoint Metadaten
 * liefert. Der Key bleibt serverseitig; nach aussen geht nur das Ergebnis.
 * `fetchImpl` ist fuer Tests injizierbar, der Produktionspfad nutzt fetch.
 */
export async function refreshCapabilityMetadata(providerId, { fetchImpl = fetch, now = new Date(), timeoutMs = 10000 } = {}) {
  const provider = providers().find((entry) => entry.id === providerId)
  if (!provider) throw Object.assign(new Error(`Provider unbekannt: ${providerId}`), { code: 'not_found' })
  if (provider.retired) throw Object.assign(new Error(`${provider.name} ist retired`), { code: 'bad_request' })
  const keys = providerKeys(provider)
  if (provider.auth !== 'none' && !keys.length) {
    throw Object.assign(new Error(`${provider.name}: kein Key fuer Metadaten`), { code: 'no_key' })
  }
  const model = providerModel(provider, undefined, undefined, false)
  const base = String(model.baseUrl || '').replace(/\/+$/, '')
  if (!base) throw Object.assign(new Error(`${provider.name}: Base-URL fehlt`), { code: 'bad_request' })
  // Ein Netzfehler ist ein Befund, kein 500 mit "fetch failed". `fetchImpl`
  // bleibt injizierbar (Tests geben einen Stub-Transport), der Produktionspfad
  // nutzt fetch. Der Fehler wird typisiert, damit die Route ihn uebersetzen
  // kann, statt ihn als internen Fehler zu verkleiden.
  // Discovery sendet denselben Key; dieselbe Host-Regel wie im Chat-Pfad.
  if (provider.auth !== 'none' && keys.length) assertCredentialTarget(provider.id, base)
  let response
  try {
    response = await fetchImpl(`${base}/models`, {
      headers: { ...authHeaders(provider.auth, keys[0] || '') },
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (error) {
    const reason = String(error?.cause?.code || error?.code || error?.name || 'ohne Grund')
    throw Object.assign(new Error(`${provider.name}: /models nicht erreichbar (${reason})`), {
      code: 'capabilities.unreachable',
      provider: provider.id,
      reason,
      cause: error,
    })
  }
  if (!response.ok) {
    throw Object.assign(new Error(`${provider.name}: /models HTTP ${response.status}`), {
      code: 'provider_error',
      provider: provider.id,
      status: response.status,
    })
  }
  const payload = await response.json()
  const list = Array.isArray(payload?.data) ? payload.data
    : Array.isArray(payload?.models) ? payload.models
      : Array.isArray(payload) ? payload
        : []
  const targetIds = new Set((provider.models || []).map((entry) => entry.id).filter(Boolean))
  // Lokale/custom Provider haben keine feste Allowlist. Ohne diesen Zweig
  // wuerde ein per /models entdecktes Modell nie eine Capability-Zeile bekommen.
  if (provider.allowAnyModel || !(provider.models || []).length) {
    for (const entry of list.slice(0, 100)) {
      const id = entry?.id || entry?.model
      if (typeof id === 'string' && id) targetIds.add(id)
    }
  }
  const updated = []
  const skipped = []
  for (const modelId of targetIds) {
    const metadata = metadataForModel(payload, modelId)
    if (!metadata) {
      skipped.push(modelId)
      continue
    }
    updated.push(updateCapabilityFromMetadata(provider.id, modelId, {
      ...metadata,
      source: `/models:${provider.id}`,
      updatedAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    }, { now }))
  }
  return { provider: provider.id, updated, skipped }
}

export function capabilitySnapshot({ provider = '', model = '' } = {}) {
  const where = []
  const params = []
  if (provider) {
    where.push('provider = ?')
    params.push(provider)
  }
  if (model) {
    where.push('model = ?')
    params.push(model)
  }
  const sql = `SELECT * FROM model_capabilities${where.length ? ` WHERE ${where.join(' AND ')}` : ''} ORDER BY provider, model`
  return all(sql, ...params).map(capabilityFromRow)
}
