// Agnes ist Flash-only. Der Test pinnt die Regel an jeder Tuer:
// Modell-Katalog, /models-Normalisierung, Provider-Load/Pool und Battle-Pins.
// Eine Non-Flash-ID wird abgelehnt oder verworfen; sie wird nie ein Pin.
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const dir = mkdtempSync(path.join(tmpdir(), 'factory-agnes-flash-'))
process.env.FACTORY_DATA_DIR = dir
process.env.FACTORY_DB = path.join(dir, 'agnes-flash.db')
process.env.FACTORY_WORKERS = '0'

const { all, closeDb, run } = await import('../lib/db.mjs')
const { getProvider, modelIsValid, reloadProviders } = await import('../lib/providers.mjs')
const {
  catalogModel, mergeFetchedModels, parseModelPayload, upsertCatalogModel,
} = await import('../lib/model-catalog.mjs')
const { poolView, chooseRoute } = await import('../lib/model-router.mjs')
const { isAgnesFlashModel } = await import('../lib/model-policy.mjs')
const battle = await import('../lib/mission/battle.mjs')
const catalogModule = await import('../lib/intake/question-catalog.mjs')

let failed = 0
let passed = 0
const ok = (name, condition, detail = '') => {
  if (condition) {
    passed += 1
    console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  } else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

const PRO = 'agnes-3.0-pro'
const FLASH = ['agnes-2.5-flash', 'agnes-3.0-flash']

// --- 1. Die Regel selbst ---------------------------------------------------
ok('agnes.flash_predicate_accepts',
  FLASH.every(isAgnesFlashModel) && isAgnesFlashModel('agnes-4.0-flash'),
  FLASH.join(', '))
ok('agnes.flash_predicate_rejects',
  [PRO, 'agnes-3.0', 'agnes-video-2.5-flash', 'agnes-3.0-flash-pro', 'nvidia/nemotron'].every((id) => !isAgnesFlashModel(id)),
  'pro, nackt, video, gemischt, fremd')

// --- 2. Katalog: Schreiben und Einsammeln ----------------------------------
let catalogRejected = null
try {
  upsertCatalogModel('agnes', { model: PRO, pool: true })
} catch (error) {
  catalogRejected = error
}
ok('agnes.catalog_rejects_pro',
  catalogRejected?.code === 'bad_request' && /nur Flash/.test(catalogRejected.message) && catalogModel('agnes', PRO) === null,
  catalogRejected?.message || 'kein Fehler')

const payload = {
  data: [
    { id: 'agnes-2.5-flash', context_length: 524288 },
    { id: PRO, context_length: 131072 },
    { id: 'agnes-3.0-flash', context_length: 524288 },
  ],
}
const parsed = parseModelPayload(payload, { providerId: 'agnes' })
ok('agnes.parse_drops_pro',
  parsed.length === 2 && parsed.every((model) => isAgnesFlashModel(model.model)) && !parsed.some((model) => model.model === PRO),
  parsed.map((model) => model.model).join(', '))

const merge = mergeFetchedModels('agnes', parseModelPayload(payload))
ok('agnes.merge_drops_pro',
  merge.rejected === 1 && catalogModel('agnes', PRO) === null &&
  FLASH.every((model) => catalogModel('agnes', model) !== null),
  JSON.stringify({ rejected: merge.rejected, total: merge.total }))
ok('agnes.legacy_pro_purged',
  all("SELECT model FROM provider_models WHERE provider = 'agnes' AND model = ?", PRO).length === 0,
  'keine Non-Flash-Zeile im Katalog')

// --- 3. Template, Provider-Load und Pool -----------------------------------
const template = JSON.parse(readFileSync(path.join(process.cwd(), 'factory', 'providers', 'index.json'), 'utf8'))
const templateAgnes = template.find((provider) => provider.id === 'agnes')
ok('agnes.template_only_flash',
  Boolean(templateAgnes) && isAgnesFlashModel(templateAgnes.defaultModel) &&
  templateAgnes.models.length > 0 && templateAgnes.models.every((model) => isAgnesFlashModel(model.id)),
  templateAgnes?.models?.map((model) => model.id).join(', ') || 'kein Agnes-Template')

upsertCatalogModel('agnes', { model: 'agnes-2.5-flash', pool: true })
upsertCatalogModel('agnes', { model: 'agnes-3.0-flash', pool: true })
reloadProviders()
const agnes = getProvider('agnes')
ok('agnes.provider_load_only_flash',
  agnes.models.length >= 2 && agnes.models.every((model) => isAgnesFlashModel(model.id)),
  agnes.models.map((model) => model.id).join(', '))

const agnesPool = poolView().models.filter((entry) => entry.provider === 'agnes')
ok('agnes.pool_only_flash',
  agnesPool.length >= 2 && agnesPool.every((entry) => isAgnesFlashModel(entry.model)),
  agnesPool.map((entry) => entry.model).join(', '))

// Eine alte Zeile, die die Schreib-Tuer umgeht, darf den Load nicht passieren.
run(
  `INSERT INTO provider_models(provider, model, source, weight, pool, enabled, stale, fetched_at)
   VALUES ('agnes', ?, 'manual', 1, 1, 1, 0, ?)`,
  PRO,
  new Date().toISOString(),
)
reloadProviders()
const afterLegacy = getProvider('agnes')
ok('agnes.legacy_pro_hidden',
  afterLegacy.models.every((model) => isAgnesFlashModel(model.id)) &&
  poolView().models.filter((entry) => entry.provider === 'agnes').every((entry) => isAgnesFlashModel(entry.model)),
  afterLegacy.models.map((model) => model.id).join(', '))
ok('agnes.legacy_pro_not_routable',
  modelIsValid(afterLegacy, PRO) === false &&
  chooseRoute({ role: 'editor', providerId: 'agnes', model: PRO, contextBytes: 0, config: {} }) === null,
  'kein Pin, keine Route')

// --- 4. Battle-Pins mit gemischtem Input ------------------------------------
let catalog = catalogModule.buildQuestionCatalog({
  task: 'Pruefe die Agnes-Flash-Regel im Battle.',
  mode: 'mission',
})
for (const question of catalog.questions.filter((entry) => entry.required)) {
  catalog = catalogModule.answerQuestion(catalog, question.id, [question.options[0].id])
}
catalog = catalogModule.approveCatalog(catalog)

const capability = (index) => ({
  contextWindow: 64000 + index * 1000,
  maxInputTokens: 50000,
  maxOutputTokens: 8000,
  outputReservation: 8000,
  supportsThinking: false,
  reasoningEfforts: [],
  source: 'test',
  trust: 'declared',
})
const validModels = [
  { id: 'agnes-2.5-flash', capability: capability(0) },
  { id: 'nvidia/test-a', capability: capability(1) },
  { id: 'nvidia/test-b', capability: capability(2) },
  { id: 'nvidia/test-c', capability: capability(3) },
  { id: 'nvidia/test-d', capability: capability(4) },
]
const mixedRoutes = [
  { providerId: 'agnes', model: { id: PRO, capability: capability(5) }, score: 2 },
  ...validModels.map((model, index) => ({
    providerId: model.id.startsWith('agnes-') ? 'agnes' : 'nvidia',
    model,
    score: 1 - index / 100,
  })),
]
const chooseMixedRoute = () => ({ scope: 'battle', routes: mixedRoutes })
const learnedVectorFor = ({ scope } = {}) => ({
  scope: scope || 'battle',
  vector: { quality: 0.5, reliability: 0.6, speed: 0.7, efficiency: 0.8, availability: 0.9, contractValidity: 0.4 },
  attempts: 1,
  valid: 1,
  failures: 0,
  score: 0.5,
})
const { pins } = await battle.planBattlePins({
  catalog,
  deps: { chooseRoute: chooseMixedRoute, learnedVectorFor },
})
ok('agnes.plan_mixed_skips_pro',
  pins.length === 5 &&
  pins.every((pin) => pin.model !== PRO) &&
  pins.find((pin) => pin.provider === 'agnes')?.model === 'agnes-2.5-flash' &&
  battle.validatePins(pins).ok,
  pins.map((pin) => `${pin.provider}/${pin.model}`).join(', '))

const badPin = {
  ...pins[0],
  provider: 'agnes',
  model: PRO,
  fingerprint: '',
}
badPin.fingerprint = battle.fingerprintFor(badPin)
const badPins = [badPin, ...pins.slice(1)]
const pinCheck = battle.validatePins(badPins)
ok('agnes.pins_reject_pro',
  pinCheck.ok === false && pinCheck.errors.some((error) => /Agnes nur Flash/.test(error)),
  pinCheck.errors[0] || 'kein Fehler')

let jobRejected = null
try {
  battle.buildTeamMeetingJob({
    catalog,
    pins: badPins,
    missionId: 'mission-agnes-flash-test',
    acceptance: 'Tests und Build.',
  })
} catch (error) {
  jobRejected = error
}
ok('agnes.job_rejects_pro',
  jobRejected?.code === 'battle_invalid' && /Agnes nur Flash/.test(jobRejected.message),
  jobRejected?.message || 'kein Fehler')

if (failed > 0) {
  console.error(`FAIL  agnes-flash — ${failed} Fehler, ${passed} PASS`)
  process.exitCode = 1
} else {
  console.log(`SUMMARY agnes-flash — ${passed} Pruefungen, 0 FAIL`)
}
// Die Datenbank zuerst schliessen. Unter Windows haelt ein offenes
// SQLite-Handle die Datei fest, und `rmSync` scheitert mit EPERM — der Test war
// damit auf jedem Windows-Checkout rot, unabhaengig von seinem Ergebnis.
closeDb()
rmSync(dir, { recursive: true, force: true })
