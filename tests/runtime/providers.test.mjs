// Pflichtfaelle fuer die Anbieter-/Key-Aufloesung: Reihenfolge, erzwungener
// Anbieter, Modell-Override, lokale Anbieter ohne Key, klare Fehlercodes.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk, throws } from '../helpers/harness.mjs'
import { loadProviders, resolveProvider, resolveProviderPool } from '../../factory/runtime/providers.mjs'
import { parseKeys } from '../../factory/core/keys.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

export const required = [
  'runtime.providers.load_real',
  'runtime.providers.load_invalid',
  'runtime.providers.first_keyed_wins',
  'runtime.providers.requested_provider',
  'runtime.providers.requested_model',
  'runtime.providers.env_overrides',
  'runtime.providers.unknown_provider',
  'runtime.providers.missing_key_requested',
  'runtime.providers.no_key_available',
  'runtime.providers.keyless_local',
  'runtime.providers.multi_key_first',
  'runtime.providers.whitespace_key_ignored',
  'runtime.providers.keyenv_order_fallback',
  'runtime.providers.real_index_fallback_slot',
  'runtime.providers.candidates_order_trim_dedupe',
  'runtime.providers.candidates_multi_slot_order',
  'runtime.providers.candidates_keyless_empty',
  'runtime.providers.candidates_real_fixture_pattern',
  'runtime.providers.retired_default_skipped',
  'runtime.providers.retired_requested_rejected',
  'runtime.providers.retired_false_selectable',
  'runtime.providers.base_url_override',
  'runtime.providers.keys_example_clean_and_complete',
]

const provider = (over = {}) => ({
  id: 'a', baseUrl: 'https://a.test/v1', defaultModel: 'model-a', keyEnv: ['A_KEY'], maxTokens: 100, ...over,
})

const values = (map) => (name) => map[name] ?? []

test('runtime.providers.load_real', () => {
  const list = loadProviders()
  ok(Array.isArray(list) && list.length >= 6, 'echte Providerliste hat mindestens 6 Eintraege')
  ok(list.some((entry) => entry.id === 'nvidia'), 'nvidia ist enthalten')
  ok(list.some((entry) => entry.id === 'ollama' && entry.keyEnv.length === 0), 'lokaler Anbieter ohne keyEnv enthalten')
  for (const id of ['github', 'mistral', 'cerebras', 'together', 'custom', 'lmstudio']) {
    notOk(list.some((entry) => entry.id === id), `Bloat-Anbieter ${id} ist entfernt`)
  }
  for (const id of ['packet', 'zai', 'inpherio', 'hanzo', 'uncensored', 'zerolimit']) {
    ok(list.some((entry) => entry.id === id), `Anbieter ${id} steht im Katalog`)
  }
  for (const entry of list) {
    ok(entry.models.length > 0 && entry.baseUrl && entry.defaultModel, `Anbieter ${entry.id} hat nutzbare Modelle`)
  }
})

test('runtime.providers.load_invalid', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'providers-'))
  const broken = path.join(dir, 'broken.json')
  const notArray = path.join(dir, 'object.json')
  fs.writeFileSync(broken, '{ kaputt')
  fs.writeFileSync(notArray, '{"id":"x"}')
  const first = throws(() => loadProviders({ file: broken }), /nicht lesbar/)
  eq(first.code, 'provider_config_invalid')
  const second = throws(() => loadProviders({ file: notArray }), /Array erwartet/)
  eq(second.code, 'provider_config_invalid')
  throws(() => loadProviders({ file: path.join(dir, 'fehlt.json') }), /nicht lesbar/)
  fs.rmSync(dir, { recursive: true, force: true })
})

test('runtime.providers.first_keyed_wins', () => {
  const list = [provider({ id: 'a' }), provider({ id: 'b', defaultModel: 'model-b', keyEnv: ['B_KEY'] })]
  const route = resolveProvider({ providers: list, env: {}, getValues: values({ B_KEY: ['k-b'] }) })
  eq(route.provider.id, 'b')
  eq(route.model, 'model-b')
  eq(route.apiKey, 'k-b')
  eq(route.keyName, 'B_KEY')
})

test('runtime.providers.requested_provider', () => {
  const list = [provider({ id: 'a' }), provider({ id: 'b', defaultModel: 'model-b', keyEnv: ['B_KEY'] })]
  const route = resolveProvider({
    providers: list, env: {}, requestedProvider: 'B', getValues: values({ A_KEY: ['k-a'], B_KEY: ['k-b'] }),
  })
  eq(route.provider.id, 'b')
  eq(route.apiKey, 'k-b')
})

