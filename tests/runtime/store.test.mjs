// Pflichtfaelle fuer den Store: Jobs (anlegen, beanspruchen, abschliessen),
// Missionen, Skill-Fortschritt und echte Datei-Persistenz.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test, eq, ok, throws } from '../helpers/harness.mjs'
import { createStore } from '../../factory/runtime/store.mjs'

export const required = [
  'runtime.store.job_create_defaults',
  'runtime.store.job_duplicate_and_invalid',
  'runtime.store.claim_oldest',
  'runtime.store.finish_roundtrip',
  'runtime.store.finish_errors',
  'runtime.store.mission_lifecycle',
  'runtime.store.mission_errors',
  'runtime.store.skill_progress_upsert',
  'runtime.store.skill_progress_other_role',
  'runtime.store.skill_progress_invalid',
  'runtime.store.file_persistence',
]

function makeStore(at = 1000) {
  const queue = [at]
  return createStore({ file: ':memory:', now: () => queue[0] })
}

test('runtime.store.job_create_defaults', () => {
  const s = makeStore(1000)
  const job = s.createJob({ id: 'j1', role: 'editor', goal: 'Datei aendern' })
  eq(job.id, 'j1')
  eq(job.state, 'queued')
  eq(job.role, 'editor')
  eq(job.goal, 'Datei aendern')
  eq(job.missionId, null)
  eq(job.stage, null)
  eq(job.exit, null)
  eq(job.result, null)
  eq(job.deliverable, null)
  eq(job.replacesJobId, null)
  eq(job.generation, 1)
  eq(job.createdAt, 1000)
  eq(job.updatedAt, 1000)
  const auto = s.createJob({ role: 'editor', goal: 'ohne id', stage: 'implement', missionId: 'm1' })
  ok(typeof auto.id === 'string' && auto.id.startsWith('job-'))
  eq(auto.stage, 'implement')
  eq(auto.missionId, 'm1')
  ok(s.getJob('gibt-es-nicht') === null)
  s.close()
})

test('runtime.store.job_duplicate_and_invalid', () => {
  const s = makeStore()
  s.createJob({ id: 'j1', role: 'editor', goal: 'eins' })
  eq(throws(() => s.createJob({ id: 'j1', role: 'editor', goal: 'zwei' }), /existiert/).code, 'job_exists')
  eq(throws(() => s.createJob({ id: 'j2', role: '', goal: 'x' }), /Rolle/).code, 'bad_request')
  eq(throws(() => s.createJob({ id: 'j2', role: 'editor', goal: '  ' }), /Ziel/).code, 'bad_request')
  eq(throws(() => s.createJob({ id: 'j2', role: 'editor', goal: 'x', generation: 0 }), /generation/).code, 'bad_request')
  s.close()
})

test('runtime.store.claim_oldest', () => {
  const s = createStore({ file: ':memory:' })
  const first = s.createJob({ id: 'alt', role: 'editor', goal: 'aelter', now: 1000 })
  s.createJob({ id: 'neu', role: 'editor', goal: 'neuer', now: 2000 })
  eq(first.state, 'queued')
  const claimed = s.claimNextJob({ now: 3000 })
  eq(claimed.id, 'alt')
  eq(claimed.state, 'running')
  eq(claimed.updatedAt, 3000)
  eq(s.claimNextJob().id, 'neu')
  eq(s.claimNextJob(), null)
  s.close()
})

test('runtime.store.finish_roundtrip', () => {
  const s = createStore({ file: ':memory:' })
  s.createJob({ id: 'j1', role: 'editor', goal: 'eins', now: 1000 })
  s.claimNextJob({ now: 1100 })
  const done = s.finishJob('j1', {
    state: 'complete', exit: 0, result: { contract: { status: 'complete' } },
    deliverable: { id: 'dlv-1', patch: '' }, now: 1200,
  })
  eq(done.state, 'complete')
  eq(done.exit, 0)
  eq(done.result, { contract: { status: 'complete' } })
  eq(done.deliverable, { id: 'dlv-1', patch: '' })
  eq(done.updatedAt, 1200)
  eq(s.listJobs().map((job) => job.id), ['j1'])
  s.createJob({ id: 'j2', role: 'runner', goal: 'zwei', now: 1300 })
  eq(s.listJobs().map((job) => job.id), ['j1', 'j2'])
  s.close()
})

