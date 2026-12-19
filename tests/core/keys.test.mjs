// Pflichtfaelle fuer die eine Keys-Datei: Parser, Hot-Reload, Vorrang,
// Metadaten ohne Werte.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test, eq, ok, notOk, throws, includes } from '../helpers/harness.mjs'
import { DEFAULT_KEYS_FILE, keysFilePath, parseKeys, readKeysFile, getKeyValues, keyMeta } from '../../factory/core/keys.mjs'

export const required = [
  'core.keys.default_path', 'core.keys.override_path', 'core.keys.parse_basic', 'core.keys.parse_malformed_line', 'core.keys.parse_bad_name',
  'core.keys.missing_file', 'core.keys.hot_reload', 'core.keys.env_wins', 'core.keys.meta_no_values', 'core.keys.invalid_name_rejected',
  'core.keys.deleted_file_empty', 'core.keys.root_env_fallback', 'core.keys.dump_freetext_prefixes', 'core.keys.dump_explicit_wins', 'core.keys.dump_bounds_and_meta',
  'core.keys.factory_env_lookup', 'core.keys.factory_env_assignment_format', 'core.keys.parse_bom_and_crlf', 'core.keys.parse_continuation', 'core.keys.parse_inline_comment_unquoted',
  'core.keys.parse_quoted_comment', 'core.keys.parse_export_and_spaces', 'core.keys.parse_unknown_names_kept', 'core.keys.factory_format_pattern', 'core.keys.factory_home_override',
]

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'factory-keys-'))
}

test('core.keys.default_path', () => {
  const root = tempDir()
  try {
    const file = keysFilePath({ env: {}, root })
    eq(file, path.join(root, DEFAULT_KEYS_FILE))
    ok(file.endsWith(path.join('factory', 'keys.env')))
  } finally { fs.rmSync(root, { recursive: true, force: true }) }
})

test('core.keys.override_path', () => {
  const root = tempDir()
  try {
    eq(keysFilePath({ env: { FACTORY_KEYS_FILE: 'geheim/keys.env' }, root }), path.resolve(root, 'geheim/keys.env'))
    const abs = path.join(os.tmpdir(), 'irgendwo', 'keys.env')
    eq(keysFilePath({ env: { FACTORY_KEYS_FILE: abs }, root }), abs)
    eq(keysFilePath({ env: { FACTORY_KEYS_FILE: '  ' }, root }), path.join(root, DEFAULT_KEYS_FILE))
  } finally { fs.rmSync(root, { recursive: true, force: true }) }
})

test('core.keys.parse_basic', () => {
  const parsed = parseKeys([
    '# Kommentar',
    '',
    'OPENAI_API_KEY="sk-eins"',
    "ANTHROPIC_API_KEY='sk-ant'",
    'export GEMINI_API_KEY=gem-1',
    'NVIDIA_API_KEYS=nv1, nv2',
    'OPENAI_API_KEY=sk-zwei',
    'LEER=',
  ].join('\n'))
  eq(parsed.OPENAI_API_KEY, ['sk-eins', 'sk-zwei'])
  eq(parsed.ANTHROPIC_API_KEY, ['sk-ant'])
  eq(parsed.GEMINI_API_KEY, ['gem-1'])
  eq(parsed.NVIDIA_API_KEYS, ['nv1', 'nv2'])
  eq(parsed.LEER, undefined)
  eq(parsed.__proto__, undefined)
})
test('core.keys.parse_malformed_line', () => {
  const error = throws(() => parseKeys('A=ok\nB=ok\nkaputtezeile_ohne_gleich', { file: '/x/keys.env' }), /Zeile 3/)
  includes(error.message, '/x/keys.env')
  notOk(error.message.includes('kaputtezeile_ohne_gleich'), 'Fehlermeldung darf Inhalt nicht wiederholen')
  throws(() => parseKeys('A="offen'), /Zeile 1/)
  throws(() => parseKeys('A=1\nB="x" extra'), /Zeile 2/)
})
test('core.keys.parse_bad_name', () => {
  const error = throws(() => parseKeys('GUT=1\n=wert'), /Zeile 2/)
  includes(error.message, 'Name')
  throws(() => parseKeys('mit leerzeichen=1'), /Zeile 1/)
  throws(() => parseKeys('1ZAHL=1'), /Zeile 1/)
})
test('core.keys.missing_file', () => {
  const dir = tempDir()
  const file = path.join(dir, 'fehlt.env')
  eq(getKeyValues('OPENAI_API_KEY', { env: {}, root: dir, file }), [])
  const meta = keyMeta({ env: {}, root: dir, file })
  eq(meta.file, file)
  eq(meta.exists, false)
  eq(meta.names, [])
  fs.rmSync(dir, { recursive: true, force: true })
})

