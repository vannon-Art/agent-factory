// Persistenter Capability-Cache fuer die Laufzeit. Die Tabelle ist der
// Snapshot; ein frischer Provider-Metadata-Eintrag gewinnt gegen das aeltere
// statische Profil. So ist ein /models-Update nicht nur ein Auditlog, sondern
// tatsaechlich im Router sichtbar und ueberlebt den Neustart.
import { get } from './db.mjs'

export function capabilityFromRow(row) {
  if (!row) return null
  let freeTier = {}
  let unknownFields = []
  // Bestand: ein kaputter free_tier-Wert faellt auf {}; die Faehigkeit bleibt lesbar.
  try { freeTier = JSON.parse(row.free_tier || '{}') } catch {}
  // Bestand: ein kaputtes unknown_fields faellt auf []; die Faehigkeit bleibt lesbar.
  try { unknownFields = JSON.parse(row.unknown_fields || '[]') } catch {}
  return {
    provider: row.provider,
    model: row.model,
    contextWindow: Number(row.context_window),
    maxInputTokens: Number(row.max_input_tokens),
    maxOutputTokens: Number(row.max_output_tokens),
    outputReservation: Number(row.output_reservation),
    tokenizer: row.tokenizer,
    tokenCountMethod: row.token_count_method,
    bytesPerToken: Number(row.bytes_per_token),
    supportsThinking: row.supports_thinking === null ? null : Boolean(row.supports_thinking),
    embeddingDimensions: row.embedding_dimensions === null ? null : Number(row.embedding_dimensions),
    supportsRerank: row.supports_rerank === null ? null : Boolean(row.supports_rerank),
    maxBatchSize: row.max_batch_size === null ? null : Number(row.max_batch_size),
    rpmLimit: row.rpm_limit === null ? null : Number(row.rpm_limit),
    tpmLimit: row.tpm_limit === null ? null : Number(row.tpm_limit),
    inflightLimit: row.inflight_limit === null ? null : Number(row.inflight_limit),
    freeTier: Object.keys(freeTier).length ? freeTier : { requestsPerDay: null, tokensPerDay: null, note: '' },
    source: row.source,
    updatedAt: row.profile_updated_at,
    expiresAt: row.expires_at,
    // Expiry/Trust wird beim Lesen berechnet, nicht nur beim Schreiben
    // eingefroren. Sonst behauptet der API-Snapshot nach dem Ablauf weiterhin
    // "declared" und "nicht abgelaufen".
    trust: row.expires_at && Date.parse(row.expires_at) <= Date.now() ? 'expired' : row.trust,
    profileVersion: Number(row.profile_version),
    expired: Boolean(row.expired) || Boolean(row.expires_at && Date.parse(row.expires_at) <= Date.now()),
    stale: Boolean(row.stale) || !row.expires_at || Boolean(row.expires_at && Date.parse(row.expires_at) <= Date.now()),
    unknownFields: row.expires_at && Date.parse(row.expires_at) <= Date.now()
      ? [...new Set([...unknownFields, 'profileExpired'])]
      : unknownFields,
    checkedAt: row.checked_at,
    // model_scores is intentionally not joined here; capability facts and
    // learned quality must not become one score blob.
  }
}

export function readCapabilityRow(provider, model, { now = new Date() } = {}) {
  if (!provider || !model) return null
  let row = null
  try {
    row = get('SELECT * FROM model_capabilities WHERE provider = ? AND model = ?', provider, model)
  } catch {
    return null
  }
  const capability = capabilityFromRow(row)
  if (!capability) return null
  if (capability.expired) return null
  if (capability.expiresAt && Date.parse(capability.expiresAt) <= now.getTime()) return null
  return capability
}

// Statische Profile sind die Quelle fuer neue Installationen. Ein vorhandener
// Metadata-Snapshot gewinnt nur dann, wenn er nicht aelter als das Profil ist.
// Ein reiner Sync-Snapshot bleibt gegenueber dem aktuellen Profil nachrangig.
export function preferCachedCapability(cached, profile) {
  if (!cached || !profile) return profile
  if (cached.trust !== 'provider-metadata') return profile
  if (cached.expired || (cached.expiresAt && Date.parse(cached.expiresAt) <= Date.now())) return profile
  // Profilversion ist die primäre Ordnung; erst bei gleicher Version
  // entscheidet der Aktualisierungszeitpunkt. So kann ein neueres statisches
  // Profil nicht von einem alten Metadata-Snapshot ueberstimmt werden.
  const cachedVersion = Number(cached.profileVersion) || 0
  const profileVersion = Number(profile.profileVersion) || 0
  if (cachedVersion < profileVersion) return profile
  if (cachedVersion > profileVersion) return cached
  const cachedAt = Date.parse(cached.updatedAt || '') || 0
  const profileAt = Date.parse(profile.updatedAt || '') || 0
  if (cachedAt < profileAt) return profile
  return cached
}

export function cachedCapability(provider, model, profile, options = {}) {
  return preferCachedCapability(readCapabilityRow(provider, model, options), profile)
}