test('runtime.providers.requested_model', () => {
  const list = [provider()]
  const route = resolveProvider({ providers: list, env: {}, requestedModel: 'sondermodell', getValues: values({ A_KEY: ['k-a'] }) })
  eq(route.model, 'sondermodell')
})

test('runtime.providers.env_overrides', () => {
  const list = [provider({ id: 'a' }), provider({ id: 'b', defaultModel: 'model-b', keyEnv: ['B_KEY'] })]
  const env = { FACTORY_PROVIDER: 'b', FACTORY_MODEL: 'env-modell', B_KEY: 'env-key' }
  // Ohne getValues zaehlt die echte Key-Quelle: Prozess-Env schlaegt die Datei.
  const route = resolveProvider({ providers: list, env })
  eq(route.provider.id, 'b')
  eq(route.model, 'env-modell')
  eq(route.apiKey, 'env-key')
})

test('runtime.providers.unknown_provider', () => {
  const list = [provider()]
  const error = throws(
    () => resolveProvider({ providers: list, env: {}, requestedProvider: 'gibts-nicht', getValues: values({ A_KEY: ['k'] }) }),
    /unbekannt/,
  )
  eq(error.code, 'no_pool_model')
})

test('runtime.providers.missing_key_requested', () => {
  const list = [provider(), provider({ id: 'b', keyEnv: ['B_KEY'] })]
  const error = throws(
    () => resolveProvider({ providers: list, env: {}, requestedProvider: 'b', getValues: values({ A_KEY: ['k-a'] }) }),
    /Kein Key/,
  )
  eq(error.code, 'no_key')
})

test('runtime.providers.no_key_available', () => {
  const list = [provider({ id: 'a' }), provider({ id: 'b', keyEnv: ['B_KEY'] })]
  const error = throws(() => resolveProvider({ providers: list, env: {}, getValues: values({}) }), /Kein Anbieter/)
  eq(error.code, 'no_key')
})

test('runtime.providers.keyless_local', () => {
  const list = [provider({ id: 'a' }), provider({ id: 'local', baseUrl: 'http://127.0.0.1:11434/v1', defaultModel: 'lokal', keyEnv: [] })]
  const local = resolveProvider({ providers: list, env: {}, getValues: values({}) })
  eq(local.provider.id, 'local')
  eq(local.apiKey, null)
  eq(local.keyName, null)
  const keyed = resolveProvider({ providers: list, env: {}, getValues: values({ A_KEY: ['k-a'] }) })
  eq(keyed.provider.id, 'a')
})

test('runtime.providers.multi_key_first', () => {
  const route = resolveProvider({ providers: [provider()], env: {}, getValues: values({ A_KEY: ['erster', 'zweiter'] }) })
  eq(route.apiKey, 'erster')
})

test('runtime.providers.whitespace_key_ignored', () => {
  const fallback = resolveProvider({
    providers: [provider({ keyEnv: ['A_KEY', 'A_KEY_2'] })],
    env: {},
    getValues: values({ A_KEY: ['   '], A_KEY_2: ['  k-zwei  '] }),
  })
  eq(fallback.apiKey, 'k-zwei')
  eq(fallback.keyName, 'A_KEY_2')
  const trimmed = resolveProvider({ providers: [provider()], env: {}, getValues: values({ A_KEY: ['  k-eins  '] }) })
  eq(trimmed.apiKey, 'k-eins')
  const stringKey = resolveProvider({
    providers: [provider()], env: {}, getValues: (name) => (name === 'A_KEY' ? '  k-string  ' : []),
  })
  eq(stringKey.apiKey, 'k-string')
  const blank = throws(
    () => resolveProvider({ providers: [provider()], env: {}, getValues: (name) => (name === 'A_KEY' ? '   ' : []) }),
    /Kein Anbieter/,
  )
  eq(blank.code, 'no_key')
})

test('runtime.providers.keyenv_order_fallback', () => {
  const route = resolveProvider({
    providers: [provider({ keyEnv: ['A_KEY', 'A_KEY_2'] })],
    env: {},
    getValues: values({ A_KEY: [], A_KEY_2: ['k-fallback'] }),
  })
  eq(route.keyName, 'A_KEY_2')
  eq(route.apiKey, 'k-fallback')
})

