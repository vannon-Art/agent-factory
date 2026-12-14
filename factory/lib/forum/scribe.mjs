// Der eine Schreiber der Forum-Chronik.
//
// Ein Post haengt an genau einem Ereignis. Er entsteht dort, wo das Ereignis
// schon zugestellt wird (Outbox), nicht in einem zweiten Beobachter. Reicht die
// Datenlage nicht — keine Figur, kein Pflichtfakt, kein Einzelautor —, entsteht
// kein Post. Es wird nichts erfunden.
//
// Zwei Schluessel sichern das:
// - `event_seq` ist unique: ein Ereignis ergibt hoechstens einen Post.
// - `fact_key` ist unique: derselbe Fakt aus einem zweiten Ereignis ergibt
//   keinen zweiten Post (etwa Falsifikation und Blockade derselben Stufe).
import { all, get, run } from '../db.mjs'
import { nowIso } from '../store.mjs'
import { trace } from '../trace.mjs'
import { registerHandler } from '../events/dispatcher.mjs'
import { composePost } from './voice.mjs'
import { jobSucceeded } from '../job-ledger.mjs'
// Dieselbe JSON-Fassung wie im Rest des Baums, mit `{}` als Fallback an dieser
// Stelle: vorher stand hier eine dritte Kopie, die einen uebergebenen Fallback
// ignoriert haette.
import { safeParse } from '../skills/shared.mjs'

export const FORUM_EVENT_TYPES = Object.freeze([
  'job.end',
  'mission.blocked',
  'mission.falsification_block',
  'relation.evidence',
  'agent.spawn',
  'progression.level_up',
])

const MAX_POSTS = 100
const DEFAULT_POSTS = 30

const shortId = (id) => String(id || '').replace(/^(job|mission)[-_]/i, '').slice(-8)
const clean = (value, max = 160) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max)

function figureFromGuild(id) {
  const row = get('SELECT id, name, role, tone FROM guild_identities WHERE id = ?', String(id || ''))
  if (!row) return null
  return { id: row.id, kind: 'guild', name: row.name, role: row.role, tone: row.tone || 'trocken' }
}

function figureForRole(role, agentId = null) {
  const row = get('SELECT role, name, tone FROM agent_identities WHERE role = ?', String(role || ''))
  if (!row) return null
  return {
    id: agentId ? String(agentId) : `role:${row.role}`,
    kind: agentId ? 'agent' : 'role',
    name: row.name,
    role: row.role,
    tone: row.tone || 'trocken',
  }
}

function figureForAgentId(agentId) {
  const id = String(agentId || '')
  if (!id) return null
  // Die gebundene Persona eines Agenten schlaegt die Rollenstimme: die Figur
  // ist die Person am Sitz, nicht das Rollenprofil.
  const identity = get(
    'SELECT id, name, role, tone FROM guild_identities WHERE agent_id = ? AND active = 1 ORDER BY seat ASC LIMIT 1',
    id,
  )
  if (identity) {
    return { id: identity.id, kind: 'guild', name: identity.name, role: identity.role, tone: identity.tone || 'trocken' }
  }
  const agent = get('SELECT id, role FROM agents WHERE id = ?', id)
  if (!agent) return null
  return figureForRole(agent.role, agent.id)
}

function figureForActor(actorId) {
  const id = String(actorId || '')
  if (!id) return null
  return figureFromGuild(id) || figureForAgentId(id)
}

function figureForJob(job) {
  if (!job) return null
  if (job.guild_identity_id) {
    const figure = figureFromGuild(job.guild_identity_id)
    if (figure) return figure
  }
  if (job.agent_id) return figureForAgentId(job.agent_id)
  return null
}

function actorName(actorId) {
  const id = String(actorId || '')
  if (!id) return ''
  const guild = get('SELECT name FROM guild_identities WHERE id = ?', id)
  if (guild?.name) return guild.name
  const agent = get('SELECT role FROM agents WHERE id = ?', id)
  if (agent?.role) {
    const identity = get('SELECT name FROM agent_identities WHERE role = ?', agent.role)
    return identity?.name || agent.role
  }
  return ''
}

function durationSec(job) {
  const start = job?.started_at ? new Date(job.started_at).getTime() : 0
  const end = job?.finished_at ? new Date(job.finished_at).getTime() : 0
  if (!start || !end || end < start) return 0
  return Math.round((end - start) / 1000)
}

