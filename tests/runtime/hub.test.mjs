// Pflichtfaelle fuer den Hub: echte XP/Stufen aus Store-Daten, gesperrte
// Upgrades, Freischaltung mit echten Wirkungen auf den naechsten Lauf
// (Prompt-Baustein, gelernter Skill, Prompt-Budget) und ehrliches Aus ohne
// aktive Evolution-Routine.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk, includes, throws } from '../helpers/harness.mjs'
import { createStore } from '../../factory/runtime/store.mjs'
import { createWorkspace } from '../../factory/runtime/workspace.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { createRuntime } from '../../factory/runtime/service.mjs'
import { hubLevelForXp } from '../../factory/evolution/hub.mjs'
import { TEST_PROVIDER, contract, scriptedLlm, testKeys, toolCall } from './fake.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const rolesDir = path.join(ROOT, 'factory/roles')
const libraryDir = path.join(ROOT, 'factory/skill')
const EVO_PROVIDER = { ...TEST_PROVIDER, id: 'evoprov', name: 'Evo', free: true, models: [{ id: 'test-model' }] }

export const required = [
  'runtime.hub.level_and_xp_from_real_data',
  'runtime.hub.upgrades_require_real_progress',
  'runtime.hub.unlock_prompt_changes_next_turn',
  'runtime.hub.unlock_skill_changes_next_turn',
  'runtime.hub.unlock_config_raises_prompt_budget',
  'runtime.hub.disabled_runtime_stays_off',
]

const projectReply = () => ({ content: JSON.stringify(contract({ tests: [], changeReasons: {} })) })
const firstReply = () => ({ content: JSON.stringify(contract()) })
// Der Drain im runNext fuehrt die Routine direkt nach jedem Turn aus; diese
// Antworten halten die Routine-Runden gueltig und billig.
const routinePhase1 = () => ({ content: JSON.stringify({ summary: 'Routine prueft.', patterns: [], anomalies: [], priorities: [], task: 'Pflege.' }) })
const routinePhase2 = () => ({ content: JSON.stringify({ promptBlocks: [], skillBlocks: [], intents: [] }) })

function makeRuntime({ replies = [], evolution = true } = {}) {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-hub-'))
  const dir = path.join(baseDir, 'workspace')
  const targetDir = path.join(baseDir, 'target')
  fs.mkdirSync(dir, { recursive: true })
  fs.mkdirSync(targetDir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'app.txt'), 'alt\n')
  fs.writeFileSync(path.join(targetDir, 'app.txt'), 'alt\n')
  const store = createStore({ file: ':memory:' })
  const eventLog = createEventLog({ now: () => 9000 })
  const llm = scriptedLlm(replies)
  let clock = 10000
  const runtime = createRuntime({
    store, eventLog, workspace: createWorkspace({ root: dir }), applyDir: targetDir,
    config: { maxSteps: 5, budgets: { requestTimeoutMs: 1000 } },
    skillEngine: createSkillEngine({ libraryDir, rolesDir }), llm,
    providers: [EVO_PROVIDER], env: {}, getValues: testKeys(), provider: 'evoprov',
    rolesDir, root: baseDir, now: () => (clock += 1), evolution,
  })
  return {
    baseDir, store, eventLog, llm, runtime,
    cleanup: () => { store.close(); fs.rmSync(baseDir, { recursive: true, force: true }) },
  }
}

test('runtime.hub.level_and_xp_from_real_data', () => {
  eq(hubLevelForXp(0), { level: 1, xp: 0, levelFloor: 0, nextLevelXp: 50, progress: 0 })
  eq(hubLevelForXp(25).progress, 50)
  eq(hubLevelForXp(50).level, 2)
  eq(hubLevelForXp(140).level, 3)
  eq(hubLevelForXp(820).level, 6)
  eq(hubLevelForXp(820).nextLevelXp, null)
  eq(hubLevelForXp(820).progress, 100)
  eq(hubLevelForXp(-5).level, 1)
  eq(hubLevelForXp('viel').xp, 0)

  const h = makeRuntime({ replies: [] })
  try {
    const fresh = h.runtime.hubSnapshot()
    eq(fresh.xp, 0)
    eq(fresh.level, 1)
    eq(fresh.figures, {})
    eq(fresh.stats.completedJobs, 0)
    ok(fresh.upgrades.every((upgrade) => upgrade.unlocked === false && upgrade.eligible === false))

    const job = h.store.createJob({ id: 'job-xp', role: 'editor', goal: 'XP messen.' })
    h.store.finishJob(job.id, {
      state: 'complete', exit: 0, result: {}, deliverable: { id: 'dlv-xp', applied: true, status: 'complete' }, now: 1,
    })
    const snap = h.runtime.hubSnapshot()
    eq(snap.stats.completedJobs, 1)
    eq(snap.stats.deliveries, 1)
    eq(snap.stats.appliedDeliveries, 1)
    eq(snap.xp, 35, '20 fuer Abschluss plus 15 fuer angewendete Beute')
    eq(snap.level, 1)
    eq(snap.progress, 70)
  } finally { h.cleanup() }
})