test('core.keys.hot_reload', () => {
  const dir = tempDir()
  const file = path.join(dir, 'keys.env')
  fs.writeFileSync(file, 'OPENAI_API_KEY=alt\n')
  const env = { FACTORY_KEYS_FILE: file }
  eq(getKeyValues('OPENAI_API_KEY', { env, root: dir }), ['alt'])
  fs.writeFileSync(file, 'OPENAI_API_KEY=neu\n')
  eq(getKeyValues('OPENAI_API_KEY', { env, root: dir }), ['neu'])
  fs.appendFileSync(file, 'OPENAI_API_KEY=neu2\n')
  eq(getKeyValues('OPENAI_API_KEY', { env, root: dir }), ['neu', 'neu2'])
  fs.rmSync(dir, { recursive: true, force: true })
})
test('core.keys.env_wins', () => {
  const dir = tempDir()
  const file = path.join(dir, 'keys.env')
  fs.writeFileSync(file, 'TOKEN=datei-eins,datei-zwei\nANDERER=bleibt\n')
  const env = { FACTORY_KEYS_FILE: file, TOKEN: 'env-wert' }
  eq(getKeyValues('TOKEN', { env, root: dir }), ['env-wert'])
  eq(getKeyValues('ANDERER', { env, root: dir }), ['bleibt'])
  const meta = keyMeta({ env, root: dir })
  const token = meta.names.find((entry) => entry.name === 'TOKEN')
  eq(token.count, 1)
  eq(token.sources, { env: 1, file: 2 })
  fs.rmSync(dir, { recursive: true, force: true })
})

test('core.keys.meta_no_values', () => {
  const dir = tempDir()
  const file = path.join(dir, 'keys.env')
  fs.writeFileSync(file, 'OPENAI_API_KEY=sk-streng-geheim\nOPENAI_API_KEY=sk-noch-geheimer\nGROQ_API_KEY=gsk_xyz\n')
  const meta = keyMeta({ env: { FACTORY_KEYS_FILE: file }, root: dir })
  eq(meta.exists, true)
  const openai = meta.names.find((entry) => entry.name === 'OPENAI_API_KEY')
  eq(openai.count, 2)
  eq(openai.sources, { env: 0, file: 2 })
  ok(meta.names.every((entry) => Object.keys(entry).sort().join(',') === 'count,name,sources'))
  const dump = JSON.stringify(meta)
  notOk(dump.includes('sk-streng-geheim'), 'Metadaten duerfen keine Werte enthalten')
  notOk(dump.includes('sk-noch-geheimer'))
  notOk(dump.includes('gsk_xyz'))
  fs.rmSync(dir, { recursive: true, force: true })
})
test('core.keys.invalid_name_rejected', () => {
  throws(() => getKeyValues('', { env: {}, root: os.tmpdir() }), /Schluesselname/)
  throws(() => getKeyValues('A;DROP', { env: {}, root: os.tmpdir() }), /Schluesselname/)
  throws(() => getKeyValues(42, { env: {}, root: os.tmpdir() }), /Schluesselname/)
})

test('core.keys.root_env_fallback', () => {
  const dir = tempDir()
  const rootEnv = path.join(dir, '.env')
  fs.writeFileSync(rootEnv, 'OPENAI_API_KEY=wurzel\n')
  eq(keysFilePath({ env: {}, root: dir }), rootEnv)
  eq(getKeyValues('OPENAI_API_KEY', { env: {}, root: dir }), ['wurzel'])
  fs.mkdirSync(path.join(dir, 'factory'))
  fs.writeFileSync(path.join(dir, 'factory', 'keys.env'), 'OPENAI_API_KEY=haupt\n')
  eq(keysFilePath({ env: {}, root: dir }), path.join(dir, 'factory', 'keys.env'))
  eq(getKeyValues('OPENAI_API_KEY', { env: {}, root: dir }), ['haupt'])
  fs.rmSync(dir, { recursive: true, force: true })
})

