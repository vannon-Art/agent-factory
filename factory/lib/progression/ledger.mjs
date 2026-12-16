// Das Ledger: der einzige Schreiber von `progression_ledger`. `source_key`
// macht den Replay-Sync idempotent; Levelaufstiege entstehen dort, wo die
// Schwelle gerissen wird, nicht als UI-Effekt.
import { all, get, run, tx } from '../db.mjs'
import { nowIso } from '../store.mjs'
import { syncSkillImpulses } from '../skills.mjs'
import { emitEvent } from '../events/emit.mjs'
import { XP_RULES, calibrateLevelThresholds, levelForXp, safeParse } from './rules.mjs'
import { jobSucceeded } from '../job-ledger.mjs'
import { mintCoins } from './coins.mjs'

function buildEventLookup() {
  const jobEndSeq = new Map()
  const missionStageSeq = new Map()
  const boardAnswerSeq = new Map()
  const rows = all(
    `SELECT seq, type, data FROM events
     WHERE type IN ('job.end', 'mission.stage', 'mission.complete', 'board.answered', 'board.comment')
     ORDER BY seq DESC LIMIT 2000`,
  )
  for (const row of rows) {
    const data = safeParse(row.data, {})
    const seq = Number(row.seq)
    if (row.type === 'job.end' && data.jobId && !jobEndSeq.has(data.jobId)) {
      jobEndSeq.set(String(data.jobId), seq)
    } else if (row.type === 'mission.stage' && data.missionId && data.stage) {
      const k = `${data.missionId}:${data.stage}`
      if (!missionStageSeq.has(k)) missionStageSeq.set(k, seq)
    } else if ((row.type === 'board.answered' || row.type === 'board.comment') && data.threadId) {
      const role = data.role || data.author
      const k = `${data.threadId}:${role}`
      if (role && !boardAnswerSeq.has(k)) boardAnswerSeq.set(k, seq)
    }
  }
  return { jobEndSeq, missionStageSeq, boardAnswerSeq }
}

// Ein Stufen-Aufstieg ist ein Fakt, kein UI-Effekt. Er wird dort geschrieben,
// wo die XP gebucht werden: an der Ledger-Zeile, die die Schwelle reisst. Der
// Zeitstempel ist die Zeit dieser Zeile, der Schluessel macht den Sync
// idempotent. Ohne Agenten-Zeile gibt es keinen Aufstieg und kein Ereignis.
function publishLevelUps() {
  const rows = all(
    'SELECT id, source_key, agent_id, role, xp_delta, created_at FROM progression_ledger ORDER BY created_at ASC, id ASC',
  )
  if (!rows.length) return 0
  const totalJobs = Number(get("SELECT COUNT(*) AS n FROM jobs WHERE COALESCE(job_kind, 'work') != 'skill_outjob' AND state IN ('complete', 'failed', 'cancelled', 'blocked')")?.n || 0)
  const xpByRole = new Map()
  for (const row of rows) {
    xpByRole.set(row.role, (xpByRole.get(row.role) || 0) + Number(row.xp_delta || 0))
  }
  const positive = [...xpByRole.values()].filter((value) => value > 0).sort((a, b) => a - b)
  const medianRoleXp = positive.length ? positive[Math.floor(positive.length / 2)] : 0
  const thresholds = calibrateLevelThresholds({ sampleJobs: totalJobs, medianRoleXp }).thresholds
  const agents = all('SELECT id, role FROM agents ORDER BY created_at ASC, rowid ASC')
  let written = 0
  for (const agent of agents) {
    // Dieselbe Rechnung wie die Snapshot-Sicht: eigene Zeilen plus die
    // rollenweiten Buchungen ohne agent_id.
    const series = rows
      .filter((row) => row.agent_id === agent.id || (!row.agent_id && row.role === agent.role))
      .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)) || a.id - b.id)
    let xp = 0
    let level = 1
    for (const entry of series) {
      xp += Number(entry.xp_delta || 0)
      const reached = levelForXp(xp, thresholds).level
      while (level < reached) {
        level += 1
        const key = `evt:progression.level_up:${agent.id}:${level}`
        if (get('SELECT seq FROM events WHERE dedupe_key = ? LIMIT 1', key)) continue
        emitEvent('progression.level_up', {
          agentId: agent.id,
          role: agent.role,
          level,
          xp,
          sourceKey: entry.source_key,
          ledgerId: entry.id,
        }, {
          at: entry.created_at,
          dedupeKey: key,
          correlationId: `agent:${agent.id}`,
        })
        written += 1
      }
    }
  }
  return written
}

