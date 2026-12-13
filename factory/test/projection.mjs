// Abnahme der Laufzeit-Projektion: `normalizeSnapshot` und `diffSnapshots`
// übersetzen Status-Snapshots in UI-Hinweise. Sie dürfen weder Ereignisse
// erfinden noch verschlucken — und niemals eine zweite Runtime-Wahrheit bauen.
import { normalizeSnapshot, diffSnapshots } from '../ui/l4-projection.js'

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

const empty = normalizeSnapshot()
ok('projection.empty_snapshot_is_shaped',
  Array.isArray(empty.jobs) && Array.isArray(empty.threads) && Array.isArray(empty.keys) &&
  empty.jobs.length === 0 && empty.ok === false && empty.mission === null,
  `jobs=${empty.jobs.length}, threads=${empty.threads.length}`)

const raw = {
  ok: true,
  running: 'j1',
  queue: 2,
  baseUrlHost: 'h',
  modell: 'm',
  provider: { id: 'p1', model: 'modell-x' },
  jobs: [{ id: 'j1', role: 'editor', goal: 'Zieltext', tokens: '12', exit: 0 }],
  missions: { current: { id: 'mi', state: 'running', stageIndex: 2 } },
  agents: [{ id: 'a' }],
}
const norm = normalizeSnapshot(raw, { keys: [{ key: 'k', rpm: '7' }] })
ok('projection.job_defaults_and_task_fallback',
  norm.jobs[0].state === 'queued' && norm.jobs[0].task === 'Zieltext' &&
  norm.jobs[0].tokens === 12 && norm.jobs[0].parentId === null,
  `state=${norm.jobs[0].state}, task=${norm.jobs[0].task}`)
ok('projection.mission_revision_defaults',
  norm.mission?.id === 'mi' && norm.mission.stageIndex === 2 && norm.mission.revision === 1,
  `stage=${norm.mission?.stageIndex}, revision=${norm.mission?.revision}`)
ok('projection.key_numbers_are_numbers',
  norm.keys[0].rpm === 7 && norm.keys[0].inflight === 0,
  `rpm=${norm.keys[0].rpm}`)

const threads = normalizeSnapshot({}, {}, {
  threads: [{
    id: 't', author: 'editor', title: 'Titel', status: 'open',
    comments: [{ body: 'text', createdAt: '2026-01-01' }],
    pings: [{ role: 'thinker' }],
  }],
})
ok('projection.threads_count_comments_and_pings',
  threads.threads[0].commentsCount === 1 && threads.threads[0].comments[0].body === 'text' &&
  threads.threads[0].pings[0].state === 'open',
  `comments=${threads.threads[0].commentsCount}`)

const added = diffSnapshots(normalizeSnapshot(), norm)
const addedHint = added.hints.find((h) => h.refId === 'j1' && h.category === 'job.added')
ok('projection.added_job_becomes_a_hint',
  Boolean(addedHint) && added.jobsAdded.includes('j1'),
  `added=${added.jobsAdded.join(',')}`)
ok('projection.hints_are_ui_only',
  added.hints.every((h) => h.kind === 'projection-hint' && h.synthetic === false && typeof h.refId === 'string'),
  `kind=${added.hints[0]?.kind}`)

const finished = diffSnapshots(
  { jobs: [{ id: 'j1', role: 'editor', state: 'running', status: null, exit: null, finishedAt: null }] },
  { jobs: [{ id: 'j1', role: 'editor', state: 'complete', status: 'ok', exit: 0, finishedAt: '2026-01-01T00:00:00Z' }] },
)
ok('projection.finished_job_is_reported_once',
  finished.jobsFinished.includes('j1') &&
  finished.hints.filter((h) => h.category === 'job.finished').length === 1,
  `finished=${finished.jobsFinished.join(',')}`)

const changed = diffSnapshots(
  { jobs: [{ id: 'j1', role: 'editor', state: 'queued', status: null, exit: null, finishedAt: null }] },
  { jobs: [{ id: 'j1', role: 'editor', state: 'running', status: null, exit: null, finishedAt: null }] },
)
ok('projection.state_change_is_a_hint',
  changed.jobsChanged.includes('j1') && changed.hints.some((h) => h.category === 'job.changed'),
  `changed=${changed.jobsChanged.join(',')}`)

const idle = diffSnapshots(norm, norm)
ok('projection.no_change_no_hints',
  idle.hints.length === 0 && idle.jobsAdded.length === 0 && idle.jobsFinished.length === 0,
  `hints=${idle.hints.length}`)

if (failed) {
  console.log(`Projektions-Pruefungen rot: ${failed} FAIL`)
  process.exitCode = 1
} else {
  console.log('Projektions-Pruefungen gruen')
}
