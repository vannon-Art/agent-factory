// Pflichtfaelle fuer Workspace und Werkzeuge: Textbaum, Schutzpfade,
// Werkzeug-JSON, Modell-Feedback statt Absturz bei Pfadfehlern.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test, eq, ok, notOk, throws, includes } from '../helpers/harness.mjs'
import { createWorkspace } from '../../factory/runtime/workspace.mjs'
import { createToolRunner, toolDefinitions } from '../../factory/runtime/tools.mjs'

export const required = [
  'runtime.workspace.root_required',
  'runtime.workspace.write_read_list',
  'runtime.workspace.protected_write',
  'runtime.workspace.protected_read',
  'runtime.workspace.path_escape',
  'runtime.workspace.symlink_escape_blocked',
  'runtime.workspace.tree_filters',
  'runtime.tools.definitions',
  'runtime.tools.write_read_list',
  'runtime.tools.path_error_feedback',
  'runtime.tools.unknown_tool',
  'runtime.tools.bad_args',
  'runtime.tools.missing_content',
  'runtime.tools.runner_requires_workspace',
  'runtime.tools.write_role_guard',
  'runtime.tools.editor_and_unknown_roles',
]

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'factory-ws-'))
}

test('runtime.workspace.root_required', () => {
  throws(() => createWorkspace({ root: '' }), /Workspace-Root/)
  throws(() => createWorkspace({}), /Workspace-Root/)
})

test('runtime.workspace.write_read_list', () => {
  const dir = tempDir()
  const ws = createWorkspace({ root: dir })
  eq(ws.readTree(), {})
  const clean = ws.write('src/app.mjs', 'export const x = 1\n')
  eq(clean, 'src/app.mjs')
  eq(ws.read('src/app.mjs'), 'export const x = 1\n')
  eq(ws.readTree(), { 'src/app.mjs': 'export const x = 1\n' })
  eq(ws.list(), ['src/app.mjs'])
  ws.write('docs/leer.txt', '')
  includes(ws.list(), 'docs/leer.txt')
  fs.rmSync(dir, { recursive: true, force: true })
})

test('runtime.workspace.protected_write', () => {
  const dir = tempDir()
  const ws = createWorkspace({ root: dir })
  for (const rel of ['.env', 'factory/keys.env', 'factory/secrets/key.txt', '.git/config']) {
    const error = throws(() => ws.write(rel, 'geheim'), /schreibgeschuetzt/)
    eq(error.code, 'path_protected_write')
  }
  notOk(fs.existsSync(path.join(dir, '.env')), 'geschuetzte Datei wurde nicht angelegt')
  fs.rmSync(dir, { recursive: true, force: true })
})

test('runtime.workspace.protected_read', () => {
  const dir = tempDir()
  const ws = createWorkspace({ root: dir })
  const secrets = {
    '.env': 'SECRET_TOKEN=geheim',
    'factory/keys.env': 'NVIDIA_API_KEY=geheim',
    'factory/secrets/key.txt': 'geheim',
    '.git/config': '[remote] token=geheim',
  }
  for (const [rel, content] of Object.entries(secrets)) {
    const abs = path.join(dir, rel)
    fs.mkdirSync(path.dirname(abs), { recursive: true })
    fs.writeFileSync(abs, content)
  }
  for (const rel of Object.keys(secrets)) {
    const error = throws(() => ws.read(rel), /lesegeschuetzt/)
    eq(error.code, 'path_protected_read')
  }
  const tools = createToolRunner({ workspace: ws })
  for (const rel of Object.keys(secrets)) {
    const raw = tools.execute('read_file', { path: rel })
    notOk(raw.includes('geheim'), 'Geheimnis darf nicht im Werkzeugergebnis landen')
    const result = JSON.parse(raw)
    eq(result.code, 'path_protected_read')
    ok(typeof result.error === 'string' && result.error.length > 0)
  }
  eq(ws.readTree(), {})
  ws.write('normal.txt', 'sichtbar')
  eq(ws.read('normal.txt'), 'sichtbar')
  fs.rmSync(dir, { recursive: true, force: true })
})

