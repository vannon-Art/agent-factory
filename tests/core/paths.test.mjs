import { test, eq, ok, notOk, throws } from '../helpers/harness.mjs'
import {
  PathError, resolveWorkspacePath, isProtectedRead, isProtectedWrite, assertWritable,
} from '../../factory/core/paths.mjs'

export const required = [
  'core.paths.resolve_plain',
  'core.paths.resolve_nested_normalized',
  'core.paths.escape_rejected',
  'core.paths.absolute_rejected',
  'core.paths.windows_escape_rejected',
  'core.paths.null_byte_rejected',
  'core.paths.empty_rejected',
  'core.paths.protected_write_rejected',
  'core.paths.protected_read_rejected',
  'core.paths.protected_detection',
]

const failure = (fn, code) => {
  const error = throws(fn)
  ok(error instanceof PathError, `PathError erwartet, erhalten ${error?.name}`)
  eq(error.code, code)
  return error
}

test('core.paths.resolve_plain', () => {
  eq(resolveWorkspacePath('/ws', 'src/app.js'), 'src/app.js')
  eq(resolveWorkspacePath('/ws', 'README.md', { write: true }), 'README.md')
})

test('core.paths.resolve_nested_normalized', () => {
  eq(resolveWorkspacePath('/ws', './src/./app.js'), 'src/app.js')
  eq(resolveWorkspacePath('/ws', 'src/alt/../app.js'), 'src/app.js')
  eq(resolveWorkspacePath('/ws', 'src\\alt\\..\\app.js'), 'src/app.js')
})

test('core.paths.escape_rejected', () => {
  failure(() => resolveWorkspacePath('/ws', '../secret.txt'), 'path_escape')
  failure(() => resolveWorkspacePath('/ws', 'a/../../secret.txt'), 'path_escape')
  failure(() => resolveWorkspacePath('/ws', '..'), 'path_escape')
})

test('core.paths.absolute_rejected', () => {
  failure(() => resolveWorkspacePath('/ws', '/etc/passwd'), 'path_absolute')
  failure(() => resolveWorkspacePath('/ws', 'C:\\Windows\\system32'), 'path_absolute')
  failure(() => resolveWorkspacePath('/ws', '\\\\server\\share\\x'), 'path_absolute')
})

test('core.paths.windows_escape_rejected', () => {
  failure(() => resolveWorkspacePath('/ws', '..\\secret.txt'), 'path_escape')
  failure(() => resolveWorkspacePath('/ws', 'a\\..\\..\\secret.txt'), 'path_escape')
})

test('core.paths.null_byte_rejected', () => {
  failure(() => resolveWorkspacePath('/ws', 'src/app.js\0.txt'), 'path_invalid')
})

test('core.paths.empty_rejected', () => {
  failure(() => resolveWorkspacePath('/ws', ''), 'path_invalid')
  failure(() => resolveWorkspacePath('/ws', '   '), 'path_invalid')
  failure(() => resolveWorkspacePath('/ws', '.'), 'path_invalid')
  failure(() => resolveWorkspacePath('/ws', 42), 'path_invalid')
})

test('core.paths.protected_write_rejected', () => {
  for (const target of ['.git/config', '.githooks/pre-commit', '.env', 'factory/.env.local', 'factory/keys.env', 'config/keys.env', 'factory/secrets/key.txt']) {
    failure(() => resolveWorkspacePath('/ws', target, { write: true }), 'path_protected_write')
  }
  const error = failure(() => assertWritable('.git/HEAD'), 'path_protected_write')
  ok(/geschuetzt/i.test(error.message))
  ok(!isProtectedWrite('src/app.js'))
})

test('core.paths.protected_read_rejected', () => {
  for (const target of ['.git/config', '.githooks/pre-commit', '.env', 'factory/.env.local', 'factory/keys.env', 'config/keys.env', 'factory/secrets/key.txt',
    'KEYS.ENV', '.ENV', 'Factory/Secrets/key.txt', '.GIT/config', '.ENV.LOCAL']) {
    failure(() => resolveWorkspacePath('/ws', target), 'path_protected_read')
  }
  eq(resolveWorkspacePath('/ws', 'src/app.js'), 'src/app.js')
  ok(!isProtectedRead('src/app.js'))
  ok(isProtectedRead('.env'))
  ok(isProtectedRead('factory/keys.env'))
  ok(isProtectedRead('factory/secrets/token'))
  ok(isProtectedRead('.git/config'))
  ok(isProtectedRead('Factory/Keys.Env'), 'Gross-/Kleinschreibung schuetzt auch auf Windows')
})

test('core.paths.protected_detection', () => {
  ok(isProtectedWrite('.git/HEAD'))
  ok(isProtectedWrite('sub/.git/config'))
  ok(isProtectedWrite('.env'))
  ok(isProtectedWrite('factory/.env.example'))
  ok(isProtectedWrite('factory/keys.env'))
  ok(isProtectedWrite('factory/secrets/token'))
  ok(isProtectedWrite('factory/secrets'))
  notOk(isProtectedWrite('factory/gitignore.txt'))
  notOk(isProtectedWrite('docs/git/config.md'))
  notOk(isProtectedWrite('src/keys.json'))
  notOk(isProtectedWrite(''))
  notOk(isProtectedWrite(null))
})
