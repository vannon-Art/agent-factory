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
  'runtime.store.missions_listed',
  'runtime.store.skill_progress_upsert',
  'runtime.store.skill_progress_other_role',
  'runtime.store.skill_progress_invalid',
  'runtime.store.file_persistence',
  'runtime.store.deliverable_apply_roundtrip',
  'runtime.store.deliverable_apply_errors',
  'runtime.store.deliverable_apply_persists_file',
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

test('runtime.store.missions_listed', () => {
  const s = createStore({ file: ':memory:' })
  eq(s.listMissions(), [])
  const m1 = s.createMission({ id: 'm1', goal: 'Ziel eins', now: 500 })
  const m2 = s.createMission({ id: 'm2', goal: 'Ziel zwei', now: 600 })
  s.createMission({ id: 'm3', goal: 'Ziel drei', now: 600 })
  const listed = s.listMissions()
  eq(listed.map((mission) => mission.id), ['m1', 'm2', 'm3'])
  eq(listed[0], m1)
  eq(listed[0], s.getMission('m1'))
  eq(listed[1], m2)
  s.updateMission('m1', { stageIndex: 2, state: 'blocked', now: 700 })
  const updated = s.listMissions()
  eq(updated.map((mission) => mission.id), ['m1', 'm2', 'm3'])
  eq(updated[0].stageIndex, 2)
  eq(updated[0].state, 'blocked')
  eq(updated[0].updatedAt, 700)
  eq(updated[1].state, 'active')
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

const DELIVERABLE = Object.freeze({
  id: 'dlv-1',
  patch: '--- a/a.txt\n+++ b/a.txt\n',
  files: ['a.txt'],
  report: { summary: 'Kurzer Bericht.', tests: [], risks: [], nextActions: [] },
  status: 'complete',
})

function storeWithDeliverable() {
  const s = createStore({ file: ':memory:' })
  s.createJob({ id: 'j1', role: 'editor', goal: 'eins', now: 1000 })
  s.claimNextJob({ now: 1100 })
  s.finishJob('j1', { state: 'complete', exit: 0, result: { ok: true }, deliverable: DELIVERABLE, now: 1200 })
  return s
}

test('runtime.store.deliverable_apply_roundtrip', () => {
  const s = storeWithDeliverable()
  const updated = s.markDeliverableApplied('j1', { target: 'factory/targets/e2e', appliedAt: '2026-12-16T10:00:00.000Z', now: 1500 })
  eq(updated, { ...DELIVERABLE, applied: true, appliedAt: '2026-12-16T10:00:00.000Z', appliedTo: 'factory/targets/e2e' })
  const job = s.getJob('j1')
  eq(job.deliverable, updated)
  eq(job.updatedAt, 1500)
  eq(job.state, 'complete')
  eq(job.exit, 0)
  eq(job.result, { ok: true })
  eq(s.listJobs()[0].deliverable.applied, true)
  eq(throws(() => s.markDeliverableApplied('j1', { target: 'anderes', appliedAt: '2026-12-16T11:00:00.000Z' }), /bereits/).code, 'already_applied')
  eq(s.getJob('j1').deliverable, updated)
  s.close()
})

test('runtime.store.deliverable_apply_errors', () => {
  const s = createStore({ file: ':memory:' })
  eq(throws(() => s.markDeliverableApplied('fehlt', { target: 'x', appliedAt: '2026-12-16T10:00:00.000Z' }), /fehlt/).code, 'job_missing')
  s.createJob({ id: 'leer', role: 'editor', goal: 'ohne lieferung' })
  eq(throws(() => s.markDeliverableApplied('leer', { target: 'x', appliedAt: '2026-12-16T10:00:00.000Z' }), /Deliverable/).code, 'deliverable_missing')
  s.createJob({ id: 'j2', role: 'editor', goal: 'mit lieferung' })
  s.finishJob('j2', { state: 'complete', exit: 0, deliverable: DELIVERABLE })
  eq(throws(() => s.markDeliverableApplied('j2', { target: '   ', appliedAt: '2026-12-16T10:00:00.000Z' }), /target/).code, 'bad_request')
  eq(throws(() => s.markDeliverableApplied('j2', { target: 'ziel', appliedAt: '' }), /appliedAt/).code, 'bad_request')
  eq(throws(() => s.markDeliverableApplied('j2', { target: 42, appliedAt: '2026-12-16T10:00:00.000Z' }), /target/).code, 'bad_request')
  eq(s.getJob('j2').deliverable, DELIVERABLE)
  s.close()
})

test('runtime.store.deliverable_apply_persists_file', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-store-apply-'))
  const file = path.join(dir, 'runtime.db')
  const first = createStore({ file, now: () => 700 })
  first.createJob({ id: 'j1', role: 'editor', goal: 'bleibt' })
  first.finishJob('j1', { state: 'complete', exit: 0, deliverable: DELIVERABLE })
  const stamped = first.markDeliverableApplied('j1', { target: 'factory/targets/default', appliedAt: '2026-12-16T10:00:00.000Z' })
  first.close()
  const second = createStore({ file })
  const job = second.getJob('j1')
  eq(job.deliverable, stamped)
  eq(job.deliverable.applied, true)
  eq(job.deliverable.appliedTo, 'factory/targets/default')
  eq(second.listJobs()[0].deliverable.applied, true)
  eq(throws(() => second.markDeliverableApplied('j1', { target: 'x', appliedAt: '2026-12-16T11:00:00.000Z' }), /bereits/).code, 'already_applied')
  second.close()
  fs.rmSync(dir, { recursive: true, force: true })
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
