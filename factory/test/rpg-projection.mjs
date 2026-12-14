import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildRpgScene } from '../ui/rpg/projection.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
let failed = 0
function ok(name, condition, detail = '') {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

// Keine Daten: alles leer und sichtbar leer, nichts erfunden.
const empty = buildRpgScene({})
ok('rpg.empty_figures', Array.isArray(empty.figures) && empty.figures.length === 0)
ok('rpg.empty_quests', Array.isArray(empty.quests) && empty.quests.length === 0)
ok('rpg.empty_acts', Array.isArray(empty.acts) && empty.acts.length === 0)
ok('rpg.empty_ok_false', empty.ok === false)
ok('rpg.empty_missing', empty.missing.figures === true && empty.missing.acts === true)

// Daemon weg: null/undefined Status bleibt leer, kein Crash.
const gone = buildRpgScene({ status: null, progression: null })
ok('rpg.gone_no_crash', gone.figures.length === 0 && gone.quests.length === 0 && gone.ok === false)

// Echte Daten: Figur aus Progression, Quest aus Job, Akt aus Mission.
const scene = buildRpgScene({
  status: {
    ok: true,
    jobs: [
      { id: 'job-1', role: 'editor', state: 'running', task: 'Datei aendern', completion: 42, startedAt: '2026-12-14T00:00:00.000Z' },
      { id: 'job-2', role: 'thinker', state: 'complete', task: 'fertig' },
    ],
    missions: {
      current: {
        id: 'm-1', goal: 'Ziel', state: 'running', stage: 'implement', stageIndex: 2,
        stages: [
          { stage: 'plan', state: 'complete' },
          { stage: 'plan-review', state: 'complete' },
          { stage: 'implement', state: 'running' },
        ],
      },
    },
  },
  progression: {
    ok: true,
    agents: {
      'agent-1': { agentId: 'agent-1', role: 'editor', state: 'active', level: 3, xp: 120 },
    },
    swarm: { totalXp: 120, avgLevel: 3, activeRoles: 1 },
  },
})
ok('rpg.figure_count', scene.figures.length === 1, JSON.stringify(scene.figures))
ok('rpg.figure_name', scene.figures[0].name === 'Lhytaria', scene.figures[0].name)
ok('rpg.figure_level', scene.figures[0].level === 3 && scene.figures[0].xp === 120)
ok('rpg.quest_count', scene.quests.length === 1, JSON.stringify(scene.quests))
ok('rpg.quest_progress', scene.quests[0].progress === 42 && scene.quests[0].state === 'running')
ok('rpg.quest_no_invented', scene.quests[0].task === 'Datei aendern')
ok('rpg.act_count', scene.acts.length === 3)
ok('rpg.act_state', scene.acts[2].state === 'running' && scene.acts[2].id === 'implement')
ok('rpg.mission_current', scene.currentMission && scene.currentMission.stage === 'implement')
ok('rpg.swarm', scene.swarm && scene.swarm.totalXp === 120)

// Abgeschnittene/fehlende Werte: kein Schaetzen, leere Felder.
const partial = buildRpgScene({
  status: { ok: true, jobs: [{ id: 'job-x', role: 'runner', state: 'queued' }] },
  progression: null,
})
ok('rpg.partial_quest_progress_null', partial.quests[0].progress === null)
ok('rpg.partial_no_figure', partial.figures.length === 0)
ok('rpg.partial_missing_true', partial.missing.figures === true)

// Replay: gleiche Eingabe, gleiche Ausgabe.
const again = buildRpgScene({
  now: 123,
  status: { ok: true, jobs: [{ id: 'job-1', role: 'editor', state: 'running', completion: 42 }] },
  progression: { ok: true, agents: { 'agent-1': { agentId: 'agent-1', role: 'editor', state: 'active', level: 3, xp: 120 } } },
})
ok('rpg.replay_stable', JSON.stringify(again) === JSON.stringify(buildRpgScene({
  now: 123,
  status: { ok: true, jobs: [{ id: 'job-1', role: 'editor', state: 'running', completion: 42 }] },
  progression: { ok: true, agents: { 'agent-1': { agentId: 'agent-1', role: 'editor', state: 'active', level: 3, xp: 120 } } },
})))

if (failed) { console.log(`${failed} Pruefung(en) rot`); process.exitCode = 1 }
else console.log('RPG-Projektion gruen')
