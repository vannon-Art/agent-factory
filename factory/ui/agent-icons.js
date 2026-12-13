// Rollen-Glyphen fuer die Buehne. Ein Gesicht ist ein Asset; ein Glyph ist
// keine geliehene Identitaet. Deshalb traegt jede Rolle ihr eigenes Zeichen,
// und nur Figuren mit echtem Portraet zeigen ein Bild.
//
// Die Pfade sind absichtlich einfach: 24x24, Strichzeichnung, runde Enden.
// Sie werden mit `currentColor` gezeichnet und vom Akzent der Rolle gefaerbt.
// Kein Zufall, kein Hash: dieselbe Rolle ergibt immer dasselbe Zeichen.
import { canonicalRole } from './cast.js'

const PATHS = Object.freeze({
  orchestrator: ['M3 13c2.5-5 6-5 9 0 3-5 6.5-5 9 0', 'M12 7v10', 'M8 20h8'],
  main: ['M4 20l6-6', 'M10 4h9v6h-9z', 'M4 14l6 6'],
  editor: ['M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', 'M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2'],
  'evil-twin': ['M6 10c-1-4 2-6 5-3M18 10c1-4-2-6-5-3', 'M9 14h.01M15 14h.01', 'M9 18c2 1.5 4 1.5 6 0'],
  crosscheck: ['M12 3c3.5 0 6 4 6 9s-2.5 9-6 9-6-4-6-9 2.5-9 6-9z', 'M12 3v18', 'M9 8l2 2'],
  'department-manager': ['M12 4v14', 'M4 8h16', 'M4 8l-2 5h4z', 'M20 8l-2 5h4z', 'M8 20h8'],
  'team-lead': ['M4 9h9l5-3v12l-5-3H4z', 'M7 9v6'],
  thinker: ['M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12z', 'M12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z'],
  atomizer: ['M9 3h6M10 3v5l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3', 'M8 16h8'],
  'static-analyst': ['M3 6h7v12H3zM14 6h7v12h-7z', 'M10 12h4'],
  'test-agent': ['M9 4h6v5H9z', 'M12 9v5', 'M8 18h8', 'M6 14l3 4M18 14l-3 4'],
  'code-searcher': ['M10 4a6 6 0 1 0 0 12 6 6 0 0 0 0-12z', 'M15 15l6 6'],
  'code-researcher': ['M4 6c3-2 5-2 8 0 3-2 5-2 8 0v12c-3-2-5-2-8 0-3-2-5-2-8 0z', 'M12 6v12', 'M7 10h2M15 10h2'],
  basher: ['M3 17h12v3H3zM6 17v-4h10v4', 'M8 7h8l2 6H6z'],
  compress: ['M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5'],
  distill: ['M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z', 'M9 15c1 2 5 2 6 0'],
  'export-mapper': ['M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z', 'M15 9l-2 5-5 2 2-5z', 'M12 2v2M12 20v2M2 12h2M20 12h2'],
  'file-picker': ['M8 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8z', 'M11 11l8 8', 'M17 19l2-2M15 17l2-2'],
  'function-mapper': ['M4 18c4-10 8 2 12-8', 'M4 18m-2 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0', 'M16 10m-2 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0', 'M18 4l3 3'],
  gate: ['M5 21V10a7 7 0 0 1 14 0v11', 'M9 21v-9a3 3 0 0 1 6 0v9', 'M3 21h18'],
  harden: ['M12 3l7 3v6c0 5-3 8-7 9-4-1-7-4-7-9V6z', 'M9 12l2 2 4-4'],
  harvest: ['M12 21V9', 'M12 13c-4 0-6-2-6-6 4 0 6 2 6 6zM12 13c4 0 6-2 6-6-4 0-6 2-6 6z'],
  kontext: ['M6 4h10a2 2 0 0 1 2 2v14H7a3 3 0 0 1-3-3V6a2 2 0 0 1 2-2z', 'M8 8h6M8 12h6M8 16h4'],
  'post-commit': ['M7 3h10M7 21h10', 'M8 3c0 7 8 5 8 9s-8 2-8 9', 'M16 3c0 7-8 5-8 9s8 2 8 9'],
  preflight: ['M20 4c-8 0-13 4-13 10v6', 'M7 14c4-4 8-5 13-5', 'M7 20c0-3 2-5 5-6'],
  publish: ['M4 12h6l8-5v10l-8-5H4z', 'M10 12v6', 'M18 9v6'],
  reason: ['M6 3h12l-1 6a5 5 0 0 1-10 0z', 'M12 14v4M8 21h8'],
  'red-team': ['M3 7c4-3 6 0 9 0s5-3 9 0c-1 7-4 11-9 13-5-2-8-6-9-13z', 'M8 11l2 1M16 11l-2 1'],
  synthesize: ['M8 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', 'M16 13a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', 'M10 10l4 4', 'M17 4l1 2 2 1-2 1-1 2-1-2-2-1 2-1z'],
  runner: ['M3 7h18v11H3z', 'M3 7l9 6 9-6'],
  // Vier Git-Rollen teilen sich im Cast ein Portraet, bleiben aber eigene
  // Agenten. Darum tragen sie ein eigenes Zeichen statt eines Sammelbildes.
  'git-scout': ['M5 3v9a4 4 0 0 0 4 4h2', 'M15 13a4 4 0 1 0 0 8 4 4 0 0 0 0-8z', 'M18 20l3 3'],
  'git-rebaser': ['M4 6h9M4 18h6', 'M10 6l4 4-4 4', 'M13 18h7M17 15l3 3-3 3'],
  'git-conflict-thinker': ['M4 5h6M4 19h6M12 12h8', 'M9 8l3 4-3 4', 'M17 9l3 3-3 3'],
  'git-integrator': ['M5 3v18', 'M19 3v5a7 7 0 0 1-7 7H5', 'M19 3a2 2 0 1 0 0 4 2 2 0 0 0 0-4z', 'M6 15l4 3-4 3z'],
})

const FALLBACK = Object.freeze(['M12 2l8 5v10l-8 5-8-5V7z', 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z'])

export const ROLES_WITH_ICON = Object.freeze(Object.keys(PATHS))
export const ICON_FALLBACK_ID = 'unknown'

export function iconForRole(role) {
  const key = canonicalRole(role)
  const paths = PATHS[key] || FALLBACK
  return { id: PATHS[key] ? key : 'unknown', paths, fallback: !PATHS[key] }
}

export function hasOwnIcon(role) {
  return Boolean(PATHS[canonicalRole(role)])
}
