// Modell-Capabilities: statische/provider-gemeldete Fakten, getrennt von den
// gelernten Qualitaets-/Effizienzwerten in model_scores. Fehlende Werte werden
// nie zu Infinity oder zu einem erfundenen Provider-Limit: der sichere Default
// bleibt sichtbar als solcher markiert (trust/source/unknownFields).
const DEFAULT_PROFILE_TTL_MS = 30 * 24 * 60 * 60 * 1000

// Ein Battle-Pin friert den deklarierten Capability-Stand ein. `declared` ist
// die Markierung fuer genau diesen Pin, kein neuer Trust-Wert: `trust` und
// `source` bleiben sichtbar, damit ein konservativer Default nicht als
// Deklaration des Providers gilt.
export function declareCapability(capability) {
  return {
    ...(capability && typeof capability === 'object' && !Array.isArray(capability) ? capability : {}),
    declared: true,
  }
}

export const CONSERVATIVE_CAPABILITY = Object.freeze({
  contextWindow: 32768,
  maxInputTokens: 24576,
  maxOutputTokens: 8192,
  outputReservation: 8192,
  tokenizer: 'unknown',
  tokenCountMethod: 'utf8-bytes/3',
  bytesPerToken: 3,
  supportsThinking: null,
  // Welche Reasoning-Stufen der Provider akzeptiert. Leer heisst unbekannt, nicht
  // "jede". Ohne Liste gilt die Schnittmenge low|medium|high.
  reasoningEfforts: null,
  embeddingDimensions: null,
  supportsRerank: null,
  maxBatchSize: null,
  rpmLimit: null,
  tpmLimit: null,
  inflightLimit: null,
  freeTier: Object.freeze({ requestsPerDay: null, tokensPerDay: null, note: '' }),
  source: 'conservative-default',
  updatedAt: null,
  expiresAt: null,
  trust: 'unknown',
  profileVersion: 0,
  expired: false,
  stale: true,
  unknownFields: [],
})

const POSITIVE_INT = (value) => {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? Math.trunc(number) : null
}

const ISO_OR_NULL = (value) => {
  if (!value) return null
  const parsed = Date.parse(String(value))
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null
}

const BOOL_OR_NULL = (value) => (typeof value === 'boolean' ? value : null)
const TRUST_VALUES = new Set(['declared', 'provider-metadata', 'local-policy', 'unknown', 'expired'])

function cleanFreeTier(raw) {
  const free = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
  return {
    requestsPerDay: POSITIVE_INT(free.requestsPerDay),
    tokensPerDay: POSITIVE_INT(free.tokensPerDay),
    note: typeof free.note === 'string' ? free.note.slice(0, 400) : '',
  }
}

// Nur dokumentierte Schluessel uebernehmen. Ein Provider-Metadata-Payload
// ersetzt kein komplettes Profil; er aktualisiert die Felder, die er wirklich
// nennt, und setzt Quelle/Trust entsprechend.
const METADATA_KEYS = {
  contextWindow: ['contextWindow', 'context_window', 'context_length', 'max_context_length', 'maxContextWindow'],
  maxInputTokens: ['maxInputTokens', 'max_input_tokens'],
  maxOutputTokens: ['maxOutputTokens', 'max_output_tokens', 'maxOutput', 'max_completion_tokens', 'max_tokens'],
  outputReservation: ['outputReservation', 'output_reservation'],
  supportsThinking: ['supportsThinking', 'supports_thinking', 'thinking'],
  reasoningEfforts: ['reasoningEfforts', 'reasoning_efforts', 'reasoningOptions'],
  embeddingDimensions: ['embeddingDimensions', 'embedding_dimensions'],
  supportsRerank: ['supportsRerank', 'supports_rerank', 'rerank'],
  maxBatchSize: ['maxBatchSize', 'max_batch_size'],
  rpmLimit: ['rpmLimit', 'rpm_limit', 'rpm'],
  tpmLimit: ['tpmLimit', 'tpm_limit', 'tpm'],
  inflightLimit: ['inflightLimit', 'inflight_limit', 'maxInflight'],
}

