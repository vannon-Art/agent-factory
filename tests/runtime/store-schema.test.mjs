// Pflichtfaelle fuer das Store-Schema: PRAGMAs, Schema-Anker user_version,
// Zukunftsversion-Schutz und Migration einer Alt-DB (Version 0) ohne Datenverlust.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test, eq, ok, throws } from '../helpers/harness.mjs'
import { createStore } from '../../factory/runtime/store.mjs'
import { applyStoreSchema, STORE_SCHEMA_VERSION } from '../../factory/runtime/store-schema.mjs'

export const required = [
  'runtime.store_schema.pragmas_and_version',
  'runtime.store_schema.memory_crud',
  'runtime.store_schema.create_store_file_anchor',
  'runtime.store_schema.future_version_rejected',
  'runtime.store_schema.legacy_migrated',
  'runtime.store_schema.v1_migrated',
  'runtime.store_schema.v2_migrated',
]

const LEGACY_SCHEMA = `
CREATE TABLE jobs (
  id TEXT PRIMARY KEY, state TEXT NOT NULL, role TEXT NOT NULL, goal TEXT NOT NULL,
  mission_id TEXT, stage TEXT, exit INTEGER, result TEXT, deliverable TEXT,
  replaces_job_id TEXT, generation INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX jobs_state_idx ON jobs (state, created_at);
CREATE TABLE missions (
  id TEXT PRIMARY KEY, goal TEXT NOT NULL, stage_index INTEGER NOT NULL,
  state TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE TABLE skill_progress (
  role TEXT NOT NULL, skill_id TEXT NOT NULL, xp INTEGER NOT NULL,
  level INTEGER NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (role, skill_id)
);`

const pragma = (db, name) => db.prepare(`PRAGMA ${name}`).get()

function tempFile(label) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `factory-store-schema-${label}-`))
  return { dir, file: path.join(dir, 'runtime.db') }
}

