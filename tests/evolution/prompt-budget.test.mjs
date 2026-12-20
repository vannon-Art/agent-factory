// Pflichtfaelle fuer das dynamische Prompt-Budget: kein fester Startdeckel,
// offener erster Lauf (null), gelernte Unter-/Obergrenze je Rolle aus echten
// promptPlan.chars und der Hub-Bonus aus freigeschaltetem Weitblick.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok } from '../helpers/harness.mjs'
import { createStore } from '../../factory/runtime/store.mjs'
import { createRuntime } from '../../factory/runtime/service.mjs'
import { createWorkspace } from '../../factory/runtime/workspace.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import {
  PROMPT_BUDGET_MIN_ROUNDS,
  promptBudgetSamples,
  promptBudgetBounds,
  promptBudgetForRole,
} from '../../factory/evolution/prompt-budget.mjs'
import { hubBudgetBonus, HUB_BUDGET_KEY } from '../../factory/evolution/hub.mjs'
import { TEST_PROVIDER, contract, scriptedLlm, testKeys } from '../runtime/fake.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const rolesDir = path.join(ROOT, 'factory/roles')
const libraryDir = path.join(ROOT, 'factory/skill')

export const required = [
  'evolution.prompt_budget.open_until_min_rounds',
  'evolution.prompt_budget.bounds_from_real_samples',
  'evolution.prompt_budget.service_uses_learned_budget',
  'evolution.prompt_budget.hub_bonus_percent',
]

function seedJob(store, { id, role, chars, now }) {
  store.createJob({ id, role, goal: 'Messung fuer das Budget.', now })
  store.claimJob(id)
  store.finishJob(id, { state: 'complete', exit: 0, result: { promptPlan: { chars } }, now: now + 1 })
}

function makeRuntime({ replies = [] } = {}) {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-promptbudget-'))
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
    providers: [TEST_PROVIDER], env: {}, getValues: testKeys(), provider: 'testprov',
    rolesDir, root: baseDir, now: () => (clock += 1), evolution: true,
  })
  return {
    store, eventLog, llm, runtime,
    cleanup: () => { store.close(); fs.rmSync(baseDir, { recursive: true, force: true }) },
  }
}

const projectReply = () => ({ content: JSON.stringify(contract({ tests: [], changeReasons: {} })) })

test('evolution.prompt_budget.open_until_min_rounds', () => {
  const store = createStore({ file: ':memory:' })
  try {
    ok(PROMPT_BUDGET_MIN_ROUNDS >= 2, 'mindestens zwei Runden bis zur Grenze')
    for (let index = 0; index < PROMPT_BUDGET_MIN_ROUNDS - 1; index += 1) {
      seedJob(store, { id: `j-open-${index}`, role: 'editor', chars: 1000 + index, now: 100 + index })
    }
    const open = promptBudgetForRole({ store, role: 'editor' })
    eq(open.mode, 'open')
    eq(open.budgetChars, null)
    eq(open.lower, null)
    eq(open.upper, null)
    eq(open.rounds, PROMPT_BUDGET_MIN_ROUNDS - 1)
    seedJob(store, { id: 'j-open-last', role: 'editor', chars: 1004, now: 200 })
    const learned = promptBudgetForRole({ store, role: 'editor' })
    eq(learned.mode, 'learned')
    eq(learned.lower, 1000)
    eq(learned.upper, 1004)
    eq(learned.budgetChars, 1004)
    eq(learned.rounds, PROMPT_BUDGET_MIN_ROUNDS)
  } finally { store.close() }
})