function pickMetadata(metadata = {}) {
  if (!metadata || typeof metadata !== 'object') return {}
  const picked = {}
  for (const [field, names] of Object.entries(METADATA_KEYS)) {
    for (const name of names) {
      if (metadata[name] === undefined || metadata[name] === null) continue
      picked[field] = metadata[name]
      break
    }
  }
  if (typeof metadata.tokenizer === 'string' && metadata.tokenizer.trim()) picked.tokenizer = metadata.tokenizer.trim()
  if (typeof metadata.tokenCountMethod === 'string' && metadata.tokenCountMethod.trim()) {
    picked.tokenCountMethod = metadata.tokenCountMethod.trim()
  }
  return picked
}

function mergeProfiles(provider = {}, model = {}, metadata = null, now = new Date(), { providerFacts = true } = {}) {
  const providerProfile = provider.capabilities && typeof provider.capabilities === 'object'
    ? { ...provider.capabilities }
    : {}
  const modelProfile = model.capabilities && typeof model.capabilities === 'object'
    ? { ...model.capabilities }
    : {}
  // Ein nur per /models entdecktes Modell erbt nicht das Context-/Output-
  // Profil des Provider-Defaults. Rate-Limits bleiben providerweit gueltig;
  // Context, Output, Quelle und Trust muessen vom Modell selbst kommen, sonst
  // bleibt der konservative Default mit sichtbarem unknown-Feld.
  if (!providerFacts) {
    for (const field of [
      'contextWindow', 'maxOutputTokens', 'outputReservation', 'source', 'trust',
      'updatedAt', 'expiresAt', 'profileVersion', 'unknownFields',
    ]) delete providerProfile[field]
  }
  const merged = { ...providerProfile, ...modelProfile }

  // Legacy-Felder bleiben als deklarierte Quelle nutzbar; sie werden nicht
  // erfunden, sondern nur dann verwendet, wenn das Profil sie nicht explizit
  // ueberschreibt.
  if (providerFacts) {
    if (merged.contextWindow === undefined) merged.contextWindow = model.contextWindow ?? provider.contextWindow
    if (merged.maxOutputTokens === undefined) merged.maxOutputTokens = model.maxTokens ?? provider.maxTokens
  } else {
    if (merged.contextWindow === undefined) merged.contextWindow = model.contextWindow
    if (merged.maxOutputTokens === undefined) merged.maxOutputTokens = model.maxTokens
  }
  if (merged.rpmLimit === undefined) merged.rpmLimit = provider.rpmLimit

  const fromMetadata = pickMetadata(metadata)
  if (Object.keys(fromMetadata).length) {
    // Ein offizielles Output-Limit soll auch die Reservierung nachziehen,
    // sonst bliebe die alte Profil-Reservierung als widerspruechlicher Wert
    // stehen. Eine explizite output_reservation im Payload gewinnt.
    if (fromMetadata.maxOutputTokens !== undefined && fromMetadata.outputReservation === undefined) {
      merged.outputReservation = fromMetadata.maxOutputTokens
    }
    Object.assign(merged, fromMetadata)
    merged.source = metadata.source || 'provider-metadata'
    merged.trust = 'provider-metadata'
    merged.updatedAt = ISO_OR_NULL(metadata.updatedAt) || now.toISOString()
    merged.expiresAt = ISO_OR_NULL(metadata.expiresAt) ||
      new Date(now.getTime() + DEFAULT_PROFILE_TTL_MS).toISOString()
    merged.profileVersion = POSITIVE_INT(metadata.profileVersion) || POSITIVE_INT(merged.profileVersion) || 1
  }
  return merged
}

/**
 * Loest eine Capability fuer Provider + Modell auf. `metadata` ist optional und
 * kommt aus einer offiziellen /models-Antwort oder einem gleichwertigen
 * Provider-Payload; ohne Metadata bleiben die versionierten Profilwerte aktiv.
 */
