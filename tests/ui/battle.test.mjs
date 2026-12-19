// Pflichtfaelle fuer Kampf, Spawns und emergente FX: Jobs werden zu echten
// Gegnerwellen (besiegt ueber die replacesJobId-Kette), Fehlerereignisse
// spawnen passende Mobs, und FX aus Ereignis + Skill kombinieren Shader, Linse
// und Mutatoren deterministisch zu einem neuen Look.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk, includes } from '../helpers/harness.mjs'
import { battleFromJobs, spawnsFromEvents, chainForJob } from '../../factory/app/client/battle.mjs'
import { classifyError, mobForJob, MOB_ARCHETYPES } from '../../factory/app/client/mob-pool.mjs'
import {
  FX_LENSES, FX_SHADERS, composeFx, fxForEvent, normalizeFx, shuffleAnimations, skillFxSignature,
} from '../../factory/app/client/fx-pool.mjs'

export const required = [
  'ui.battle.jobs_become_rounds_and_defeats',
  'ui.battle.spawns_from_failed_events',
  'ui.battle.error_archetypes_cover_delivery_and_budget',
  'ui.battle.fx_shader_lens_emergent',
  'ui.battle.ui_wiring',
]

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

const failedImport = {
  id: 'job-1', role: 'gate', state: 'failed', updatedAt: 10,
  result: { code: 'test_failed', testProtocols: [{ name: 'tests/a.mjs', ok: false, stderr: 'SyntaxError: cannot find module src/game.js' }] },
}
const failedNull = {
  id: 'job-2', role: 'editor', state: 'failed', updatedAt: 20,
  result: { error: "TypeError: Cannot read properties of null (reading 'id')" },
}

test('ui.battle.jobs_become_rounds_and_defeats', () => {
  const jobs = [
    failedImport,
    { id: 'job-3', role: 'editor', state: 'complete', replacesJobId: 'job-1', updatedAt: 15, result: {} },
    failedNull,
    { id: 'job-4', role: 'gate', state: 'blocked', updatedAt: 30, result: { error: 'MODULE_NOT_FOUND' } },
  ]
  const chain = chainForJob(jobs, failedImport)
  eq(chain.steps.map((step) => step.state), ['failed', 'complete'])
  eq(chain.winner.id, 'job-3')
  const battle = battleFromJobs(jobs)
  eq(battle.total, 3)
  eq(battle.defeated, 1)
  eq(battle.active, 2)
  const won = battle.entries.find((entry) => entry.mob.jobId === 'job-1')
  eq(won.status, 'defeated')
  eq(won.blows, 1)
  eq(won.rounds, 1)
  eq(won.winner.role, 'editor')
  const open = battle.entries.find((entry) => entry.mob.jobId === 'job-2')
  eq(open.status, 'active')
  eq(open.mob.archetype, 'null')
  ok(battle.entries[0].mob.jobId === 'job-4', 'neueste Runde zuerst')
  eq(battleFromJobs([null, {}, { id: 'ok', state: 'complete', result: {} }]).total, 0)
  eq(mobForJob({ id: 'done', state: 'complete', result: {} }), null)
})

test('ui.battle.spawns_from_failed_events', () => {
  const events = [
    { seq: 1, type: 'evolution.routine.completed', payload: {} },
    { seq: 2, type: 'evolution.routine.failed', payload: { error: 'Timeout: socket hang up' } },
    { seq: 3, type: 'evolution.routine.failed', payload: { code: 'contract_invalid', error: 'Antwort ohne Vertrag' } },
    { seq: 4, type: 'job.failed', payload: { error: 'Cannot find module ./game' } },
  ]
  const spawns = spawnsFromEvents(events)
  eq(spawns.length, 3)
  const timeout = spawns.find((spawn) => spawn.signals.includes('timeout'))
  ok(timeout && timeout.glyph === '⏳', 'Timeout-Fehler spawnt Zeitfresser')
  includes(timeout.detail, 'socket hang up')
  eq(timeout.source, 'evolution.routine.failed')
  const missing = spawns.find((spawn) => spawn.signals.includes('import'))
  ok(missing, 'Importfehler spawnt Importschlund')
  eq(spawnsFromEvents([{ seq: 1, type: 'evolution.routine.failed', payload: {} }]).length, 0)
  eq(spawnsFromEvents(null).length, 0)
})

