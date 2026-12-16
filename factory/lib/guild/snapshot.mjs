// snapshot.mjs — aus guild.mjs gezogen (Basis 4776aa5).
// Bloecke sind zeilengleich verschoben; nur Importe und Exportliste sind neu.

import { existsSync } from 'node:fs'
import { all, get, mapStores, run, tx } from '../db.mjs'
import { emitEvent } from '../events/emit.mjs'
import { composeStage, composeStatus, identityFor } from '../identities.mjs'
import { withGlobal as withGlobalStore } from '../db.mjs'
import { hasTextDebris, spokenSentence } from '../../shared/ereignis-sprache.mjs'
import { LEVEL_THRESHOLDS_BASE, levelForXp, syncProgression } from '../progression.mjs'
import { providers } from '../providers.mjs'
import { refreshRivalries } from '../relation.mjs'
import { nowIso } from '../store.mjs'
import { GUILD_CAP, GUILD_CSV, GUILD_TARGET, TEAM_SIZE, digest } from './base.mjs'
import { composeIdleFor, profileFor, skillsForRow } from './cast.mjs'
import { activeGuildRows, ensureGuildTables, guildLineCounts, latestGuildLine, syncGuildCsv } from './lines.mjs'
import { syncGuild } from './pool.mjs'
import { blankMetric, guildWeights, metricsForIdentities, rankGuild, selectGuildTeam } from './ranking.mjs'

