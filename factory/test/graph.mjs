// Bühnen-Abnahme ohne Browser: die Szenenwahrheit `l4-scene.js` läuft gegen
// echte /api/status-, /api/routing- und Board-Formen. Kein DOM, kein SVG.
//
// Warum das nötig ist: Knotenwahl, Paare, Delegationen, Lastfarbe und
// Fokuspunkt entscheiden, was die PNG-Bühne zeigt. Ein Fehler dort ist im
// Browser nur als hübsches falsches Bild sichtbar.
import { register } from 'node:module'

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

register(new URL('./ui-app-loader.mjs', import.meta.url))
const { buildScene, sceneSignature } = await import('../ui/l4-scene.js')

// --- leere Welt ------------------------------------------------------------
const empty = buildScene()
ok('scene.empty_world_is_not_a_crash',
  empty.nodes.length === 0 && empty.pairs.size === 0 && empty.jobs.length === 0,
  `nodes=${empty.nodes.length}, pairs=${empty.pairs.size}`)

// --- Seitengroesse ---------------------------------------------------------
// Die Buehne zeigt neun Figuren je Seite. Der Rest bleibt ueber den
// Seitenwechsel erreichbar; keine Figur verschwindet still.
const manyAgents = Array.from({ length: 9 }, (_, i) => ({
  id: 'ag-' + i, role: 'role-' + i, state: 'active', jobs: i, tokens: i * 10,
}))
const capped = buildScene({ agents: manyAgents, jobs: [] })
ok('scene.page_size_max',
  capped.nodes.length === 9 && capped.posOf.size === 9,
  `nodes=${capped.nodes.length}, pos=${capped.posOf.size}`)

// --- laufender Auftrag ohne Agent -----------------------------------------
const solo = buildScene({
  running: 'j1',
  jobs: [{ id: 'j1', role: 'editor', state: 'running', promptChars: 400 }],
  agents: [],
})
ok('scene.running_role_gets_a_node',
  solo.nodes.length === 1 && solo.nodes[0].id === 'role-editor' && solo.currentJob?.id === 'j1',
  `node=${solo.nodes[0]?.id}, current=${solo.currentJob?.id}`)
ok('scene.focus_point_is_normalized',
  solo.focusPoint.nx >= 0 && solo.focusPoint.nx <= 1 && solo.focusPoint.ny >= 0 && solo.focusPoint.ny <= 1,
  `focus=${solo.focusPoint.nx}/${solo.focusPoint.ny}`)

// --- Paare aus dem Board --------------------------------------------------
const board = {
  threads: [{
    id: 't1', author: 'editor', title: 'Wer prüft den Patch?',
    comments: [{ author: 'thinker', body: 'ich' }],
    pings: [{ role: 'thinker', state: 'open' }],
  }],
}
const paired = buildScene({ jobs: [], agents: [] }, {}, board)
ok('scene.board_builds_one_pair',
  paired.pairs.size === 1 && paired.pairs.has('editor|thinker'),
  `pairs=${[...paired.pairs.keys()].join(',')}`)
ok('scene.open_ping_wins',
  paired.pingState.get('thinker') === 'open',
  `ping=${paired.pingState.get('thinker')}`)

const mainOnly = buildScene({}, {}, { threads: [{ id: 't2', author: 'main', comments: [{ author: 'editor' }] }] })
ok('scene.main_is_not_a_figure',
  mainOnly.pairs.size === 0 && mainOnly.mainPosts === 1,
  `pairs=${mainOnly.pairs.size}, mainPosts=${mainOnly.mainPosts}`)

// --- Delegation -----------------------------------------------------------
const delegated = buildScene({
  agents: [
    { id: 'ag-ed', role: 'editor', state: 'active', jobs: 1, tokens: 10 },
    { id: 'ag-th', role: 'thinker', state: 'active', jobs: 1, tokens: 10 },
  ],
  jobs: [
    { id: 'p1', role: 'editor', state: 'complete', exit: 0 },
    { id: 'c1', role: 'thinker', state: 'running', parentId: 'p1', task: 'Prüfe die Kante' },
  ],
})
ok('scene.delegation_links_parent_and_child',
  delegated.delegations.length === 1 &&
  delegated.delegations[0].parentRole === 'editor' &&
  delegated.delegations[0].childRole === 'thinker' &&
  delegated.delegations[0].isLive === true,
  `delegations=${delegated.delegations.length}`)
ok('scene.delegation_task_is_short',
  delegated.delegations[0].task.length <= 24,
  `task=${delegated.delegations[0].task}`)

// --- Last und Farbe -------------------------------------------------------
const loaded = buildScene({ jobs: [] }, { keys: [{ key: 'k1', rpm: 20, learnedLimit: 40, cooldownMs: 0 }] })
ok('scene.ratio_uses_learned_limits',
  loaded.totalRpm === 20 && loaded.limit === 40 && loaded.ratio === 0.5 && loaded.cooling === false,
  `rpm=${loaded.totalRpm}/${loaded.limit} ratio=${loaded.ratio}`)
const cooling = buildScene({ jobs: [] }, { keys: [{ key: 'k1', rpm: 40, learnedLimit: 40, cooldownMs: 1500 }] })
ok('scene.cooldown_marks_the_load',
  cooling.cooling === true && cooling.ratio === 1 && typeof cooling.stroke === 'string',
  `stroke=${cooling.stroke}`)

// --- Mission und Signatur -------------------------------------------------
const withMission = buildScene({
  jobs: [],
  missions: { current: { id: 'm1', state: 'running', goal: 'Leitstand aufräumen' } },
})
ok('scene.mission_is_passed_through',
  withMission.mission?.id === 'm1' && withMission.mission.state === 'running',
  `mission=${withMission.mission?.id}`)
const sigA = sceneSignature(withMission)
const sigB = sceneSignature(buildScene({ jobs: [] }))
ok('scene.signature_reacts_to_mission',
  sigA !== sigB && sceneSignature(withMission) === sigA,
  'gleiche Eingabe, gleiche Signatur; neue Mission, neue Signatur')

if (failed) {
  console.log(`Bühnen-Pruefungen rot: ${failed} FAIL`)
  process.exitCode = 1
} else {
  console.log('Bühnen-Pruefungen gruen')
}
