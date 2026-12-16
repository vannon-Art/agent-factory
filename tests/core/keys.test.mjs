// Pflichtfaelle fuer die eine Keys-Datei: Parser, Hot-Reload, Vorrang,
// Metadaten ohne Werte.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test, eq, ok, notOk, throws, includes } from '../helpers/harness.mjs'
import {
  DEFAULT_KEYS_FILE,
  keysFilePath,
  parseKeys,
  readKeysFile,
  getKeyValues,
  keyMeta,
} from '../../factory/core/keys.mjs'

export const required = [
  'core.keys.default_path',
  'core.keys.override_path',
  'core.keys.parse_basic',
  'core.keys.parse_malformed_line',
  'core.keys.parse_bad_name',
  'core.keys.missing_file',
  'core.keys.hot_reload',
  'core.keys.env_wins',
  'core.keys.meta_no_values',
  'core.keys.invalid_name_rejected',
  'core.keys.deleted_file_empty',
  'core.keys.root_env_fallback',
  'core.keys.dump_freetext_prefixes',
  'core.keys.dump_explicit_wins',
  'core.keys.dump_bounds_and_meta',
  'core.keys.factory_env_lookup',
  'core.keys.factory_env_assignment_format',
]

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'factory-keys-'))
}

test('core.keys.default_path', () => {
  const file = keysFilePath({ env: {}, root: '/tmp/projekt' })
  eq(file, path.join('/tmp/projekt', DEFAULT_KEYS_FILE))
  ok(file.endsWith(path.join('factory', 'keys.env')))
})

test('core.keys.override_path', () => {
  eq(
    keysFilePath({ env: { FACTORY_KEYS_FILE: 'geheim/keys.env' }, root: '/tmp/projekt' }),
    path.join('/tmp/projekt', 'geheim/keys.env'),
  )
  const abs = path.join(os.tmpdir(), 'irgendwo', 'keys.env')
  eq(keysFilePath({ env: { FACTORY_KEYS_FILE: abs }, root: '/tmp/projekt' }), abs)
  eq(
    keysFilePath({ env: { FACTORY_KEYS_FILE: '  ' }, root: '/tmp/projekt' }),
    path.join('/tmp/projekt', DEFAULT_KEYS_FILE),
  )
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
  const dir = tempDir()
  const rootEnv = path.join(dir, '.env')
  fs.writeFileSync(rootEnv, [
    '# Notizblock',
    'OpenRouter frei: sk-or-v1-aaaabbbbcccc, sk-or-v1-ddddeeeeffff',
    'sk-pro-1234567890abcdef',
    'NVIDIA Pool nvapi-abcdefghijklmnop nvapi-abcdefghijklmnop',
    'Agnes sk-lnv-1234567890abcdef',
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
  fs.rmSync(dir, { recursive: true, force: true })
})

test('core.keys.dump_explicit_wins', () => {
  const dir = tempDir()
  const file = path.join(dir, 'keys.env')
  fs.writeFileSync(file, [
    'OPENROUTER_API_KEY=sk-explizit-123456',
    'Notiz: nvapi-abcdefghijklmnop und zlai-abcdefghijklmnop',
    'NVIDIA_API_KEY="nv-aus-zeile"',
  ].join('\n'))
  const env = { FACTORY_KEYS_FILE: file }
  eq(getKeyValues('OPENROUTER_API_KEY', { env, root: dir }), ['sk-explizit-123456'])
  eq(getKeyValues('NVIDIA_API_KEY', { env, root: dir }), ['nv-aus-zeile'])
  eq(getKeyValues('ZEROLIMIT_API_KEY', { env, root: dir }), ['zlai-abcdefghijklmnop'])
  fs.writeFileSync(file, 'OPENROUTER_API_KEY="offen\nnvapi-abcdefghijklmnop\n')
  throws(() => getKeyValues('OPENROUTER_API_KEY', { env, root: dir }), /Anfuehrungszeichen/)
  fs.writeFileSync(file, '=wert\nnvapi-abcdefghijklmnop\n')
  throws(() => getKeyValues('OPENROUTER_API_KEY', { env, root: dir }), /Name/)
  fs.rmSync(dir, { recursive: true, force: true })
})

test('core.keys.dump_bounds_and_meta', () => {
  const dir = tempDir()
  const file = path.join(dir, '.env')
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