test('runtime.providers.real_index_fallback_slot', () => {
  const list = loadProviders()
  const nvidia = list.find((entry) => entry.id === 'nvidia')
  ok(nvidia.keyEnv.includes('NVIDIA_API_KEY_2'))
  ok(nvidia.keyEnv.includes('CCR_NVIDIA_API_KEY'))
  const openrouter = list.find((entry) => entry.id === 'openrouter')
  ok(openrouter.keyEnv.includes('OPENROUTER_API_KEY_2'))
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'providers-env-'))
  fs.writeFileSync(path.join(dir, '.env'), [
    '# synthetische Fixture, keine echten Keys',
    'NVIDIA_API_KEY_2=nvapi-synthetisch-123456',
    'OPENROUTER_API_KEY_2=sk-or-synthetisch-123456',
  ].join('\n'))
  const nv = resolveProvider({ providers: list, env: {}, root: dir, requestedProvider: 'nvidia' })
  eq(nv.provider.id, 'nvidia')
  eq(nv.keyName, 'NVIDIA_API_KEY_2')
  eq(nv.apiKey, 'nvapi-synthetisch-123456')
  const or = resolveProvider({ providers: list, env: {}, root: dir, requestedProvider: 'openrouter' })
  eq(or.provider.id, 'openrouter')
  eq(or.keyName, 'OPENROUTER_API_KEY_2')
  eq(or.apiKey, 'sk-or-synthetisch-123456')
  fs.rmSync(dir, { recursive: true, force: true })
})

test('runtime.providers.candidates_order_trim_dedupe', () => {
  const route = resolveProvider({
    providers: [provider({ keyEnv: ['A_KEY', 'A_KEY_2', 'A_KEY_3'] })],
    env: {},
    getValues: values({ A_KEY: ['  k1  ', 'k2', '   '], A_KEY_2: ['k2', ' k3 '], A_KEY_3: 'k4' }),
  })
  eq(route.apiKey, 'k1')
  eq(route.keyName, 'A_KEY')
  eq(route.keys, [
    { apiKey: 'k1', keyName: 'A_KEY' },
    { apiKey: 'k2', keyName: 'A_KEY' },
    { apiKey: 'k3', keyName: 'A_KEY_2' },
    { apiKey: 'k4', keyName: 'A_KEY_3' },
  ])
})

test('runtime.providers.candidates_multi_slot_order', () => {
  const route = resolveProvider({
    providers: [provider({ id: 'a', keyEnv: ['A_KEY', 'A_KEY_2'] }), provider({ id: 'b', keyEnv: ['B_KEY'] })],
    env: { FACTORY_PROVIDER: 'a' },
    getValues: values({ A_KEY: ['eins', 'zwei'], A_KEY_2: ['drei'], B_KEY: ['fremd'] }),
  })
  eq(route.provider.id, 'a')
  eq(route.keys.map((entry) => entry.apiKey), ['eins', 'zwei', 'drei'])
  eq(route.keys.map((entry) => entry.keyName), ['A_KEY', 'A_KEY', 'A_KEY_2'])
})

test('runtime.providers.candidates_keyless_empty', () => {
  const route = resolveProvider({
    providers: [provider({ id: 'local', baseUrl: 'http://127.0.0.1:11434/v1', defaultModel: 'lokal', keyEnv: [] })],
    env: {},
    getValues: values({}),
  })
  eq(route.provider.id, 'local')
  eq(route.keys, [])
})

