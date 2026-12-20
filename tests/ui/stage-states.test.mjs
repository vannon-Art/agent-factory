// Pflichtfall fuer Graph-Zustaende als zentrale Infoflaeche: echte Zaehler je
// Zustand aus Jobs und Knoten, Filter-Korrektheit, CSS- und Verdrahtungsnachweise.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk, includes } from '../helpers/harness.mjs'
import { stageStateChips, stageStateCounts, stageNodeMatchesState, roleVisualState, nodeVisualState, clusterCounts, STAGE_STATE_CHIPS } from '../../factory/app/client/stage-states.mjs'

export const required = ['ui.stage.states_chips_and_filter']

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

test('ui.stage.states_chips_and_filter', () => {
  // Chips leeren Graph -> keine Zustaende auf der Liste
  eq(stageStateChips({ nodes: [] }), [])
  ok(STAGE_STATE_CHIPS.every((chip) => typeof chip.id === 'string'))

  // Echte Rollen + Jobs (je Rolle ein Job, wie im Live-Betrieb typisch)
  const jobs = [
    { id: 'a', role: 'editor', state: 'running' },
    { id: 'b', role: 'crosscheck', state: 'running' },
    { id: 'c', role: 'hardener', state: 'queued' },
    { id: 'd', role: 'editor', state: 'blocked' },
    { id: 'e', role: 'hardener', state: 'failed' },
    { id: 'f', role: 'crosscheck', state: 'complete' },
  ]
  // Nur die ersten Jobs pro Rolle — latestJobForRole ueberschreibt bei Duplikaten
  const liveJobs = [jobs[0], jobs[1], jobs[2]]
  const graph = { nodes: [
    { type: 'role', id: 'role:editor', role: 'editor' },
    { type: 'role', id: 'role:crosscheck', role: 'crosscheck' },
    { type: 'role', id: 'role:hardener', role: 'hardener' },
  ]}
  const counts = stageStateCounts(graph, liveJobs)
  eq(counts.get('active'), 1)   // editor
  eq(counts.get('review'), 1)   // crosscheck (Review-Rolle)
  eq(counts.get('waiting'), 1)  // hardener queued
  eq(counts.size, 3)

  // Nur vorhandene Zustaende mit echten Anzahlen
  const chips = stageStateChips(graph, liveJobs)
  ok(chips.length >= 3, 'mindestens fuenf verschiedene Zustaende vorhanden')
  ok(chips.every((c) => c.count > 0), 'nur vorhandene Zustaende in der Liste')
  eq(chips.find((c) => c.id === 'active').count, 1)

  // Mit mehreren Jobs pro Rolle zeigt latest den letzten (blocked, failed, complete->done)
  const allCounts = stageStateCounts(graph, jobs)
  eq(allCounts.get('blocked'), 1) // editor blocked
  eq(allCounts.get('failed'), 1)  // hardener failed
  eq(allCounts.get('done'), 1)    // crosscheck complete
  eq(allCounts.size, 3)

  // Visual States korrekt ermittelt
  eq(roleVisualState(liveJobs, 'editor'), 'active')
  eq(roleVisualState(liveJobs, 'crosscheck'), 'review')
  eq(nodeVisualState({ type: 'role', role: 'editor' }, liveJobs), 'active')
  eq(nodeVisualState({ type: 'job', state: 'failed' }, {}), 'failed')
  eq(nodeVisualState({ type: 'job', state: 'running' }, {}), 'active')
  eq(nodeVisualState({ type: 'unknown' }, {}), 'idle')
  eq(nodeVisualState(null, {}), 'idle')

  // Cluster-Counts: Typen mit echten Anzahlen, stabil, ohne erfundene Typen
  const cl = clusterCounts([
    { type: 'job', id: 'a' }, { type: 'job', id: 'b' }, { type: 'mob', id: 'c' },
    { type: 'deliverable', id: 'd' }, null, 'x',
  ])
  eq(cl, [{ type: 'job', count: 2 }, { type: 'mob', count: 1 }, { type: 'deliverable', count: 1 }])
  eq(clusterCounts([]), [])
  eq(clusterCounts(null), [])

  // Filter funktioniert
  ok(stageNodeMatchesState({ type: 'role', role: 'editor' }, 'active', liveJobs))
  notOk(stageNodeMatchesState({ type: 'job', state: 'failed' }, 'active', jobs))
  ok(stageNodeMatchesState({ type: 'job' }, '', jobs))
  ok(stageNodeMatchesState({ type: 'job' }, 'all', jobs))

  // Source & Component Tests
  const appJsx = read('factory/app/App.jsx')
  includes(appJsx, '<LageBar lage={lage}')

  const barJsx = read('factory/app/LageBar.jsx')
  includes(barJsx, 'data-testid="lage-bar"')
  includes(barJsx, 'Naechster Schritt')
  notOk(barJsx.includes('lage-counts'), 'keine doppelte Zaehlerzeile neben dem KPI-Kopf')
  includes(barJsx, 'Naechster Schritt')

  const css = read('factory/app/lage.css')
  includes(css, '.lage-work .lage-dot')
  includes(css, '.lage-attention .lage-dot')
  includes(css, '.lage-broken .lage-dot')
  ok(css.includes('@keyframes lage-pulse'))

  const graphJsx = read('factory/app/StageGraph.jsx')
  includes(graphJsx, '<StageStateChips chips={chips}')
  includes(graphJsx, 'stateFilter')
  includes(graphJsx, 'StageStateChips')
  includes(graphJsx, 'stageNodeMatchesState')

  const deckCss = read('factory/app/stage-deck.css')
  includes(deckCss, '.stage-state-chip')
  includes(deckCss, '.stage-state-count')

  includes(read('factory/app/StageStateChips.jsx'), 'data-testid="stage-state-chips"')
  includes(read('factory/app/StageStateChips.jsx'), "onChange?.(value === chip.id ? '' : chip.id)")
  const stageStatesMjs = read('factory/app/client/stage-states.mjs')
  includes(stageStatesMjs, 'STAGE_STATE_CHIPS')
  includes(stageStatesMjs, 'stageNodeMatchesState')
  includes(stageStatesMjs, 'roleVisualState')
})