function persistTeam(team) {
  const previous = all('SELECT * FROM guild_team ORDER BY slot')
  const previousBySlot = new Map(previous.map((row) => [row.slot, row]))
  const signature = team.map((entry) => `${entry.slot}:${entry.key}`).join('|')
  const previousSignature = previous.map((entry) => `${entry.slot}:${entry.identity_key}`).join('|')
  const changed = signature !== previousSignature
  const at = nowIso()
  const updates = []
  if (!changed) {
    for (const entry of team) {
      const before = previousBySlot.get(entry.slot)
      const same = before &&
        before.identity_key === entry.key &&
        Number(before.score) === Number(entry.score) &&
        Number(before.xp) === Number(entry.xp) &&
        Number(before.router_score) === Number(entry.router?.score || 0) &&
        Number(before.router_attempts) === Number(entry.router?.attempts || 0) &&
        String(before.reason || '') === String(entry.reason || '')
      if (!same) updates.push(entry)
    }
  }
  if (changed || updates.length) {
    tx(() => {
      if (changed) {
        run('DELETE FROM guild_team')
        for (const entry of team) {
          run(
            `INSERT INTO guild_team(slot, identity_id, identity_key, score, xp, router_score, router_attempts, reason, selected_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            entry.slot, entry.id, entry.key, entry.score, entry.xp,
            entry.router?.score || 0, entry.router?.attempts || 0, entry.reason || '', at,
          )
        }
      } else {
        for (const entry of updates) {
          run(
            `UPDATE guild_team SET score = ?, xp = ?, router_score = ?, router_attempts = ?, reason = ?
             WHERE slot = ? AND identity_key = ?`,
            entry.score, entry.xp, entry.router?.score || 0, entry.router?.attempts || 0,
            entry.reason || '', entry.slot, entry.key,
          )
        }
      }
    })
  }
  if (changed) {
    emitEvent('guild.team.changed', {
      signature,
      previousSignature,
      slots: team.map((entry) => ({ slot: entry.slot, id: entry.id, key: entry.key, role: entry.role, score: entry.score })),
    }, {
      dedupeKey: `evt:guild.team.changed:${digest(`${previousSignature}=>${signature}`)}`,
      correlationId: 'guild:team',
    })
  }
  return { changed, signature }
}

function latestFocus(identityId) {
  // agent_context_state liegt je Workspace (project): unter dem globalen
  // Snapshot-Fenster laege nur die leere Schatten-Tabelle. Je Store lesen
  // und den juengsten Stand nehmen, statt immer null zu melden.
  let row = null
  for (const { value: found } of mapStores(() => get(
    `SELECT focus, threshold, markers, maker_ticks, ticker_ticks, turns, summary, updated_at
     FROM agent_context_state WHERE actor_id = ?`,
    identityId,
  ))) {
    if (found && (!row || String(found.updated_at || '') > String(row.updated_at || ''))) row = found
  }
  return row ? {
    focus: Number(row.focus) || 0,
    threshold: Number(row.threshold) || 0.15,
    markers: Number(row.markers) || 0,
    makerTicks: Number(row.maker_ticks) || 0,
    tickerTicks: Number(row.ticker_ticks) || 0,
    turns: Number(row.turns) || 0,
    summary: row.summary || '',
    updatedAt: row.updated_at,
  } : null
}

function projectIdentities(rows, metrics) {
  return rows.map((row) => {
    const metric = metrics.get(row.id) || blankMetric()
    const lvl = levelForXp(metric.xp, LEVEL_THRESHOLDS_BASE)
    const idle = spokenSentence(latestGuildLine(row.id, 'idle') || row.idle_line || '', '') || composeIdleFor(row.name, row.tone)
    // Bestand wird beim Lesen verdichtet: alte Rohzeilen erscheinen nie
    // unverdaut in der API, die Guilde liest dieselbe Sprachstelle.
    const storedStatus = latestGuildLine(row.id, 'status') || ''
    const status = hasTextDebris(storedStatus)
      ? composeStatus({ name: row.name, tone: row.tone, result: storedStatus })
      : storedStatus
    const storedStage = latestGuildLine(row.id, 'stage') || row.stage_text || ''
    const stage = spokenSentence(storedStage, '') || composeStage({
      name: row.name,
      tone: row.tone,
      summary: `${profileFor(row.role).label} ist bereit.`,
    })
    return {
      id: row.id,
      key: row.identity_key,
      provider: row.provider,
      model: row.model,
      seat: Number(row.seat) || 1,
      name: row.name,
      icon: row.icon,
      role: row.role,
      roleLabel: profileFor(row.role).label,
      tone: row.tone,
      toneLabel: row.tone,
      idle,
      stage,
      latest: {
        status,
        idle,
        stage,
      },
      lines: guildLineCounts(row.id),
      skills: skillsForRow(row, metric.xp),
      xp: metric.xp,
      level: lvl.level,
      currentFloor: lvl.currentFloor,
      nextThreshold: lvl.nextThreshold,
      progressPct: lvl.progressPct,
      stats: {
        jobs: metric.jobs,
        completed: metric.completed,
        failed: metric.failed,
        tokens: metric.tokens,
        lastAt: metric.lastAt,
        roles: metric.roles,
      },
      router: metric.router,
      competence: metric.competence,
      relation: metric.relation,
      cost: metric.cost,
      risk: metric.risk,
      qualityControl: metric.qualityControl,
      context: metric.context,
      focus: latestFocus(row.id),
      active: true,
      updatedAt: row.updated_at,
    }
  })
}

/**
 * Ein GET darf keinen kompletten Ledger-Sync fahren. Er braucht ihn nur, wenn
 * ein terminaler Job noch keine Ledger-Zeile hat — der Normalfall nach einem
 * Jobende ist bereits synchronisiert.
 */
function collectTerminalJobs() {
  // Jobs liegen je Workspace: terminale Jobs aus jedem Store sammeln
  // (der Ledger selbst ist global, sein Fehlen entscheidet global).
  const byId = new Map()
  for (const { value: rows } of mapStores(() => all(
    `SELECT * FROM jobs WHERE state IN ('complete', 'failed', 'cancelled', 'blocked')`,
  ))) for (const job of rows) byId.set(job.id, job)
  return [...byId.values()]
}

function progressionNeedsSync(jobs) {
  try {
    const ledgerKeys = new Set(all('SELECT source_key FROM progression_ledger').map((row) => String(row.source_key)))
    return jobs.some((job) => String(job.job_kind || 'work') !== 'skill_outjob' && !ledgerKeys.has('job:' + job.id))
  } catch {
    return false
  }
}

function persistGuildWeights(weights) {
  try {
    const next = { ...weights, computedAt: nowIso() }
    const before = get("SELECT value FROM meta WHERE key = 'guild_weights'")
    if (before?.value) {
      try {
        const previous = JSON.parse(before.value)
        const strip = (value) => JSON.stringify(Object.fromEntries(
          Object.entries(value || {}).filter(([key]) => key !== 'computedAt'),
        ))
        if (strip(previous) === strip(next)) return
      } catch {
        // Kaputter Altbestand wird ueberschrieben, nicht als Vergleich benutzt.
      }
    }
    run(
      "INSERT INTO meta(key, value) VALUES ('guild_weights', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
      JSON.stringify(next),
    )
  } catch {
    // Die Gewichte sind eine abgeleitete Sicht; ein schreibgeschuetztes Meta
    // darf den Snapshot nicht kippen.
  }
}

/**
 * Die eine Lese-Schnittstelle fuer UI und API. Sie synchronisiert den Pool,
 * ergaenzt Job-/Router-/Telemetrie-Fakten und waehlt die Room-Mannschaft
 * (maximal 12). Die Gewichte werden mit der Evidenzmenge nachgezogen; der
 * Modell-Router selbst bleibt unveraendert.
 */
export function guildSnapshot(input = {}) {
  // Die Gilde ist globaler Bestand — gelesen wird immer im globalen Store,
  // auch aus einem Workspace-Kontext heraus (Status, Routing).
  return withGlobalStore(() => guildSnapshotInStore(input))
}

function guildSnapshotInStore({ role = '', taskDomain = '' } = {}) {
  ensureGuildTables()
  // Kein blinder Ledger-Vollsync in einem GET: nur wenn ein terminaler Job
  // noch keine Ledger-Zeile hat. Der Normalfall ist am Jobende synchronisiert.
  const terminalJobs = collectTerminalJobs()
  if (progressionNeedsSync(terminalJobs)) {
    try {
      syncProgression({ jobs: terminalJobs })
    } catch {
      // Ein kaputter Ledger darf den Snapshot nicht kippen.
    }
  }
  // Rollen- und Poolwechsel (Modell entfernt, neue Rolle dominant) muessen
  // auch nach dem Erststart ankommen. `syncGuild` schreibt nur bei Aenderung.
  const sync = syncGuild()
  const rows = activeGuildRows()
  const metrics = metricsForIdentities(rows)
  const identities = projectIdentities(rows, metrics)
  const weights = guildWeights(identities)
  persistGuildWeights(weights)
  const ranked = rankGuild(identities, { weights, role, taskDomain })
  const pins = Object.fromEntries(
    all('SELECT role, identity_id FROM guild_pins ORDER BY role').map((row) => [row.role, row.identity_id]),
  )
  const team = selectGuildTeam(ranked, { size: TEAM_SIZE, pins })
  const persisted = persistTeam(team)
  const rivalries = refreshRivalries(ranked)
  const rivalry = rivalries.find((entry) => entry.role === 'editor') || rivalries[0] || null
  const rivalryById = new Map()
  for (const pair of rivalries) {
    rivalryById.set(pair.a.id, { ...pair, me: 'a', rivalId: pair.b.id, rivalName: pair.b.name, wins: pair.a.wins, losses: pair.b.wins })
    rivalryById.set(pair.b.id, { ...pair, me: 'b', rivalId: pair.a.id, rivalName: pair.a.name, wins: pair.b.wins, losses: pair.a.wins })
  }
  const teamByKey = new Map(team.map((entry) => [entry.key, entry]))
  const output = ranked.map((entry) => {
    const member = teamByKey.get(entry.key)
    return {
      ...entry,
      team: Boolean(member),
      slot: member?.slot || null,
      reason: member?.reason || entry.reason,
      pinnedRole: pins[entry.role] === entry.id,
      rivalry: rivalryById.get(entry.id) || null,
    }
  })
  const teamOutput = team.map((entry) => ({
    ...output.find((candidate) => candidate.key === entry.key),
    slot: entry.slot,
    team: true,
    reason: entry.reason,
  }))
  const changed = sync.created > 0 || sync.updated > 0 || sync.archived > 0 || persisted.changed
  if (changed || !existsSync(GUILD_CSV)) syncGuildCsv()
  const linesTotal = output.reduce((sum, entry) => sum + Number(entry.lines?.total || 0), 0)
  const routerAttempts = output.reduce((sum, entry) => sum + Number(entry.router?.attempts || 0), 0)
  const evidenceSamples = output.reduce((sum, entry) => sum + Number(entry.competence?.samples || 0), 0)
  // Die fuenf Legacy-Agenten sind keine Modellsitze. Sie kommen aus der
  // Agentenregistrierung und werden getrennt von den 30 Projektplaetzen
  // ausgeliefert; die UI darf sie nicht ueber eine Rolle suchen.
  const legacy = all(
    `SELECT id, agent_key, team, role, state, model, provider, jobs, tokens, created_at, updated_at
     FROM agents WHERE team = 'legacy' AND state != 'retired'
     ORDER BY created_at ASC, rowid ASC`,
  ).map((row) => {
    const identity = identityFor(row.role)
    const status = get('SELECT state, summary FROM agent_status WHERE agent_id = ?', row.id)
    return {
      id: row.id,
      agentKey: row.agent_key,
      team: 'legacy',
      name: identity?.name || row.role,
      role: row.role,
      roleLabel: 'Legacy-Systemauftrag',
      model: row.model || null,
      provider: row.provider || null,
      state: row.state,
      status: status?.summary || '',
      statusState: status?.state || null,
      jobs: Number(row.jobs || 0),
      tokens: Number(row.tokens || 0),
      createdAt: row.created_at,
      updatedAt: row.updated_at || null,
    }
  })
  return {
    ok: true,
    cap: GUILD_CAP,
    target: GUILD_TARGET,
    teamSize: TEAM_SIZE,
    identities: output,
    team: teamOutput,
    legacy,
    legacyCount: legacy.length,
    rivalry,
    rivalries,
    selection: {
      mode: Object.keys(pins).length ? 'mixed' : 'auto',
      pins,
    },
    teamSignature: persisted.signature,
    pool: {
      total: output.length,
      providers: new Set(output.map((entry) => entry.provider)).size,
      xpTotal: output.reduce((sum, entry) => sum + Number(entry.xp || 0), 0),
      linesTotal,
      routerAttempts,
      evidenceSamples,
    },
    basis: {
      weights,
      source: 'progression_ledger + model_scores + jobs + agent_work_telemetry + agent_relation_stats',
      generatedAt: nowIso(),
      csv: 'guild-identities.csv',
    },
    updatedAt: nowIso(),
  }
}
