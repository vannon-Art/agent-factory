// Pflichtfaelle fuer den FX-Baustein-Pool, den deterministischen Shuffler/
// Normalizer und die Gegner-Spawns aus echten Fehlersignalen.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk, includes } from '../helpers/harness.mjs'
import {
  FX_TONES,
  FX_BLOCKS,
  FX_ANIMATIONS,
  FX_MUTATORS,
  composeFx,
  fxForEvent,
  fxAssetForEvent,
  skillFxSignature,
  normalizeFx,
  shuffleAnimations,
  fxSeed,
} from '../../factory/app/client/fx-pool.mjs'
import {
  classifyError,
  mobForJob,
  activeMobs,
  errorTextOf,
  withMobNodes,
  groupMobs,
  MOB_ARCHETYPES,
  UNKNOWN_MOB,
} from '../../factory/app/client/mob-pool.mjs'
import { normalizeGraph } from '../../factory/app/client/graph.mjs'

export const required = [
  'ui.fx_pool.event_fx_deterministic_and_honest',
  'ui.fx_pool.skills_have_distinct_fx',
  'ui.fx_pool.normalizer_and_shuffler',
  'ui.fx_pool.mob_spawns_from_errors',
  'ui.fx_pool.mob_graph_attachment',
  'ui.fx_pool.ui_wiring',
]

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

test('ui.fx_pool.event_fx_deterministic_and_honest', () => {
  eq(fxForEvent(null), null)
  eq(fxForEvent({ seq: 1, type: 'custom.event' }), null)
  const noSeq = fxForEvent({ type: 'job.failed' })
  ok(noSeq && noSeq.blocks.includes('rain'), 'ohne Sequenz deterministischer Fallback aus dem Typ')
  eq(noSeq, fxForEvent({ type: 'job.failed' }))
  ok(FX_TONES.includes('bad'))
  ok(FX_BLOCKS.length >= 6)
  ok(FX_MUTATORS.length >= 6)
  const a = fxForEvent({ seq: 7, type: 'job.failed', payload: {} })
  const b = fxForEvent({ seq: 7, type: 'job.failed', payload: {} })
  eq(a, b, 'gleiches Ereignis liefert gleichen Effekt')
  eq(a.tone, 'bad')
  ok(a.blocks.includes('rain'))
  ok(FX_ANIMATIONS.includes(a.animation))
  eq(composeFx({}), null)
  const composed = composeFx({ eventType: 'job.completed', skillId: 'review', seed: 5 })
  ok(composed.blocks.includes('sparks'))
  ok(composed.mutators.length >= 2, 'Ereignis + Skill kombinieren Mutatoren')
  notOk(read('factory/app/client/fx-pool.mjs').includes('Math.random'), 'FX-Pool wuerfelt nicht')
  eq(fxAssetForEvent({ seq: 7, type: 'job.failed', payload: {} }), 'rain-heavy')
  eq(fxAssetForEvent({ seq: 1, type: 'job.completed', payload: {} }), 'fx-sparks')
  eq(fxAssetForEvent({ seq: 1, type: 'custom.event' }), null)
})

test('ui.fx_pool.skills_have_distinct_fx', () => {
  const ids = ['alpha', 'beta', 'gamma', 'review', 'delta']
  const sigs = ids.map((id) => JSON.stringify(skillFxSignature(id)))
  eq(new Set(sigs).size, ids.length, 'jeder Skill bekommt eine unterscheidbare Signatur')
  eq(skillFxSignature(''), null)
  eq(skillFxSignature({}), null)
  const first = skillFxSignature('alpha')
  ok(first.blocks.length === 1)
  ok(FX_TONES.includes(first.tone))
  ok(first.mutators.length === 2)
  eq(fxSeed('abc'), fxSeed('abc'))
  notOk(fxSeed('abc') === fxSeed('abd'), 'Seed haengt am Text')
})

test('ui.fx_pool.normalizer_and_shuffler', () => {
  const norm = normalizeFx({ tone: 'BAD', blocks: ['rain', 'rain', 'nope', 'fog'], mutators: ['crack', 'nope', 'crack'], animation: 'dash', seed: 3 })
  eq(norm.tone, 'bad')
  eq(norm.blocks, ['rain', 'fog'])
  eq(norm.mutators, ['crack'])
  eq(norm.animation, 'dash')
  eq(norm.seed, 3)
  const fallback = normalizeFx(null)
  eq(fallback.tone, 'info')
  eq(fallback.animation, 'pop')
  eq(fallback.blocks, [])
  const one = shuffleAnimations(11)
  const two = shuffleAnimations(11)
  eq(one, two, 'Shuffler ist deterministisch')
  eq([...one].sort(), [...FX_ANIMATIONS].sort(), 'Shuffler verliert keine Animation')
  notOk(JSON.stringify(shuffleAnimations(1)) === JSON.stringify(shuffleAnimations(99)), 'verschiedene Seeds mischen anders')
})

