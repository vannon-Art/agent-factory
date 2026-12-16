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