test('runtime.hub.upgrades_require_real_progress', async () => {
  const h = makeRuntime({ replies: [toolCall('write_file', { path: 'app.txt', content: 'neu\n' }), firstReply()] })
  try {
    const locked = throws(() => h.runtime.unlockHubUpgrade({ upgradeId: 'handoff-schmiede' }))
    eq(locked.code, 'hub_upgrade_locked')
    const unknown = throws(() => h.runtime.unlockHubUpgrade({ upgradeId: 'gibt-es-nicht' }))
    eq(unknown.code, 'hub_upgrade_unknown')
    const empty = throws(() => h.runtime.unlockHubUpgrade({}))
    eq(empty.code, 'hub_upgrade_unknown')

    const job = h.runtime.submitJob({ role: 'editor', goal: 'Erster Projektlauf.' })
    await h.runtime.runNext()
    const stored = h.store.getJob(job.id)
    eq(stored.state, 'complete')
    ok(stored.deliverable, 'erster Lauf muss echte Beute liefern')
    const before = h.runtime.hubSnapshot()
    eq(before.xp, 20)
    eq(before.stats.deliveries, 1)
    eq(before.upgrades.find((entry) => entry.id === 'handoff-schmiede').eligible, true)
    eq(before.upgrades.find((entry) => entry.id === 'beleg-waechter').eligible, true)
    eq(before.upgrades.find((entry) => entry.id === 'weitblick').eligible, false)
    const wideLocked = throws(() => h.runtime.unlockHubUpgrade({ upgradeId: 'weitblick' }))
    eq(wideLocked.code, 'hub_upgrade_locked')
    eq(h.store.listPromptBlocks({ status: 'active' }).length, 0)

    const unlocked = h.runtime.unlockHubUpgrade({ upgradeId: 'handoff-schmiede' })
    eq(unlocked.upgrades.find((entry) => entry.id === 'handoff-schmiede').unlocked, true)
    eq(unlocked.xp, 25, 'aktiver Prompt-Baustein bringt 5 Lern-XP')
    eq(h.store.listPromptBlocks({ status: 'active' }).length, 1)
    const again = h.runtime.unlockHubUpgrade({ upgradeId: 'handoff-schmiede' })
    eq(again.xp, 25, 'doppelte Freischaltung legt keinen zweiten Block an')
    eq(h.store.listPromptBlocks({ status: 'active' }).length, 1)
  } finally { h.cleanup() }
})

test('runtime.hub.unlock_prompt_changes_next_turn', async () => {
  const h = makeRuntime({
    replies: [toolCall('write_file', { path: 'app.txt', content: 'neu\n' }), firstReply(), routinePhase1(), routinePhase2(), projectReply(), routinePhase1(), routinePhase2()],
  })
  try {
    h.runtime.submitJob({ role: 'editor', goal: 'Erster Lauf.' })
    await h.runtime.runNext()
    h.runtime.unlockHubUpgrade({ upgradeId: 'handoff-schmiede' })

    const second = h.runtime.submitJob({ role: 'editor', goal: 'Zweiter Lauf.' })
    await h.runtime.runNext()
    const stored = h.store.getJob(second.id)
    const plan = stored.result.promptPlan
    ok(plan, 'promptPlan fehlt')
    includes(plan.blockIds, 'hub-prompt-handoff')
    const system = h.llm.calls[4].messages[0].content
    includes(system, 'Hub: Handoff schaerfen')
    includes(system, 'naechster Schritt, offene Punkte und betroffene Pfade')
    eq(h.llm.calls.length, 7, 'zwei Projektlaeufe mit je einer Routine-Runde')
  } finally { h.cleanup() }
})