test('core.keys.dump_freetext_prefixes', () => {
  const dir = tempDir(), rootEnv = path.join(dir, '.env')
  fs.writeFileSync(rootEnv, [
    '# Notizblock',
    'OpenRouter frei: sk-or-v1-aaaabbbbcccc, sk-or-v1-ddddeeeeffff',
    'sk-pro-1234567890abcdef',
    'NVIDIA Pool nvapi-abcdefghijklmnop nvapi-abcdefghijklmnop',
    'Agnes sk-lnv-1234567890abcdef',
    'Fremd: sk-6b-abcdefghijklmnop zlai-abcdefghijklmnop sk_abcdefghijklmnop',
    'kurz nvapi-123',
    'Notiz ohne Key',
  ].join('\n'))
  const env = { FACTORY_KEYS_FILE: rootEnv }
  eq(getKeyValues('OPENROUTER_API_KEY', { env, root: dir }), [
    'sk-or-v1-aaaabbbbcccc', 'sk-or-v1-ddddeeeeffff', 'sk-pro-1234567890abcdef',
  ])
  eq(getKeyValues('NVIDIA_API_KEY', { env, root: dir }), ['nvapi-abcdefghijklmnop'])
  eq(getKeyValues('AGNES_API_KEY', { env, root: dir }), ['sk-lnv-1234567890abcdef'])
  eq(getKeyValues('GEMINI_API_KEY', { env, root: dir }), [])
  for (const name of ['NINEROUTER_GATEWAY_KEY', 'ZEROLIMIT_API_KEY', 'ELEVENLABS_API_KEY']) {
    eq(getKeyValues(name, { env, root: dir }), [], `${name}: Fremdprefix wird nicht geroutet`)
  }
  fs.rmSync(dir, { recursive: true, force: true })
})
test('core.keys.dump_explicit_wins', () => {
  const dir = tempDir(), file = path.join(dir, 'keys.env')
  fs.writeFileSync(file, [
    'OPENROUTER_API_KEY=sk-explizit-123456',
    'Notiz: nvapi-abcdefghijklmnop und sk-or-abcdefghijklmnop',
    'NVIDIA_API_KEY="nv-aus-zeile"',
  ].join('\n'))
  const env = { FACTORY_KEYS_FILE: file }
  eq(getKeyValues('OPENROUTER_API_KEY', { env, root: dir }), ['sk-explizit-123456'])
  eq(getKeyValues('NVIDIA_API_KEY', { env, root: dir }), ['nv-aus-zeile'])
  fs.writeFileSync(file, 'OPENROUTER_API_KEY="offen\nnvapi-abcdefghijklmnop\n')
  throws(() => getKeyValues('OPENROUTER_API_KEY', { env, root: dir }), /Anfuehrungszeichen/)
  fs.writeFileSync(file, '=wert\nnvapi-abcdefghijklmnop\n')
  throws(() => getKeyValues('OPENROUTER_API_KEY', { env, root: dir }), /Name/)
  fs.rmSync(dir, { recursive: true, force: true })
})

test('core.keys.dump_bounds_and_meta', () => {
  const dir = tempDir(), file = path.join(dir, '.env')
  const tokens = Array.from({ length: 12 }, (_, index) => `nvapi-token-${String(index).padStart(4, '0')}`)
  fs.writeFileSync(file, `NVIDIA Dump: ${tokens.join(' ')}\nFreitext ohne Schluessel\n`)
  const env = { FACTORY_KEYS_FILE: file }
  const values = getKeyValues('NVIDIA_API_KEY', { env, root: dir })
  eq(values.length, 10)
  eq(values[0], 'nvapi-token-0000')
  eq(values[9], 'nvapi-token-0009')
  const meta = keyMeta({ env, root: dir })
  const entry = meta.names.find((item) => item.name === 'NVIDIA_API_KEY')
  eq(entry.count, 10)
  eq(entry.sources, { env: 0, file: 10 })
  notOk(JSON.stringify(meta).includes('nvapi-token-0000'))
  fs.writeFileSync(file, 'Nur Notizen ohne Schluessel\n')
  eq(getKeyValues('NVIDIA_API_KEY', { env, root: dir }), [])
  eq(keyMeta({ env, root: dir }).names, [])
  fs.rmSync(dir, { recursive: true, force: true })
})
test('core.keys.factory_env_lookup', () => {
  const dir = tempDir()
  fs.mkdirSync(path.join(dir, 'factory'))
  const factoryEnv = path.join(dir, 'factory', '.env')
  fs.writeFileSync(factoryEnv, '# Notiz\nNVIDIA_API_KEY=nv-test-123456\n')
  eq(keysFilePath({ env: {}, root: dir }), factoryEnv)
  eq(getKeyValues('NVIDIA_API_KEY', { env: {}, root: dir }), ['nv-test-123456'])
  const meta = keyMeta({ env: {}, root: dir })
  eq(meta.file, factoryEnv)
  eq(meta.exists, true)
  eq(meta.names.map((entry) => [entry.name, entry.count]), [['NVIDIA_API_KEY', 1]])
  fs.writeFileSync(path.join(dir, '.env'), 'NVIDIA_API_KEY=wurzel\n')
  eq(keysFilePath({ env: {}, root: dir }), factoryEnv)
  eq(getKeyValues('NVIDIA_API_KEY', { env: {}, root: dir }), ['nv-test-123456'])
  fs.writeFileSync(path.join(dir, 'factory', 'keys.env'), 'NVIDIA_API_KEY=haupt\n')
  eq(keysFilePath({ env: {}, root: dir }), path.join(dir, 'factory', 'keys.env'))
  eq(getKeyValues('NVIDIA_API_KEY', { env: {}, root: dir }), ['haupt'])
  const custom = path.join(dir, 'eigene.env')
  fs.writeFileSync(custom, 'NVIDIA_API_KEY=eigen\n')
  const env = { FACTORY_KEYS_FILE: custom }
  eq(keysFilePath({ env, root: dir }), custom)
  eq(getKeyValues('NVIDIA_API_KEY', { env, root: dir }), ['eigen'])
  fs.rmSync(dir, { recursive: true, force: true })
})

