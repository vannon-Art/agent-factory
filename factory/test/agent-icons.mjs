// Jeder Agent traegt sein eigenes Zeichen. Der Test haelt drei Dinge fest:
// 1. Jede kanonische Rolle hat genau ein Icon, kein Platzhalter.
// 2. Kein Agent zeigt das Portraet einer anderen Rolle.
// 3. Die Buehne paginiert, statt Agenten still abzuschneiden.
import { register } from 'node:module'

register(new URL('./ui-app-loader.mjs', import.meta.url))

const { ROLES_WITH_ICON, ICON_FALLBACK_ID, iconForRole, hasOwnIcon } = await import('../ui/agent-icons.js')
const { PORTRAIT_ART_POOLS, resolveAgentVisual } = await import('../ui/agent-visuals.js')
const { ROLE_PORTRAIT, canonicalRole, poolIdFor } = await import('../ui/cast.js')
const { buildScene, sceneSignature } = await import('../ui/l4-scene.js')

let failed = 0
let checks = 0
const ok = (name, condition, detail = '') => {
  checks += 1
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

const roles = [...new Set(Object.keys(ROLE_PORTRAIT).map(canonicalRole))]

ok('icons.role_count', roles.length >= 30, `${roles.length} kanonische Rollen`)
ok('icons.set_matches', ROLES_WITH_ICON.length === roles.length, `${ROLES_WITH_ICON.length} Icons`)
const missing = roles.filter((role) => !hasOwnIcon(role))
ok('icons.every_role', missing.length === 0, missing.join(', ') || 'alle Rollen abgedeckt')
const orphan = ROLES_WITH_ICON.filter((role) => !roles.includes(role))
ok('icons.no_orphan', orphan.length === 0, orphan.join(', ') || 'kein Icon ohne Rolle')

const signatures = new Map()
let badPath = null
for (const role of roles) {
  const icon = iconForRole(role)
  if (!icon.paths.length) badPath = badPath || `${role}: leer`
  for (const d of icon.paths) {
    if (!/^M/.test(d) || /NaN|undefined/.test(d)) badPath = badPath || `${role}: ${d}`
  }
  const sig = icon.paths.join('|')
  if (signatures.has(sig)) badPath = badPath || `${role} = ${signatures.get(sig)}`
  signatures.set(sig, role)
}
ok('icons.paths_valid', badPath === null, badPath || 'alle Pfade beginnen mit M')
ok('icons.unique', signatures.size === roles.length, `${signatures.size} eindeutige Zeichen`)
ok('icons.fallback', iconForRole('gibt-es-nicht').id === ICON_FALLBACK_ID && iconForRole('gibt-es-nicht').fallback === true)

// Importierte Portraets: die Liste kommt aus asset-presence.js, nicht aus
// einer Wunschliste. Jede Datei muss wirklich im Baum liegen.
import fs from 'node:fs'
import path from 'node:path'
ok('face.imported_assets', PORTRAIT_ART_POOLS.length === 30, `${PORTRAIT_ART_POOLS.length} importierte Portraets`)
for (const pool of PORTRAIT_ART_POOLS) {
  const file = path.join(process.cwd(), 'factory', 'ui', `agent-${pool}.png`)
  ok(`face.file.${pool}`, fs.existsSync(file), file)
}
for (const role of ['orchestrator', 'main', 'editor', 'evil-twin']) {
  const visual = resolveAgentVisual(role)
  ok(`face.own.${role}`, typeof visual.face === 'string' && visual.icon.id === role, visual.face || 'Zeichen')
}
const borrowed = [
  ['editor', 'runner'],
  ['orchestrator', 'vannon'],
  ['code-searcher', 'shinon'],
  ['crosscheck', 'shinon'],
]
for (const [role, pool] of borrowed) {
  const visual = resolveAgentVisual(role, pool)
  ok(`face.no_borrow.${role}.${pool}`, visual.face === null, visual.face || 'kein Gesicht')
  ok(`face.no_leak.${role}.${pool}`, visual.portrait === undefined, 'kein portrait-Feld')
}
ok('face.editor_icon', resolveAgentVisual('editor').icon.id === 'editor')
ok('face.runner_icon', resolveAgentVisual('runner').icon.id === 'runner')

// Varianten sind austauschbar, ohne die Rolle zu wechseln.
const iconOnly = resolveAgentVisual('editor', null, 'icon')
ok('variant.icon', iconOnly.variant === 'icon' && iconOnly.face === null && iconOnly.icon.id === 'editor')
const portraitOnly = resolveAgentVisual('code-searcher', null, 'portrait')
ok('variant.portrait_own_face', portraitOnly.variant === 'portrait' && portraitOnly.face === '/ui/agent-code-searcher.png', portraitOnly.face || 'kein Gesicht')
const unknownVariant = resolveAgentVisual('main', null, 'quatsch')
ok('variant.unknown_auto', unknownVariant.variant === 'auto' && unknownVariant.icon.id === 'main' && unknownVariant.face !== null)
ok('variant.names_stable', resolveAgentVisual('editor', null, 'icon').name === resolveAgentVisual('editor').name)

// Pagination: zwoelf Agenten, neun auf Seite eins, drei auf Seite zwei.
const status = {
  agents: Array.from({ length: 12 }, (_, index) => ({
    id: 'agent-' + index,
    role: roles[index % roles.length],
    owner: 'main',
    state: 'active',
    jobs: 12 - index,
    tokens: 1000 - index,
  })),
  jobs: [],
  dynamic: [],
}
const build = (agentPage) => buildScene(status, { keys: [] }, { threads: [] }, { agentPage }, Date.now())
const first = build(0)
const second = build(1)
ok('page.total', first.agentTotal === 12, `${first.agentTotal} Agenten`)
ok('page.count', first.agentPages === 2, `${first.agentPages} Seiten`)
ok('page.first', first.nodes.length === 9, `${first.nodes.length} Knoten`)
ok('page.second', second.nodes.length === 3, `${second.nodes.length} Knoten`)
ok('page.unique_ids', new Set([...first.nodes, ...second.nodes].map((node) => node.id)).size === 12)
ok('page.no_overlap', !second.nodes.some((node) => first.nodes.some((other) => other.id === node.id)))
ok('page.positions', [...first.nodes, ...second.nodes].every((node) => first.posOf.get(node.id) || second.posOf.get(node.id)))
ok('page.signature', sceneSignature(first, { agentPage: 0 }) !== sceneSignature(second, { agentPage: 1 }))
ok('page.clamp', build(99).agentPage === 1)

// Neun ruhige Agenten: neun eigene Positionen, keine Stapelung.
const idleStatus = {
  agents: Array.from({ length: 9 }, (_, index) => ({
    id: 'idle-' + index,
    role: roles[index % roles.length],
    owner: 'main',
    state: 'idle',
    jobs: 0,
    tokens: 0,
  })),
  jobs: [],
  dynamic: [],
}
const idle = buildScene(idleStatus, { keys: [] }, { threads: [] }, {}, Date.now())
const idlePositions = idle.nodes.map((node) => idle.posOf.get(node.id))
ok('layout.idle_nine_nodes', idle.nodes.length === 9, `${idle.nodes.length} Knoten`)
ok('layout.idle_unique', new Set(idlePositions.map((p) => `${p.x}:${p.y}`)).size === 9, 'neun verschiedene Positionen')
ok('layout.idle_known', idlePositions.every(Boolean))

// Dreissig Agenten: ueber alle Seiten genau einmal, kein Verlust.
const manyStatus = {
  agents: Array.from({ length: 30 }, (_, index) => ({
    id: 'many-' + index,
    role: 'runner',
    owner: 'main',
    state: 'active',
    jobs: 30 - index,
    tokens: 0,
  })),
  jobs: [],
  dynamic: [],
}
const pages = []
for (let page = 0; page < 4; page += 1) pages.push(buildScene(manyStatus, { keys: [] }, { threads: [] }, { agentPage: page }, Date.now()))
const seen = pages.flatMap((page) => page.nodes.map((node) => node.id))
ok('many.total', pages[0].agentTotal === 30 && pages[0].agentPages === 4)
ok('many.each_once', new Set(seen).size === 30 && seen.length === 30, `${seen.length} Knoten`)
ok('many.positions', pages.every((page) => page.nodes.every((node) => page.posOf.get(node.id)) ))
ok('many.seat_labels', pages.flatMap((page) => page.nodes.map((node) => page.seatTagById.get(node.id))).join(',') === Array.from({ length: 30 }, (_, i) => 'Sitz ' + (i + 1)).join(','), 'Sitze 1..30 ueber alle Seiten')

console.log(failed ? `\n${failed} von ${checks} Pruefungen fehlgeschlagen` : `\n${checks} Pruefungen bestanden`)
process.exit(failed ? 1 : 0)
