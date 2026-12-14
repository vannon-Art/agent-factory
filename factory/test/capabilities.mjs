// Capability-Registry: Aufloesung, Expiry, Metadata-Update, konservative
// Defaults, persistente Tabelle und Compression-Rebudget. Kein Netz, keine
// Provider-Keys. Fehlende Werte muessen als unknown/Default sichtbar bleiben.
import path from 'node:path'
import { mkdir, readFile, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.capabilities-test')
await rm(TMP, { recursive: true, force: true })
await mkdir(TMP, { recursive: true })
process.env.FACTORY_DATA_DIR = path.relative(ROOT, TMP)
process.env.FACTORY_DB = path.relative(ROOT, path.join(TMP, 'factory.db'))
process.env.GROQ_API_KEY = 'groq-capability-test-123456'

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}
const future = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
const past = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
// Der Expiry-Fall injiziert eine feste Uhr. Ein "past" relativ zu Date.now()
// wäre gegen diese Uhr je nach Rechnerzeit in der ZUKUNFT — der Fall hätte
// sich also selbst entwaffnet. Ablaufdaten deshalb aus derselben Uhr ableiten.
const CLOCK = new Date('2026-12-05T12:00:00.000Z')
const expiredAgainstClock = new Date(CLOCK.getTime() - 24 * 60 * 60 * 1000).toISOString()

