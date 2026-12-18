import { PORTRAIT_ROLES } from './assetMap.mjs'

// Besetzung der Buehne: fuenf Kernfiguren mit echten Rollen aus factory/roles.
// Die Rollen sind die Wahrheit fuer Jobs; die Figur gibt der Rolle ein Gesicht.
export const CAST = Object.freeze([
  Object.freeze({ id: 'shinon', role: 'orchestrator', name: 'Shinon', accent: '#6ef7c8', perspective: 'Die Orchestratorin' }),
  Object.freeze({ id: 'vannon', role: 'main', name: 'Vannon', accent: '#ffae82', perspective: 'Der Schmiedemeister' }),
  Object.freeze({ id: 'lhytaria', role: 'editor', name: 'Lhytaria', accent: '#c29bff', perspective: 'Die Edit-Expertin' }),
  Object.freeze({ id: 'lillith', role: 'evil-twin', name: 'Lillith', accent: '#ff5cae', perspective: 'The Evil Rein' }),
  Object.freeze({ id: 'jenova', role: 'crosscheck', name: 'Jenova', accent: '#78c8ff', perspective: 'Die Zeugin mit zwei Blicken' }),
])

export function figureForRole(role) {
  return CAST.find((figure) => figure.role === role) || null
}

// Alle Rollen aus factory/roles: Kernfiguren, benannte Nebenrollen und die
// uebrigen Rollen. Unbenannte Rollen tragen ehrlich ihren Rollennamen.
const ROLE_NAMES = Object.freeze({
  'department-manager': 'Aoi',
  'team-lead': 'Ren',
  thinker: 'Sora',
  atomizer: 'Mio',
  'static-analyst': 'Hana',
  'test-agent': 'Rin',
  'art-director': 'Mira',
  runner: 'Fenn',
})
const EXTRA_ROLES = Object.freeze(['art-director', 'git-conflict-thinker', 'git-integrator', 'git-rebaser', 'git-scout'])

export const ROLE_OPTIONS = Object.freeze([
  ...CAST.map((figure) => Object.freeze({ role: figure.role, name: figure.name })),
  ...PORTRAIT_ROLES.map((role) => Object.freeze({ role, name: ROLE_NAMES[role] || role })),
  ...EXTRA_ROLES.map((role) => Object.freeze({ role, name: ROLE_NAMES[role] || role })),
])

export function roleName(role) {
  const figure = figureForRole(role)
  if (figure) return figure.name
  const option = ROLE_OPTIONS.find((entry) => entry.role === role)
  return option ? option.name : (role || 'unbekannt')
}
