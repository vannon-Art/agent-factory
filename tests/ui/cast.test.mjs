// F2-Besetzung: Rollenwahl deckt alle echten Rollen aus factory/roles ab,
// Kernfiguren behalten ihre Namen, und kein Bild wird an eine Rolle ohne
// eigenes Portraet verliehen. Reine Mapping-/Datei-Tests, kein DOM.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk } from '../helpers/harness.mjs'
import { CAST, ROLE_OPTIONS, figureForRole, roleName } from '../../factory/app/cast.mjs'
import {
  ASSET_ROOT,
  PORTRAIT_ROLES,
  ROLE_TO_CORE,
  CORE_STATE_AGENTS,
  portraitForRole,
  stateCutForRole,
  figureImageFor,
} from '../../factory/app/assetMap.mjs'

export const required = [
  'ui.cast.role_options_cover_all_roles',
  'ui.cast.core_names_match_cast',
  'ui.cast.role_name_lookup_fallbacks',
  'ui.cast.portrait_resolution_no_borrowing',
]

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const ROLES_DIR = path.join(ROOT, 'factory', 'roles')
const ROLE_RE = /^[a-z0-9][a-z0-9-]*$/

function factoryRoles() {
  return fs.readdirSync(ROLES_DIR)
    .filter((name) => name.endsWith('.txt'))
    .map((name) => name.slice(0, -4))
    .filter((name) => ROLE_RE.test(name))
    .sort()
}

const optionRoles = () => ROLE_OPTIONS.map((entry) => entry.role)

test('ui.cast.role_options_cover_all_roles', () => {
  const roles = factoryRoles()
  eq(roles.length, 35)
  eq(ROLE_OPTIONS.length, 35)
  eq(new Set(optionRoles()).size, 35, 'keine doppelte Rolle in ROLE_OPTIONS')
  eq([...optionRoles()].sort(), roles, 'jede Rolle aus factory/roles ist waehlbar')
  for (const role of CAST.map((figure) => figure.role)) {
    ok(optionRoles().includes(role), `Kernrolle fehlt: ${role}`)
  }
  for (const entry of ROLE_OPTIONS) {
    eq(typeof entry.role, 'string')
    ok(entry.role.trim().length > 0)
    eq(typeof entry.name, 'string', `Name fehlt: ${entry.role}`)
    ok(entry.name.trim().length > 0, `Name ist leer: ${entry.role}`)
  }
})

test('ui.cast.core_names_match_cast', () => {
  eq(CAST.length, 5)
  for (const figure of CAST) {
    const option = ROLE_OPTIONS.find((entry) => entry.role === figure.role)
    ok(option, `Kernrolle fehlt in ROLE_OPTIONS: ${figure.role}`)
    eq(option.name, figure.name)
    eq(figureForRole(figure.role).name, figure.name)
    eq(roleName(figure.role), figure.name)
  }
  eq(figureForRole('gibt-es-nicht'), null)
})

test('ui.cast.role_name_lookup_fallbacks', () => {
  eq(roleName('department-manager'), 'Aoi')
  eq(roleName('team-lead'), 'Ren')
  eq(roleName('thinker'), 'Sora')
  eq(roleName('test-agent'), 'Rin')
  eq(roleName('art-director'), 'Mira')
  eq(roleName('basher'), 'basher')
  eq(roleName('git-integrator'), 'git-integrator')
  eq(roleName('gibt-es-nicht'), 'gibt-es-nicht')
  eq(roleName(''), 'unbekannt')
  eq(roleName(null), 'unbekannt')
  eq(roleName(undefined), 'unbekannt')
})

test('ui.cast.portrait_resolution_no_borrowing', () => {
  const core = new Set(Object.keys(ROLE_TO_CORE))
  const portrait = new Set(PORTRAIT_ROLES)
  const missing = optionRoles().filter((role) => !core.has(role) && !portrait.has(role))
  eq(Object.keys(ROLE_TO_CORE).length, 5)
  eq(PORTRAIT_ROLES.length, 25)
  eq(missing.length, 5)
  eq([...missing].sort(), ['art-director', 'git-conflict-thinker', 'git-integrator', 'git-rebaser', 'git-scout'])
  const seen = new Set()
  for (const entry of ROLE_OPTIONS) {
    const role = entry.role
    const image = portraitForRole(role)
    const stateCut = stateCutForRole(role, 'idle')
    if (core.has(role)) {
      const coreId = ROLE_TO_CORE[role]
      ok(CORE_STATE_AGENTS.includes(coreId))
      eq(image, `${ASSET_ROOT}/agents/agent-${coreId}-cut.png`)
      eq(stateCut, `${ASSET_ROOT}/agents/state-${coreId}-idle-cut.png`)
      eq(figureImageFor(role, 'idle'), stateCut)
      notOk(seen.has(image), `doppeltes Portraet: ${image}`)
      seen.add(image)
    } else if (portrait.has(role)) {
      eq(image, `${ASSET_ROOT}/agents/agent-${role}-cut.png`)
      eq(stateCut, null)
      eq(figureImageFor(role, 'idle'), image)
      notOk(seen.has(image), `geliehenes Portraet: ${image}`)
      seen.add(image)
    } else {
      eq(image, null, `Rolle ohne Portraet darf keins leihen: ${role}`)
      eq(stateCut, null)
      eq(figureImageFor(role, 'idle'), null)
    }
  }
  eq(seen.size, 30)
  for (const unknown of ['gibt-es-nicht', '', '   ']) {
    eq(portraitForRole(unknown), null)
    eq(stateCutForRole(unknown, 'idle'), null)
    eq(figureImageFor(unknown, 'idle'), null)
  }
})