try {
  const { getProvider, providerModel } = await import('../lib/providers.mjs')
  const {
    CONSERVATIVE_CAPABILITY,
    capabilityInputBytes,
    contextFitsCapability,
    metadataForModel,
    resolveCapability,
  } = await import('../lib/model-capabilities.mjs')
  const { preferCachedCapability } = await import('../lib/capability-cache.mjs')

  const nvidia = getProvider('nvidia')
  const capability = resolveCapability(nvidia, 'nvidia/nemotron-3.5-super-vl-120b-a12b', {
    now: new Date('2026-12-05T12:00:00.000Z'),
  })
  ok('capability.known_context', capability.contextWindow === 131072, String(capability.contextWindow))
  ok('capability.output_reserved', capability.maxOutputTokens === 8192 && capability.outputReservation === 8192, JSON.stringify({ maxOutput: capability.maxOutputTokens, reserve: capability.outputReservation }))
  ok('capability.input_derived', capability.maxInputTokens === 122880, String(capability.maxInputTokens))
  ok('capability.no_infinity', Number.isFinite(capability.maxInputTokens) && Number.isFinite(capability.maxOutputTokens) && Number.isFinite(capability.contextWindow))
  ok('capability.source_trust', capability.source === 'factory/providers/index.json' && capability.trust === 'declared' && capability.profileVersion === 1, `${capability.source}/${capability.trust}/v${capability.profileVersion}`)
  ok('capability.expiry_visible', capability.expiresAt === '2027-01-04T00:00:00.000Z' && capability.expired === false)
  // Der Katalog deklariert fuer dieses Modell `supportsThinking` und die
  // erlaubten Stufen (NVIDIA-NIM-Referenz). Unbekannte bleiben sichtbar — hier
  // der Tokenizer. Eine Deklaration ist kein Raten: sie steht in der Datei.
  ok('capability.declared_thinking_visible',
    capability.supportsThinking === true &&
      (capability.reasoningEfforts || []).join(',') === 'none,low,high' &&
      !capability.unknownFields.includes('supportsThinking'),
    JSON.stringify({ thinking: capability.supportsThinking, efforts: capability.reasoningEfforts }))
  ok('capability.unknown_fields_visible',
    capability.tokenizer === 'unknown' && capability.unknownFields.includes('tokenizer'),
    capability.unknownFields.join(','))

  const model = providerModel(nvidia, 'nvidia/nemotron-3.5-super-vl-120b-a12b', {}, false)
  ok('capability.provider_model_wired', model.capability?.contextWindow === capability.contextWindow && model.maxInputTokens === capability.maxInputTokens && model.maxTokens === 8192, JSON.stringify({ maxTokens: model.maxTokens, maxInput: model.maxInputTokens }))

  const agnes = getProvider('agnes')
  const agnes25 = providerModel(agnes, 'agnes-2.5-flash', {}, false)
  const agnes20 = providerModel(agnes, 'agnes-2.0-flash', {}, false)
  ok('capability.agnes_model_specific', agnes25.capability.outputReservation === 65536 && agnes20.capability.outputReservation === 8192 && agnes20.capability.trust === 'unknown', JSON.stringify({ a25: agnes25.capability.outputReservation, a20: agnes20.capability.outputReservation, trust: agnes20.capability.trust }))
  ok('capability.input_bytes', capabilityInputBytes(capability) === 122880 * 3, String(capabilityInputBytes(capability)))
  ok('capability.context_fits', contextFitsCapability(capability, 122880 * 3) && !contextFitsCapability(capability, 122880 * 3 + 1))

  const expired = resolveCapability({
    id: 'expired-test',
    contextWindow: 1_000_000,
    maxTokens: 100_000,
    capabilities: {
      profileVersion: 7,
      updatedAt: expiredAgainstClock,
      expiresAt: expiredAgainstClock,
      source: 'test-expired',
      trust: 'declared',
      maxOutputTokens: 100_000,
      outputReservation: 100_000,
      rpmLimit: 1000,
    },
  }, 'expired-model', { now: CLOCK })
  ok('capability.expired_fallback', expired.expired && expired.trust === 'expired' && expired.contextWindow === CONSERVATIVE_CAPABILITY.contextWindow && expired.maxInputTokens === 24576, JSON.stringify({ ctx: expired.contextWindow, input: expired.maxInputTokens, trust: expired.trust }))
  ok('capability.expired_no_infinity', Number.isFinite(expired.maxInputTokens) && expired.rpmLimit === 20, String(expired.rpmLimit))
  ok('capability.expired_visible_field', expired.unknownFields.includes('profileExpired'))

  const metadata = {
    context_window: 65536,
    max_completion_tokens: 16384,
    rpm: 25,
    source: '/v1/models',
    updatedAt: '2026-12-05T00:00:00.000Z',
    expiresAt: future,
  }
  const updated = resolveCapability({
    id: 'metadata-test',
    contextWindow: 32768,
    maxTokens: 8192,
    capabilities: {
      profileVersion: 1,
      updatedAt: '2026-12-01T00:00:00.000Z',
      expiresAt: future,
      source: 'old-profile',
      trust: 'declared',
      maxOutputTokens: 8192,
      outputReservation: 8192,
      rpmLimit: 10,
    },
  }, 'metadata-model', { metadata, now: new Date('2026-12-05T12:00:00.000Z') })
  ok('capability.metadata_merge', updated.contextWindow === 65536 && updated.maxOutputTokens === 16384 && updated.outputReservation === 16384 && updated.rpmLimit === 25, JSON.stringify({ ctx: updated.contextWindow, out: updated.maxOutputTokens, rpm: updated.rpmLimit }))
  ok('capability.metadata_trust', updated.trust === 'provider-metadata' && updated.source === '/v1/models' && updated.maxInputTokens === 49152, `${updated.trust}/${updated.source}/${updated.maxInputTokens}`)

  const newerProfile = { trust: 'declared', profileVersion: 2, updatedAt: '2026-12-05T00:00:00.000Z', expiresAt: future }
  const olderMetadata = { trust: 'provider-metadata', profileVersion: 1, updatedAt: '2026-12-05T12:00:00.000Z', expiresAt: future }
  ok('capability.version_precedence', preferCachedCapability(olderMetadata, newerProfile) === newerProfile)

  const unknown = resolveCapability({ id: 'unknown', contextWindow: 0, maxTokens: 0 }, 'unknown-model', { now: new Date('2026-12-05T12:00:00.000Z') })
  ok('capability.unknown_default', unknown.contextWindow === 32768 && unknown.maxInputTokens === 24576 && unknown.trust === 'unknown' && unknown.tokenizer === 'unknown', JSON.stringify({ ctx: unknown.contextWindow, input: unknown.maxInputTokens }))
  ok('capability.unknown_never_infinite', unknown.unknownFields.includes('contextWindow') && !JSON.stringify(unknown).includes('Infinity'))

  const list = metadataForModel({ data: [{ id: 'metadata-model', context_length: 1 }] }, 'metadata-model')
  ok('capability.metadata_lookup', list?.id === 'metadata-model' && metadataForModel({ data: [] }, 'x') === null)

  const { syncCapabilityRegistry, capabilitySnapshot, updateCapabilityFromMetadata, refreshCapabilityMetadata } = await import('../lib/capability-store.mjs')
  const fixedNow = new Date('2026-12-05T12:00:00.000Z')
  const registry = JSON.parse(await readFile(path.join(ROOT, 'factory', 'providers', 'index.json'), 'utf8'))
  const configuredModels = registry.flatMap((provider) => {
    const ids = [...new Set((provider.models || []).map((model) => model.id).filter(Boolean))]
    return (ids.length ? ids : [provider.defaultModel || '__default__']).map((modelId) => ({ provider, modelId }))
  })
  const keyOf = (provider, model) => `${provider}\u0000${model}`
  const rows = syncCapabilityRegistry({ now: fixedNow })
  const byKey = new Map(rows.map((row) => [keyOf(row.provider, row.model), row]))
  const expectedKeys = configuredModels.map(({ provider, modelId }) => keyOf(provider.id, modelId))
  const missingRows = expectedKeys.filter((key) => !byKey.has(key))
  ok('capability.persisted_config_rows', rows.length === expectedKeys.length && missingRows.length === 0, `${rows.length} Rows / ${expectedKeys.length} config models${missingRows.length ? ` · fehlt: ${missingRows.slice(0, 3).join(', ')}` : ''}`)
  const positive = (value) => Number.isFinite(Number(value)) && Number(value) > 0
  // Prueft eine persistierte Zeile gegen die Config. Wird auch fuer den
  // Mutationsbeweis unten benutzt: dieselbe Funktion muss eine falsche Row rot
  // machen, sonst ist die Matrix nur eine Selbstbestaetigung.
  const capabilityMismatches = (provider, modelId, row) => {
    const model = (provider.models || []).find((entry) => entry.id === modelId) || { id: modelId }
    const profile = { ...(provider.capabilities || {}), ...(model.capabilities || {}) }
    const expected = resolveCapability(provider, modelId, { now: fixedNow })
    const declaredContext = profile.contextWindow ?? model.contextWindow ?? provider.contextWindow
    const declaredOutput = profile.maxOutputTokens ?? model.maxTokens ?? provider.maxTokens
    const expectedReservation = Math.max(1, Math.min(
      Number(profile.outputReservation ?? declaredOutput ?? CONSERVATIVE_CAPABILITY.maxOutputTokens),
      Math.floor(expected.contextWindow / 2),
    ))
    // Unabhaengig vom Resolver aus dem Profil ableiten: fehlende Felder
    // muessen als unknown auftauchen, vorhandene Felder duerfen nicht
    // versehentlich als unknown verschwinden.
    const missingProfileFields = []
    if (!positive(declaredContext)) missingProfileFields.push('contextWindow')
    if (!positive(declaredOutput)) missingProfileFields.push('maxOutputTokens')
    if (!positive(profile.outputReservation)) missingProfileFields.push('outputReservation')
    if (!positive(profile.maxInputTokens)) missingProfileFields.push('maxInputTokens')
    if (!positive(profile.bytesPerToken)) missingProfileFields.push('bytesPerToken')
    for (const field of ['supportsThinking', 'embeddingDimensions', 'supportsRerank', 'maxBatchSize', 'rpmLimit', 'tpmLimit', 'inflightLimit']) {
      if (profile[field] === null || profile[field] === undefined) missingProfileFields.push(field)
    }
    if (!profile.tokenizer || profile.tokenizer === 'unknown') missingProfileFields.push('tokenizer')
    if (!profile.tokenCountMethod) missingProfileFields.push('tokenCountMethod')
    const configuredExpiresAt = profile.expiresAt || null
    const configuredExpired = Boolean(configuredExpiresAt && Date.parse(configuredExpiresAt) <= fixedNow.getTime())
    if (configuredExpired) missingProfileFields.push('profileExpired')
    const expectedUnknownFields = [...new Set(missingProfileFields)].sort()
    // Das Input-Budget wird hier unabhaengig aus Config-Kontext und
    // Reservierung nachgerechnet, nicht aus dem Resolver zurueckgelesen.
    const inputBudget = Math.max(1, (positive(declaredContext) ? Number(declaredContext) : expected.contextWindow) - expectedReservation)
    const expectedMaxInput = Math.max(1, Math.min(
      positive(profile.maxInputTokens) ? Number(profile.maxInputTokens) : inputBudget,
      inputBudget,
    ))
    const checks = {
      contextWindow: row?.contextWindow === expected.contextWindow && (declaredContext === undefined || Number(declaredContext) === expected.contextWindow),
      maxOutputTokens: row?.maxOutputTokens === expected.maxOutputTokens && (declaredOutput === undefined || Number(declaredOutput) === expected.maxOutputTokens),
      outputReservation: row?.outputReservation === expected.outputReservation && expected.outputReservation === expectedReservation,
      maxInputTokens: row?.maxInputTokens === expected.maxInputTokens && expected.maxInputTokens === expectedMaxInput,
      trust: row?.trust === expected.trust && expected.trust === (typeof profile.trust === 'string' ? profile.trust : 'unknown'),
      source: row?.source === expected.source && expected.source === (typeof profile.source === 'string' ? profile.source : 'unknown'),
      profileVersion: row?.profileVersion === expected.profileVersion && expected.profileVersion === Number(profile.profileVersion || 0),
      expiresAt: row?.expiresAt === expected.expiresAt && expected.expiresAt === configuredExpiresAt,
      expired: row?.expired === expected.expired && expected.expired === configuredExpired,
      stale: row?.stale === expected.stale && expected.stale === (!configuredExpiresAt || configuredExpired),
      unknownFields: JSON.stringify([...(row?.unknownFields || [])].sort()) === JSON.stringify(expectedUnknownFields),
    }
    return Object.entries(checks).filter(([, passed]) => !passed).map(([field]) => field)
  }
  const configMismatches = []
  const runtimeMismatches = []
  for (const { provider, modelId } of configuredModels) {
    const row = byKey.get(keyOf(provider.id, modelId))
    const failedFields = capabilityMismatches(provider, modelId, row)
    if (failedFields.length) configMismatches.push(`${provider.id}/${modelId}: ${failedFields.join(',')}`)

    // Derselbe Vertrag muss auch ueber den Runtime-Pfad gelten, nicht nur in
    // der Tabelle: providerModel() darf keine andere Zeile oder ein anderes
    // Modell aufloesen.
    const runtime = providerModel(getProvider(provider.id), modelId, {}, false).capability
    const runtimeFields = ['contextWindow', 'maxInputTokens', 'maxOutputTokens', 'outputReservation', 'trust', 'source', 'profileVersion', 'expiresAt', 'expired', 'stale']
    const runtimeFailed = runtimeFields.filter((field) => runtime?.[field] !== row?.[field])
    if (JSON.stringify([...(runtime?.unknownFields || [])].sort()) !== JSON.stringify([...(row?.unknownFields || [])].sort())) {
      runtimeFailed.push('unknownFields')
    }
    if (runtimeFailed.length) runtimeMismatches.push(`${provider.id}/${modelId}: ${runtimeFailed.join(',')}`)
  }
  ok('capability.persisted_config_values', configMismatches.length === 0, configMismatches.slice(0, 3).join(' · '))
  ok('capability.runtime_config_values', runtimeMismatches.length === 0, runtimeMismatches.slice(0, 3).join(' · '))

  // Mutationsbeweis: eine absichtlich falsche Zeile muss von derselben Matrix
  // erkannt werden. Danach wird der urspruengliche Wert wiederhergestellt.
  {
    const sample = configuredModels[0]
    const original = byKey.get(keyOf(sample.provider.id, sample.modelId))
    const { run: mutateRow } = await import('../lib/db.mjs')
    mutateRow(
      'UPDATE model_capabilities SET context_window = ? WHERE provider = ? AND model = ?',
      original.contextWindow + 1,
      sample.provider.id,
      sample.modelId,
    )
    const mutated = capabilitySnapshot({ provider: sample.provider.id, model: sample.modelId })[0]
    const detected = capabilityMismatches(sample.provider, sample.modelId, mutated)
    ok('capability.matrix_detects_mismatch', detected.includes('contextWindow'), `${sample.provider.id}/${sample.modelId}: ${detected.join(',')}`)
    mutateRow(
      'UPDATE model_capabilities SET context_window = ? WHERE provider = ? AND model = ?',
      original.contextWindow,
      sample.provider.id,
      sample.modelId,
    )
    const restored = capabilitySnapshot({ provider: sample.provider.id, model: sample.modelId })[0]
    ok('capability.matrix_restored', restored?.contextWindow === original.contextWindow, String(restored?.contextWindow))
  }
  const groqRow = byKey.get(keyOf('groq', 'openai/gpt-oss-20b'))
  ok('capability.persisted', groqRow?.tpmLimit === 8000 && groqRow.freeTier.requestsPerDay === 1000 && groqRow.unknownFields.includes('supportsThinking'), `groq tpm=${groqRow?.tpmLimit}`)
  updateCapabilityFromMetadata('groq', 'openai/gpt-oss-20b', {
    context_window: 65536,
    max_completion_tokens: 4096,
    source: '/v1/models',
    updatedAt: '2026-12-05T12:00:00.000Z',
    expiresAt: future,
  }, { now: new Date('2026-12-05T12:00:00.000Z') })
  const metadataStored = capabilitySnapshot({ provider: 'groq', model: 'openai/gpt-oss-20b' })[0]
  ok('capability.metadata_persisted', metadataStored?.contextWindow === 65536 && metadataStored?.outputReservation === 4096 && metadataStored?.trust === 'provider-metadata', JSON.stringify({ ctx: metadataStored?.contextWindow, reserve: metadataStored?.outputReservation, trust: metadataStored?.trust }))
  const metadataRuntime = providerModel(getProvider('groq'), 'openai/gpt-oss-20b', {}, false)
  ok('capability.metadata_runtime', metadataRuntime.capability?.contextWindow === 65536 && metadataRuntime.capability?.trust === 'provider-metadata', JSON.stringify({ ctx: metadataRuntime.capability?.contextWindow, trust: metadataRuntime.capability?.trust }))
  syncCapabilityRegistry({ now: new Date('2026-12-05T12:00:00.000Z') })
  const afterRestart = capabilitySnapshot({ provider: 'groq', model: 'openai/gpt-oss-20b' })[0]
  ok('capability.metadata_survives_sync', afterRestart?.contextWindow === 65536 && afterRestart?.trust === 'provider-metadata', JSON.stringify({ ctx: afterRestart?.contextWindow, trust: afterRestart?.trust }))

  const refreshed = await refreshCapabilityMetadata('ollama', {
    now: new Date('2026-12-05T12:00:00.000Z'),
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({ data: [{ id: 'gpt-oss:20b', context_length: 8192, max_completion_tokens: 2048 }] }),
    }),
  })
  const localModel = providerModel(getProvider('ollama'), 'gpt-oss:20b', {}, false)
  ok('capability.metadata_refresh', refreshed.updated.length === 1 && localModel.capability.contextWindow === 8192 && localModel.capability.outputReservation === 2048, JSON.stringify({ updated: refreshed.updated.length, ctx: localModel.capability.contextWindow, reserve: localModel.capability.outputReservation }))

  const discovered = await refreshCapabilityMetadata('lmstudio', {
    now: new Date('2026-12-05T12:00:00.000Z'),
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({ data: [{ id: 'local-discovered', context_length: 16384, max_tokens: 1024 }] }),
    }),
  })
  const discoveredModel = providerModel(getProvider('lmstudio'), 'local-discovered', {}, false)
  ok('capability.metadata_discovered_local', discovered.updated.length === 1 && discoveredModel.capability.contextWindow === 16384 && discoveredModel.capability.outputReservation === 1024, JSON.stringify({ updated: discovered.updated.length, ctx: discoveredModel.capability.contextWindow, reserve: discoveredModel.capability.outputReservation }))
  syncCapabilityRegistry({ now: new Date('2026-12-05T12:00:00.000Z') })
  ok('capability.discovered_survives_sync', capabilitySnapshot({ provider: 'lmstudio', model: 'local-discovered' }).length === 1)

  // Ohne Ausgang endet der Abruf nicht als rohes `fetch failed`: der Transport
  // ist injizierbar (hier ein Stub mit ENETUNREACH), der Fehler ist typisiert
  // und nennt Provider und Grund. Die Route uebersetzt ihn (502).
  let unreachable = null
  try {
    await refreshCapabilityMetadata('ollama', {
      fetchImpl: async () => {
        const error = new TypeError('fetch failed')
        error.cause = { code: 'ENETUNREACH' }
        throw error
      },
    })
  } catch (error) { unreachable = error }
  ok('capability.unreachable_typed',
    unreachable?.code === 'capabilities.unreachable' &&
    /nicht erreichbar \(ENETUNREACH\)/.test(unreachable.message) &&
    unreachable.message !== 'fetch failed',
    `${unreachable?.code} · ${unreachable?.message}`)

  let httpStatus = null
  try {
    await refreshCapabilityMetadata('ollama', {
      fetchImpl: async () => ({ ok: false, status: 503, json: async () => ({}) }),
    })
  } catch (error) { httpStatus = error }
  ok('capability.provider_error_typed',
    httpStatus?.code === 'provider_error' && httpStatus?.status === 503 && /HTTP 503/.test(httpStatus.message),
    `${httpStatus?.code} · ${httpStatus?.message}`)
  ok('capability.persisted_unknowns', JSON.stringify(groqRow.unknownFields).includes('supportsThinking') && groqRow.trust === 'declared')
  const { run: updateRow } = await import('../lib/db.mjs')
  updateRow(
    "UPDATE model_capabilities SET expires_at = ?, trust = 'declared', expired = 0 WHERE provider = 'nvidia' AND model = 'nvidia/nemotron-3.5-super-vl-120b-a12b'",
    past,
  )
  const expiredSnapshot = capabilitySnapshot({ provider: 'nvidia', model: 'nvidia/nemotron-3.5-super-vl-120b-a12b' })[0]
  ok('capability.snapshot_expiry_runtime', expiredSnapshot?.expired === true && expiredSnapshot?.trust === 'expired' && expiredSnapshot?.unknownFields.includes('profileExpired'), JSON.stringify({ expired: expiredSnapshot?.expired, trust: expiredSnapshot?.trust }))
  const { all } = await import('../lib/db.mjs')
  const tables = all("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('model_capabilities', 'model_scores')").map((row) => row.name)
  ok('capability.score_tables_separate', tables.includes('model_capabilities') && tables.includes('model_scores') && all('SELECT COUNT(*) AS n FROM model_scores')[0].n === 0, tables.join(','))

  const { observe, pickKey, keyCount, providerCapacity } = await import('../lib/router.mjs')
  await observe('groq', 0, { status: 200, ms: 100, limit: 30, tokens: 8000 })
  let tpmBlocked = false
  let tpmDetail = ''
  try {
    await pickKey(30, 'groq')
  } catch (error) {
    tpmBlocked = error.code === 'keys_busy' && /TPM-Limit/.test(error.message)
    tpmDetail = error.message
  }
  const capacity = providerCapacity('groq', 30)
  ok('capability.tpm_enforced', tpmBlocked, tpmDetail || JSON.stringify({ keys: keyCount('groq'), capacity }))

  const { createSession, rebudgetSession } = await import('../lib/session-repo.mjs')
  const session = createSession({ name: 'Capability Compression', budgetBytes: 64000 })
  const rebudgeted = rebudgetSession(session.id, {
    modelCapability: { maxInputTokens: 1000, bytesPerToken: 3 },
  })
  ok('capability.compression_rebudget', rebudgeted.budget === 3000 && rebudgeted.maxInputBytes === 3000, `${rebudgeted.budget} B`)

  const { closeDb } = await import('../lib/db.mjs')
  closeDb()
} catch (error) {
  failed += 1
  console.error(`FAIL  capability.lauf — ${error.stack || error.message}`)
  try {
    const { closeDb } = await import('../lib/db.mjs')
    closeDb()
  // Testaufbau: Fehler absichtlich ignoriert
  } catch {}
} finally {
  await rm(TMP, { recursive: true, force: true })
}

if (failed) {
  console.error(`${failed} Capability-Pruefung(en) rot`)
  process.exit(1)
}
console.log('Capability-Pruefungen gruen')
