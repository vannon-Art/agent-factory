// Modell-Pool: Live-Payload-Normalisierung, Katalog vs. Nutzerauswahl,
// Gewicht im Router und die echte HTTP-Oberflaeche. Kein Netz, keine echten
// Provider-Keys; der HTTP-Teil laeuft gegen einen lokalen Stub.
import http from 'node:http'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { stripProviderKeys } from './provider-env.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.model-pool-test')
const API_TMP = path.join(ROOT, 'factory', 'test', '.model-pool-api-test')
const MIG = path.join(ROOT, 'factory', 'test', '.model-pool-migration-test')
const OLD = path.join(ROOT, 'factory', 'test', '.model-pool-old-main-test')
await rm(TMP, { recursive: true, force: true })
await rm(API_TMP, { recursive: true, force: true })
await rm(MIG, { recursive: true, force: true })
await rm(OLD, { recursive: true, force: true })
await mkdir(TMP, { recursive: true })
await mkdir(API_TMP, { recursive: true })
await mkdir(MIG, { recursive: true })
await mkdir(OLD, { recursive: true })
process.env.FACTORY_DATA_DIR = path.relative(ROOT, TMP)
process.env.FACTORY_DB = path.relative(ROOT, path.join(TMP, 'factory.db'))
process.env.AGNES_API_KEY = 'agnes-model-pool-test-1234'
process.env.OPENAI_API_KEY = 'custom-model-pool-test-1234'
delete process.env.FACTORY_MODEL

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