// Die Abbildung Ereignis -> Post. Reine Leser aus der DB, keine Nebenwirkung.
export function forumPostFor(event = {}) {
  const type = String(event.type || '')
  const data = event.data || {}
  const occurredAt = String(event.at || '')
  if (!occurredAt) return null

  if (type === 'job.end') {
    const jobId = data.jobId
    if (!jobId) return null
    const job = get('SELECT * FROM jobs WHERE id = ?', String(jobId))
    if (!job) return null
    const jobKind = String(job.job_kind || 'work')
    // Skill-Outjob und Team-Meeting sind keine Agentenarbeit: der eine ist
    // Metadatenpflege, der andere ein Panel ohne Einzelautor.
    if (jobKind === 'skill_outjob' || jobKind === 'team_meeting') return null
    const figure = figureForJob(job)
    if (!figure) return null
    const exit = job.exit === null || job.exit === undefined ? Number(data.exit) : Number(job.exit)
    const status = String(job.status || data.status || '')
    if (!Number.isFinite(exit)) return null
    const state = String(job.state || '')
    // Exit und Urteil, ueber dieselbe Regel wie Ledger und Risiko: ein
    // `verdict: block` ist keine Heldentat der Figur.
    const success = jobSucceeded({ exit, status, contract: job.contract, contract_error: job.contract_error })
    // Ein vom Nutzer abgebrochener Job ist keine Niederlage der Figur.
    if (!success && (state === 'cancelled' || exit === 98)) return null
    const facts = success
      ? { jobRef: shortId(job.id), durationSec: durationSec(job), contractOk: !job.contract_error }
      : { jobRef: shortId(job.id), exit, error: clean(job.error || data.fehler || `Status ${status || state}`, 120) }
    return build({
      event, figure, kind: success ? 'erledigt' : 'verloren', facts, occurredAt,
      factKey: `${success ? 'erledigt' : 'verloren'}:${figure.id}:job:${job.id}:${success ? 'exit0' : `exit${exit}`}`,
      jobId: job.id,
      missionId: job.mission_id || null,
    })
  }

  if (type === 'mission.blocked' || type === 'mission.falsification_block') {
    const missionId = data.missionId
    const stage = data.stage
    if (!missionId || !stage) return null
    const stageRow = get(
      'SELECT job_id FROM mission_stages WHERE mission_id = ? AND stage = ?',
      String(missionId),
      String(stage),
    )
    const job = stageRow?.job_id ? get('SELECT * FROM jobs WHERE id = ?', String(stageRow.job_id)) : null
    const figure = figureForJob(job)
    if (!figure) return null
    const note = clean(
      data.error || `${Number(data.befunde) || 0} Befunde in Runde ${Number(data.runde) || 1}`,
      140,
    )
    return build({
      event, figure, kind: 'ueberrascht',
      facts: { missionRef: shortId(missionId), stage: String(stage), note },
      occurredAt,
      factKey: `ueberrascht:${figure.id}:mission:${missionId}:${stage}`,
      jobId: job?.id || null,
      missionId: String(missionId),
      stage: String(stage),
    })
  }

  if (type === 'relation.evidence') {
    const jobId = data.jobId
    const reviewerId = data.reviewerId
    if (!jobId || !reviewerId) return null
    const figure = figureForActor(reviewerId)
    if (!figure) return null
    const rows = all(
      `SELECT maker_id FROM relation_evidence
        WHERE job_id = ? AND reviewer_id = ? AND confirmed = 1 AND maker_id IS NOT NULL AND maker_id <> ''`,
      String(jobId),
      String(reviewerId),
    )
    const makers = [...new Set(rows.map((row) => String(row.maker_id)))]
    if (!makers.length) return null
    // Eine Stichelei braucht einen Rivalen. Ohne Paarung oder gegen einen
    // Fremden gibt es keinen Post — sonst waere die Fehde erfunden.
    const pair = get(
      'SELECT a_id, b_id FROM agent_rivalry WHERE a_id = ? OR b_id = ? LIMIT 1',
      String(reviewerId),
      String(reviewerId),
    )
    if (!pair) return null
    const rivalId = pair.a_id === String(reviewerId) ? pair.b_id : pair.a_id
    if (!makers.includes(String(rivalId))) return null
    const rivalName = actorName(rivalId)
    if (!rivalName) return null
    return build({
      event, figure, kind: 'stichelei',
      facts: { rivalName, confirmed: Number(data.confirmed) || makers.length, jobRef: shortId(jobId) },
      occurredAt,
      factKey: `stichelei:${figure.id}:job:${jobId}:${rivalId}`,
      jobId: String(jobId),
      rivalId: String(rivalId),
    })
  }

  if (type === 'agent.spawn') {
    // Nur ein Wechsel ist eine Rueckkehr. Ein frischer Agent kommt nicht
    // zurueck, er faengt an.
    if (!data.vorgaenger) return null
    const figure = figureForRole(data.role, data.agentId)
    if (!figure) return null
    const predecessors = String(data.vorgaenger).split(',').filter(Boolean).length
    return build({
      event, figure, kind: 'zurueckgekehrt',
      facts: { roleName: figure.name, predecessors },
      occurredAt,
      factKey: `zurueckgekehrt:${figure.id}:spawn:${data.agentId || data.role}`,
      jobId: null,
    })
  }

  if (type === 'progression.level_up') {
    const agentId = data.agentId
    const level = Number(data.level)
    const xp = Number(data.xp)
    if (!agentId || !Number.isFinite(level) || level < 2 || !Number.isFinite(xp)) return null
    const figure = figureForAgentId(agentId)
    if (!figure) return null
    return build({
      event, figure, kind: 'gestiegen',
      facts: { level, xp },
      occurredAt,
      factKey: `gestiegen:${figure.id}:level:${level}`,
      jobId: null,
    })
  }

  return null
}

