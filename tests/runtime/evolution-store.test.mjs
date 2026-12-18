// Pflichtfaelle fuer den Evolution-Store: getrennte Prompt-/Skill-Bausteine,
// Routine-Laeufe, Notizen, Intents und Settings. Jede Methode validiert,
// sortiert deterministisch und ueberlebt einen Reopen der Datei.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test, eq, ok, throws } from '../helpers/harness.mjs'
import { createStore } from '../../factory/runtime/store.mjs'

export const required = [
  'runtime.evolution_store.prompt_blocks_crud_sort',
  'runtime.evolution_store.prompt_blocks_validation',
  'runtime.evolution_store.skill_blocks_crud_sort',
  'runtime.evolution_store.skill_blocks_validation',
  'runtime.evolution_store.routine_runs_lifecycle',
  'runtime.evolution_store.routine_runs_validation',
  'runtime.evolution_store.routine_notes_order_limit',
  'runtime.evolution_store.intents_upsert_sort',
  'runtime.evolution_store.intents_validation',
  'runtime.evolution_store.settings_roundtrip',
  'runtime.evolution_store.persist_across_reopen',
  'runtime.evolution_store.duplicate_ids_rejected',
  'runtime.evolution_store.list_limits_and_status',
]

const badCode = (fn, code = 'bad_request') => {
  const error = throws(fn)
  eq(error.code, code, error.message)
  return error
}

function memoryStore() {
  let tick = 1000
  return createStore({ file: ':memory:', now: () => (tick += 10) })
}

test('runtime.evolution_store.prompt_blocks_crud_sort', () => {
  const store = memoryStore()
  try {
    const a = store.createPromptBlock({ role: 'editor', part: 'guidance', title: 'A', body: 'Text A', weight: 1, now: 100 })
    const b = store.createPromptBlock({ role: 'editor', part: 'guidance', title: 'B', body: 'Text B', weight: 5, now: 200 })
    const c = store.createPromptBlock({ role: 'editor', part: 'rules', title: 'C', body: 'Text C', weight: 5, now: 300 })
    const d = store.createPromptBlock({ role: '*', part: 'guidance', title: 'D', body: 'Text D', weight: 9, now: 400 })
    ok(a.id.startsWith('pb-'), `ID-Format: ${a.id}`)
    eq(a.status, 'active')
    eq(a.source, 'routine')
    eq(a.evidence, null)
    eq(store.listPromptBlocks().map((entry) => entry.id), [d.id, b.id, c.id, a.id])
    eq(store.listPromptBlocks({ role: 'editor' }).map((entry) => entry.id), [b.id, c.id, a.id])
    eq(store.listPromptBlocks({ role: 'nobody' }), [])
    store.createPromptBlock({ role: 'editor', part: 'guidance', title: 'Alt', body: 'Alt', status: 'retired', now: 500 })
    eq(store.listPromptBlocks().length, 4)
    eq(store.listPromptBlocks({ status: 'retired' }).map((entry) => entry.title), ['Alt'])
    eq(store.listPromptBlocks({ role: 'editor' })[0].weight, 5)
  } finally {
    store.close()
  }
})

test('runtime.evolution_store.prompt_blocks_validation', () => {
  const store = memoryStore()
  try {
    badCode(() => store.createPromptBlock({ role: '', part: 'guidance', title: 'T', body: 'B' }))
    badCode(() => store.createPromptBlock({ role: 'editor', part: 'Bad Part', title: 'T', body: 'B' }))
    badCode(() => store.createPromptBlock({ role: 'editor', part: 'guidance', title: ' ', body: 'B' }))
    badCode(() => store.createPromptBlock({ role: 'editor', part: 'guidance', title: 'T', body: '' }))
    badCode(() => store.createPromptBlock({ role: 'editor', part: 'guidance', title: 'T', body: 'B', weight: 0 }))
    badCode(() => store.createPromptBlock({ role: 'editor', part: 'guidance', title: 'T', body: 'B', weight: 101 }))
    badCode(() => store.createPromptBlock({ role: 'editor', part: 'guidance', title: 'T', body: 'B', weight: 1.5 }))
    badCode(() => store.createPromptBlock({ role: 'editor', part: 'guidance', title: 'T', body: 'B', status: 'weg' }))
    badCode(() => store.createPromptBlock({ role: 'editor', part: 'guidance', title: 'T', body: 'B', evidence: 7 }))
    badCode(() => store.listPromptBlocks({ status: 'weg' }))
  } finally {
    store.close()
  }
})