test('ui.fx_pool.mob_spawns_from_errors', () => {
  const importJob = { id: 'j1', state: 'failed', role: 'editor', goal: 'Bau', updatedAt: 10, result: { code: 'runtime_error', error: "Cannot find module './foo'" } }
  const nullJob = { id: 'j2', state: 'blocked', role: 'editor', goal: 'Lauf', updatedAt: 20, result: { error: 'TypeError: Cannot read property x of null' } }
  const okJob = { id: 'j3', state: 'complete', updatedAt: 30 }
  eq(mobForJob(okJob), null, 'nur failed/blocked wird zum Gegner')
  eq(mobForJob(null), null)
  eq(mobForJob({ id: '', state: 'failed' }), null)
  const importMob = mobForJob(importJob)
  eq(importMob.name, 'Importschlund')
  ok(importMob.signals.includes('import'))
  includes(importMob.reason, 'Cannot find module')
  eq(importMob.jobId, 'j1')
  eq(importMob.id, 'mob:j1')
  const nullMob = mobForJob(nullJob)
  ok(nullMob.signals.includes('null'))
  ok(nullMob.signals.includes('type'), 'TypeError + null ergibt Kombi-Signal')
  includes(nullMob.name, '×')
  eq(nullMob.glyph.length > 0, true)
  ok(classifyError('Timeout: socket hang up').length >= 2)
  eq(classifyError(''), [])
  eq(MOB_ARCHETYPES.length >= 10, true)
  ok(UNKNOWN_MOB.name.length > 0)
  const unknown = mobForJob({ id: 'j9', state: 'failed', updatedAt: 1, result: { error: 'irgendwas kaputt' } })
  eq(unknown.name, UNKNOWN_MOB.name)
  ok(unknown.reason.length > 0)
  const list = activeMobs({ jobs: [importJob, nullJob, okJob], limit: 5 })
  eq(list.map((m) => m.jobId), ['j2', 'j1'], 'neueste zuerst')
  eq(activeMobs({ jobs: [importJob], limit: 1 }).length, 1)
  eq(errorTextOf(okJob), '')
  eq(groupMobs([importMob, nullMob, { ...importMob, id: 'mob:j7', jobId: 'j7' }]).map((g) => [g.archetype, g.count]), [['import', 2], ['null', 1]])
  eq(groupMobs(null), [])
  notOk(read('factory/app/client/mob-pool.mjs').includes('Math.random'), 'Gegner-Pool wuerfelt nicht')
})


test('ui.fx_pool.mob_graph_attachment', () => {
  const baseGraph = {
    nodes: [
      { id: 'job:j4', type: 'job', label: 'Modul laden', state: 'failed', role: 'editor' },
      { id: 'job:j5', type: 'job', label: 'Tests laufen', state: 'blocked', role: 'gate' },
      { id: 'job:j3', type: 'job', label: 'Fertig', state: 'complete', role: 'main' },
    ],
    edges: [],
  }
  const jobs = [
    { id: 'j4', state: 'failed', role: 'editor', result: { code: 'runtime_error', error: "Cannot find module './foo'" } },
    { id: 'j5', state: 'blocked', role: 'gate', result: { error: 'Wartet auf Freigabe' } },
    { id: 'j3', state: 'complete' },
    { id: 'j9', state: 'failed', result: { error: 'Ohne Graphknoten' } },
  ]
  const withMobs = withMobNodes(baseGraph, jobs)
  const view = normalizeGraph(withMobs)
  const mobNodes = view.nodes.filter((node) => node.type === 'mob')
  eq(mobNodes.map((node) => node.id), ['mob:j4', 'mob:j5'])
  const importMob = view.nodes.find((node) => node.id === 'mob:j4')
  eq(importMob.label, 'Importschlund')
  eq(importMob.archetype, 'import')
  ok(importMob.glyph.length > 0)
  eq(importMob.state, 'failed')
  eq(importMob.jobId, 'j4')
  includes(importMob.reason, 'Cannot find module')
  const edges = view.edges.filter((edge) => edge.type === 'job_mob')
  eq(edges.map((edge) => `${edge.from}->${edge.to}`), ['job:j4->mob:j4', 'job:j5->mob:j5'])
  notOk(edges.some((edge) => edge.to === 'mob:j3'), 'fertiger Job bekommt keinen Gegner')
  notOk(view.nodes.some((node) => node.id === 'mob:j9'), 'ohne echten Job-Knoten kein erfundener Mob-Knoten')
  eq(withMobNodes(null, jobs).nodes, [])
  const again = withMobNodes(withMobs, jobs)
  eq(normalizeGraph(again).nodes.filter((node) => node.type === 'mob').length, 2, 'kein doppelter Mob-Knoten')
})

test('ui.fx_pool.ui_wiring', () => {
  const stage = read('factory/app/GameStage.jsx')
  const css = read('factory/app/stage-deck.css')
  includes(stage, 'activeMobs(')
  includes(stage, 'stage-mobs')
  includes(stage, 'data-fx-animation')
  includes(stage, 'fxForEvent(')
  includes(stage, 'fxAssetForEvent(')
  includes(stage, 'fxSrcByName(')
  includes(css, '.stage-mobs')
  includes(css, '.stage-mob')
})