// --- Migration aus dem alten Schema (ohne pool-Spalte) --------------------
// Der Nutzer hat eine bestehende DB; dort darf alte Fetch-Massenware nicht
// still weiterrouten, eine bewusste manuelle Auswahl aber auch nicht verloren
// gehen. Der Fall laeuft in einem eigenen Prozess, weil db.mjs sein Schema
// beim Import einmalig anwendet.
{
  const script = path.join(MIG, 'migrate.mjs')
  await writeFile(script, [
    "import { DatabaseSync } from 'node:sqlite'",
    "const db = new DatabaseSync(process.env.FACTORY_DB)",
    `db.exec("CREATE TABLE provider_models (provider TEXT NOT NULL, model TEXT NOT NULL, source TEXT NOT NULL DEFAULT 'manual', context_window INTEGER, max_output_tokens INTEGER, price_in REAL, price_out REAL, free INTEGER NOT NULL DEFAULT 0, weight REAL NOT NULL DEFAULT 1, enabled INTEGER NOT NULL DEFAULT 1, stale INTEGER NOT NULL DEFAULT 0, fetched_at TEXT NOT NULL, PRIMARY KEY (provider, model))")`,
    `db.exec("INSERT INTO provider_models VALUES ('legacy','legacy/fetched','fetch',NULL,NULL,NULL,NULL,0,1,1,0,'2025-01-01T00:00:00.000Z'),('legacy','legacy/manual','manual',NULL,NULL,NULL,NULL,0,2,1,0,'2025-01-01T00:00:00.000Z'),('legacy','legacy/manual-paused','manual',NULL,NULL,NULL,NULL,0,0,0,0,'2025-01-01T00:00:00.000Z'),('legacy','legacy/weighted','fetch',NULL,NULL,NULL,NULL,0,4,1,0,'2025-01-01T00:00:00.000Z')")`,
    'db.close()',
    "const { all, closeDb } = await import('../../lib/db.mjs')",
    "const { getProvider } = await import('../../lib/providers.mjs')",
    "const template = getProvider('agnes').models.find((m) => m.id === 'agnes-2.5-flash')",
    "console.log(JSON.stringify({ rows: all('SELECT model, pool, enabled FROM provider_models ORDER BY model'), templatePool: template?.pool, templateEnabled: template?.enabled }))",
    'closeDb()',
  ].join('\n'))
  const child = spawn(process.execPath, [script], {
    cwd: ROOT,
    env: { ...process.env, FACTORY_DATA_DIR: MIG, FACTORY_DB: path.join(MIG, 'legacy.db') },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let stdout = ''
  let stderr = ''
  child.stdout.on('data', (chunk) => { stdout += chunk })
  child.stderr.on('data', (chunk) => { stderr += chunk })
  const code = await new Promise((resolve) => child.once('exit', resolve))
  const payload = JSON.parse(stdout.trim().split('\n').pop() || '{}')
  const rows = Array.isArray(payload) ? payload : payload.rows || []
  const byModel = Object.fromEntries(rows.map((row) => [row.model, row]))
  ok('pool.migration_legacy', code === 0 &&
    byModel['legacy/fetched']?.pool === 0 && byModel['legacy/fetched']?.enabled === 0 &&
    byModel['legacy/manual']?.pool === 1 && byModel['legacy/manual']?.enabled === 1 &&
    byModel['legacy/manual-paused']?.pool === 1 && byModel['legacy/manual-paused']?.enabled === 0 &&
    byModel['legacy/weighted']?.pool === 1 && byModel['legacy/weighted']?.enabled === 1,
  JSON.stringify({ code, rows, stderr: stderr.slice(-200) }))
  ok('pool.migration_template_start', code === 0 && payload.templatePool === true && payload.templateEnabled === true,
    JSON.stringify({ code, templatePool: payload.templatePool, templateEnabled: payload.templateEnabled }))
  await rm(MIG, { recursive: true, force: true })
}

// Ein Alt-Main-Stand hat nur jobs/meta, aber keine provider_models-Tabelle.
// Auch er muss die einmalige Template-Startauswahl bekommen — und sie nach
// einem Remove ueber einen Neustart hinweg behalten.
{
  const seedScript = path.join(OLD, 'seed.mjs')
  const reloadScript = path.join(OLD, 'reload.mjs')
  await writeFile(seedScript, [
    "import { DatabaseSync } from 'node:sqlite'",
    "const db = new DatabaseSync(process.env.FACTORY_DB)",
    "db.exec(\"CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL); CREATE TABLE jobs (id TEXT PRIMARY KEY, role TEXT NOT NULL, task TEXT NOT NULL, state TEXT NOT NULL, created_at TEXT NOT NULL)\")",
    "db.exec(\"INSERT INTO meta VALUES ('schema','1')\")",
    'db.close()',
    "const { closeDb } = await import('../../lib/db.mjs')",
    "const { getProvider } = await import('../../lib/providers.mjs')",
    "const { upsertCatalogModel } = await import('../../lib/model-catalog.mjs')",
    "const before = getProvider('agnes').models.find((m) => m.id === 'agnes-2.5-flash')",
    "upsertCatalogModel('agnes', { model: 'agnes-2.5-flash', pool: false })",
    "console.log(JSON.stringify({ before: before?.pool, enabled: before?.enabled }))",
    'closeDb()',
  ].join('\n'))
  await writeFile(reloadScript, [
    "const { closeDb } = await import('../../lib/db.mjs')",
    "const { getProvider } = await import('../../lib/providers.mjs')",
    "const after = getProvider('agnes').models.find((m) => m.id === 'agnes-2.5-flash')",
    "console.log(JSON.stringify({ after: after?.pool, enabled: after?.enabled }))",
    'closeDb()',
  ].join('\n'))
  const runScript = async (script) => {
    const child = spawn(process.execPath, [script], {
      cwd: ROOT,
      env: { ...process.env, FACTORY_DATA_DIR: OLD, FACTORY_DB: path.join(OLD, 'old.db') },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (chunk) => { stdout += chunk })
    child.stderr.on('data', (chunk) => { stderr += chunk })
    const code = await new Promise((resolve) => child.once('exit', resolve))
    return { code, stdout, stderr }
  }
  const seeded = await runScript(seedScript)
  const reloaded = await runScript(reloadScript)
  const before = JSON.parse(seeded.stdout.trim().split('\n').pop() || '{}')
  const after = JSON.parse(reloaded.stdout.trim().split('\n').pop() || '{}')
  ok('pool.migration_old_main_removable', seeded.code === 0 && reloaded.code === 0 &&
    before.before === true && before.enabled === true && after.after === false && after.enabled === false,
  JSON.stringify({ seeded: seeded.code, reloaded: reloaded.code, before, after, stderr: (seeded.stderr + reloaded.stderr).slice(-300) }))
  await rm(OLD, { recursive: true, force: true })
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function waitFor(url, timeout = 20000) {
  const start = Date.now()
  while (Date.now() - start < timeout) {
    try {
      const response = await fetch(url)
      if (response.ok) return true
    // Testaufbau: Fehler absichtlich ignoriert
    } catch {}
    await sleep(150)
  }
  return false
}

async function stop(child) {
  if (!child || child.exitCode !== null) return
  const exited = new Promise((resolve) => child.once('exit', resolve))
  child.kill('SIGKILL')
  await exited
  await sleep(200)
}

try {
  const {
    catalogModel, mergeFetchedModels, parseModelPayload, payloadLooksComplete, removeFromPool, upsertCatalogModel,
  } = await import('../lib/model-catalog.mjs')
  const { getProvider, modelIsValid, providerModel, providerStatus, reloadProviders } = await import('../lib/providers.mjs')
  const { keyCount, keyValueFor, reloadKeys } = await import('../lib/router.mjs')
  const { chooseRoute, poolView } = await import('../lib/model-router.mjs')

  // P6: Fuenf Agnes-Keys in EINEM kommagetrennten Slot. Der Pool ist die
  // Liste, nicht der erste Wert; die Reihenfolge bleibt erhalten. Danach
  // zurueck auf die Fixture, damit die Routing-Pruefungen dieselbe Kapazitaet
  // sehen.
  const agnesKey = process.env.AGNES_API_KEY
  const fiveKeys = ['agnes-pool-key-1', 'agnes-pool-key-2', 'agnes-pool-key-3', 'agnes-pool-key-4', 'agnes-pool-key-5']
  process.env.AGNES_API_KEY = fiveKeys.join(',')
  process.env.AGNES_API_KEY_2 = ''
  reloadKeys('agnes')
  ok('pool.keys_five_comma_list',
    keyCount('agnes') >= fiveKeys.length && fiveKeys.every((key, index) => keyValueFor('agnes', index) === key),
    JSON.stringify({ count: keyCount('agnes'), positions: fiveKeys.length }))
  process.env.AGNES_API_KEY = agnesKey
  delete process.env.AGNES_API_KEY_2
  reloadKeys('agnes')

  const parsed = parseModelPayload({
    data: [
      { id: 'acme/free-chat', context_length: 131072, pricing: { prompt: '0', completion: '0' } },
      { id: 'acme/paid-chat', context_length: 65536, pricing: { prompt: '0.0000005', completion: '0.0000015' } },
      { id: 'acme/plain-chat' },
      { id: 'invalid id with spaces' },
    ],
  })
  const freeModel = parsed.find((entry) => entry.model === 'acme/free-chat')
  const paidModel = parsed.find((entry) => entry.model === 'acme/paid-chat')
  ok('pool.payload_count', parsed.length === 3, String(parsed.length))
  ok('pool.parse_free', freeModel?.free === true && freeModel.priceIn === 0 && freeModel.priceOut === 0 && freeModel.contextWindow === 131072, JSON.stringify(freeModel))
  ok('pool.parse_price_per_million', paidModel?.priceIn === 0.5 && paidModel.priceOut === 1.5 && paidModel.free === false, JSON.stringify(paidModel))
  ok('pool.parse_unknown_price', parsed.find((entry) => entry.model === 'acme/plain-chat')?.priceIn === null)
  ok('pool.payload_complete', payloadLooksComplete({ data: [] }) === true && payloadLooksComplete({ data: [], has_more: true }) === false && payloadLooksComplete({ next_page_token: 'x' }) === false)

  // Template-Modelle ohne Katalogzeile behalten ihre Free-Kategorie (:free).
  const openrouter = getProvider('openrouter')
  const templateFree = openrouter.models.find((model) => model.id.endsWith(':free'))
  ok('pool.template_free', Boolean(templateFree) && templateFree.free === true, templateFree?.id || 'kein :free-Modell')

  // Der Kern: ein Fetch fuellt den Katalog, er waehlt nichts aus. Die
  // synthetischen IDs gehoeren zu `custom`, nicht zu Agnes: Agnes ist
  // Flash-only und wuerde einen fremden Pfad zu Recht ablehnen.
  mergeFetchedModels('custom', parsed)
  const fetchedFree = catalogModel('custom', 'acme/free-chat')
  ok('pool.fetch_is_candidate', fetchedFree?.pool === 0 && fetchedFree?.enabled === 0 && fetchedFree.weight === 1, JSON.stringify({ pool: fetchedFree?.pool, enabled: fetchedFree?.enabled, weight: fetchedFree?.weight }))
  reloadProviders()
  const catalogFree = getProvider('custom').models.find((model) => model.id === 'acme/free-chat')
  ok('pool.candidate_not_in_pool', catalogFree?.pool === false && catalogFree?.enabled === false && catalogFree?.free === true, JSON.stringify({ pool: catalogFree?.pool, enabled: catalogFree?.enabled }))
  ok('pool.candidate_allowlisted', modelIsValid(getProvider('custom'), 'acme/free-chat'), 'bekannt, aber nicht automatisch geroutet')
  ok('pool.unknown_still_rejected', !modelIsValid(getProvider('nvidia'), 'not/in-the-pool'))

  // Free ist keine Einbahnstrasse: gemeldete Preise stufen zurueck.
  mergeFetchedModels('custom', parseModelPayload({ data: [{ id: 'acme/price-change', pricing: { prompt: '0', completion: '0' } }] }))
  const freeRow = catalogModel('custom', 'acme/price-change')
  mergeFetchedModels('custom', parseModelPayload({ data: [{ id: 'acme/price-change', pricing: { prompt: '0.0000005', completion: '0.000001' } }] }))
  const paidRow = catalogModel('custom', 'acme/price-change')
  ok('pool.free_downgrade', freeRow?.free === 1 && paidRow?.free === 0 && paidRow.price_in === 0.5, JSON.stringify({ before: freeRow?.free, after: paidRow?.free, priceIn: paidRow?.price_in }))

  // Eine paginierte Antwort darf nichts als stale abschalten. Erst der Fetch
  // legt den Katalog-Eintrag an, danach die Nutzerauswahl.
  mergeFetchedModels('custom', parseModelPayload({ data: [{ id: 'acme/page-chat' }] }))
  upsertCatalogModel('custom', { model: 'acme/page-chat', pool: true })
  mergeFetchedModels('custom', parseModelPayload({ data: [{ id: 'acme/page-chat' }] }))
  mergeFetchedModels('custom', [], { markStale: false })
  const pageRow = catalogModel('custom', 'acme/page-chat')
  mergeFetchedModels('custom', [], { markStale: true })
  const pageStale = catalogModel('custom', 'acme/page-chat')
  ok('pool.pagination_no_stale', pageRow?.stale === 0 && pageRow.enabled === 1 && pageRow.pool === 1)
  ok('pool.mark_stale', pageStale?.stale === 1 && pageStale.enabled === 0 && pageStale.pool === 1, JSON.stringify({ stale: pageStale?.stale, enabled: pageStale?.enabled, pool: pageStale?.pool }))

  // Auswahl per Gewicht, Allowlist und Capability-Provenienz.
  upsertCatalogModel('custom', { model: 'acme/free-chat', contextWindow: 262144, weight: 10, free: true, priceIn: 0, priceOut: 0 })
  upsertCatalogModel('custom', { model: 'acme/disabled-chat', weight: 0 })
  reloadProviders()
  const generic = getProvider('custom')
  ok('pool.weight_selects', generic.models.some((model) => model.id === 'acme/free-chat' && model.weight === 10 && model.pool === true), String(generic.models.length))
  ok('pool.weight_zero_not_pooled', !generic.models.some((model) => model.id === 'acme/disabled-chat' && model.pool === true), 'Gewicht 0 allein waehlt nichts aus')
  const configured = providerModel(generic, 'acme/free-chat', {}, false)
  ok('pool.model_fields', configured.id === 'acme/free-chat' && configured.weight === 10 && configured.modelFree === true && configured.contextWindow === 262144, JSON.stringify({ weight: configured.weight, free: configured.modelFree, ctx: configured.contextWindow }))
  ok('pool.catalog_capability_provenance', configured.capability.source === 'catalog:manual' && configured.capability.trust === 'local-policy', `${configured.capability.source}/${configured.capability.trust}`)
  const unknownCatalog = upsertCatalogModel('custom', { model: 'acme/unknown-ctx' })
  reloadProviders()
  const unknownCfg = providerModel(getProvider('custom'), unknownCatalog.model, {}, false)
  ok('pool.catalog_no_provider_context_inheritance', unknownCfg.capability.contextWindow === 32768 && unknownCfg.capability.unknownFields.includes('contextWindow') && unknownCfg.capability.trust === 'local-policy', JSON.stringify({ ctx: unknownCfg.capability.contextWindow, trust: unknownCfg.capability.trust }))

  reloadKeys('custom')
  const winner = chooseRoute({ role: 'editor', providerId: 'custom', contextBytes: 0, config: {} })
  ok('pool.router_weight_wins', winner?.model?.id === 'acme/free-chat', winner?.model?.id || 'kein Sieger')
  ok('pool.router_candidates_excluded', !winner?.alternatives?.some((entry) => entry.model === 'acme/paid-chat') && winner?.model?.id !== 'acme/paid-chat', 'Katalog-Kandidat ohne Pool liegt nicht im Ranking')
  const pinnedCandidate = chooseRoute({ role: 'editor', providerId: 'custom', model: 'acme/paid-chat', contextBytes: 0, config: {} })
  ok('pool.pin_requires_pool', pinnedCandidate === null, JSON.stringify({ winner: pinnedCandidate?.model?.id || null }))
  const invalidPinnedCandidate = chooseRoute({ role: 'editor', providerId: 'custom', model: 'acme/does-not-exist', contextBytes: 0, config: {} })
  ok('pool.invalid_pin_requires_pool', invalidPinnedCandidate === null, JSON.stringify({ winner: invalidPinnedCandidate?.model?.id || null }))
  process.env.FACTORY_ROUTE_STRATEGY = 'pinned'
  process.env.FACTORY_MODEL = 'acme/paid-chat'
  const envPinnedCandidate = chooseRoute({ role: 'editor', providerId: 'custom', contextBytes: 0, config: {} })
  delete process.env.FACTORY_ROUTE_STRATEGY
  delete process.env.FACTORY_MODEL
  ok('pool.env_pin_requires_pool', envPinnedCandidate === null, JSON.stringify({ winner: envPinnedCandidate?.model?.id || null }))

  // (a) config.json ist die zweite Quelle: ohne Env-Wert entscheidet
  // routeStrategy aus der Projektdatei. Ein zweites gesundes Pool-Modell macht
  // den Unterschied zwischen pinned und spread sichtbar statt behauptet.
  delete process.env.FACTORY_ROUTE_STRATEGY
  upsertCatalogModel('custom', { model: 'acme/pinned-chat', pool: true, contextWindow: 65536 })
  reloadProviders()
  const pinnedTarget = getProvider('custom').models.find((model) =>
    model.pool === true && model.id !== 'acme/free-chat' && Number(model.weight) > 0 && model.stale !== true)
  process.env.FACTORY_MODEL = pinnedTarget?.id || ''
  const cfgPinned = chooseRoute({ role: 'editor', providerId: 'custom', contextBytes: 0, config: { routeStrategy: 'pinned' } })
  const cfgSpread = chooseRoute({ role: 'editor', providerId: 'custom', contextBytes: 0, config: { routeStrategy: 'spread' } })
  delete process.env.FACTORY_MODEL
  ok('pool.config_strategy_pinned', Boolean(pinnedTarget) && cfgPinned?.model?.id === pinnedTarget.id, JSON.stringify({ target: pinnedTarget?.id || null, winner: cfgPinned?.model?.id || null }))
  ok('pool.config_strategy_spread', cfgSpread?.model?.id === 'acme/free-chat', cfgSpread?.model?.id || 'kein Sieger')

  process.env.FACTORY_MODEL = 'acme/paid-chat'
  const preferred = chooseRoute({ role: 'editor', providerId: 'custom', contextBytes: 0, config: {} })
  delete process.env.FACTORY_MODEL
  ok('pool.env_model_is_preference', preferred?.model?.id === 'acme/free-chat', preferred?.model?.id || 'kein Sieger')

  upsertCatalogModel('custom', { model: 'acme/free-chat', weight: 0 })
  reloadProviders()
  const zero = chooseRoute({ role: 'editor', providerId: 'custom', contextBytes: 0, config: {} })
  const paused = catalogModel('custom', 'acme/free-chat')
  ok('pool.weight_zero_pauses', zero?.model?.id !== 'acme/free-chat' && paused?.pool === 1 && paused.enabled === 0, JSON.stringify({ winner: zero?.model?.id, pool: paused?.pool, enabled: paused?.enabled }))

  // Re-Add eines pausierten Modells startet wieder mit Gewicht 1.
  const readded = upsertCatalogModel('custom', { model: 'acme/free-chat', pool: true })
  ok('pool.readd_resets_pause', readded.pool === 1 && readded.enabled === 1 && readded.weight === 1, JSON.stringify({ pool: readded.pool, enabled: readded.enabled, weight: readded.weight }))

  // Entfernen nimmt aus dem Pool, nicht aus dem Katalog.
  const removed = removeFromPool('custom', 'acme/free-chat')
  reloadProviders()
  const afterRemove = getProvider('custom').models.find((model) => model.id === 'acme/free-chat')
  ok('pool.remove_from_pool', removed.removed === true && removed.row.pool === 0 && removed.row.enabled === 0, JSON.stringify({ pool: removed.row?.pool, enabled: removed.row?.enabled }))
  ok('pool.removed_stays_catalog', Boolean(afterRemove) && afterRemove.pool === false && afterRemove.priceIn === 0 && afterRemove.contextWindow === 262144, JSON.stringify({ pool: afterRemove?.pool, priceIn: afterRemove?.priceIn }))
  const afterRemoveRoute = chooseRoute({ role: 'editor', providerId: 'custom', contextBytes: 0, config: {} })
  ok('pool.removed_not_routed', afterRemoveRoute?.model?.id !== 'acme/free-chat', afterRemoveRoute?.model?.id || 'kein Sieger')

  // Ohne Pool-Auswahl gibt es keine Route, auch nicht ueber ein Default-Modell.
  mergeFetchedModels('lmstudio', parseModelPayload({ data: [{ id: 'local/candidate-chat', context_length: 32768 }] }))
  reloadProviders()
  const emptyPool = chooseRoute({ role: 'editor', providerId: 'lmstudio', contextBytes: 0, config: {} })
  ok('pool.empty_pool_no_route', emptyPool === null, JSON.stringify({ winner: emptyPool?.model?.id || null }))
  upsertCatalogModel('lmstudio', { model: 'local/candidate-chat', pool: true })
  reloadProviders()
  const selectedPool = chooseRoute({ role: 'editor', providerId: 'lmstudio', contextBytes: 0, config: {} })
  ok('pool.empty_pool_after_selection', selectedPool?.model?.id === 'local/candidate-chat', selectedPool?.model?.id || 'kein Sieger')

  // (d) Der Pool als eine Liste ueber alle Provider. Hier liegen Pool-Zeilen
  // bei custom und lmstudio; eine Ansicht, die nur den aktiven Provider kennt,
  // wuerde eine der beiden Zeilen verschweigen.
  const crossPool = poolView()
  const crossProviders = new Set(crossPool.models.map((entry) => entry.provider))
  ok('pool.view_multi_provider', crossProviders.size >= 2 && crossPool.totals.models === crossPool.models.length && crossPool.totals.providers === crossProviders.size && crossPool.totals.enabled > 0, JSON.stringify({ totals: crossPool.totals, providers: [...crossProviders] }))
  ok('pool.view_fields', crossPool.models.every((entry) =>
    typeof entry.provider === 'string' && typeof entry.model === 'string' &&
    Number.isFinite(entry.weight) && typeof entry.free === 'boolean' &&
    entry.pool === true && typeof entry.stale === 'boolean' && typeof entry.enabled === 'boolean'),
  JSON.stringify(crossPool.models[0] || {}))

  // P6: Familie ist eine abgeleitete Lesesicht, kein Routing-Feld und keine
  // Spalte. Zwei OpenRouter-Modelle teilen die Familie `nemotron`.
  const openrouterModels = providerStatus().find((provider) => provider.id === 'openrouter')?.models || []
  const nemotron = openrouterModels.filter((model) => model.family === 'nemotron')
  ok('pool.family_view',
    nemotron.length >= 2 &&
    crossPool.models.every((entry) => typeof entry.family === 'string' && entry.family.length > 0) &&
    crossPool.totals.families === crossPool.families.length,
    JSON.stringify({ nemotron: nemotron.map((model) => model.id), families: crossPool.totals.families }))
  const viewOnly = providerModel(getProvider('openrouter'), 'nvidia/nemotron-3.5-super-vl:free', {}, false)
  ok('pool.family_not_routing',
    viewOnly.id === 'nvidia/nemotron-3.5-super-vl:free' && !Object.prototype.hasOwnProperty.call(viewOnly, 'family'),
    JSON.stringify({ model: viewOnly.id, family: viewOnly.family ?? null }))

  // S1: Ein Provider mit ausschliesslich pausierten Modellen liefert keine
  // Route. Es gibt keinen zweiten Auswahlpfad mehr, der ihn doch einsetzt.
  for (const model of getProvider('custom').models) upsertCatalogModel('custom', { model: model.id, weight: 0 })
  reloadProviders()
  const pausedPool = chooseRoute({ role: 'editor', providerId: 'custom', contextBytes: 0, config: {} })
  ok('pool.paused_pool_no_route', pausedPool === null, JSON.stringify({ winner: pausedPool?.model?.id || null }))

  const { closeDb } = await import('../lib/db.mjs')
  closeDb()
  await rm(TMP, { recursive: true, force: true })

  // --- echte HTTP-Oberflaeche gegen Daemon + /models-Stub -------------------
  const TEMPLATE_MODEL = 'nvidia/nemotron-3.5-super-vl-120b-a12b'
  const stubModels = [
    { id: 'pool/free-chat', context_length: 131072, pricing: { prompt: '0', completion: '0' } },
    { id: 'pool/paid-chat', context_length: 65536, pricing: { prompt: '0.0000005', completion: '0.0000015' } },
    // Ein Template-Modell in der Live-Liste darf vom Stale-Lauf nie abgeschaltet werden.
    { id: TEMPLATE_MODEL, context_length: 131072 },
  ]
  const stub = http.createServer(async (req, res) => {
    if (req.method === 'GET' && req.url.startsWith('/v1/models')) {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ data: stubModels }))
      return
    }
    res.writeHead(404)
    res.end()
  })
  await new Promise((resolve) => stub.listen(0, '127.0.0.1', resolve))
  const stubPort = stub.address().port

  const portProbe = http.createServer()
  await new Promise((resolve) => portProbe.listen(0, '127.0.0.1', resolve))
  const daemonPort = portProbe.address().port
  await new Promise((resolve) => portProbe.close(resolve))
  const apiBase = `http://127.0.0.1:${daemonPort}`

  const daemonEnv = {
    // Der Daemon bootstrapped eine frische DB mit Template-Pool-Modellen.
    // Ambient-Keys wuerden diesen Pool ueber andere Provider erweitern; der
    // Test "leerer Pool" waere dann nur noch der leere aktive Provider.
    ...stripProviderKeys(process.env),
    FACTORY_PORT: String(daemonPort),
    FACTORY_HOST: '127.0.0.1',
    FACTORY_DATA_DIR: path.relative(ROOT, API_TMP),
    FACTORY_DB: path.relative(ROOT, path.join(API_TMP, 'factory.db')),
    FACTORY_BASE_URL: `http://127.0.0.1:${stubPort}/v1`,
    // Provider-Aktivierung entfernt den globalen Override; der scoped Name
    // haelt den Stub auch nach "aktivieren" und ueber den Neustart stabil.
    NVIDIA_BASE_URL: `http://127.0.0.1:${stubPort}/v1`,
    FACTORY_PROVIDER: 'nvidia',
    // Der Scan nimmt jeden Provider mit Key; ohne Agnes-Key bleibt der Stub
    // allein, statt dass ein Schalter die Isolation erledigt.
    AGNES_API_KEY: '',
    FACTORY_RPM_LIMIT: '100',
    FACTORY_WORKERS: '1',
    FACTORY_API_KEY: '',
    AGENT_KEYS: '',
    AGENT_KEYS_FILE: '',
    NVIDIA_API_KEY: '',
    NVIDIA_API_KEYS: '',
    NVIDIA_NIM_API_KEY: '',
  }
  // Ein gesetztes (auch leeres) FACTORY_MODEL in der Prozessumgebung blockiert
  // das Overlay. Der Test will die UI-Semantik pruefen, also muss die Variable
  // wirklich fehlen, nicht leer sein.
  delete daemonEnv.FACTORY_MODEL
  // Die Strategie muss der Test setzen koennen: ein Prozesswert schlaegt das
  // Overlay und wuerde den POST wirkungslos machen.
  delete daemonEnv.FACTORY_ROUTE_STRATEGY
  const startDaemon = () => {
    const child = spawn(process.execPath, [path.join(ROOT, 'factory', 'server.mjs')], {
      cwd: ROOT,
      env: daemonEnv,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    child.stdout.on('data', () => {})
    child.stderr.on('data', () => {})
    return child
  }
  let daemon = startDaemon()
  const json = async (url, options) => {
    const response = await fetch(apiBase + url, options)
    const data = await response.json().catch(() => ({}))
    return { status: response.status, data }
  }
  const post = (url, body) => json(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const find = (cfg, id) => cfg.provider?.models?.find((model) => model.id === id)

  try {
    ok('pool.http_daemon', await waitFor(`${apiBase}/api/health`), String(daemonPort))

    // Der Startbestand der Werkbank ist bewusst gefuellt (Bootstrap). Fuer die
    // folgenden Faelle ist der Pool aber eine leere Ausgangslage: sonst misst
    // der Test die Bootstrap-Auswahl statt die Nutzerauswahl.
    const bootPool = await json('/api/pool')
    for (const entry of bootPool.data.models || []) {
      await post('/api/config/models/remove', { provider: entry.provider, model: entry.model })
    }
    const clearedPool = await json('/api/pool')
    ok('pool.http_initial_empty', clearedPool.data.totals?.models === 0, JSON.stringify(clearedPool.data.totals || {}))

    // Oeffentliche /models ohne Key: der leere Key darf keinen Bearer-Header erzwingen.
    const fetched = await post('/api/config/models/fetch', { provider: 'nvidia' })
    ok('pool.http_fetch', fetched.status === 200 && fetched.data.fetched?.total === 3 && fetched.data.fetched?.added === 3, JSON.stringify(fetched.data.fetched || fetched.data))
    const httpFree = find(fetched.data, 'pool/free-chat')
    const httpPaid = find(fetched.data, 'pool/paid-chat')
    ok('pool.http_fetch_free', httpFree?.free === true && httpFree.priceIn === 0 && httpFree.weight === 1, JSON.stringify(httpFree))
    ok('pool.http_fetch_price', httpPaid?.priceIn === 0.5 && httpPaid?.priceOut === 1.5 && httpPaid?.contextWindow === 65536, JSON.stringify(httpPaid))
    const templatePool = fetched.data.provider.models.filter((model) => model.pool === true).length
    ok('pool.http_fetch_candidates', httpFree?.pool === false && httpFree?.enabled === false && httpPaid?.pool === false && templatePool === 0 && fetched.data.fetched?.pool === 0, JSON.stringify({ free: httpFree?.pool, paid: httpPaid?.pool, templatePool, fetched: fetched.data.fetched }))
    const pinnedOutside = await post('/api/jobs', { role: 'thinker', task: 'Pin ohne Poolauswahl darf nicht routen', model: 'pool/paid-chat' })
    let pinnedOutsideDone = null
    for (let i = 0; i < 80; i += 1) {
      pinnedOutsideDone = await json(`/api/jobs/${pinnedOutside.data.id}`)
      if (!['running', 'queued', 'waiting'].includes(pinnedOutsideDone.data?.state)) break
      await sleep(150)
    }
    ok('pool.http_pin_requires_pool', pinnedOutside.status === 202 && pinnedOutsideDone.data?.state === 'failed' && /Pool-Modell/.test(pinnedOutsideDone.data?.error || ''), JSON.stringify({ state: pinnedOutsideDone.data?.state, error: pinnedOutsideDone.data?.error }))
    // Leerer Pool: `/api/config` und `/api/pool` zaehlen dieselbe Null. Die
    // Drawer-Zeile liest `poolTotals` aus `/api/config` (eine Quelle).
    const emptyCfg = await json('/api/config')
    const emptyPool = await json('/api/pool')
    ok('pool.http_empty_counts_agree',
      emptyCfg.data.poolTotals?.models === 0 && emptyCfg.data.poolTotals?.activeProviderPool === 0 &&
      emptyPool.data.totals?.models === emptyCfg.data.poolTotals?.models &&
      emptyPool.data.totals?.enabled === emptyCfg.data.poolTotals?.enabled,
      JSON.stringify({ config: emptyCfg.data.poolTotals, pool: emptyPool.data.totals }))
    const templateCandidate = find(fetched.data, TEMPLATE_MODEL)
    ok('pool.http_fetch_template_candidate', templateCandidate?.pool === false && templateCandidate?.enabled === false && templateCandidate?.free === false, JSON.stringify({ pool: templateCandidate?.pool, enabled: templateCandidate?.enabled }))
    ok('pool.http_route_strategy', fetched.data.routeStrategy === 'spread', String(fetched.data.routeStrategy))

    // (b) Eine unbekannte Strategie ist ein Nutzungsfehler, kein stiller Default.
    const badStrategy = await post('/api/config/strategy', { strategy: 'chaos' })
    ok('pool.http_strategy_rejects', badStrategy.status === 400 && /Strategie/.test(String(badStrategy.data?.error || '')), JSON.stringify({ status: badStrategy.status, error: badStrategy.data?.error }))
    // (c) Der Schalter wirkt: Overlay schreiben, /api/config liest ihn zurueck.
    const pinnedStrategy = await post('/api/config/strategy', { strategy: 'pinned' })
    const pinnedCfg = await json('/api/config')
    ok('pool.http_strategy_saved', pinnedStrategy.status === 200 && pinnedStrategy.data.saved === true && pinnedStrategy.data.strategy === 'pinned' && pinnedCfg.data.routeStrategy === 'pinned', JSON.stringify({ status: pinnedStrategy.status, saved: pinnedStrategy.data.saved, strategy: pinnedStrategy.data.strategy, read: pinnedCfg.data.routeStrategy }))
    const spreadAgain = await post('/api/config/strategy', { strategy: 'spread' })
    ok('pool.http_strategy_restore', spreadAgain.status === 200 && spreadAgain.data.routeStrategy === 'spread', String(spreadAgain.data.routeStrategy))
    // Die Pool-Sicht ist eine echte Liste ueber alle Provider, nicht nur der
    // aktive Provider aus /api/config.
    const poolApi = await json('/api/pool')
    ok('pool.http_pool_view', poolApi.status === 200 && Array.isArray(poolApi.data.models) && poolApi.data.totals?.models === poolApi.data.models.length && typeof poolApi.data.totals?.strategy === 'string', JSON.stringify(poolApi.data.totals || {}))

    // Die Nutzerauswahl: erst "+ Pool" macht das Modell routbar.
    const pooled = await post('/api/config/models', { provider: 'nvidia', model: 'pool/free-chat', pool: true })
    const pooledFree = find(pooled.data, 'pool/free-chat')
    ok('pool.http_pool_add', pooled.status === 200 && pooled.data.saved === true && pooled.data.pool === true && pooledFree?.pool === true && pooledFree?.enabled === true && pooledFree?.weight === 1, JSON.stringify({ saved: pooled.data.saved, pool: pooled.data.pool, model: pooledFree?.pool, enabled: pooledFree?.enabled }))

    // Gefuellter Pool: dieselbe Zahl in beiden Antworten, und der aktive
    // Provider-Anteil entspricht den Modellen mit `pool: true`.
    const filledCfg = await json('/api/config')
    const filledPool = await json('/api/pool')
    const filledActive = (filledCfg.data.provider?.models || []).filter((model) => model.pool === true).length
    ok('pool.http_filled_counts_agree',
      filledCfg.data.poolTotals?.models === filledPool.data.totals?.models &&
      filledCfg.data.poolTotals?.enabled === filledPool.data.totals?.enabled &&
      filledCfg.data.poolTotals?.models >= 1 &&
      filledCfg.data.poolTotals?.activeProviderPool === filledActive,
      JSON.stringify({ config: filledCfg.data.poolTotals, pool: filledPool.data.totals, active: filledActive }))
    const weighted = await post('/api/config/models', { provider: 'nvidia', model: 'pool/free-chat', weight: 4 })
    ok('pool.http_weight_saved', weighted.status === 200 && find(weighted.data, 'pool/free-chat')?.weight === 4)

    const refetched = await post('/api/config/models/fetch', { provider: 'nvidia' })
    const keptFree = find(refetched.data, 'pool/free-chat')
    ok('pool.http_fetch_keeps_selection', keptFree?.weight === 4 && keptFree?.pool === true && find(refetched.data, 'pool/paid-chat')?.pool === false, JSON.stringify({ weight: keptFree?.weight, pool: keptFree?.pool, paidPool: find(refetched.data, 'pool/paid-chat')?.pool }))

    const activatedCandidate = await post('/api/config/provider', { provider: 'nvidia', model: 'pool/paid-chat' })
    const paidActivated = find(activatedCandidate.data, 'pool/paid-chat')
    ok('pool.http_activate_selects', activatedCandidate.status === 200 && activatedCandidate.data.routable === true && paidActivated?.pool === true && paidActivated?.enabled === true, JSON.stringify({ routable: activatedCandidate.data.routable, pool: paidActivated?.pool, enabled: paidActivated?.enabled }))
    const unselected = await post('/api/config/models/remove', { provider: 'nvidia', model: 'pool/paid-chat' })
    ok('pool.http_activation_undo', unselected.status === 200 && unselected.data.removed === true && find(unselected.data, 'pool/paid-chat')?.pool === false, JSON.stringify({ removed: unselected.data.removed, pool: find(unselected.data, 'pool/paid-chat')?.pool }))

    const manual = await post('/api/config/models', { provider: 'nvidia', model: 'pool/manual-chat', contextWindow: 32768, weight: 7 })
    const manualRow = find(manual.data, 'pool/manual-chat')
    ok('pool.http_manual_add', manual.status === 200 && manualRow?.weight === 7 && manualRow?.pool === true && manualRow?.enabled === true, JSON.stringify({ weight: manualRow?.weight, pool: manualRow?.pool }))

    const activated = await post('/api/config/provider', { provider: 'nvidia', model: 'pool/free-chat' })
    ok('pool.http_activate', activated.status === 200 && activated.data.model === 'pool/free-chat' && activated.data.modelValid !== false)
    const invalidPin = await post('/api/jobs', { role: 'thinker', task: 'Unbekanntes Pin-Modell darf nicht auf das Default ausweichen', model: 'pool/does-not-exist' })
    let invalidPinDone = null
    if (invalidPin.status === 202 && invalidPin.data?.id) {
      for (let i = 0; i < 80; i += 1) {
        invalidPinDone = await json(`/api/jobs/${invalidPin.data.id}`)
        if (!['running', 'queued', 'waiting'].includes(invalidPinDone.data?.state)) break
        await sleep(150)
      }
    }
    const invalidPinBlocked = invalidPin.status === 400
      ? /Modell/.test(String(invalidPin.data?.error || ''))
      : invalidPin.status === 202 && invalidPinDone?.data?.state === 'failed' && /Pool-Modell/.test(invalidPinDone.data?.error || '')
    ok('pool.http_invalid_pin_requires_pool', invalidPinBlocked, JSON.stringify({ status: invalidPin.status, error: invalidPin.data?.error, state: invalidPinDone?.data?.state }))

    const removedManual = await post('/api/config/models/remove', { provider: 'nvidia', model: 'pool/manual-chat' })
    const removedManualRow = find(removedManual.data, 'pool/manual-chat')
    ok('pool.http_remove', removedManual.status === 200 && removedManual.data.removed === true && removedManualRow?.pool === false && removedManualRow?.enabled === false, JSON.stringify({ removed: removedManual.data.removed, pool: removedManualRow?.pool }))

    // Neustart: Pool-Auswahl, Preis und Gewicht muessen aus SQLite zurueckkommen.
    await stop(daemon)
    daemon = startDaemon()
    ok('pool.http_restart', await waitFor(`${apiBase}/api/health`), String(daemonPort))
    const restarted = await json('/api/config')
    const persisted = find({ provider: restarted.data.provider }, 'pool/free-chat')
    ok('pool.http_persists', persisted?.weight === 4 && persisted?.free === true && persisted?.pool === true && restarted.data.model === 'pool/free-chat', JSON.stringify({ weight: persisted?.weight, free: persisted?.free, pool: persisted?.pool, model: restarted.data.model }))

    // Paid bewusst in den Pool, dann vom Provider entfernen: stale, nicht weg.
    await post('/api/config/models', { provider: 'nvidia', model: 'pool/paid-chat', pool: true })
    stubModels.splice(stubModels.findIndex((model) => model.id === 'pool/paid-chat'), 1)
    stubModels.splice(stubModels.findIndex((model) => model.id === TEMPLATE_MODEL), 1)
    const staleFetch = await post('/api/config/models/fetch', { provider: 'nvidia' })
    const stalePaid = find(staleFetch.data, 'pool/paid-chat')
    const templateAfter = find(staleFetch.data, TEMPLATE_MODEL)
    ok('pool.http_stale_disabled', staleFetch.data.fetched?.stale === 1 && staleFetch.data.fetched?.total === 1 && stalePaid?.enabled === false && stalePaid?.stale === true && stalePaid?.pool === true, JSON.stringify({ fetched: staleFetch.data.fetched, enabled: stalePaid?.enabled, stale: stalePaid?.stale, pool: stalePaid?.pool }))
    ok('pool.http_stale_template_protected', Boolean(templateAfter) && templateAfter.pool === false && templateAfter.enabled === false && templateAfter.stale !== true, JSON.stringify({ found: Boolean(templateAfter), pool: templateAfter?.pool, enabled: templateAfter?.enabled, stale: templateAfter?.stale }))

    // Gewicht > 0 ist der bewusste Re-Enable und adoptiert das Modell als manual;
    // ein weiterer Fetch ohne das Modell schaltet es nicht wieder ab.
    const revived = await post('/api/config/models', { provider: 'nvidia', model: 'pool/paid-chat', weight: 5 })
    const revivedPaid = find(revived.data, 'pool/paid-chat')
    const afterRevive = await post('/api/config/models/fetch', { provider: 'nvidia' })
    const stillPaid = find(afterRevive.data, 'pool/paid-chat')
    ok('pool.http_stale_revive', revivedPaid?.enabled === true && revivedPaid?.stale === false && stillPaid?.enabled === true && stillPaid?.stale === false && stillPaid?.weight === 5, JSON.stringify({ revived: { enabled: revivedPaid?.enabled, stale: revivedPaid?.stale }, after: { enabled: stillPaid?.enabled, stale: stillPaid?.stale, weight: stillPaid?.weight } }))

    // Gemeldete Preise stufen ein zuvor freies Modell zurueck.
    const freeEntry = stubModels.find((model) => model.id === 'pool/free-chat')
    freeEntry.pricing = { prompt: '0.0000005', completion: '0.000001' }
    const downgraded = await post('/api/config/models/fetch', { provider: 'nvidia' })
    const nowPaid = find(downgraded.data, 'pool/free-chat')
    ok('pool.http_free_downgrade', nowPaid?.free === false && nowPaid?.priceIn === 0.5 && nowPaid?.priceOut === 1, JSON.stringify({ free: nowPaid?.free, priceIn: nowPaid?.priceIn, priceOut: nowPaid?.priceOut }))

    // Ein Template-Modell ist ein normaler Kandidat: hinzufuegen, entfernen,
    // wieder hinzufuegen. Kein Gewicht-0-Ersatz, keine Sonderbehandlung.
    const templateAdd = await post('/api/config/models', { provider: 'nvidia', model: TEMPLATE_MODEL, pool: true })
    const templateIn = find(templateAdd.data, TEMPLATE_MODEL)
    const templateDeselect = await post('/api/config/models', { provider: 'nvidia', model: TEMPLATE_MODEL, pool: false })
    const templateOff = find(templateDeselect.data, TEMPLATE_MODEL)
    const templateSelect = await post('/api/config/models', { provider: 'nvidia', model: TEMPLATE_MODEL, pool: true })
    const templateOn = find(templateSelect.data, TEMPLATE_MODEL)
    const templateRemove = await post('/api/config/models/remove', { provider: 'nvidia', model: TEMPLATE_MODEL })
    const templateOut = find(templateRemove.data, TEMPLATE_MODEL)
    // Remove muss auch ueber einen Daemon-Neustart hinweg halten.
    await stop(daemon)
    daemon = startDaemon()
    const templateRestartUp = await waitFor(`${apiBase}/api/health`)
    const templateRestartCfg = await json('/api/config')
    const templateAfterRestart = find({ provider: templateRestartCfg.data.provider }, TEMPLATE_MODEL)
    ok('pool.http_template_remove_restart', templateRestartUp && templateAfterRestart?.pool === false && templateAfterRestart?.enabled === false, JSON.stringify({ up: templateRestartUp, pool: templateAfterRestart?.pool, enabled: templateAfterRestart?.enabled }))
    const templateReadd = await post('/api/config/models', { provider: 'nvidia', model: TEMPLATE_MODEL, pool: true })
    const templateAgain = find(templateReadd.data, TEMPLATE_MODEL)
    ok('pool.http_template_add_remove_readd', templateAdd.status === 200 && templateIn?.pool === true && templateIn?.enabled === true &&
      templateDeselect.status === 200 && templateDeselect.data.saved === true && templateOff?.pool === false && templateOff?.enabled === false &&
      templateSelect.status === 200 && templateOn?.pool === true && templateOn?.enabled === true &&
      templateRemove.status === 200 && templateRemove.data.removed === true && templateOut?.pool === false && templateOut?.enabled === false && templateOut?.weight === 1 &&
      templateReadd.status === 200 && templateAgain?.pool === true && templateAgain?.enabled === true && templateAgain?.weight === 1,
    JSON.stringify({ add: { status: templateAdd.status, pool: templateIn?.pool, enabled: templateIn?.enabled }, deselect: { status: templateDeselect.status, pool: templateOff?.pool, enabled: templateOff?.enabled }, select: { status: templateSelect.status, pool: templateOn?.pool }, remove: { status: templateRemove.status, removed: templateRemove.data.removed, pool: templateOut?.pool, enabled: templateOut?.enabled, weight: templateOut?.weight }, readd: { status: templateReadd.status, pool: templateAgain?.pool, enabled: templateAgain?.enabled, weight: templateAgain?.weight } }))

    // Leerer Pool blockiert den Job, statt still das Default-Modell zu rufen.
    const current = (await json('/api/config')).data
    for (const model of current.provider.models) {
      await post('/api/config/models', { provider: 'nvidia', model: model.id, weight: 0 })
    }
    const emptyConfig = (await json('/api/config')).data
    ok('pool.http_empty_pool_state', emptyConfig.provider.models.every((model) => model.enabled === false), JSON.stringify(emptyConfig.provider.models.map((model) => ({ id: model.id, pool: model.pool, weight: model.weight, enabled: model.enabled })).slice(0, 4)))
    const queued = await post('/api/jobs', { role: 'thinker', task: 'leerer Pool darf nicht auf ein Default-Modell ausweichen' })
    let failedJob = null
    for (let i = 0; i < 80; i += 1) {
      failedJob = await json(`/api/jobs/${queued.data.id}`)
      if (!['running', 'queued', 'waiting'].includes(failedJob.data?.state)) break
      await sleep(150)
    }
    ok('pool.http_empty_pool_blocks_job', queued.status === 202 && failedJob.data?.state === 'failed' && failedJob.data?.exit === 94 && /Pool-Modell/.test(failedJob.data?.error || ''), JSON.stringify({ status: failedJob.data?.state, exit: failedJob.data?.exit, error: failedJob.data?.error }))
  } finally {
    await stop(daemon)
    stub.close()
    await rm(API_TMP, { recursive: true, force: true })
  }
} catch (error) {
  failed += 1
  console.error('FAIL  pool.exception — ' + (error.stack || error.message))
}

process.exit(failed ? 1 : 0)