test('core.keys.factory_env_assignment_format', () => {
  const dir = tempDir()
  const file = path.join(dir, '.env')
  fs.writeFileSync(file, [
    '# Notizblock: freie Hinweise ohne Gleichheitszeichen',
    '# Abschnitt: Anbieter',
    '',
    'OPENROUTER_API_KEY=sk-or-test-1234567890',
    'OPENROUTER_API_KEY_2=sk-or-test-0987654321',
    'NVIDIA_API_KEY= nvapi-test-1234567890 ',
    'AGNES_API_KEY=sk-lnv-test-1234567890',
    'AGNES_API_KEY_2=sk-lnv-test-0987654321',
    '',
  ].join('\n'))
  const entries = readKeysFile(file)
  eq(Object.keys(entries).sort(), [
    'AGNES_API_KEY', 'AGNES_API_KEY_2', 'NVIDIA_API_KEY', 'OPENROUTER_API_KEY', 'OPENROUTER_API_KEY_2',
  ])
  eq(getKeyValues('OPENROUTER_API_KEY_2', { env: {}, root: dir, file }), ['sk-or-test-0987654321'])
  eq(getKeyValues('NVIDIA_API_KEY', { env: {}, root: dir, file }), ['nvapi-test-1234567890'])
  eq(entries.NVIDIA_API_KEY.length, 1)
  fs.writeFileSync(file, '# nvapi-test-1234567890\n# OPENROUTER_API_KEY=sk-or-test-1234567890\n')
  eq(readKeysFile(file).OPENROUTER_API_KEY, undefined)
  eq(getKeyValues('NVIDIA_API_KEY', { env: {}, root: dir, file }), [])
  fs.writeFileSync(file, 'NVIDIA_API_KEY="offen\n')
  throws(() => readKeysFile(file), /Anfuehrungszeichen/)
  fs.rmSync(dir, { recursive: true, force: true })
})
test('core.keys.parse_bom_and_crlf', () => {
  const strict = parseKeys('\uFEFFERSTER=wert-eins\r\nZWEITER=wert-zwei\r\n', { file: 'bom.env' })
  eq(strict.ERSTER, ['wert-eins'])
  eq(strict.ZWEITER, ['wert-zwei'])
  const loose = parseKeys('\uFEFF# Kopf\nNVIDIA_API_KEY=wert-dump-1234567890\n', { file: 'bom.env', loose: true })
  eq(loose.NVIDIA_API_KEY, ['wert-dump-1234567890'])
})

test('core.keys.parse_continuation', () => {
  const parsed = parseKeys([
    'LISTE=wert-eins,\\',
    '   wert-zwei,\\',
    '   wert-drei',
    'TEIL=anfang\\',
    '  ende',
    '# Kommentar endet mit Backslash \\',
    'DANACH=wert-vier',
  ].join('\n'))
  eq(parsed.LISTE, ['wert-eins', 'wert-zwei', 'wert-drei'])
  eq(parsed.TEIL, ['anfangende'])
  eq(parsed.DANACH, ['wert-vier'])
  const error = throws(() => parseKeys('A=wert\\\nB=wert\nkaputt', { file: 'x.env' }), /Zeile 3/)
  includes(error.message, 'erwartet NAME=wert')
})