test('runtime.store_schema.pragmas_and_version', () => {
  eq(STORE_SCHEMA_VERSION, 4)
  const { dir, file } = tempFile('pragmas')
  const db = new DatabaseSync(file)
  try {
    applyStoreSchema(db)
    applyStoreSchema(db)
    eq(pragma(db, 'journal_mode').journal_mode, 'wal')
    eq(pragma(db, 'synchronous').synchronous, 2)
    eq(pragma(db, 'foreign_keys').foreign_keys, 1)
    eq(pragma(db, 'busy_timeout').timeout, 5000)
    eq(pragma(db, 'wal_autocheckpoint').wal_autocheckpoint, 512)
    eq(pragma(db, 'user_version').user_version, 4)
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name").all().map((row) => row.name)
    for (const name of [
      'jobs', 'missions', 'skill_progress', 'threads', 'thread_messages',
      'prompt_blocks', 'skill_blocks', 'routine_runs', 'routine_notes', 'routine_intents', 'runtime_settings',
    ]) {
      ok(tables.includes(name), `Tabelle ${name} fehlt`)
    }
    const index = db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name='jobs_state_idx'").get()
    ok(index, 'Index jobs_state_idx fehlt')
    const threadIndex = db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name='thread_messages_thread_idx'").get()
    ok(threadIndex, 'Index thread_messages_thread_idx fehlt')
    for (const name of ['prompt_blocks_role_idx', 'skill_blocks_skill_idx']) {
      ok(db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name=?").get(name), `Index ${name} fehlt`)
    }
  } finally {
    db.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('runtime.store_schema.memory_crud', () => {
  const store = createStore({ file: ':memory:', now: () => 1000 })
  try {
    const job = store.createJob({ id: 'j1', role: 'editor', goal: 'Speicher bleibt nutzbar.' })
    eq(job.state, 'queued')
    eq(store.claimNextJob({ now: 1100 }).state, 'running')
    const done = store.finishJob('j1', { state: 'complete', exit: 0, result: { ok: true }, now: 1200 })
    eq(done.exit, 0)
    eq(store.createMission({ id: 'm1', goal: 'Ziel' }).state, 'active')
    store.setSkillProgress('editor', 'diff-guard', { xp: 10, level: 1 })
    eq(store.listSkillProgress('editor').length, 1)
    eq(store.listJobs().map((entry) => entry.id), ['j1'])
    eq(store.listMissions().map((entry) => entry.id), ['m1'])
  } finally {
    store.close()
  }
})

test('runtime.store_schema.create_store_file_anchor', () => {
  const { dir, file } = tempFile('anchor')
  try {
    const store = createStore({ file, now: () => 2000 })
    store.createJob({ id: 'j1', role: 'editor', goal: 'Datei mit Anker.' })
    store.close()
    const raw = new DatabaseSync(file)
    try {
      eq(pragma(raw, 'journal_mode').journal_mode, 'wal')
      eq(pragma(raw, 'user_version').user_version, STORE_SCHEMA_VERSION)
      const tables = raw.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='jobs'").all()
      eq(tables.map((row) => row.name), ['jobs'])
    } finally {
      raw.close()
    }
    const reopened = createStore({ file })
    eq(reopened.getJob('j1').goal, 'Datei mit Anker.')
    reopened.close()
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('runtime.store_schema.future_version_rejected', () => {
  const { dir, file } = tempFile('future')
  try {
    const raw = new DatabaseSync(file)
    raw.exec('PRAGMA user_version = 99')
    raw.close()
    const error = throws(() => createStore({ file }))
    eq(error.code, 'store_schema_too_new')
    const check = new DatabaseSync(file)
    try {
      eq(pragma(check, 'user_version').user_version, 99)
      const tables = check.prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('jobs','missions','skill_progress','threads','thread_messages','prompt_blocks','skill_blocks','routine_runs','routine_notes','routine_intents','runtime_settings')",
      ).all()
      eq(tables.length, 0)
    } finally {
      check.close()
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('runtime.store_schema.legacy_migrated', () => {
  const { dir, file } = tempFile('legacy')
  try {
    const legacy = new DatabaseSync(file)
    legacy.exec(LEGACY_SCHEMA)
    legacy.exec(`
      INSERT INTO jobs (id, state, role, goal, mission_id, stage, exit, result, deliverable,
        replaces_job_id, generation, created_at, updated_at)
      VALUES ('legacy-job', 'complete', 'editor', 'Altjob', 'legacy-mission', 'implement', 0,
        '{"ok":true}', NULL, NULL, 1, 1000, 1100);
      INSERT INTO missions (id, goal, stage_index, state, created_at, updated_at)
      VALUES ('legacy-mission', 'Altmission', 2, 'active', 1000, 1100);
      INSERT INTO skill_progress (role, skill_id, xp, level, updated_at)
      VALUES ('editor', 'diff-guard', 30, 2, 1100);`)
    eq(pragma(legacy, 'user_version').user_version, 0)
    legacy.close()
    const store = createStore({ file, now: () => 5000 })
    try {
      const job = store.getJob('legacy-job')
      ok(job, 'Altjob muss erhalten bleiben')
      eq(job.goal, 'Altjob')
      eq(job.result, { ok: true })
      const mission = store.getMission('legacy-mission')
      ok(mission, 'Altmission muss erhalten bleiben')
      eq(mission.goal, 'Altmission')
      eq(mission.stageIndex, 2)
      eq(store.listSkillProgress('editor'), [{ role: 'editor', skillId: 'diff-guard', xp: 30, level: 2 }])
      eq(store.createMission({ id: 'neu', goal: 'Nach Migration' }).state, 'active')
    } finally {
      store.close()
    }
    const raw = new DatabaseSync(file)
    try {
      eq(pragma(raw, 'user_version').user_version, 4)
      const tables = raw.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('threads','thread_messages','prompt_blocks','skill_blocks','routine_runs','routine_notes','routine_intents','runtime_settings')").all()
      eq(tables.length, 8)
    } finally {
      raw.close()
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('runtime.store_schema.v1_migrated', () => {
  const { dir, file } = tempFile('v1')
  try {
    const legacy = new DatabaseSync(file)
    legacy.exec(LEGACY_SCHEMA)
    legacy.exec('PRAGMA user_version = 1')
    legacy.exec(`
      INSERT INTO jobs (id, state, role, goal, mission_id, stage, exit, result, deliverable,
        replaces_job_id, generation, created_at, updated_at)
      VALUES ('v1-job', 'queued', 'editor', 'V1-Job', NULL, NULL, NULL, NULL, NULL, NULL, 1, 1000, 1000);`)
    legacy.close()
    const store = createStore({ file, now: () => 6000 })
    try {
      eq(store.getJob('v1-job').goal, 'V1-Job')
      const thread = store.createThread({ id: 't-v1', title: 'Migriert', role: 'editor' })
      eq(thread.id, 't-v1')
      eq(store.listMessages('t-v1'), [])
    } finally {
      store.close()
    }
    const raw = new DatabaseSync(file)
    try {
      eq(pragma(raw, 'user_version').user_version, 4)
    } finally {
      raw.close()
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('runtime.store_schema.v2_migrated', () => {
  const { dir, file } = tempFile('v2')
  try {
    const legacy = new DatabaseSync(file)
    legacy.exec(LEGACY_SCHEMA)
    legacy.exec(`
      CREATE TABLE threads (id TEXT PRIMARY KEY, title TEXT NOT NULL, role TEXT NOT NULL,
        created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);
      CREATE TABLE thread_messages (id TEXT PRIMARY KEY, thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
        author TEXT NOT NULL, role TEXT NOT NULL, text TEXT NOT NULL, job_id TEXT, status TEXT NOT NULL DEFAULT 'ok',
        created_at INTEGER NOT NULL);
      CREATE INDEX thread_messages_thread_idx ON thread_messages (thread_id, created_at);
      PRAGMA user_version = 2;
      INSERT INTO jobs (id, state, role, goal, mission_id, stage, exit, result, deliverable,
        replaces_job_id, generation, created_at, updated_at)
      VALUES ('v2-job', 'complete', 'editor', 'V2-Job', NULL, NULL, 0, '{"ok":true}', NULL, NULL, 1, 1000, 1100);
      INSERT INTO skill_progress (role, skill_id, xp, level, updated_at)
      VALUES ('editor', 'diff-guard', 40, 2, 1100);
      INSERT INTO threads (id, title, role, created_at, updated_at) VALUES ('t-v2', 'Altthread', 'editor', 1000, 1100);
      INSERT INTO thread_messages (id, thread_id, author, role, text, job_id, status, created_at)
      VALUES ('m-v2', 't-v2', 'user', 'user', 'Hallo', NULL, 'ok', 1100);`)
    legacy.close()
    const store = createStore({ file, now: () => 7000 })
    try {
      eq(store.getJob('v2-job').goal, 'V2-Job')
      eq(store.getJob('v2-job').result, { ok: true })
      eq(store.listSkillProgress('editor'), [{ role: 'editor', skillId: 'diff-guard', xp: 40, level: 2 }])
      eq(store.listThreads().map((entry) => entry.id), ['t-v2'])
      eq(store.listMessages('t-v2').map((entry) => entry.text), ['Hallo'])
      eq(store.listThreads()[0].archivedAt, null, 'Altthread bekommt die neue Spalte als leer')
      eq(store.archiveThread('t-v2', { now: 8000 }).archivedAt, 8000, 'Archivieren funktioniert auf migrierter Tabelle')
      const block = store.createPromptBlock({ role: 'editor', part: 'guidance', title: 'Neu', body: 'Nach Migration' })
      eq(store.listPromptBlocks().map((entry) => entry.id), [block.id])
    } finally {
      store.close()
    }
    const raw = new DatabaseSync(file)
    try {
      eq(pragma(raw, 'user_version').user_version, 4)
    } finally {
      raw.close()
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