export function resolveCapability(provider = {}, modelId = '', { metadata = null, now = new Date() } = {}) {
  const models = Array.isArray(provider.models) ? provider.models : []
    const model = models.find((entry) => entry && entry.id === modelId) ||
    models.find((entry) => entry && entry.id === provider.defaultModel) ||
    { id: modelId || provider.defaultModel || '' }
  const providerFacts = !model.catalogOnly
  const raw = mergeProfiles(provider, model, metadata, now, { providerFacts })
  const unknownFields = []

  const contextWindow = POSITIVE_INT(raw.contextWindow) ||
    (providerFacts ? POSITIVE_INT(provider.contextWindow) : 0) ||
    CONSERVATIVE_CAPABILITY.contextWindow
  if (!POSITIVE_INT(raw.contextWindow)) unknownFields.push('contextWindow')

  const sourceMaxOutput = POSITIVE_INT(raw.maxOutputTokens) ||
    POSITIVE_INT(model.maxTokens) ||
    (providerFacts ? POSITIVE_INT(provider.maxTokens) : 0) ||
    CONSERVATIVE_CAPABILITY.maxOutputTokens
  if (!POSITIVE_INT(raw.maxOutputTokens) && !POSITIVE_INT(model.maxTokens) && !(providerFacts && POSITIVE_INT(provider.maxTokens))) {
    unknownFields.push('maxOutputTokens')
  }

  const requestedReservation = POSITIVE_INT(raw.outputReservation) || sourceMaxOutput
  // Eine Output-Reservierung darf das Kontextfenster nicht auffressen. Bei
  // kleinen lokalen Fenstern wird die Reservierung halbiert, statt ein
  // unmoegliches Input-Budget von null zu behaupten.
  const outputReservation = Math.max(1, Math.min(requestedReservation, Math.floor(contextWindow / 2)))
  if (!POSITIVE_INT(raw.outputReservation)) unknownFields.push('outputReservation')

  const declaredMaxInput = POSITIVE_INT(raw.maxInputTokens)
  const maxInputTokens = Math.max(1, Math.min(
    declaredMaxInput || contextWindow - outputReservation,
    contextWindow - outputReservation,
  ))
  if (!declaredMaxInput) unknownFields.push('maxInputTokens')

  const bytesPerToken = Number.isFinite(Number(raw.bytesPerToken)) && Number(raw.bytesPerToken) > 0
    ? Number(raw.bytesPerToken)
    : CONSERVATIVE_CAPABILITY.bytesPerToken
  if (!Number.isFinite(Number(raw.bytesPerToken))) unknownFields.push('bytesPerToken')

  const supportsThinking = BOOL_OR_NULL(raw.supportsThinking)
  if (supportsThinking === null) unknownFields.push('supportsThinking')
  // Erlaubte Stufen kommen aus dem Profil oder aus Provider-Metadaten; sie werden
  // nie erfunden. Kein unknownField: eine fehlende Liste ist kein Defekt, sie
  // bedeutet nur "Schnittmenge low|medium|high".
  const reasoningEfforts = Array.isArray(raw.reasoningEfforts)
    ? raw.reasoningEfforts.filter((value) => typeof value === 'string' && value.length <= 12).slice(0, 6)
    : null
  const embeddingDimensions = POSITIVE_INT(raw.embeddingDimensions)
  if (embeddingDimensions === null) unknownFields.push('embeddingDimensions')
  const supportsRerank = BOOL_OR_NULL(raw.supportsRerank)
  if (supportsRerank === null) unknownFields.push('supportsRerank')
  const maxBatchSize = POSITIVE_INT(raw.maxBatchSize)
  if (maxBatchSize === null) unknownFields.push('maxBatchSize')
  const rpmLimit = POSITIVE_INT(raw.rpmLimit)
  if (rpmLimit === null) unknownFields.push('rpmLimit')
  const tpmLimit = POSITIVE_INT(raw.tpmLimit)
  if (tpmLimit === null) unknownFields.push('tpmLimit')
  const inflightLimit = POSITIVE_INT(raw.inflightLimit)
  if (inflightLimit === null) unknownFields.push('inflightLimit')

  const tokenizer = typeof raw.tokenizer === 'string' && raw.tokenizer.trim()
    ? raw.tokenizer.trim()
    : CONSERVATIVE_CAPABILITY.tokenizer
  if (tokenizer === 'unknown') unknownFields.push('tokenizer')
  const tokenCountMethod = typeof raw.tokenCountMethod === 'string' && raw.tokenCountMethod.trim()
    ? raw.tokenCountMethod.trim()
    : CONSERVATIVE_CAPABILITY.tokenCountMethod
  if (!raw.tokenCountMethod) unknownFields.push('tokenCountMethod')

  const expiresAt = ISO_OR_NULL(raw.expiresAt)
  const expired = Boolean(expiresAt && Date.parse(expiresAt) <= now.getTime())
  let safeContext = contextWindow
  let safeOutput = sourceMaxOutput
  let safeReservation = outputReservation
  let safeMaxInput = maxInputTokens
  let safeRpm = rpmLimit
  const declaredTrust = typeof raw.trust === 'string' ? raw.trust.trim() : ''
  let trust = TRUST_VALUES.has(declaredTrust) ? declaredTrust : 'unknown'
  let source = typeof raw.source === 'string' && raw.source.trim() ? raw.source.trim() : 'unknown'
  let stale = !expiresAt

  if (expired) {
    // Ein abgelaufenes Profil ist keine Wahrheit mehr. Wir behalten nur den
    // kleineren, sicheren Teil und markieren den Fall sichtbar; so kann ein
    // alter 1M-Eintrag nicht dauerhaft unbegrenzt Kapazitaet vortaeuschen.
    safeContext = Math.min(contextWindow, CONSERVATIVE_CAPABILITY.contextWindow)
    safeOutput = Math.min(sourceMaxOutput, CONSERVATIVE_CAPABILITY.maxOutputTokens)
    safeReservation = Math.max(1, Math.min(safeOutput, Math.floor(safeContext / 2)))
    safeMaxInput = Math.max(1, safeContext - safeReservation)
    safeRpm = Math.min(rpmLimit || 20, 20)
    trust = 'expired'
    source = `${source} (expired)`
    stale = true
    unknownFields.push('profileExpired')
  }

  return {
    provider: provider.id || '',
    model: model.id || modelId || provider.defaultModel || '',
    contextWindow: safeContext,
    maxInputTokens: safeMaxInput,
    maxOutputTokens: safeOutput,
    outputReservation: safeReservation,
    tokenizer,
    tokenCountMethod,
    bytesPerToken,
    supportsThinking,
    reasoningEfforts,
    embeddingDimensions,
    supportsRerank,
    maxBatchSize,
    rpmLimit: safeRpm,
    tpmLimit,
    inflightLimit,
    freeTier: cleanFreeTier(raw.freeTier),
    source,
    updatedAt: ISO_OR_NULL(raw.updatedAt),
    expiresAt,
    trust,
    profileVersion: POSITIVE_INT(raw.profileVersion) || 0,
    expired,
    stale,
    unknownFields: [...new Set(unknownFields)],
  }
}