test('ui.battle.error_archetypes_cover_delivery_and_budget', () => {
  const delivery = classifyError('delivery_failed: apply_target_invalid')
  ok(delivery.includes('delivery'), 'Lieferfehler hat seinen eigenen Mob')
  const budget = classifyError('repair_budget_exceeded: Budget erschoepft')
  ok(budget.includes('budget'), 'Budgetfehler hat seinen eigenen Mob')
  eq(classifyError(''), [])
  const tool = classifyError('crosscheck konnte nicht beauftragt werden, da kein dispatch_job-Tool zur Verfuegung steht')
  ok(tool.includes('tool'), 'fehlendes Werkzeug spawnt den Werkzeugschmied')
  const contract = classifyError('partial braucht missingInput')
  ok(contract.includes('contract'), 'fehlender Vertragsteil spawnt den Vertragsdrachen')
  const criterion = classifyError('Abbruchkriterium nicht erfuellt: tests/cli-test.mjs fehlt')
  ok(criterion.includes('test'), 'verfehltes Abbruchkriterium spawnt den Pruefstein')
  ok(MOB_ARCHETYPES.length >= 15, 'Archetypen decken mehr als die bekannten Standardfehler')
  const ids = MOB_ARCHETYPES.map((entry) => entry.id)
  eq(new Set(ids).size, ids.length)
  for (const entry of MOB_ARCHETYPES) {
    ok(entry.name.length > 2 && entry.glyph.length > 0, `Archetyp ${entry.id} braucht Name und Glyph`)
  }
})

test('ui.battle.fx_shader_lens_emergent', () => {
  const skills = ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta', 'eta', 'theta']
    .map((id) => skillFxSignature(id))
  const shaders = new Set(skills.map((sig) => sig.shader))
  const lenses = new Set(skills.map((sig) => sig.lens))
  ok(shaders.size >= 3, 'Skills verteilen sich auf mehrere Shader')
  ok(lenses.size >= 3, 'Skills verteilen sich auf mehrere Linsen')
  for (const sig of skills) {
    ok(FX_SHADERS.includes(sig.shader), 'jeder Skill hat einen gueltigen Shader')
    ok(FX_LENSES.includes(sig.lens), 'jeder Skill hat eine gueltige Linse')
    eq(sig.mutators.length, 2)
  }
  const event = fxForEvent({ seq: 9, type: 'job.failed' })
  ok(FX_SHADERS.includes(event.shader), 'auch Ereignisse tragen einen Shader')
  ok(FX_LENSES.includes(event.lens), 'auch Ereignisse tragen eine Linse')
  const skill = skillFxSignature('alpha')
  const composed = composeFx({ eventType: 'job.failed', skillId: 'alpha', seed: 5 })
  eq(composed.shader, skill.shader, 'Emergenz: Shader kommt vom Skill')
  ok(composed.lens.length > 0, 'Emergenz: Ereignis liefert die Linse')
  ok(composed.mutators.length >= 2)
  ok(composed.blocks.length === 2, 'Ereignis und Skill mischen ihre Bloecke')
  eq(composeFx({ eventType: 'job.failed', skillId: 'alpha', seed: 5 }), composed)
  const dropped = normalizeFx({ tone: 'bad', blocks: ['rain'], mutators: ['pulse'], animation: 'pop', shader: 'quatsch', lens: 'auch-quatsch', seed: 1 })
  eq(dropped.shader, '')
  eq(dropped.lens, '')
  eq(normalizeFx({ tone: 'SKILL', blocks: ['rune', 'rune'], mutators: ['pulse'], animation: 'dash', shader: 'frost', lens: 'prism', seed: 2 }).lens, 'prism')
  ok(shuffleAnimations(3)[0] !== FX_UNKNOWN, 'Animations-Shuffler liefert gueltige Animation')
  notOk(normalizeFx({ tone: 'unknown', blocks: [], mutators: [], animation: 'x' }).blocks.length > 0)
})

const FX_UNKNOWN = '__nie__'

test('ui.battle.ui_wiring', () => {
  const stage = read('factory/app/GameStage.jsx')
  includes(stage, 'BattleHud')
  includes(stage, '<BattleHud jobs={jobs} events={events} />')
  const hud = read('factory/app/BattleHud.jsx')
  includes(hud, 'battleFromJobs')
  includes(hud, 'spawnsFromEvents')
  includes(hud, 'data-battle-status')
  const css = read('factory/app/stage-deck.css')
  includes(css, '.battle-hud')
  includes(css, '.battle-entry.is-defeated')
  const evo = read('factory/app/EvolutionView.jsx')
  includes(evo, 'SkillFxBadge')
  includes(evo, '<SkillFxBadge skillId={block.skillId} />')
  const badge = read('factory/app/SkillFxBadge.jsx')
  includes(badge, 'skillFxSignature')
  includes(badge, 'data-shader={sig.shader}')
  includes(badge, 'data-lens={sig.lens}')
  const evoCss = read('factory/app/evolution.css')
  includes(evoCss, '.evo-skill-fx[data-shader="frost"]')
  const missions = read('factory/app/MissionsView.jsx')
  includes(missions, "title={mission.goal || 'Ohne Ziel'}")
  const deckCss = read('factory/app/deck.css')
  includes(deckCss, '-webkit-line-clamp: 4')
})