test('core.keys.parse_inline_comment_unquoted', () => {
  const parsed = parseKeys([
    'EINS=wert-eins # freier Hinweis',
    'ZWEI=a#b',
    'DREI=wert-zwei, wert-drei # Liste',
    'VIER= # nur Kommentar',
    'FUENF=wert-vier#ohne-leerzeichen',
  ].join('\n'))
  eq(parsed.EINS, ['wert-eins'])
  eq(parsed.ZWEI, ['a#b'])
  eq(parsed.DREI, ['wert-zwei', 'wert-drei'])
  eq(parsed.VIER, undefined)
  eq(parsed.FUENF, ['wert-vier#ohne-leerzeichen'])
})
test('core.keys.parse_quoted_comment', () => {
  const parsed = parseKeys([
    'EINS="wert-eins" # Hinweis',
    "ZWEI='wert-zwei'   ",
  ].join('\n'))
  eq(parsed.EINS, ['wert-eins'])
  eq(parsed.ZWEI, ['wert-zwei'])
  throws(() => parseKeys('A=1\nB="x" muell'), /Zeile 2/)
  throws(() => parseKeys('DREI="wert,drei"#direkt'), /Anfuehrungszeichen/)
  throws(() => parseKeys('A="offen # Kommentar'), /Anfuehrungszeichen/)
})

test('core.keys.parse_export_and_spaces', () => {
  const parsed = parseKeys('export  EINS = wert-eins\n  ZWEI=wert-zwei  \n')
  eq(parsed.EINS, ['wert-eins'])
  eq(parsed.ZWEI, ['wert-zwei'])
})

test('core.keys.parse_unknown_names_kept', () => {
  const text = 'GITHUB_PAT=wert-fremd-01\nUNBEKANNTES_FELD=wert-fremd-02\nNVIDIA_API_KEY=wert-bekannt-03\n'
  const strict = parseKeys(text, { file: 'fremd.env' })
  eq(strict.GITHUB_PAT, ['wert-fremd-01'])
  eq(strict.UNBEKANNTES_FELD, ['wert-fremd-02'])
  const dir = tempDir()
  fs.writeFileSync(path.join(dir, 'keys.env'), text)
  const meta = keyMeta({ env: {}, root: dir, file: path.join(dir, 'keys.env') })
  const names = meta.names.map((entry) => entry.name)
  ok(names.includes('GITHUB_PAT') && names.includes('UNBEKANNTES_FELD'))
  ok(meta.names.every((entry) => entry.count === 1))
  notOk(JSON.stringify(meta).includes('wert-fremd-01')); fs.rmSync(dir, { recursive: true, force: true })
})