test('runtime.evolution_store.skill_blocks_crud_sort', () => {
  const store = memoryStore()
  try {
    const a = store.createSkillBlock({ skillId: 'learned-focus', title: 'Fokus', body: 'Erst lesen.', roles: ['Editor', 'editor'], stages: ['Implement'], weight: 2, now: 100 })
    const b = store.createSkillBlock({ skillId: 'learned-focus', title: 'Pruefen', body: 'Dann testen.', roles: ['editor'], stages: ['implement'], weight: 6, now: 200 })
    const c = store.createSkillBlock({ skillId: 'learned-review', title: 'Review', body: 'Befund.', roles: ['crosscheck'], stages: [], weight: 3, now: 300 })
    ok(a.id.startsWith('sb-'), `ID-Format: ${a.id}`)
    eq(a.roles, ['editor'])
    eq(a.stages, ['implement'])
    eq(store.listSkillBlocks().map((entry) => entry.id), [b.id, c.id, a.id])
    eq(store.listSkillBlocks({ skillId: 'learned-focus' }).map((entry) => entry.id), [b.id, a.id])
    eq(store.listSkillBlocks({ skillId: 'fehlt' }), [])
    store.createSkillBlock({ skillId: 'learned-focus', title: 'Alt', body: 'Alt', status: 'retired', now: 400 })
    eq(store.listSkillBlocks({ skillId: 'learned-focus' }).length, 2)
    eq(store.listSkillBlocks({ status: 'retired' }).length, 1)
  } finally {
    store.close()
  }
})

test('runtime.evolution_store.skill_blocks_validation', () => {
  const store = memoryStore()
  try {
    badCode(() => store.createSkillBlock({ skillId: 'Bad_ID', title: 'T', body: 'B' }))
    badCode(() => store.createSkillBlock({ skillId: '', title: 'T', body: 'B' }))
    badCode(() => store.createSkillBlock({ skillId: 'learned-x', title: '', body: 'B' }))
    badCode(() => store.createSkillBlock({ skillId: 'learned-x', title: 'T', body: ' ' }))
    badCode(() => store.createSkillBlock({ skillId: 'learned-x', title: 'T', body: 'B', roles: 'editor' }))
    badCode(() => store.createSkillBlock({ skillId: 'learned-x', title: 'T', body: 'B', stages: [7] }))
    badCode(() => store.createSkillBlock({ skillId: 'learned-x', title: 'T', body: 'B', weight: 101 }))
    badCode(() => store.createSkillBlock({ skillId: 'learned-x', title: 'T', body: 'B', status: 'weg' }))
    badCode(() => store.listSkillBlocks({ status: 'weg' }))
  } finally {
    store.close()
  }
})

test('runtime.evolution_store.routine_runs_lifecycle', () => {
  const store = memoryStore()
  try {
    const run = store.createRoutineRun({ triggerJobId: 'job-1', now: 100 })
    ok(run.id.startsWith('run-'), `ID-Format: ${run.id}`)
    eq(run.status, 'queued')
    eq(run.triggerJobId, 'job-1')
    eq(run.phase1, null)
    eq(run.phase2, null)
    eq(run.task, null)
    eq(run.providerId, null)
    eq(run.model, null)
    eq(run.error, null)
    const running = store.updateRoutineRun(run.id, {
      status: 'running', phase1: { summary: 'Muster', task: 'Bessere Prompts.' }, task: 'Bessere Prompts.',
      providerId: 'testprov', model: 'test-model', now: 200,
    })
    eq(running.status, 'running')
    eq(running.phase1, { summary: 'Muster', task: 'Bessere Prompts.' })
    eq(running.task, 'Bessere Prompts.')
    eq(running.providerId, 'testprov')
    eq(running.model, 'test-model')
    eq(running.createdAt, 100)
    eq(running.updatedAt, 200)
    const done = store.updateRoutineRun(run.id, { status: 'complete', phase2: { promptBlocks: [], skillBlocks: [] }, now: 300 })
    eq(done.status, 'complete')
    eq(done.phase2, { promptBlocks: [], skillBlocks: [] })
    eq(done.phase1, { summary: 'Muster', task: 'Bessere Prompts.' })
    eq(done.updatedAt, 300)
    const second = store.createRoutineRun({ triggerJobId: 'job-2', now: 400 })
    eq(store.listRoutineRuns().map((entry) => entry.id), [second.id, run.id])
    eq(store.listRoutineRuns({ limit: 1 }).map((entry) => entry.id), [second.id])
    eq(store.getRoutineRun(run.id).status, 'complete')
    eq(store.getRoutineRun('fehlt'), null)
  } finally {
    store.close()
  }
})

