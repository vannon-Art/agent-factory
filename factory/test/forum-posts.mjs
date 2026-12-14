// Forum-Chronik: ein Post je Ereignis, kein Post ohne Ereignis, keine Dublette,
// richtige Figur, richtige Reihenfolge, ein Schreibpfad.
//
// Die Suite faehrt eine echte temporaere SQLite-Datei und die echte Outbox.
// Sie prueft den Betrugsfall: ein Text ohne Ereignisbezug, ein zweiter Post zum
// selben Fakt und ein Post ohne aufloesbare Figur muessen ausbleiben.
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = mkdtempSync(path.join(tmpdir(), 'factory-forum-'))
process.env.FACTORY_DATA_DIR = dir
process.env.FACTORY_DB = path.join(dir, 'forum.db')

const { run, get, all, closeDb } = await import('../lib/db.mjs')
const { nowIso } = await import('../lib/store.mjs')
const { trace } = await import('../lib/trace.mjs')
const { dispatchPending, resetHandlers } = await import('../lib/events/dispatcher.mjs')
const { registerForumHandlers, forumChronology } = await import('../lib/forum/scribe.mjs')
const { syncProgression } = await import('../lib/progression.mjs')
const { createRunner } = await import('./harness.mjs')

const { ok, done } = createRunner()

resetHandlers()
registerForumHandlers()

const posts = () => all('SELECT * FROM forum_posts ORDER BY id ASC')
const postCount = () => Number(get('SELECT COUNT(*) AS n FROM forum_posts')?.n || 0)
const recent = (limit = 100) => all('SELECT * FROM forum_posts ORDER BY occurred_at DESC, id DESC LIMIT ?', limit)
const byJob = (jobId) => get('SELECT * FROM forum_posts WHERE job_id = ? ORDER BY id DESC LIMIT 1', jobId)

async function settle() {
  await dispatchPending({ limit: 200 })
  await dispatchPending({ limit: 200 })
}

let rawCounter = 0
function emitRaw(type, data, { at = null, dedupe = null } = {}) {
  rawCounter += 1
  const info = run(
    "INSERT INTO events(at, type, data, dedupe_key, correlation_id) VALUES (?, ?, ?, ?, 'test')",
    at || nowIso(),
    type,
    JSON.stringify(data),
    dedupe || `evt:test:${type}:${rawCounter}`,
  )
  return Number(info.lastInsertRowid)
}

function seedGuild(id, name, role, tone) {
  run(
    `INSERT INTO guild_identities(id, identity_key, provider, model, name, icon, role, tone, created_at, updated_at)
     VALUES (?, ?, 'stub', 'stub-model', ?, '◆', ?, ?, ?, ?)`,
    id, `${id}-key`, name, role, tone, nowIso(), nowIso(),
  )
}

function seedAgent(id, role) {
  run('INSERT INTO agents(id, role, owner, state, created_at) VALUES (?, ?, ?, ?, ?)', id, role, 'main', 'active', nowIso())
}

function seedRoleIdentity(role, name, tone) {
  run(
    `INSERT OR REPLACE INTO agent_identities(role, name, tone, idle_line, stage_text, updated_at)
     VALUES (?, ?, ?, '', '', ?)`,
    role, name, tone, nowIso(),
  )
}