test('runtime.hub.unlock_skill_changes_next_turn', async () => {
  const h = makeRuntime({
    replies: [toolCall('write_file', { path: 'app.txt', content: 'neu\n' }), firstReply(), routinePhase1(), routinePhase2(), projectReply(), routinePhase1(), routinePhase2()],
  })
  try {
    const first = h.runtime.submitJob({ role: 'editor', goal: 'Lauf ohne Hub-Skill.' })
    await h.runtime.runNext()
    notOk(h.store.getJob(first.id).result.promptPlan.skillIds.includes('hub-belegwaechter'))

    h.runtime.unlockHubUpgrade({ upgradeId: 'beleg-waechter' })
    const block = h.store.listSkillBlocks({ status: 'active' }).find((entry) => entry.id === 'hub-skill-proof')
    ok(block, 'Skill-Baustein fehlt')
    eq(block.skillId, 'hub-belegwaechter')

    const second = h.runtime.submitJob({ role: 'editor', goal: 'Lauf mit Hub-Skill.' })
    await h.runtime.runNext()
    const stored = h.store.getJob(second.id)
    includes(stored.result.promptPlan.skillIds, 'hub-belegwaechter')
    const system = h.llm.calls[4].messages[0].content
    includes(system, 'hub-belegwaechter')
    includes(system, 'Belege jede Aenderung mit Test, Pfad und Zeile.')
    const activated = h.eventLog.list().filter((event) => event.type === 'skill.activated').map((event) => event.payload.skillId)
    includes(activated, 'hub-belegwaechter')
  } finally { h.cleanup() }
})

test('runtime.hub.unlock_config_raises_prompt_budget', async () => {
  const h = makeRuntime({
    replies: [
      toolCall('write_file', { path: 'app.txt', content: 'neu\n' }), firstReply(), routinePhase1(), routinePhase2(),
      projectReply(), routinePhase1(), routinePhase2(),
      projectReply(), routinePhase1(), routinePhase2(),
      projectReply(), routinePhase1(), routinePhase2(),
      projectReply(), routinePhase1(), routinePhase2(),
    ],
  })
  try {
    const first = h.runtime.submitJob({ role: 'editor', goal: 'Lauf eins.' })
    await h.runtime.runNext()
    const second = h.runtime.submitJob({ role: 'editor', goal: 'Lauf zwei.' })
    await h.runtime.runNext()
    eq(h.store.getJob(first.id).result.promptPlan.budgetChars, null, 'offener Start ohne Deckel')
    eq(h.store.getJob(second.id).result.promptPlan.budgetChars, null)

    const run = h.store.listRoutineRuns()[0]
    ok(run, 'Routine-Lauf fehlt')
    h.store.updateRoutineRun(run.id, {
      status: 'complete', task: 'Testlauf', phase1: { summary: 'ok' }, phase2: { promptBlocks: [], skillBlocks: [] }, now: 2,
    })
    const third = h.runtime.submitJob({ role: 'editor', goal: 'Lauf drei.' })
    await h.runtime.runNext()
    eq(h.store.getJob(third.id).result.promptPlan.budgetChars, null, 'noch zu wenige Runden fuer eine Grenze')

    const fourth = h.runtime.submitJob({ role: 'editor', goal: 'Lauf vier.' })
    await h.runtime.runNext()
    const learned = h.store.getJob(fourth.id).result.promptPlan
    ok(Number.isInteger(learned.budgetChars), 'gelerntes Budget fehlt')
    eq(learned.budgetChars, learned.budgetUpper)
    ok(learned.budgetLower <= learned.budgetUpper, 'Untergrenze darf nicht ueber der Obergrenze liegen')
    const learnedBudget = learned.budgetChars

    ok(h.runtime.hubSnapshot().stats.evolutionRuns >= 1, 'echte Routine-Laeufe werden gezaehlt')
    h.runtime.unlockHubUpgrade({ upgradeId: 'weitblick' })
    eq(h.store.getSetting('hub.promptBudget'), '20')

    const fifth = h.runtime.submitJob({ role: 'editor', goal: 'Lauf fuenf.' })
    await h.runtime.runNext()
    eq(h.store.getJob(fifth.id).result.promptPlan.budgetChars, Math.ceil((learnedBudget * 120) / 100))
    eq(h.store.getJob(fourth.id).result.promptPlan.budgetChars, learnedBudget, 'frueherer Lauf bleibt unveraendert')
  } finally { h.cleanup() }
})

test('runtime.hub.disabled_runtime_stays_off', async () => {
  const h = makeRuntime({ evolution: false, replies: [] })
  try {
    eq(h.runtime.evolutionEnabled, false)
    eq(h.runtime.hubSnapshot(), null)
    const error = throws(() => h.runtime.unlockHubUpgrade({ upgradeId: 'handoff-schmiede' }))
    eq(error.code, 'hub_disabled')
    includes(error.message, 'Evolution')
  } finally { h.cleanup() }
})