test('runtime.providers.candidates_real_fixture_pattern', () => {
  // Synthetische Datei im Zeilenmuster der echten factory/.env: Kommentare,
  // Leerzeilen, einfache NAME=wert-Zeilen, unbekannte Namen, _2-Slots.
  const names = [
    'AGNES_API_KEY', 'AGNES_API_KEY_2', 'CCR_GROK_CLI_API_KEY', 'CCR_KEY_LOCAL_GATEWAY',
    'CCR_KEY_PROFILE_CLAUDE_CODE_2', 'CCR_KEY_PROFILE_CLAUDE_DESIGN', 'CCR_KEY_PROFILE_CODEX',
    'CCR_KEY_PROFILE_GROK_CLI', 'CCR_NVIDIA_API_KEY', 'CLOUDFLARE_API_KEY', 'DSH_CREDENTIAL_SECRET',
    'ELEVENLABS_API_KEY', 'EXA_API_KEY', 'GITHUB_PAT', 'LIGHTRAG_TOKEN_SECRET',
    'NINEROUTER_CLI_SECRET', 'NINEROUTER_GATEWAY_KEY', 'NINEROUTER_JWT_SECRET', 'NVIDIA_API_KEY',
    'NVIDIA_API_KEY_2', 'OPENCODE_SERVICE_PASSWORD', 'OPENROUTER_API_KEY', 'OPENROUTER_API_KEY_2',
    'REMOTE9_EXT_RELAY_TOKEN', 'REMOTE9_MCP_TOKEN', 'REMOTE9_MCP_TOKEN_2', 'ZEROLIMIT_API_KEY',
  ]
  const valueOf = (name) => `fixture-wert-${String(names.indexOf(name) + 1).padStart(2, '0')}`
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'providers-pattern-'))
  const lines = ['# synthetische Fixture im Format der echten Datei', '']
  names.forEach((name, index) => {
    if (index === 9) lines.push('', '# zweiter Block mit Kommentar', '')
    lines.push(`${name}=${valueOf(name)}`)
  })
  fs.writeFileSync(path.join(dir, '.env'), `${lines.join('\n')}\n`)
  const route = resolveProvider({ providers: loadProviders(), env: {}, root: dir, requestedProvider: 'nvidia' })
  eq(route.provider.id, 'nvidia')
  eq(route.apiKey, valueOf('NVIDIA_API_KEY'))
  eq(route.keyName, 'NVIDIA_API_KEY')
  eq(route.keys, [
    { apiKey: valueOf('NVIDIA_API_KEY'), keyName: 'NVIDIA_API_KEY' },
    { apiKey: valueOf('NVIDIA_API_KEY_2'), keyName: 'NVIDIA_API_KEY_2' },
    { apiKey: valueOf('CCR_NVIDIA_API_KEY'), keyName: 'CCR_NVIDIA_API_KEY' },
  ])
  fs.rmSync(dir, { recursive: true, force: true })
})

test('runtime.providers.retired_default_skipped', () => {
  // Ein stillgelegter Anbieter darf die Default-Wahl nicht kapern, auch wenn
  // fuer ihn ein Key vorliegt; der erste aktive Anbieter gewinnt.
  const list = [
    provider({ id: 'alt', keyEnv: ['ALT_KEY'], retired: true }),
    provider({ id: 'neu', defaultModel: 'model-neu', keyEnv: ['NEU_KEY'] }),
  ]
  const route = resolveProvider({
    providers: list, env: {}, getValues: values({ ALT_KEY: ['k-alt'], NEU_KEY: ['k-neu'] }),
  })
  eq(route.provider.id, 'neu')
  eq(route.apiKey, 'k-neu')
})

test('runtime.providers.retired_requested_rejected', () => {
  // Auch ausdruecklich verlangt bleibt ein retired Anbieter draussen; keine
  // stille Ersetzung, sondern der klare Fehler wie fuer einen unbekannten.
  const list = [
    provider({ id: 'alt', keyEnv: ['ALT_KEY'], retired: true }),
    provider({ id: 'neu', defaultModel: 'model-neu', keyEnv: ['NEU_KEY'] }),
  ]
  const error = throws(
    () => resolveProvider({
      providers: list, env: {}, requestedProvider: 'alt',
      getValues: values({ ALT_KEY: ['k-alt'], NEU_KEY: ['k-neu'] }),
    }),
    /unbekannt/,
  )
  eq(error.code, 'no_pool_model')
})

test('runtime.providers.retired_false_selectable', () => {
  const list = [
    provider({ id: 'alt', retired: true, keyEnv: ['ALT_KEY'] }),
    provider({ id: 'aktiv', retired: false, keyEnv: ['AKTIV_KEY'] }),
    provider({ id: 'ohne-flag', keyEnv: ['OHNE_KEY'] }),
  ]
  const route = resolveProvider({
    providers: list, env: {},
    getValues: values({ ALT_KEY: ['k-alt'], AKTIV_KEY: ['k-aktiv'], OHNE_KEY: ['k-ohne'] }),
  })
  eq(route.provider.id, 'aktiv')
  const second = resolveProvider({
    providers: list, env: {}, requestedProvider: 'ohne-flag',
    getValues: values({ OHNE_KEY: ['k-ohne'] }),
  })
  eq(second.provider.id, 'ohne-flag')
})