export function syncProgression({ jobs: providedJobs = null, stages: providedStages = null, receipts: providedReceipts = null } = {}) {
  const { jobEndSeq, missionStageSeq, boardAnswerSeq } = buildEventLookup()
  const jobs = Array.isArray(providedJobs) ? providedJobs : all('SELECT * FROM jobs ORDER BY created_at ASC')
  const jobById = new Map(jobs.map((j) => [j.id, j]))
  const receipts = Array.isArray(providedReceipts) ? providedReceipts : all('SELECT * FROM receipts')
  const stages = Array.isArray(providedStages) ? providedStages : all('SELECT * FROM mission_stages')

  let inserted = 0
  tx(() => {
    for (const job of jobs) {
      if (String(job.job_kind || 'work') === 'skill_outjob') continue
      const state = String(job.state || '')
      const isTerminal = ['complete', 'failed', 'cancelled', 'blocked'].includes(state)
      if (!isTerminal) continue

      const eventId = jobEndSeq.get(job.id) ?? null
      const usage = safeParse(job.usage, {})
      const hasTokens = Number(usage.prompt_tokens || 0) + Number(usage.completion_tokens || 0) > 0
      const createdAt = job.finished_at || job.created_at || nowIso()
      // Gepruefte Arbeit heisst: Evidenz im Contract. Ohne sie gibt es
      // keinen Basis-XP — der Abschluss bleibt sichtbar, verdient aber
      // nichts (Phase 3: XP nur aus gepruefter Arbeit).
      const parsedContract = safeParse(job.contract, null)
      const evidenceCount = Array.isArray(parsedContract?.evidence)
        ? parsedContract.evidence.filter(Boolean).length
        : 0

      // Exit und Urteil: ein `verdict: block` bei Exit 0 verdient keinen
      // Erfolgs-XP und keine clean_delegation. Die Regel steht in
      // `job-ledger.mjs` (`jobSucceeded`), nicht hier.
      if (jobSucceeded(job)) {
        if (job.status === 'complete_with_errors') {
          const res = run(
            `INSERT OR IGNORE INTO progression_ledger
             (source_key, event_id, agent_id, role, category, xp_delta, outcome, reason, ref_id, meta, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            `job:${job.id}`,
            eventId,
            job.agent_id || null,
            job.role,
            'job_warn',
            XP_RULES.job_warn.xp,
            'warning',
            `${XP_RULES.job_warn.label} (${job.id.slice(-8)})`,
            job.id,
            JSON.stringify({ exit: job.exit, status: job.status }),
            createdAt,
          )
          if (res.changes) inserted += 1
        } else if (evidenceCount > 0) {
          const bonus = hasTokens ? XP_RULES.job_verified_bonus.xp : 0
          const totalXp = XP_RULES.job_success.xp + bonus
          const reason = bonus
            ? `${XP_RULES.job_success.label} + Contract/Output-Nachweis (${job.id.slice(-8)})`
            : `${XP_RULES.job_success.label} (${job.id.slice(-8)})`
          const res = run(
            `INSERT OR IGNORE INTO progression_ledger
             (source_key, event_id, agent_id, role, category, xp_delta, outcome, reason, ref_id, meta, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            `job:${job.id}`,
            eventId,
            job.agent_id || null,
            job.role,
            'job_success',
            totalXp,
            'success',
            reason,
            job.id,
            JSON.stringify({ exit: 0, contractBonus: bonus, evidenceCount }),
            createdAt,
          )
          if (res.changes) inserted += 1

          if (job.parent_id) {
            const parent = jobById.get(job.parent_id)
            if (parent && parent.role !== job.role) {
              const delRes = run(
                `INSERT OR IGNORE INTO progression_ledger
                 (source_key, event_id, agent_id, role, category, xp_delta, outcome, reason, ref_id, meta, created_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                `delegation:${parent.id}:${job.id}`,
                eventId,
                parent.agent_id || null,
                parent.role,
                'clean_delegation',
                XP_RULES.clean_delegation.xp,
                'success',
                `${XP_RULES.clean_delegation.label}: ${parent.role} → ${job.role}`,
                job.id,
                JSON.stringify({ parentJobId: parent.id, childJobId: job.id, childRole: job.role }),
                createdAt,
              )
              if (delRes.changes) inserted += 1
            }
          }
        }
      } else {
        // Fehler, Abbruch und Blockade geben ausdruecklich 0 Erfolgs-XP, bleiben
        // aber als nachvollziehbare Erfahrung in der Historie sichtbar.
        const category = state === 'cancelled' || Number(job.exit) === 98
          ? 'job_cancelled'
          : state === 'blocked' || Number(job.exit) === 96
            ? 'job_blocked'
            : 'job_failed'
        const rule = XP_RULES[category]
        const res = run(
          `INSERT OR IGNORE INTO progression_ledger
           (source_key, event_id, agent_id, role, category, xp_delta, outcome, reason, ref_id, meta, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          `job:${job.id}`,
          eventId,
          job.agent_id || null,
          job.role,
          category,
          0,
          'experience_only',
          `${rule.label} (${job.id.slice(-8)}, Exit ${job.exit ?? '—'})`,
          job.id,
          JSON.stringify({ state, exit: job.exit ?? null, contractError: job.contract_error || null }),
          createdAt,
        )
        if (res.changes) inserted += 1
      }
    }

    for (const r of receipts) {
      if (!r.answered_at) continue
      const fullChain = Boolean(r.delivered_at && r.fetched_at && r.seen_at && r.answered_at)
      const category = fullChain ? 'receipt_chain_complete' : 'ping_answered'
      const rule = XP_RULES[category]
      const eventId = boardAnswerSeq.get(`${r.thread_id}:${r.role}`) ?? null
      const res = run(
        `INSERT OR IGNORE INTO progression_ledger
         (source_key, event_id, agent_id, role, category, xp_delta, outcome, reason, ref_id, meta, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        `receipt:${r.thread_id}:${r.role}`,
        eventId,
        null,
        r.role,
        category,
        rule.xp,
        'success',
        `${rule.label} (Thread ${String(r.thread_id).slice(-6)})`,
        r.thread_id,
        JSON.stringify({ fullChain, deliveredAt: r.delivered_at, fetchedAt: r.fetched_at, seenAt: r.seen_at, answeredAt: r.answered_at }),
        r.answered_at,
      )
      if (res.changes) inserted += 1
    }

    for (const st of stages) {
      if (st.state !== 'complete' || !st.job_id) continue
      const job = jobById.get(st.job_id)
      if (!job || job.state !== 'complete' || Number(job.exit) !== 0 || job.contract_error) continue
      const eventId = missionStageSeq.get(`${st.mission_id}:${st.stage}`) ?? jobEndSeq.get(st.job_id) ?? null
      const res = run(
        `INSERT OR IGNORE INTO progression_ledger
         (source_key, event_id, agent_id, role, category, xp_delta, outcome, reason, ref_id, meta, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        `mission_stage:${st.mission_id}:${st.stage}`,
        eventId,
        job.agent_id || null,
        job.role,
        'mission_stage_verified',
        XP_RULES.mission_stage_verified.xp,
        'success',
        `${XP_RULES.mission_stage_verified.label}: ${st.stage}`,
        st.mission_id,
        JSON.stringify({ stage: st.stage, jobId: st.job_id }),
        st.updated_at || nowIso(),
      )
      if (res.changes) inserted += 1
    }
  }, 'global')

  const levelUps = publishLevelUps()
  const coinsMinted = mintCoins()
  const skillSync = syncSkillImpulses({ jobs, stages, endEvents: jobEndSeq })
  return { inserted, levelUps, coinsMinted, skillImpulsesInserted: skillSync.inserted, skillTelemetryInserted: skillSync.telemetryInserted, skillImpulses: skillSync.impulses }
}