function seedJob({
  id, role = 'editor', state = 'complete', status = 'complete', exit = 0,
  agentId = null, guildId = null, jobKind = 'work', error = null,
  startedAt = null, finishedAt = null,
}) {
  const start = startedAt || nowIso()
  run(
    `INSERT INTO jobs(id, role, task, state, status, exit, agent_id, guild_identity_id, job_kind, error,
                      started_at, finished_at, created_at)
     VALUES (?, ?, 'Testauftrag', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id, role, state, status, exit, agentId, guildId, jobKind, error,
    start, finishedAt || start, start,
  )
}

// --- Fixtures --------------------------------------------------------------
seedGuild('g-1', 'Yui', 'editor', 'trocken')
seedGuild('g-b', 'Ren', 'editor', 'spoettisch')
seedGuild('g-d', 'Aoi', 'department-manager', 'bestimmt')
seedGuild('g-x', 'Fremde', 'crosscheck', 'ruhig')
seedAgent('a-1', 'editor')
seedRoleIdentity('crosscheck', 'Jenova', 'neugierig')
seedRoleIdentity('editor', 'Yui', 'trocken')

const started = '2026-12-08T09:00:00.000Z'
const finished = '2026-12-08T09:00:42.000Z'
seedJob({ id: 'job-aaa1111', agentId: 'a-1', guildId: 'g-1', startedAt: started, finishedAt: finished })
seedJob({ id: 'job-nofig', guildId: null, agentId: null })
seedJob({ id: 'job-bbb2222', guildId: 'g-b', startedAt: started, finishedAt: finished })

// --- 1. Ohne Ereignis entsteht kein Post -----------------------------------
{
  await trace('routing.model', { jobId: 'job-aaa1111', role: 'editor', provider: 'stub', model: 'stub' })
  await settle()
  ok('forum.no_event_no_post', postCount() === 0 && forumChronology().posts.length === 0, `${postCount()} Posts ohne Ereignis`)
}

// --- 2. Aus einem job.end wird genau ein Post ------------------------------
{
  emitRaw('job.end', { jobId: 'job-aaa1111', role: 'editor', status: 'complete', exit: 0, contractOk: true }, {
    at: '2026-12-08T09:00:42.000Z', dedupe: 'evt:test:aaa',
  })
  await settle()
  const rows = posts()
  const post = rows[0]
  ok('forum.post_from_job_end',
    rows.length === 1 &&
    post?.kind === 'erledigt' &&
    post?.actor_name === 'Yui' &&
    post?.event_type === 'job.end' &&
    String(post?.body || '').includes('aaa1111') &&
    Boolean(get('SELECT seq FROM events WHERE seq = ?', post?.event_seq)),
    `${rows.length} Posts, Art ${post?.kind}, Figur ${post?.actor_name}`)
}

// --- 3. Ohne aufloesbare Figur entsteht kein Post --------------------------
{
  const before = postCount()
  emitRaw('job.end', { jobId: 'job-nofig', role: 'editor', status: 'complete', exit: 0 }, {
    at: '2026-12-08T09:30:00.000Z', dedupe: 'evt:test:nofig',
  })
  await settle()
  ok('forum.no_figure_no_post', postCount() === before, `${postCount() - before} Posts ohne Figur`)
}

// --- 4. Dasselbe Ereignis zweimal ergibt keinen zweiten Post ---------------
{
  const before = postCount()
  const data = { jobId: 'job-bbb2222', role: 'editor', status: 'complete', exit: 0, contractOk: true }
  emitRaw('job.end', data, { at: '2026-12-08T10:00:00.000Z', dedupe: 'evt:test:bbb' })
  emitRaw('job.end', data, { at: '2026-12-08T10:00:00.000Z', dedupe: 'evt:test:bbb' })
  await settle()
  ok('forum.same_event_one_post', postCount() === before + 1, `${postCount() - before} Posts aus zwei Zustellungen`)
}

// --- 5. Derselbe Fakt aus zwei Ereignissen ergibt einen Post ---------------
{
  const before = postCount()
  const data = { jobId: 'job-bbb2222', role: 'editor', status: 'complete', exit: 0, contractOk: true }
  emitRaw('job.end', data, { at: '2026-12-08T10:00:00.000Z', dedupe: 'evt:test:facts:a' })
  emitRaw('job.end', data, { at: '2026-12-08T10:00:01.000Z', dedupe: 'evt:test:facts:b' })
  await settle()
  ok('forum.same_fact_one_post', postCount() === before, `${postCount() - before} Posts aus zwei Fakt-Ereignissen`)
}

// --- 6. Chronologie: neueste zuerst ---------------------------------------
{
  run(
    "INSERT INTO missions(id, session_id, goal, state, stage, created_at, updated_at) VALUES ('mission-cccc3333', 's-1', 'Testlauf', 'blocked', 'plan', ?, ?)",
    nowIso(), nowIso(),
  )
  run(
    "INSERT INTO mission_stages(mission_id, stage, state, job_id, updated_at) VALUES ('mission-cccc3333', 'plan', 'blocked', 'job-bbb2222', ?)",
    nowIso(),
  )
  emitRaw('mission.blocked', { missionId: 'mission-cccc3333', stage: 'plan', error: 'Nachweis fehlt' }, {
    at: '2026-12-08T11:00:00.000Z', dedupe: 'evt:test:blocked',
  })
  seedAgent('a-spawn', 'crosscheck')
  emitRaw('agent.spawn', { agentId: 'a-spawn', role: 'crosscheck', owner: 'main', vorgaenger: 'a-old' }, {
    at: '2026-12-08T12:00:00.000Z', dedupe: 'evt:test:spawn',
  })
  await settle()
  const top = forumChronology({ limit: 3 })
  const expectedAt = '2026-12-08T12:00:00.000Z,2026-12-08T11:00:00.000Z,2026-12-08T10:00:00.000Z'
  ok('forum.order_newest_first',
    top.posts.map((post) => post.kind).join(',') === 'zurueckgekehrt,ueberrascht,erledigt' &&
    top.posts.map((post) => post.occurredAt).join(',') === expectedAt,
    top.posts.map((post) => `${post.kind}@${post.occurredAt}`).join(' | '))
}

// --- 7. Jeder Post gehoert der Figur seines Ereignisses --------------------
{
  const done2 = byJob('job-bbb2222')
  const blocked = get("SELECT * FROM forum_posts WHERE kind = 'ueberrascht' ORDER BY id DESC LIMIT 1")
  const returned = get("SELECT * FROM forum_posts WHERE kind = 'zurueckgekehrt' ORDER BY id DESC LIMIT 1")
  const faults = []
  if (done2?.actor_id !== 'g-b') faults.push(`erledigt: ${done2?.actor_id} statt g-b`)
  if (blocked?.actor_id !== 'g-b') faults.push(`ueberrascht: ${blocked?.actor_id} statt g-b`)
  if (returned?.actor_id !== 'a-spawn' || returned?.actor_name !== 'Jenova') faults.push(`zurueckgekehrt: ${returned?.actor_id} / ${returned?.actor_name}`)
  ok('forum.actor_matches_job', faults, faults.join('; '))
}

// --- 8. Paging ohne Luecke und ohne Dublette ------------------------------
{
  const total = postCount()
  const pages = [forumChronology({ limit: 2 })]
  let cursor = pages[0].nextCursor
  while (cursor && pages.length < 10) {
    const next = forumChronology({ limit: 2, cursor })
    pages.push(next)
    cursor = next.nextCursor
  }
  const ids = pages.flatMap((page) => page.posts.map((post) => post.id))
  ok('forum.paging_no_gap',
    pages[0].posts.length === 2 &&
    new Set(ids).size === ids.length &&
    ids.length === total,
    `Seiten ${pages.map((page) => page.posts.length).join('/')}, gesamt ${total}`)
}

// --- 9. Jeder Text traegt einen echten Fakt -------------------------------
{
  const faults = []
  for (const row of posts()) {
    let meta = {}
    try { meta = JSON.parse(row.meta || '{}') } catch { meta = {} }
    const values = Object.values(meta)
      .map((value) => String(value))
      .filter((value) => value && value !== 'undefined' && value !== 'null' && value !== 'true' && value !== 'false')
    if (!values.length) faults.push(`Post ${row.id}: kein Fakt im meta`)
    if (!values.some((value) => String(row.body).includes(value))) faults.push(`Post ${row.id}: Text nennt keinen Fakt`)
    if (!get('SELECT seq FROM events WHERE seq = ?', row.event_seq)) faults.push(`Post ${row.id}: kein Ereignis ${row.event_seq}`)
    if (!String(row.body || '').trim()) faults.push(`Post ${row.id}: leerer Text`)
  }
  ok('forum.body_has_fact', faults, faults.join('; '))
}

// --- 10. Fehlgeschlagener Job ergibt "verloren" mit Exit ------------------
{
  seedJob({
    id: 'job-ddd4444', role: 'department-manager', guildId: 'g-d', state: 'failed',
    status: 'failed', exit: 1, error: 'Provider weg', startedAt: started, finishedAt: finished,
  })
  emitRaw('job.end', { jobId: 'job-ddd4444', role: 'department-manager', status: 'failed', exit: 1 }, {
    at: '2026-12-08T13:00:00.000Z', dedupe: 'evt:test:failed',
  })
  await settle()
  const post = byJob('job-ddd4444')
  ok('forum.failed_kind',
    post?.kind === 'verloren' && String(post?.body || '').includes('Exit 1') && String(post?.body || '').includes('Provider weg'),
    `${post?.kind}: ${post?.body}`)
}

// --- 11. Stichelei nur gegen den Rivalen ----------------------------------
{
  run(
    `INSERT INTO agent_rivalry(role, a_id, b_id, rounds, a_wins, b_wins, a_score, b_score, updated_at)
     VALUES ('editor', 'g-1', 'g-b', 3, 2, 1, 0.6, 0.5, ?)`,
    nowIso(),
  )
  const evidence = (jobId, makerId, suffix) => run(
    `INSERT INTO relation_evidence(id, dedupe_key, job_id, reviewer_id, reviewer_role, maker_id, maker_role,
       error_class, severity, confirmed, rejected, file, evidence, created_at)
     VALUES (?, ?, ?, 'g-1', 'editor', ?, 'editor', 'logik', 3, 1, 0, 'a.mjs:12', '[]', ?)`,
    `rel-${suffix}`, `rel-${suffix}`, jobId, makerId, nowIso(),
  )
  const before = postCount()
  evidence('job-eee5555', 'g-x', 'fremd')
  emitRaw('relation.evidence', { jobId: 'job-eee5555', reviewerId: 'g-1', reviewerRole: 'editor', findings: 1, confirmed: 1 }, {
    at: '2026-12-08T14:00:00.000Z', dedupe: 'evt:test:evidence-fremd',
  })
  await settle()
  const afterForeign = postCount()
  evidence('job-eee6666', 'g-b', 'rivale')
  emitRaw('relation.evidence', { jobId: 'job-eee6666', reviewerId: 'g-1', reviewerRole: 'editor', findings: 1, confirmed: 1 }, {
    at: '2026-12-08T14:10:00.000Z', dedupe: 'evt:test:evidence-rivale',
  })
  await settle()
  const post = byJob('job-eee6666')
  ok('forum.rival_only',
    afterForeign === before &&
    postCount() === before + 1 &&
    post?.kind === 'stichelei' &&
    String(post?.body || '').includes('Ren') &&
    String(post?.body || '').includes('belegte'),
    `fremd ${afterForeign - before}, Rivale ${postCount() - before}, ${post?.body}`)
}

// --- 12. Stufe gestiegen: ein Ereignis, ein Post, kein zweiter ------------
{
  seedAgent('a-lvl', 'editor')
  run(
    `INSERT INTO progression_ledger(source_key, agent_id, role, category, xp_delta, outcome, reason, ref_id, meta, created_at)
     VALUES ('job:job-lvl0001', 'a-lvl', 'editor', 'job_success', 45, 'success', 'Testauftrag', 'job-lvl0001', '{}', ?)`,
    '2026-12-08T15:00:00.000Z',
  )
  syncProgression()
  syncProgression()
  await settle()
  const events = all("SELECT data FROM events WHERE type = 'progression.level_up'")
    .map((row) => JSON.parse(row.data))
    .filter((data) => data.agentId === 'a-lvl')
  const levelPosts = posts().filter((row) => row.kind === 'gestiegen' && row.actor_id === 'a-lvl')
  ok('forum.level_up_once',
    events.length === 1 &&
    levelPosts.length === 1 &&
    String(levelPosts[0]?.body || '').includes('Stufe 2'),
    `${events.length} Ereignisse, ${levelPosts.length} Posts, ${levelPosts[0]?.body}`)
}

// --- 13. Ein Schreibpfad fuer Posts ---------------------------------------
{
  const lib = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'lib')
  const offenders = readdirSync(lib, { recursive: true })
    .filter((file) => String(file).endsWith('.mjs'))
    .map((file) => String(file).split(path.sep).join('/'))
    .filter((file) => file !== 'forum/scribe.mjs')
    // Auch `INSERT OR IGNORE` ist ein direkter Schreibpfad. Die alte Suche nach
    // dem blossen "INSERT INTO" haette genau den echten Schreiber verfehlt.
    .filter((file) => /INSERT\s+(OR\s+IGNORE\s+)?INTO\s+forum_posts/.test(readFileSync(path.join(lib, file), 'utf8')))
  const naive = all('SELECT COUNT(*) AS n FROM forum_posts WHERE event_seq IS NULL')?.[0]?.n || 0
  const orphan = all(
    'SELECT COUNT(*) AS n FROM forum_posts p LEFT JOIN events e ON e.seq = p.event_seq WHERE e.seq IS NULL',
  )?.[0]?.n || 0
  ok('forum.single_writer',
    offenders.length === 0 && Number(naive) === 0 && Number(orphan) === 0 && postCount() > 0,
    `direkte Schreiber: ${offenders.join(', ') || 'keine'}, ohne Ereignis: ${naive}, verwaist: ${orphan}`)
}

const green = done('Forum-Chronik')
closeDb()
// Testaufbau: Fehler absichtlich ignoriert
try { rmSync(dir, { recursive: true, force: true }) } catch {}
process.exit(green ? 0 : 1)