test('runtime.providers.base_url_override', () => {
  const alpha = provider({ id: 'alpha', baseUrl: 'https://orig.test/v1', keyEnv: ['ALPHA_KEY'] })
  const beta = provider({ id: 'beta', baseUrl: 'https://beta.test/v1', keyEnv: ['BETA_KEY'] })
  const env = (map) => ({ env: {}, getValues: values(map) })
  const overridden = resolveProvider({
    providers: [alpha], ...env({ ALPHA_KEY: ['k'], ALPHA_BASE_URL: ['https://proxy.test/v2'] }),
  })
  eq(overridden.provider.baseUrl, 'https://proxy.test/v2')
  eq(alpha.baseUrl, 'https://orig.test/v1', 'Katalogobjekt wird nicht mutiert')
  eq(resolveProvider({ providers: [alpha], ...env({ ALPHA_KEY: ['k'], ALPHA_BASE_URL: ['   '] }) }).provider.baseUrl, 'https://orig.test/v1')
  eq(resolveProvider({ providers: [alpha], ...env({ ALPHA_KEY: ['k'] }) }).provider.baseUrl, 'https://orig.test/v1')
  const pool = resolveProviderPool({
    providers: [alpha, beta],
    ...env({ ALPHA_KEY: ['k'], BETA_KEY: ['k2'], BETA_BASE_URL: ['https://beta.proxy/v9/'] }),
  })
  eq(pool.find((route) => route.provider.id === 'beta').provider.baseUrl, 'https://beta.proxy/v9/')
  eq(pool.find((route) => route.provider.id === 'alpha').provider.baseUrl, 'https://orig.test/v1')
  const badScheme = throws(
    () => resolveProvider({ providers: [alpha], ...env({ ALPHA_KEY: ['k'], ALPHA_BASE_URL: ['ftp://falsch'] }) }),
    /Basis-URL/,
  )
  eq(badScheme.code, 'provider_config_invalid')
  eq(throws(
    () => resolveProvider({ providers: [alpha], ...env({ ALPHA_KEY: ['k'], ALPHA_BASE_URL: ['kein url'] }) }),
    /Basis-URL/,
  ).code, 'provider_config_invalid')
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'providers-env-url-'))
  try {
      fs.writeFileSync(path.join(dir, '.env'), 'ALPHA_KEY=k-file\nALPHA_BASE_URL=https://file.test/v3\n')
    const route = resolveProvider({ providers: [alpha], env: {}, root: dir })
    eq(route.apiKey, 'k-file')
    eq(route.provider.baseUrl, 'https://file.test/v3', 'Endpunkt kommt aus der einfachen .env')
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('runtime.providers.keys_example_clean_and_complete', () => {
  const file = path.join(ROOT, 'factory', 'keys.example')
  const text = fs.readFileSync(file, 'utf8')
  const parsed = parseKeys(text, { file })
  ok(Object.keys(parsed).every((name) => name.endsWith('_BASE_URL')), 'Vorlage traegt keine echten Key-Werte')
  const lines = text.split('\n').filter((line) => line.trim() && !line.trim().startsWith('#') && line.includes('='))
  const names = lines.map((line) => line.split('=')[0].trim())
  eq(new Set(names).size, names.length, 'keine doppelten Felder in der Vorlage')
  const providers = loadProviders()
  for (const entry of providers) {
    const keyName = entry.keyEnv[0]
    if (keyName) ok(names.includes(keyName), `Key-Feld ${keyName} fehlt`)
    const baseName = `${entry.id.toUpperCase()}_BASE_URL`
    ok(names.includes(baseName), `Endpunkt-Feld ${baseName} fehlt`)
    const expected = parsed[baseName]?.[0]
    eq(expected, entry.baseUrl, `${baseName} muss den Katalog-Endpunkt spiegeln`)
  }
  for (const dead of ['OPENAI_API_KEY', 'ANTHROPIC_API_KEY']) notOk(names.includes(dead), `${dead} ist kein Anbieter im Katalog`)
  notOk(names.some((name) => /_API_KEY_\d+$/.test(name) || name.startsWith('CCR_')), 'keine Alias-Slots in der einfachen Vorlage')
  for (const search of ['TAVILY_API_KEY', 'BRAVE_SEARCH_API_KEY', 'SERPER_API_KEY', 'EXA_API_KEY']) {
    ok(names.includes(search), `Websuche-Feld ${search} fehlt`)
  }
})