test('runtime.store.finish_errors', () => {
  const s = makeStore()
  s.createJob({ id: 'j1', role: 'editor', goal: 'eins' })
  eq(throws(() => s.finishJob('fehlt', { state: 'complete' }), /fehlt/).code, 'job_missing')
  eq(throws(() => s.finishJob('j1', { state: '' }), /Zustand/).code, 'bad_request')
  eq(throws(() => s.finishJob('j1', { state: 'complete', exit: '0' }), /exit/).code, 'bad_request')
  s.close()
})

test('runtime.store.mission_lifecycle', () => {
  const s = createStore({ file: ':memory:' })
  const mission = s.createMission({ id: 'm1', goal: 'Ziel', now: 500 })
  eq(mission, { id: 'm1', goal: 'Ziel', stageIndex: 0, state: 'active', createdAt: 500, updatedAt: 500 })
  const moved = s.updateMission('m1', { stageIndex: 2, state: 'blocked', now: 600 })
  eq(moved.stageIndex, 2)
  eq(moved.state, 'blocked')
  eq(moved.updatedAt, 600)
  eq(s.getMission('m1').stageIndex, 2)
  eq(s.getMission('fehlt'), null)
  s.close()
})

test('runtime.store.mission_errors', () => {
  const s = makeStore()
  s.createMission({ id: 'm1', goal: 'Ziel' })
  eq(throws(() => s.createMission({ id: 'm1', goal: 'nochmal' }), /existiert/).code, 'mission_exists')
  eq(throws(() => s.createMission({ id: '', goal: 'x' }), /id/).code, 'bad_request')
  eq(throws(() => s.updateMission('fehlt', { state: 'done' }), /fehlt/).code, 'mission_missing')
  eq(throws(() => s.updateMission('m1', { stageIndex: -1 }), /stageIndex/).code, 'bad_request')
  eq(throws(() => s.updateMission('m1', { state: '' }), /Zustand/).code, 'bad_request')
  s.close()
})

test('runtime.store.skill_progress_upsert', () => {
  const s = createStore({ file: ':memory:' })
  eq(s.setSkillProgress('editor', 'diff-guard', { xp: 10, level: 1, now: 100 }), { role: 'editor', skillId: 'diff-guard', xp: 10, level: 1 })
  s.setSkillProgress('editor', 'diff-guard', { xp: 40, level: 2, now: 200 })
  eq(s.listSkillProgress('editor'), [{ role: 'editor', skillId: 'diff-guard', xp: 40, level: 2 }])
  s.setSkillProgress('editor', 'output-contract', { xp: 10, level: 1 })
  eq(s.listSkillProgress('editor').map((entry) => entry.skillId), ['diff-guard', 'output-contract'])
  s.close()
})

test('runtime.store.skill_progress_other_role', () => {
  const s = createStore({ file: ':memory:' })
  s.setSkillProgress('runner', 'paths-only', { xp: 30, level: 2 })
  s.setSkillProgress('editor', 'diff-guard', { xp: 10, level: 1 })
  eq(s.listSkillProgress('runner'), [{ role: 'runner', skillId: 'paths-only', xp: 30, level: 2 }])
  eq(s.listSkillProgress().map((entry) => `${entry.role}:${entry.skillId}`), ['editor:diff-guard', 'runner:paths-only'])
  s.close()
})

test('runtime.store.skill_progress_invalid', () => {
  const s = makeStore()
  eq(throws(() => s.setSkillProgress('', 'x', { xp: 1, level: 1 }), /Rolle/).code, 'bad_request')
  eq(throws(() => s.setSkillProgress('editor', '', { xp: 1, level: 1 }), /Skill-ID/).code, 'bad_request')
  eq(throws(() => s.setSkillProgress('editor', 'x', { xp: -1, level: 1 }), /xp/).code, 'bad_request')
  eq(throws(() => s.setSkillProgress('editor', 'x', { xp: 1, level: 0 }), /level/).code, 'bad_request')
  s.close()
})

test('runtime.store.file_persistence', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-store-'))
  const file = path.join(dir, 'nested', 'factory.db')
  const first = createStore({ file, now: () => 700 })
  first.createJob({ id: 'j1', role: 'editor', goal: 'bleibt' })
  first.finishJob('j1', { state: 'complete', exit: 0, result: { ok: true }, deliverable: null })
  first.setSkillProgress('editor', 'diff-guard', { xp: 10, level: 1 })
  first.close()
  ok(fs.existsSync(file), 'SQLite-Datei wurde angelegt')
  const second = createStore({ file })
  const job = second.getJob('j1')
  eq(job.state, 'complete')
  eq(job.result, { ok: true })
  eq(second.listSkillProgress('editor').length, 1)
  second.close()
  fs.rmSync(dir, { recursive: true, force: true })
})