test('runtime.workspace.path_escape', () => {
  const dir = tempDir()
  const ws = createWorkspace({ root: dir })
  eq(throws(() => ws.write('../ausbruch.txt', 'x'), /verlaesst/).code, 'path_escape')
  eq(throws(() => ws.read('../irgendwo'), /verlaesst/).code, 'path_escape')
  eq(throws(() => ws.write('/tmp/absolut.txt', 'x'), /absoluter Pfad/).code, 'path_absolute')
  fs.rmSync(dir, { recursive: true, force: true })
})

test('runtime.workspace.symlink_escape_blocked', () => {
  const base = tempDir()
  const dir = path.join(base, 'workspace')
  const outside = path.join(base, 'aussen')
  fs.mkdirSync(dir, { recursive: true })
  fs.mkdirSync(outside, { recursive: true })
  fs.writeFileSync(path.join(outside, 'geheim.txt'), 'fremd')
  const linkType = process.platform === 'win32' ? 'junction' : 'dir'
  fs.symlinkSync(outside, path.join(dir, 'ausgang'), linkType)
  fs.symlinkSync(path.join(outside, 'geheim.txt'), path.join(dir, 'datei-link.txt'), 'file')
  const ws = createWorkspace({ root: dir })
  try {
    const readError = throws(() => ws.read('ausgang/geheim.txt'), /Symlink/)
    eq(readError.code, 'path_escape')
    const writeError = throws(() => ws.write('ausgang/neu.txt', 'x'), /Symlink/)
    eq(writeError.code, 'path_escape')
    notOk(fs.existsSync(path.join(outside, 'neu.txt')), 'nichts ausserhalb geschrieben')
    const fileRead = throws(() => ws.read('datei-link.txt'), /Symlink/)
    eq(fileRead.code, 'path_escape')
    throws(() => ws.write('datei-link.txt', 'x'), /Symlink/)
    eq(fs.readFileSync(path.join(outside, 'geheim.txt'), 'utf8'), 'fremd')
    eq(ws.write('tief/innen/ok.txt', 'innen'), 'tief/innen/ok.txt')
    eq(ws.read('tief/innen/ok.txt'), 'innen')
  } finally {
    fs.rmSync(base, { recursive: true, force: true })
  }
})

test('runtime.workspace.tree_filters', () => {
  const dir = tempDir()
  const write = (rel, content) => {
    const file = path.join(dir, rel)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, content)
  }
  write('ok.txt', 'sichtbar')
  write('src/nested.mjs', 'export const y = 2\n')
  write('.git/config', 'geheim')
  write('node_modules/pkg/index.js', 'module.exports = 1')
  write('.freebuff/context/notiz.md', 'privat')
  write('.env', 'KEY=wert')
  write('factory/keys.env', 'KEY=wert')
  write('factory/secrets/s.txt', 'geheim')
  write('factory/data/factory.db', 'db')
  write('factory/state/x.json', '{}')
  write('sub/ui-dist/app.js', 'bundle')
  write('bin/blob.bin', Buffer.from([0, 1, 2, 3]))
  write('gross.txt', 'x'.repeat(300 * 1024))
  const tree = createWorkspace({ root: dir }).readTree()
  eq(Object.keys(tree).sort(), ['ok.txt', 'src/nested.mjs'])
  eq(tree['ok.txt'], 'sichtbar')
  fs.rmSync(dir, { recursive: true, force: true })
})

test('runtime.tools.definitions', () => {
  const defs = toolDefinitions()
  eq(defs.map((entry) => entry.function.name), ['list_files', 'read_file', 'write_file'])
  ok(defs.every((entry) => entry.type === 'function'))
  eq(defs[2].function.parameters.required, ['path', 'content'])
})

test('runtime.tools.write_read_list', () => {
  const dir = tempDir()
  const tools = createToolRunner({ workspace: createWorkspace({ root: dir }) })
  const written = JSON.parse(tools.execute('write_file', JSON.stringify({ path: 'a/b.txt', content: 'neu' })))
  eq(written, { path: 'a/b.txt', written: true })
  eq(JSON.parse(tools.execute('read_file', { path: 'a/b.txt' })), { path: 'a/b.txt', content: 'neu' })
  eq(JSON.parse(tools.execute('list_files', '')), { files: ['a/b.txt'] })
  fs.rmSync(dir, { recursive: true, force: true })
})