function build({ event, figure, kind, facts, occurredAt, factKey, jobId = null, missionId = null, stage = null, rivalId = null }) {
  const body = composePost({ kind, tone: figure.tone, facts })
  if (!body) return null
  return {
    postKey: `post:${Number(event.seq)}`,
    eventSeq: Number(event.seq),
    factKey,
    eventType: String(event.type),
    kind,
    figure,
    body,
    jobId,
    missionId,
    stage,
    rivalId,
    occurredAt,
    meta: facts,
  }
}

// Der einzige Schreibpfad. Gibt den Post zurueck, wenn er neu ist.
export function writeForumPost(event = {}) {
  const post = forumPostFor(event)
  if (!post) return null
  const info = run(
    `INSERT OR IGNORE INTO forum_posts
     (post_key, event_seq, fact_key, event_type, kind, actor_id, actor_kind, actor_name, actor_role,
      tone, body, job_id, mission_id, stage, rival_id, occurred_at, created_at, meta)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    post.postKey,
    post.eventSeq,
    post.factKey,
    post.eventType,
    post.kind,
    post.figure.id,
    post.figure.kind,
    post.figure.name,
    post.figure.role,
    post.figure.tone,
    post.body,
    post.jobId,
    post.missionId,
    post.stage,
    post.rivalId,
    post.occurredAt,
    nowIso(),
    JSON.stringify(post.meta),
  )
  if (!Number(info?.changes || 0)) return null
  return get('SELECT * FROM forum_posts WHERE event_seq = ?', post.eventSeq)
}

// Der Handler wirft nie: ein kaputter Text darf die Outbox nicht in den Retry
// ziehen und den Wake-Pfad fuer `job.end` nicht blockieren.
function guarded(fn) {
  return async (event) => {
    try {
      return fn(event)
    } catch (error) {
      await trace('forum.post_error', {
        seq: Number(event?.seq) || null,
        type: event?.type || null,
        fehler: String(error?.message || error).slice(0, 300),
      }).catch(() => {})
      return null
    }
  }
}

let registered = false

export function registerForumHandlers() {
  if (registered) return FORUM_EVENT_TYPES
  registered = true
  for (const type of FORUM_EVENT_TYPES) {
    registerHandler(type, guarded((event) => writeForumPost(event)))
  }
  return FORUM_EVENT_TYPES
}

// Ein Rücksetzer "nur fuer Tests" stand hier und wurde von keinem Test gerufen.
// Eine Export-Zeile ohne Leser ist kein Testhaken, sondern Behauptung.

function parseCursor(cursor) {
  const text = String(cursor || '')
  const at = text.indexOf('|')
  if (at < 0) return null
  const occurredAt = text.slice(0, at)
  const id = Number(text.slice(at + 1))
  if (!occurredAt || !Number.isFinite(id)) return null
  return { occurredAt, id }
}

const toPost = (row) => ({
  id: Number(row.id),
  kind: row.kind,
  body: row.body,
  occurredAt: row.occurred_at,
  createdAt: row.created_at,
  figure: { id: row.actor_id, kind: row.actor_kind, name: row.actor_name, role: row.actor_role, tone: row.tone },
  event: { seq: Number(row.event_seq), type: row.event_type },
  refs: { jobId: row.job_id || null, missionId: row.mission_id || null, stage: row.stage || null, rivalId: row.rival_id || null },
  meta: safeParse(row.meta),
})

// Lesepfad fuer die UI. Neueste zuerst, gedeckelt, mit Cursor.
export function forumChronology({ limit = DEFAULT_POSTS, cursor = null, actorId = null } = {}) {
  const n = Math.max(1, Math.min(MAX_POSTS, Number(limit) || DEFAULT_POSTS))
  const conditions = []
  const params = []
  if (actorId) {
    conditions.push('actor_id = ?')
    params.push(String(actorId))
  }
  const before = parseCursor(cursor)
  if (before) {
    conditions.push('(occurred_at < ? OR (occurred_at = ? AND id < ?))')
    params.push(before.occurredAt, before.occurredAt, before.id)
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''
  const rows = all(
    `SELECT * FROM forum_posts ${where} ORDER BY occurred_at DESC, id DESC LIMIT ?`,
    ...params,
    n + 1,
  )
  const page = rows.slice(0, n)
  const posts = page.map(toPost)
  const hasMore = rows.length > n
  const last = page[page.length - 1]
  return {
    ok: true,
    posts,
    hasMore,
    nextCursor: hasMore && last ? `${last.occurred_at}|${last.id}` : null,
    total: Number(get('SELECT COUNT(*) AS n FROM forum_posts')?.n || 0),
  }
}
