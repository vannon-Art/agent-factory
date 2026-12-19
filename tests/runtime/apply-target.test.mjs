// Pflichtfaelle fuer das getrennte Anwendungsziel: Lookup-Reihenfolge,
// Trennung vom Agenten-Workspace (auch ueber Symlinks) und Zielstatus.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test, eq, ok, throws } from '../helpers/harness.mjs'
import {
  APPLY_DIR_ENV,
  DEFAULT_APPLY_DIR,
  applyTargetStatus,
  assertSeparateTarget,
  resolveApplyDir,
  targetLabel,
} from '../../factory/runtime/apply-target.mjs'

export const required = [
  'runtime.apply_target.resolve_precedence',
  'runtime.apply_target.separate_guard',
  'runtime.apply_target.status_and_label',
  'runtime.apply_target.follows_factory_home',
]

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'factory-target-'))

test('runtime.apply_target.resolve_precedence', () => {
  const root = tmp()
  eq(APPLY_DIR_ENV, 'FACTORY_APPLY_DIR')
  eq(DEFAULT_APPLY_DIR, '.factory/targets/default')
  eq(resolveApplyDir({ root, env: {} }), path.join(root, '.factory', 'targets', 'default'))
  eq(resolveApplyDir({ root, env: { FACTORY_APPLY_DIR: 'ziel/relativ' } }), path.join(root, 'ziel', 'relativ'))
  const abs = path.join(root, 'absolut', 'ziel')
  eq(resolveApplyDir({ root, env: { FACTORY_APPLY_DIR: abs } }), abs)
  // Explizites applyDir schlaegt die Umgebung; leere Werte fallen zurueck.
  eq(resolveApplyDir({ root, env: { FACTORY_APPLY_DIR: 'aus-env' }, applyDir: 'aus-param' }), path.join(root, 'aus-param'))
  eq(resolveApplyDir({ root, env: { FACTORY_APPLY_DIR: 'aus-env' }, applyDir: '   ' }), path.join(root, 'aus-env'))
  eq(resolveApplyDir({ root, env: { FACTORY_APPLY_DIR: '   ' } }), path.join(root, '.factory', 'targets', 'default'))
  fs.rmSync(root, { recursive: true, force: true })
})

test('runtime.apply_target.follows_factory_home', () => {
  const root = tmp()
  try {
    eq(DEFAULT_APPLY_DIR, '.factory/targets/default')
    eq(resolveApplyDir({ root, env: {} }), path.join(root, '.factory', 'targets', 'default'))
    eq(resolveApplyDir({ root, env: { FACTORY_HOME: 'eigen/heim' } }), path.join(root, 'eigen', 'heim', 'targets', 'default'))
    const absHome = path.join(root, 'abs-home')
    eq(resolveApplyDir({ root, env: { FACTORY_HOME: absHome } }), path.join(absHome, 'targets', 'default'))
    eq(resolveApplyDir({ root, env: { FACTORY_HOME: absHome, FACTORY_APPLY_DIR: 'aus-env' } }), path.join(root, 'aus-env'))
    eq(resolveApplyDir({ root, env: { FACTORY_HOME: absHome, FACTORY_APPLY_DIR: 'aus-env' }, applyDir: 'aus-param' }), path.join(root, 'aus-param'))
    eq(resolveApplyDir({ root, env: { FACTORY_HOME: absHome }, applyDir: 'rel-param' }), path.join(root, 'rel-param'))
    eq(resolveApplyDir({ root, env: { FACTORY_HOME: absHome }, applyDir: path.join(root, 'abs-param') }), path.join(root, 'abs-param'))
  } finally { fs.rmSync(root, { recursive: true, force: true }) }
})

test('runtime.apply_target.separate_guard', () => {
  const base = tmp()
  const ws = path.join(base, 'workspace')
  const ziel = path.join(base, 'ziel')
  fs.mkdirSync(ws, { recursive: true })
  fs.mkdirSync(ziel, { recursive: true })
  eq(assertSeparateTarget(ziel, ws), ziel)
  const same = throws(() => assertSeparateTarget(ws, ws), /getrennt/)
  eq(same.code, 'apply_target_invalid')
  const nested = throws(() => assertSeparateTarget(path.join(ws, 'unter'), ws), /getrennt/)
  eq(nested.code, 'apply_target_invalid')
  const parent = throws(() => assertSeparateTarget(base, ws), /getrennt/)
  eq(parent.code, 'apply_target_invalid')
  const link = path.join(base, 'link-auf-ws')
  fs.symlinkSync(ws, link, process.platform === 'win32' ? 'junction' : 'dir')
  const viaLink = throws(() => assertSeparateTarget(link, ws), /getrennt/)
  eq(viaLink.code, 'apply_target_invalid')
  ok(!path.resolve(link).startsWith(ws), 'Lexikalisch ist der Link ausserhalb; erst realpath deckt den Konflikt auf')
  fs.rmSync(base, { recursive: true, force: true })
})

test('runtime.apply_target.status_and_label', () => {
  const root = tmp()
  const other = tmp()
  const ziel = path.join(root, 'factory', 'targets', 'laeuft')
  eq(applyTargetStatus(ziel), { ready: false })
  fs.mkdirSync(path.dirname(ziel), { recursive: true })
  fs.writeFileSync(ziel, 'keine Datei, sondern ein Pfad', 'utf8')
  eq(applyTargetStatus(ziel), { ready: false })
  fs.rmSync(ziel)
  fs.mkdirSync(ziel, { recursive: true })
  eq(applyTargetStatus(ziel), { ready: true })
  eq(targetLabel(root, ziel), 'factory/targets/laeuft')
  eq(targetLabel(root, root), '.')
  eq(targetLabel(root, other), other)
  fs.rmSync(root, { recursive: true, force: true })
  fs.rmSync(other, { recursive: true, force: true })
})
