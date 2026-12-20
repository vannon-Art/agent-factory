// Zustaende der Buehne als zentrale Infoflaeche: echte Zaehler je Zustand aus
// Jobs und Knoten, plus ein Filter, der nur passende Knoten stehen laesst.
// Nichts wird erfunden; unbekannte Zustaende bleiben "idle".
import { figureStateForRole } from './chat.mjs'
import { latestJobForRole } from './leitstand.mjs'
import { visualStateForRoleState } from '../assetMap.mjs'

const clean = (value) => (typeof value === 'string' ? value.trim() : '')
const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

export const STAGE_STATE_CHIPS = Object.freeze([
  Object.freeze({ id: 'active', label: 'laeuft' }),
  Object.freeze({ id: 'review', label: 'prueft' }),
  Object.freeze({ id: 'waiting', label: 'wartet' }),
  Object.freeze({ id: 'blocked', label: 'blockiert' }),
  Object.freeze({ id: 'failed', label: 'gescheitert' }),
  Object.freeze({ id: 'done', label: 'fertig' }),
])

// Gleiche Sicht wie der Rollenknoten: laufender Job plus Rollenbild ergeben
// den sichtbaren Zustand (Review-Rollen zeigen "prueft").
export function roleVisualState(jobs = [], role = '') {
  const runtimeState = figureStateForRole(jobs, role)
  const rawState = clean(latestJobForRole(jobs, role)?.state)
  return visualStateForRoleState(rawState || runtimeState, role)
}

export function nodeVisualState(node, jobs = []) {
  if (!isRecord(node)) return 'idle'
  if (clean(node.type) === 'role') return roleVisualState(jobs, node.role)
  return visualStateForRoleState(clean(node.state), clean(node.role))
}

export function stageStateCounts(graph, jobs = []) {
  const nodes = Array.isArray(graph?.nodes) ? graph.nodes : []
  const counts = new Map()
  for (const node of nodes) {
    if (!isRecord(node)) continue
    const visual = nodeVisualState(node, jobs)
    counts.set(visual, (counts.get(visual) || 0) + 1)
  }
  return counts
}

// Nur Zustaende, die es gerade wirklich gibt, mit ihrer echten Anzahl.
export function stageStateChips(graph, jobs = []) {
  const counts = stageStateCounts(graph, jobs)
  return STAGE_STATE_CHIPS
    .map((chip) => ({ ...chip, count: counts.get(chip.id) || 0 }))
    .filter((chip) => chip.count > 0)
}

export function stageNodeMatchesState(node, stateFilter, jobs = []) {
  const wanted = clean(stateFilter).toLowerCase()
  if (!wanted || wanted === 'all') return true
  return nodeVisualState(node, jobs) === wanted
}

// Cluster-Counts fuer den Herauszoom: Typen mit echten Anzahlen statt einer
// Wand aus Mini-Kacheln. Reihenfolge stabil nach Knotentyp.
export function clusterCounts(nodes = []) {
  const list = Array.isArray(nodes) ? nodes : []
  const counts = new Map()
  for (const node of list) {
    if (!isRecord(node)) continue
    const type = clean(node.type) || 'sonst'
    counts.set(type, (counts.get(type) || 0) + 1)
  }
  return [...counts.entries()].map(([type, count]) => ({ type, count }))
}