export function capabilityInputBytes(capability) {
  const tokens = POSITIVE_INT(capability?.maxInputTokens)
  const bytesPerToken = Number(capability?.bytesPerToken)
  if (!tokens || !Number.isFinite(bytesPerToken) || bytesPerToken <= 0) {
    return CONSERVATIVE_CAPABILITY.maxInputTokens * CONSERVATIVE_CAPABILITY.bytesPerToken
  }
  return Math.floor(tokens * bytesPerToken)
}

export function contextFitsCapability(capability, bytes) {
  const used = Number(bytes)
  if (!Number.isFinite(used) || used < 0) return false
  return used <= capabilityInputBytes(capability)
}

// Vision ist eine Faehigkeit, kein Modellname. Ein Provider-Metadatensatz darf
// sie explizit melden; sonst erkennt die ID bekannte VL-/Vision-Familien.
// Diese eine Regel gilt fuer Gilde, Router und Art-Director.
export function isVisionModel(model) {
  const id = String(model?.id || model?.model || model || '').toLowerCase()
  const capability = model?.capability || model?.capabilities || {}
  if (capability.vision === true || capability.supportsVision === true) return true
  const modalities = capability.modalities || capability.inputModalities || capability.input
  if (Array.isArray(modalities) && modalities.some((entry) => /image|vision/i.test(String(entry)))) return true
  return /(vision|(^|[-_/])vl([-_/]|$)|image|multimodal)/.test(id)
}

// Fuer Tests und einen spaeteren echten /models-Abgleich: ein Payload kann
// mehrere Modelle enthalten, ohne dass die Registry die uebrigen Profile
// ueberschreibt.
export function metadataForModel(payload, modelId) {
  const list = Array.isArray(payload?.data) ? payload.data
    : Array.isArray(payload?.models) ? payload.models
      : Array.isArray(payload) ? payload
        : []
  return list.find((entry) => entry && (entry.id === modelId || entry.model === modelId)) || null
}