test('runtime.tools.path_error_feedback', () => {
  const dir = tempDir()
  const ws = createWorkspace({ root: dir })
  ws.write('da.txt', 'inhalt')
  const tools = createToolRunner({ workspace: ws })
  const protectedResult = JSON.parse(tools.execute('write_file', { path: '.env', content: 'x' }))
  eq(protectedResult.code, 'path_protected_write')
  ok(typeof protectedResult.error === 'string' && protectedResult.error.length > 0)
  const escapeResult = JSON.parse(tools.execute('read_file', { path: '../raus' }))
  eq(escapeResult.code, 'path_escape')
  const missingResult = JSON.parse(tools.execute('read_file', { path: 'fehlt.txt' }))
  eq(missingResult.code, 'tool_failed')
  ok(typeof missingResult.error === 'string')
  fs.rmSync(dir, { recursive: true, force: true })
})

test('runtime.tools.unknown_tool', () => {
  const tools = createToolRunner({ workspace: createWorkspace({ root: tempDir() }) })
  const error = throws(() => tools.execute('rm_rf', '{}'), /unbekannt/)
  eq(error.code, 'tool_unknown')
})

test('runtime.tools.bad_args', () => {
  const dir = tempDir()
  const tools = createToolRunner({ workspace: createWorkspace({ root: dir }) })
  eq(throws(() => tools.execute('read_file', '{kaputt'), /JSON/).code, 'tool_failed')
  eq(throws(() => tools.execute('read_file', '[1,2]'), /Objekt/).code, 'tool_failed')
  eq(throws(() => tools.execute('list_files', '42'), /Objekt/).code, 'tool_failed')
  fs.rmSync(dir, { recursive: true, force: true })
})

test('runtime.tools.missing_content', () => {
  const dir = tempDir()
  const tools = createToolRunner({ workspace: createWorkspace({ root: dir }) })
  eq(throws(() => tools.execute('write_file', '{"path":"x.txt"}'), /content/).code, 'tool_failed')
  notOk(fs.existsSync(path.join(dir, 'x.txt')))
  fs.rmSync(dir, { recursive: true, force: true })
})

test('runtime.tools.runner_requires_workspace', () => {
  eq(throws(() => createToolRunner({}), /Workspace/).code, 'runtime_error')
})

test('runtime.tools.write_role_guard', () => {
  const dir = tempDir()
  const ws = createWorkspace({ root: dir })
  ws.write('app.txt', 'alt\n')
  const readOnly = createToolRunner({ workspace: ws, role: 'crosscheck' })
  eq(readOnly.definitions.map((entry) => entry.function.name), ['list_files', 'read_file'])
  eq(toolDefinitions({ canWrite: false }).map((entry) => entry.function.name), ['list_files', 'read_file'])
  const error = throws(() => readOnly.execute('write_file', { path: 'app.txt', content: 'neu\n' }), /Schreibrecht/)
  eq(error.code, 'tool_forbidden')
  eq(ws.read('app.txt'), 'alt\n')
  eq(JSON.parse(readOnly.execute('read_file', { path: 'app.txt' })).content, 'alt\n')
  fs.rmSync(dir, { recursive: true, force: true })
})

test('runtime.tools.editor_and_unknown_roles', () => {
  const dir = tempDir()
  const ws = createWorkspace({ root: dir })
  const editor = createToolRunner({ workspace: ws, role: 'editor' })
  eq(editor.definitions.map((entry) => entry.function.name), ['list_files', 'read_file', 'write_file'])
  eq(JSON.parse(editor.execute('write_file', { path: 'a.txt', content: 'x' })), { path: 'a.txt', written: true })
  const unknown = createToolRunner({ workspace: ws, role: 'test-agent' })
  notOk(unknown.definitions.some((entry) => entry.function.name === 'write_file'))
  eq(throws(() => unknown.execute('write_file', { path: 'b.txt', content: 'y' }), /Schreibrecht/).code, 'tool_forbidden')
  notOk(fs.existsSync(path.join(dir, 'b.txt')))
  fs.rmSync(dir, { recursive: true, force: true })
})