test('core.keys.factory_format_pattern', () => {
  const names = ['AGNES_API_KEY', 'AGNES_API_KEY_2', 'CCR_GROK_CLI_API_KEY', 'CCR_KEY_LOCAL_GATEWAY', 'CCR_KEY_PROFILE_CLAUDE_CODE_2',
    'CCR_KEY_PROFILE_CLAUDE_DESIGN', 'CCR_KEY_PROFILE_CODEX', 'CCR_KEY_PROFILE_GROK_CLI', 'CCR_NVIDIA_API_KEY', 'CLOUDFLARE_API_KEY',
    'DSH_CREDENTIAL_SECRET', 'ELEVENLABS_API_KEY', 'EXA_API_KEY', 'GITHUB_PAT', 'LIGHTRAG_TOKEN_SECRET', 'NINEROUTER_CLI_SECRET',
    'NINEROUTER_GATEWAY_KEY', 'NINEROUTER_JWT_SECRET', 'NVIDIA_API_KEY', 'NVIDIA_API_KEY_2', 'OPENCODE_SERVICE_PASSWORD',
    'OPENROUTER_API_KEY', 'OPENROUTER_API_KEY_2', 'REMOTE9_EXT_RELAY_TOKEN', 'REMOTE9_MCP_TOKEN', 'REMOTE9_MCP_TOKEN_2', 'ZEROLIMIT_API_KEY']
  const lines = ['# synthetisches Muster: Kommentare, Leerzeilen, schlichte NAME=wert-Zeilen']
  names.forEach((name, index) => {
    if (index % 5 === 0) lines.push('', `# Abschnitt ${Math.floor(index / 5) + 1}`, '')
    lines.push(`${name}=fixture-wert-${String(index + 1).padStart(2, '0')}`)
  })
  const text = lines.join('\n') + '\n'
  const strict = parseKeys(text, { file: 'muster/.env' })
  eq(Object.keys(strict).sort(), names.slice().sort())
  ok(names.every((name, index) => strict[name][0] === `fixture-wert-${String(index + 1).padStart(2, '0')}`))
  const dir = tempDir()
  fs.mkdirSync(path.join(dir, 'factory'))
  fs.writeFileSync(path.join(dir, 'factory', '.env'), text)
  const loose = readKeysFile(path.join(dir, 'factory', '.env'))
  eq(Object.keys(loose).sort(), names.slice().sort())
  const meta = keyMeta({ env: {}, root: dir })
  eq(meta.names.length, 27)
  ok(meta.names.every((entry) => entry.count === 1))
  eq(getKeyValues('CCR_KEY_LOCAL_GATEWAY', { env: {}, root: dir }), ['fixture-wert-04'])
  notOk(JSON.stringify(meta).includes('fixture-wert-')), fs.rmSync(dir, { recursive: true, force: true })
})
test('core.keys.factory_home_override', () => {
  const root = tempDir()
  const home = path.join(tempDir(), 'home')
  try {
    // Root-Keys duerfen bei gesetztem FACTORY_HOME nie gelesen werden.
    fs.mkdirSync(path.join(root, '.factory'), { recursive: true })
    fs.writeFileSync(path.join(root, '.factory', 'keys.env'), 'NVIDIA_API_KEY=STALE_ROOT\n')
    fs.mkdirSync(home, { recursive: true })
    fs.writeFileSync(path.join(home, 'keys.env'), 'NVIDIA_API_KEY=FROM_HOME\n')
    const env = { FACTORY_HOME: home }
    eq(keysFilePath({ env, root }), path.join(home, 'keys.env'))
    eq(getKeyValues('NVIDIA_API_KEY', { env, root }), ['FROM_HOME'])
    eq(keyMeta({ env, root }).file, path.join(home, 'keys.env'))
    // Relatives FACTORY_HOME wird gegen den Projektroot aufgeloest.
    const relHome = path.join(root, 'eigen', 'heim')
    fs.mkdirSync(relHome, { recursive: true })
    fs.writeFileSync(path.join(relHome, 'keys.env'), 'NVIDIA_API_KEY=REL_HOME\n')
    const relEnv = { FACTORY_HOME: 'eigen/heim' }
    eq(keysFilePath({ env: relEnv, root }), path.join(relHome, 'keys.env'))
    eq(getKeyValues('NVIDIA_API_KEY', { env: relEnv, root }), ['REL_HOME'])
    // Home ohne keys.env: normaler Fallback, nie die Root-.factory-Datei.
    fs.rmSync(path.join(home, 'keys.env'))
    eq(keysFilePath({ env, root }), path.join(root, DEFAULT_KEYS_FILE))
    eq(getKeyValues('NVIDIA_API_KEY', { env, root }), [])
    fs.mkdirSync(path.join(root, 'factory'), { recursive: true })
    fs.writeFileSync(path.join(root, 'factory', 'keys.env'), 'NVIDIA_API_KEY=AUS_FACTORY\n')
    eq(keysFilePath({ env, root }), path.join(root, 'factory', 'keys.env'))
    eq(getKeyValues('NVIDIA_API_KEY', { env, root }), ['AUS_FACTORY'])
    fs.rmSync(path.join(root, 'factory', 'keys.env'))
    eq(keysFilePath({ env, root }), path.join(root, DEFAULT_KEYS_FILE))
  } finally { fs.rmSync(root, { recursive: true, force: true }); fs.rmSync(path.dirname(home), { recursive: true, force: true }) }
})

test('core.keys.deleted_file_empty', () => {
  const dir = tempDir()
  const file = path.join(dir, 'keys.env')
  fs.writeFileSync(file, 'OPENAI_API_KEY=da\n')
  const env = { FACTORY_KEYS_FILE: file }
  eq(getKeyValues('OPENAI_API_KEY', { env, root: dir }), ['da'])
  fs.rmSync(file)
  eq(getKeyValues('OPENAI_API_KEY', { env, root: dir }), [])
  eq(keyMeta({ env, root: dir }).names, [])
  eq(readKeysFile(file).OPENAI_API_KEY, undefined)
  fs.rmSync(dir, { recursive: true, force: true })
})
