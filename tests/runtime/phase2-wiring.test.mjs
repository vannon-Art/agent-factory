// Pflichtfaelle fuer die funktionale Phase-2-Verdrahtung: eine Rollen-Whitelist,
// Guard-Validatoren in den gelernten Skills und typisierte Ablehnung von
// ungueltiger Rolle oder kaputtem JSON vor dem naechsten Modell-Call.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk, throws, includes } from '../helpers/harness.mjs'
import { createStore } from '../../factory/runtime/store.mjs'
import { createWorkspace } from '../../factory/runtime/workspace.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { createRuntime } from '../../factory/runtime/service.mjs'
import { composeLearnedSkills } from '../../factory/skills/blocks.mjs'
import { ROLE_WHITELIST, roleWhitelistProblem } from '../../factory/core/roles.mjs'
import { GUARD_SKILL_IDS } from '../../factory/runtime/role-guard.mjs'
import { parsePhase2 } from '../../factory/evolution/routine.mjs'
import {
  normalizePromptBlockDraft, normalizeSkillBlockDraft, normalizeIntentDraft,
} from '../../factory/evolution/blocks.mjs'
import { TEST_PROVIDER, contract, scriptedLlm, testKeys } from './fake.mjs'

export const required = [
  'runtime.phase2.role_whitelist_exact',
  'runtime.phase2.draft_normalizers_reject_invalid_role',
  'runtime.phase2.guard_skills_enforce_whitelist_and_json',
  'runtime.phase2.phase2_draft_bad_role_role_invalid',
  'runtime.phase2.invalid_role_rejected_before_followup_no_xp',
  'runtime.phase2.broken_json_rejected_before_followup_no_xp',
]

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const rolesDir = path.join(ROOT, 'factory/roles')
const libraryDir = path.join(ROOT, 'factory/skill')
const guardBlock = (skillId, over = {}) => ({
  id: 'sb-1', skillId, title: 'Guard', body: 'Erzwinge Whitelist und JSON.',
  roles: ['editor'], stages: [], weight: 10, status: 'active', ...over,
})
const reply = (value) => ({ content: JSON.stringify(value) })

function makeRuntime({ replies = [], learnedSkillIds = ['learned-output-guard'] } = {}) {
  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-phase2-'))
  const dir = path.join(baseDir, 'workspace')
  const targetDir = path.join(baseDir, 'target')
  fs.mkdirSync(dir, { recursive: true })
  fs.mkdirSync(targetDir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'app.txt'), 'alt\n')
  const store = createStore({ file: ':memory:' })
  const eventLog = createEventLog()
  const workspace = createWorkspace({ root: dir })
  const learned = composeLearnedSkills(learnedSkillIds.map((skillId, index) => guardBlock(skillId, { id: `sb-${index + 1}` })))
  const skillEngine = createSkillEngine({ libraryDir, rolesDir, builtins: [], learnedSkills: learned })
  const llm = scriptedLlm(replies)
  let clock = 10000
  const runtime = createRuntime({
    store, eventLog, workspace, applyDir: targetDir,
    config: { maxSteps: 5, budgets: { requestTimeoutMs: 1000 } },
    skillEngine, llm, providers: [TEST_PROVIDER], env: {}, getValues: testKeys(),
    provider: 'testprov', rolesDir, root: baseDir, now: () => (clock += 1),
  })
  return {
    store, eventLog, llm, runtime,
    cleanup: () => { store.close(); fs.rmSync(baseDir, { recursive: true, force: true }) },
  }
}

test('runtime.phase2.role_whitelist_exact', () => {
  eq([...ROLE_WHITELIST], [
    'orchestrator', 'editor', 'crosscheck', 'evil-twin', 'gate',
    'test-agent', 'harden', 'basher', 'preflight', 'runner',
  ])
  eq(GUARD_SKILL_IDS, ['learned-output-guard', 'hub-repair-delegation', 'learned-output-contract'])
  for (const role of ROLE_WHITELIST) ok(!roleWhitelistProblem(role), role)
  for (const role of ['student', 'publish', 'kontext', 'main', '']) ok(roleWhitelistProblem(role), role)
})