test('runtime.evolution_store.routine_runs_validation', () => {
  const store = memoryStore()
  try {
    badCode(() => store.createRoutineRun({}))
    badCode(() => store.createRoutineRun({ triggerJobId: '  ' }))
    badCode(() => store.createRoutineRun({ triggerJobId: 'job-1', providerId: 5 }))
    const run = store.createRoutineRun({ triggerJobId: 'job-1' })
    badCode(() => store.updateRoutineRun(run.id, { status: 'weg' }))
    badCode(() => store.updateRoutineRun(run.id, { phase1: 'kein objekt' }))
    badCode(() => store.updateRoutineRun(run.id, { task: '' }))
    badCode(() => store.updateRoutineRun(run.id, { error: 7 }))
    badCode(() => store.updateRoutineRun('fehlt', { status: 'running' }), 'routine_run_missing')
    badCode(() => store.listRoutineRuns({ limit: 0 }))
    badCode(() => store.listRoutineRuns({ limit: 501 }))
  } finally {
    store.close()
  }
})

test('runtime.evolution_store.routine_notes_order_limit', () => {
  const store = memoryStore()
  try {
    const run = store.createRoutineRun({ triggerJobId: 'job-1', now: 100 })
    const n1 = store.addRoutineNote({ runId: run.id, kind: 'phase1', content: 'Erste', now: 100 })
    const n2 = store.addRoutineNote({ runId: run.id, kind: 'phase2', content: 'Zweite', now: 200 })
    const n3 = store.addRoutineNote({ kind: 'memory', content: 'Dritte', now: 300 })
    ok(n1.id.startsWith('note-'), `ID-Format: ${n1.id}`)
    eq(n1.runId, run.id)
    eq(n3.runId, null)
    eq(store.listRoutineNotes().map((entry) => entry.content), ['Erste', 'Zweite', 'Dritte'])
    eq(store.listRoutineNotes({ limit: 2 }).map((entry) => entry.content), ['Zweite', 'Dritte'])
    eq(store.listRoutineNotes({ runId: run.id }).map((entry) => entry.content), ['Erste', 'Zweite'])
    eq(store.listRoutineNotes({ runId: run.id, limit: 1 }).map((entry) => entry.content), ['Zweite'])
    badCode(() => store.addRoutineNote({ kind: '', content: 'x' }))
    badCode(() => store.addRoutineNote({ kind: 'x', content: ' ' }))
    badCode(() => store.addRoutineNote({ runId: 7, kind: 'x', content: 'y' }))
    badCode(() => store.listRoutineNotes({ limit: 0 }))
  } finally {
    store.close()
  }
})

test('runtime.evolution_store.intents_upsert_sort', () => {
  const store = memoryStore()
  try {
    const a = store.upsertIntent({
      id: 'editor-fokus', title: 'Fokus', role: 'editor', stage: 'implement', skillId: 'learned-focus',
      part: 'guidance', weight: 2, rationale: 'Haeufige Fehler', sourceRunId: 'run-1', now: 100,
    })
    const b = store.upsertIntent({ id: 'global-review', title: 'Review', weight: 5, now: 200 })
    eq(a.role, 'editor')
    eq(a.skillId, 'learned-focus')
    eq(a.part, 'guidance')
    eq(a.sourceRunId, 'run-1')
    eq(a.createdAt, 100)
    eq(b.role, '')
    eq(store.listIntents().map((entry) => entry.id), ['global-review', 'editor-fokus'])
    const updated = store.upsertIntent({ id: 'editor-fokus', title: 'Fokus neu', role: 'editor', weight: 8, now: 300 })
    eq(updated.title, 'Fokus neu')
    eq(updated.weight, 8)
    eq(updated.createdAt, 100)
    eq(updated.updatedAt, 300)
    eq(store.listIntents().map((entry) => entry.id), ['editor-fokus', 'global-review'])
    store.upsertIntent({ id: 'alt', title: 'Alt', status: 'retired', now: 400 })
    eq(store.listIntents().length, 2)
    eq(store.listIntents({ status: 'retired' }).map((entry) => entry.id), ['alt'])
  } finally {
    store.close()
  }
})

test('runtime.evolution_store.intents_validation', () => {
  const store = memoryStore()
  try {
    badCode(() => store.upsertIntent({ id: '', title: 'T' }))
    badCode(() => store.upsertIntent({ id: 'Bad Id', title: 'T' }))
    badCode(() => store.upsertIntent({ id: 'ok-id', title: ' ' }))
    badCode(() => store.upsertIntent({ id: 'ok-id', title: 'T', weight: 0 }))
    badCode(() => store.upsertIntent({ id: 'ok-id', title: 'T', weight: 101 }))
    badCode(() => store.upsertIntent({ id: 'ok-id', title: 'T', status: 'weg' }))
    badCode(() => store.upsertIntent({ id: 'ok-id', title: 'T', role: 5 }))
    badCode(() => store.listIntents({ status: 'weg' }))
  } finally {
    store.close()
  }
})