test('evolution.prompt_budget.bounds_from_real_samples', () => {
  const store = createStore({ file: ':memory:' })
  try {
    seedJob(store, { id: 'j-a', role: 'crosscheck', chars: 1200, now: 100 })
    seedJob(store, { id: 'j-b', role: 'crosscheck', chars: 800, now: 110 })
    seedJob(store, { id: 'j-c', role: 'crosscheck', chars: 1500, now: 120 })
    seedJob(store, { id: 'j-other', role: 'editor', chars: 99, now: 130 })
    store.createJob({ id: 'j-noplan', role: 'crosscheck', goal: 'ohne Plan', now: 140 })
    store.claimJob('j-noplan')
    store.finishJob('j-noplan', { state: 'failed', exit: 95, result: { code: 'contract_invalid' }, now: 141 })
    eq(promptBudgetSamples(store.listJobs(), 'crosscheck'), [1200, 800, 1500])
    eq(promptBudgetSamples(store.listJobs(), 'unbekannt'), [])
    eq(promptBudgetBounds([100, 300]), { lower: null, upper: null, rounds: 2, open: true })
    eq(promptBudgetBounds([100, 300, 200]), { lower: 100, upper: 300, rounds: 3, open: false })

    const learned = promptBudgetForRole({ store, role: 'crosscheck' })
    eq(learned.lower, 800)
    eq(learned.upper, 1500)
    eq(learned.budgetChars, 1500)
    eq(promptBudgetForRole({ store, role: 'crosscheck', bonusPercent: 20 }).budgetChars, 1800)
    eq(promptBudgetForRole({ store, role: 'crosscheck', bonusPercent: -5 }).budgetChars, 1500)
  } finally { store.close() }
})

test('evolution.prompt_budget.hub_bonus_percent', () => {
  const store = createStore({ file: ':memory:' })
  try {
    eq(hubBudgetBonus(store), 0)
    store.setSetting(HUB_BUDGET_KEY, '20', { now: 1 })
    eq(hubBudgetBonus(store), 20)
    store.setSetting(HUB_BUDGET_KEY, 'quatsch', { now: 2 })
    eq(hubBudgetBonus(store), 0)
    store.setSetting(HUB_BUDGET_KEY, '140', { now: 3 })
    eq(hubBudgetBonus(store), 0)
  } finally { store.close() }
})

test('evolution.prompt_budget.service_uses_learned_budget', async () => {
  // Der Drain im runNext fuehrt die Routine direkt aus; die skriptierten
  // Antworten muessen die Routine-Runden mit abdecken.
  const h = makeRuntime({ replies: [projectReply(), projectReply(), projectReply(), projectReply(), projectReply(), projectReply()] })
  try {
    h.runtime.submitJob({ role: 'editor', goal: 'Erster Lauf offen.' })
    await h.runtime.runNext()
    const first = h.store.listJobs().find((entry) => entry.goal === 'Erster Lauf offen.')
    ok(first.result.promptPlan, 'promptPlan fehlt')
    eq(first.result.promptPlan.budgetChars, null, 'erster Lauf ist offen')
    eq(first.result.promptPlan.droppedParts, [])

    seedJob(h.store, { id: 'seed-1', role: 'editor', chars: 700, now: 200 })
    seedJob(h.store, { id: 'seed-2', role: 'editor', chars: 760, now: 210 })
    h.store.setSetting(HUB_BUDGET_KEY, '20', { now: 220 })

    h.runtime.submitJob({ role: 'editor', goal: 'Lauf mit gelerntem Budget.' })
    await h.runtime.runNext()
    const samples = h.store.listJobs()
      .filter((entry) => entry.role === 'editor' && Number.isInteger(entry.result?.promptPlan?.chars))
      .slice(0, PROMPT_BUDGET_MIN_ROUNDS)
      .map((entry) => entry.result.promptPlan.chars)
    eq(samples.length, PROMPT_BUDGET_MIN_ROUNDS)
    const upper = Math.max(...samples)
    const lower = Math.min(...samples)
    const second = h.store.listJobs().find((entry) => entry.goal === 'Lauf mit gelerntem Budget.')
    eq(second.result.promptPlan.budgetLower, lower)
    eq(second.result.promptPlan.budgetUpper, upper)
    eq(second.result.promptPlan.budgetChars, Math.ceil((upper * 120) / 100))
  } finally { h.cleanup() }
})