test('runtime.phase2.draft_normalizers_reject_invalid_role', () => {
  const basePrompt = { role: 'student', part: 'rules', title: 'Titel', body: 'Inhalt' }
  const promptError = throws(() => normalizePromptBlockDraft(basePrompt))
  eq(promptError.code, 'role_invalid')
  const syntaxError = throws(() => normalizePromptBlockDraft({ ...basePrompt, role: 'Editor!' }))
  eq(syntaxError.code, 'prompt_block_invalid')
  eq(normalizePromptBlockDraft({ ...basePrompt, role: '*' }).role, '*')
  const skillError = throws(() => normalizeSkillBlockDraft({ skillId: 'learned-x', title: 'T', body: 'B', roles: ['editor', 'student'] }))
  eq(skillError.code, 'role_invalid')
  const intentError = throws(() => normalizeIntentDraft({ id: 'intent-x', title: 'T', role: 'student' }))
  eq(intentError.code, 'role_invalid')
  const learnedError = throws(() => composeLearnedSkills([guardBlock('learned-fokus', { roles: ['student'] })]))
  eq(learnedError.code, 'role_invalid')
})

test('runtime.phase2.guard_skills_enforce_whitelist_and_json', () => {
  for (const skillId of GUARD_SKILL_IDS) {
    const [skill] = composeLearnedSkills([guardBlock(skillId)])
    eq(skill.validators, [{ type: 'one_of', field: 'role', values: [...ROLE_WHITELIST] }], skillId)
  }
  const [plain] = composeLearnedSkills([guardBlock('learned-fokus')])
  eq(plain.validators, [], 'normale gelernte Skills behalten leere Validatoren')
})

test('runtime.phase2.phase2_draft_bad_role_role_invalid', () => {
  const phase2 = {
    promptBlocks: [{ role: 'student', part: 'rules', title: 'Rollen', body: 'Nur Whitelist.' }],
    skillBlocks: [],
  }
  const error = throws(() => parsePhase2(JSON.stringify(phase2), { skillEngine: createSkillEngine({ libraryDir, rolesDir }) }))
  eq(error.code, 'role_invalid')
  includes(error.message, 'student')
})

test('runtime.phase2.invalid_role_rejected_before_followup_no_xp', async () => {
  for (const skillId of GUARD_SKILL_IDS) {
    const badRole = contract({ role: 'student', tests: [], changeReasons: {} })
    const h = makeRuntime({ replies: [reply(badRole)], learnedSkillIds: [skillId] })
    try {
      const job = h.runtime.submitJob({ role: 'editor', goal: `Pruefe Guard ${skillId}.` })
      const outcome = await h.runtime.runNext()
      eq(outcome.state, 'failed', skillId)
      eq(outcome.exit, 95, skillId)
      const stored = h.store.getJob(job.id)
      eq(stored.result.code, 'role_invalid', skillId)
      eq(stored.result.anomaly.type, 'role_violation', skillId)
      eq(stored.result.jsonConstraint, 'enforced', skillId)
      const rejected = h.eventLog.list().find((event) => event.type === 'role.rejected')
      ok(rejected, `${skillId}: role.rejected fehlt`)
      eq(rejected.payload, { jobId: job.id, expectedRole: 'editor', actualRole: 'student', code: 'role_invalid' })
      eq(h.llm.calls.length, 1, 'kein zweiter Modell-Call')
      eq(h.store.listJobs().length, 1, 'kein Folgejob')
      eq(h.eventLog.list().filter((event) => event.type === 'job.assigned').length, 1)
      eq(h.eventLog.list().filter((event) => event.type === 'skill.learned').length, 0, 'kein XP')
      eq(h.store.listSkillProgress('editor'), [])
      eq(await h.runtime.tick(), [])
    } finally { h.cleanup() }
  }
})

test('runtime.phase2.broken_json_rejected_before_followup_no_xp', async () => {
  for (const skillId of GUARD_SKILL_IDS) {
    const h = makeRuntime({ replies: [{ content: 'Ich habe nur Prosa geliefert, kein JSON.' }], learnedSkillIds: [skillId] })
    try {
      const job = h.runtime.submitJob({ role: 'editor', goal: `Pruefe JSON-Guard ${skillId}.` })
      const outcome = await h.runtime.runNext()
      eq(outcome.state, 'failed', skillId)
      eq(outcome.exit, 95, skillId)
      const stored = h.store.getJob(job.id)
      eq(stored.result.code, 'contract_invalid', skillId)
      eq(stored.result.anomaly, { type: 'contract_violation', severity: 'high', cause: 'contract_missing_or_invalid_json' })
      eq(stored.result.jsonConstraint, 'enforced', skillId)
      eq(h.llm.calls.length, 1, 'kaputtes JSON ist terminal: nur ein Modell-Call')
      eq(h.store.listJobs().length, 1, 'kein Folgejob')
      eq(h.eventLog.list().filter((event) => event.type === 'job.assigned').length, 1)
      eq(h.eventLog.list().filter((event) => event.type === 'skill.learned').length, 0, 'kein XP')
      eq(h.store.listSkillProgress('editor'), [])
      eq(await h.runtime.tick(), [])
    } finally { h.cleanup() }
  }
})