test('runtime.evolution_store.settings_roundtrip', () => {
  const store = memoryStore()
  try {
    eq(store.getSetting('evolution.provider'), null)
    eq(store.setSetting('evolution.provider', 'testprov', { now: 100 }), 'testprov')
    eq(store.getSetting('evolution.provider'), 'testprov')
    eq(store.setSetting('evolution.provider', 'nvidia', { now: 200 }), 'nvidia')
    eq(store.getSetting('evolution.provider'), 'nvidia')
    store.setSetting('evolution.model', 'test-model', { now: 300 })
    eq(store.getSettings(), { 'evolution.model': 'test-model', 'evolution.provider': 'nvidia' })
    badCode(() => store.setSetting('', 'x'))
    badCode(() => store.setSetting('key', 5))
    badCode(() => store.getSetting(''))
  } finally {
    store.close()
  }
})

test('runtime.evolution_store.persist_across_reopen', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-evolution-store-'))
  const file = path.join(dir, 'runtime.db')
  try {
    const store = createStore({ file, now: () => 1000 })
    const block = store.createPromptBlock({ role: 'editor', part: 'guidance', title: 'Bleibt', body: 'Inhalt', weight: 3 })
    const skill = store.createSkillBlock({ skillId: 'learned-bleibt', title: 'Skill', body: 'Inhalt', roles: ['editor'], stages: ['implement'] })
    const run = store.createRoutineRun({ triggerJobId: 'job-1' })
    store.updateRoutineRun(run.id, { status: 'complete', phase1: { summary: 's' }, phase2: { promptBlocks: [] }, task: 't' })
    store.addRoutineNote({ runId: run.id, kind: 'phase2', content: 'Notiz' })
    store.upsertIntent({ id: 'bleibt-intent', title: 'Bleibt', role: 'editor' })
    store.setSetting('evolution.model', 'test-model')
    store.close()
    const reopened = createStore({ file, now: () => 2000 })
    try {
      eq(reopened.listPromptBlocks().map((entry) => entry.id), [block.id])
      eq(reopened.listSkillBlocks().map((entry) => entry.id), [skill.id])
      const stored = reopened.getRoutineRun(run.id)
      eq(stored.status, 'complete')
      eq(stored.phase1, { summary: 's' })
      eq(stored.phase2, { promptBlocks: [] })
      eq(reopened.listRoutineNotes().map((entry) => entry.content), ['Notiz'])
      eq(reopened.listIntents().map((entry) => entry.id), ['bleibt-intent'])
      eq(reopened.getSetting('evolution.model'), 'test-model')
    } finally {
      reopened.close()
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('runtime.evolution_store.duplicate_ids_rejected', () => {
  const store = memoryStore()
  try {
    store.createPromptBlock({ id: 'pb-fix', role: 'editor', part: 'guidance', title: 'T', body: 'B' })
    badCode(() => store.createPromptBlock({ id: 'pb-fix', role: 'editor', part: 'guidance', title: 'T', body: 'B' }), 'block_exists')
    store.createSkillBlock({ id: 'sb-fix', skillId: 'learned-x', title: 'T', body: 'B' })
    badCode(() => store.createSkillBlock({ id: 'sb-fix', skillId: 'learned-x', title: 'T', body: 'B' }), 'block_exists')
    store.createRoutineRun({ id: 'run-fix', triggerJobId: 'job-1' })
    badCode(() => store.createRoutineRun({ id: 'run-fix', triggerJobId: 'job-2' }), 'routine_run_exists')
    store.addRoutineNote({ id: 'note-fix', kind: 'k', content: 'c' })
    badCode(() => store.addRoutineNote({ id: 'note-fix', kind: 'k', content: 'c' }), 'note_exists')
  } finally {
    store.close()
  }
})

test('runtime.evolution_store.list_limits_and_status', () => {
  const store = memoryStore()
  try {
    for (let index = 0; index < 3; index += 1) {
      store.createRoutineRun({ triggerJobId: `job-${index}`, now: 100 + index })
    }
    eq(store.listRoutineRuns({ limit: 2 }).length, 2)
    eq(store.listRoutineRuns({ limit: 500 }).length, 3)
    badCode(() => store.listRoutineRuns({ limit: 'zwei' }))
    badCode(() => store.listRoutineNotes({ limit: 501 }))
    badCode(() => store.listPromptBlocks({ status: 'active', role: 5 }))
    badCode(() => store.listSkillBlocks({ skillId: 5 }))
  } finally {
    store.close()
  }
})
