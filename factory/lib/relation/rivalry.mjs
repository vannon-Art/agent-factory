// rivalry.mjs — aus relation.mjs gezogen (Basis 4776aa5).
// Bloecke sind zeilengleich verschoben; nur Importe und Exportliste sind neu.

import { all, get, run } from '../db.mjs'
import { nowIso } from '../store.mjs'
import { actorName } from './base.mjs'

const QUERY_CHUNK = 400

function chunks(list) {
  const out = []
  for (let index = 0; index < list.length; index += QUERY_CHUNK) out.push(list.slice(index, index + QUERY_CHUNK))
  return out
}

function marks(count) {
  return Array.from({ length: count }, () => '?').join(', ')
}

// Gilden-Identitaeten und Telemetrie sind global, Jobs sind Projektbestand.
// Zwei Abfragen statt eines Joins ueber Dateigrenzen; die Zuordnung passiert
// in JS und bleibt auf den aktuellen Workspace begrenzt.
function roleCandidates(role) {
  const identities = all(
    'SELECT id, name FROM guild_identities WHERE role = ? AND active = 1',
    String(role || ''),
  )
  if (!identities.length) return []
  const jobs = chunks(identities.map((row) => row.id)).flatMap((part) => all(
    `SELECT id, guild_identity_id FROM jobs WHERE guild_identity_id IN (${marks(part.length)})`,
    ...part,
  ))
  const identityByJob = new Map(jobs.map((job) => [job.id, job.guild_identity_id]))
  const jobIds = [...identityByJob.keys()]
  const telemetry = chunks(jobIds).flatMap((part) => all(
    `SELECT job_id, composite_score FROM agent_work_telemetry WHERE job_id IN (${marks(part.length)})`,
    ...part,
  ))
  const sums = new Map()
  for (const row of telemetry) {
    const identityId = identityByJob.get(row.job_id)
    if (!identityId) continue
    const entry = sums.get(identityId) || { total: 0, samples: 0 }
    entry.total += Number(row.composite_score) || 0
    entry.samples += 1
    sums.set(identityId, entry)
  }
  return identities
    .map((row) => {
      const entry = sums.get(row.id) || { total: 0, samples: 0 }
      return { id: row.id, name: row.name, samples: entry.samples, score: entry.samples ? entry.total / entry.samples : 0 }
    })
    .filter((entry) => entry.samples > 0)
    .sort((a, b) => b.score - a.score || b.samples - a.samples || a.id.localeCompare(b.id))
    .slice(0, 12)
}

function telemetryScores(identityId) {
  const jobIds = all('SELECT id FROM jobs WHERE guild_identity_id = ?', String(identityId || '')).map((row) => row.id)
  return chunks(jobIds).flatMap((part) => all(
    `SELECT composite_score FROM agent_work_telemetry WHERE job_id IN (${marks(part.length)})
     ORDER BY created_at ASC, id ASC`,
    ...part,
  )).map((row) => Number(row.composite_score) || 0)
}

const RIVALRY_OPEN_KEY = '*'
const RIVALRY_BIAS_HALF_LIFE_DAYS = 30

function clampBias(value) {
  return Math.max(-1, Math.min(1, Number(value) || 0))
}

/**
 * Eine fehlende Paarung loescht die vorhandene Zeile nicht. Sie bleibt
 * stehen und wird als offen markiert; ein alter Rivale verschwindet nicht
 * stillschweigend, nur weil gerade keine zwei Messlaeufe da sind.
 */
function markRivalryOpen(role) {
  run(
    `INSERT INTO agent_rivalry_bias(role, question_key, rival_id, bias, decay, open, updated_at)
     VALUES (?, ?, '', 0, 1, 1, ?)
     ON CONFLICT(role, question_key) DO UPDATE SET
       rival_id = '', bias = 0, open = 1, updated_at = excluded.updated_at`,
    String(role), RIVALRY_OPEN_KEY, nowIso(),
  )
}

function markRivalryClosed(role) {
  run(
    `INSERT INTO agent_rivalry_bias(role, question_key, rival_id, bias, decay, open, updated_at)
     VALUES (?, ?, '', 0, 1, 0, ?)
     ON CONFLICT(role, question_key) DO UPDATE SET
       open = 0, updated_at = excluded.updated_at`,
    String(role), RIVALRY_OPEN_KEY, nowIso(),
  )
}

/**
 * Rivalitaet je Rolle. Die Paarung bleibt stabil, solange beide in den Top 4
 * liegen; ein Herausforderer mit echtem Vorsprung (> 0.12) uebernimmt.
 * Runden und Siege kommen aus gepaarten, echten Telemetrielaeufen. Eine
 * fehlende Paarung loescht keine Zeile; sie wird als offen markiert.
 */
export function refreshRivalry(role = 'editor', candidates = null) {
  const roleName = String(role || '').trim()
  if (!roleName) return null
  // Nur Rollen mit einer aktiven Gilde bekommen eine Rivalitaetszeile. Sonst
  // wuerde jeder normale Agenten-Turn eine offene Zeile fuer eine Nicht-Rolle
  // anlegen.
  if (!get('SELECT 1 AS ok FROM guild_identities WHERE role = ? AND active = 1 LIMIT 1', roleName)) return null
  const list = Array.isArray(candidates) && candidates.length
    ? candidates.filter((entry) => entry && entry.id && entry.role === roleName)
      .map((entry) => ({
        id: entry.id,
        name: entry.name || actorName(entry.id),
        samples: Number(entry.competence?.samples || entry.stats?.completed || 0),
        score: Number(entry.competence?.composite ?? entry.score ?? 0),
      }))
    : roleCandidates(roleName).map((row) => ({
      id: row.id,
      name: row.name || actorName(row.id),
      samples: Number(row.samples || 0),
      score: Number(row.score || 0),
    }))
  const ranked = list.filter((entry) => entry.samples > 0).sort((a, b) => b.score - a.score || b.samples - a.samples)
  if (ranked.length < 2) {
    const hadPair = get('SELECT 1 AS ok FROM agent_rivalry WHERE role = ?', roleName)
    if (hadPair) markRivalryOpen(roleName)
    return null
  }
  markRivalryClosed(roleName)
  const existing = get('SELECT * FROM agent_rivalry WHERE role = ?', roleName)
  let a = ranked[0]
  let b = ranked[1]
  if (existing && existing.a_id !== existing.b_id) {
    const pair = [ranked.find((entry) => entry.id === existing.a_id), ranked.find((entry) => entry.id === existing.b_id)]
    const best = ranked[0]
    if (pair.every(Boolean) && best.score - Math.min(pair[0].score, pair[1].score) <= 0.12) {
      a = pair[0]
      b = pair[1]
    }
  }
  const aRuns = telemetryScores(a.id)
  const bRuns = telemetryScores(b.id)
  const rounds = Math.min(aRuns.length, bRuns.length)
  let aWins = 0
  let bWins = 0
  for (let index = 0; index < rounds; index += 1) {
    const left = aRuns[aRuns.length - rounds + index]
    const right = bRuns[bRuns.length - rounds + index]
    if (left > right) aWins += 1
    else if (right > left) bWins += 1
  }
  const aScore = rounds ? aRuns.slice(-rounds).reduce((sum, value) => sum + value, 0) / rounds : a.score
  const bScore = rounds ? bRuns.slice(-rounds).reduce((sum, value) => sum + value, 0) / rounds : b.score
  const lastJob = get(
    `SELECT j.id FROM jobs j WHERE j.guild_identity_id IN (?, ?) ORDER BY COALESCE(j.finished_at, j.created_at) DESC LIMIT 1`,
    a.id, b.id,
  )?.id || null
  run(
    `INSERT INTO agent_rivalry(role, a_id, b_id, rounds, a_wins, b_wins, a_score, b_score, last_job_id, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(role) DO UPDATE SET
       a_id = excluded.a_id, b_id = excluded.b_id, rounds = excluded.rounds,
       a_wins = excluded.a_wins, b_wins = excluded.b_wins,
       a_score = excluded.a_score, b_score = excluded.b_score,
       last_job_id = excluded.last_job_id, updated_at = excluded.updated_at`,
    roleName, a.id, b.id, rounds, aWins, bWins,
    Number(aScore.toFixed(4)), Number(bScore.toFixed(4)), lastJob, nowIso(),
  )
  return {
    role: roleName,
    a: { id: a.id, name: a.name, wins: aWins, score: Number(aScore.toFixed(3)) },
    b: { id: b.id, name: b.name, wins: bWins, score: Number(bScore.toFixed(3)) },
    rounds,
    lastJobId: lastJob,
    updatedAt: nowIso(),
  }
}

/**
 * Kompatibilitaetsname fuer den Editor-Pfad. Neue Rollen rufen
 * `refreshRivalry(role, candidates)` direkt.
 */
export function refreshEditorRivalry(editors = null) {
  return refreshRivalry('editor', editors)
}

/** Alle Rollen mit Messwerten neu paaren. */
export function refreshRivalries(candidates = null) {
  const roles = Array.isArray(candidates)
    ? [...new Set(candidates.map((entry) => entry?.role).filter(Boolean))]
    : all('SELECT DISTINCT role FROM guild_identities WHERE active = 1 ORDER BY role').map((row) => row.role)
  return roles.map((role) => refreshRivalry(role, candidates)).filter(Boolean)
}

/**
 * Ein Selbst-Vote ist kein Beleg. Wer sich selbst prueft, kann den eigenen
 * Fehler nicht bestaetigen; die Stimme wird geblockt, nicht umgewichtet.
 */
export function selfVoteBlocked(voterId, targetId) {
  const voter = String(voterId || '')
  const target = String(targetId || '')
  return Boolean(voter) && voter === target
}

/**
 * Die Gilde-Persona zu einem Battle-Pin. Der Pin traegt Provider und Modell,
 * aber keine Gilden-ID; die Rolle entscheidet, welche Persona gemeint ist.
 */
export function rivalryActorForPin({ role = '', provider = '', model = '' } = {}) {
  const row = get(
    `SELECT id FROM guild_identities
     WHERE role = ? AND provider = ? AND model = ? AND active = 1
     ORDER BY seat ASC LIMIT 1`,
    String(role || ''), String(provider || ''), String(model || ''),
  )
  return row?.id || null
}

/**
 * Der Bias-Puffer je Rolle und Frage. `bias` ist die gelernte Neigung gegen
 * den Rivalen (-1..1), `decay` halbiert sie alle 30 Tage. Ohne Paarung ist
 * die Zeile offen und liefert 0, statt eine alte Neigung zu erfinden.
 * Im Battle kommt nur der Actor; dann ist der gespeicherte Rivale die
 * Wahrheit fuer den Selbst-Review-Guard.
 */
export function rivalryBiasFor({
  role = '',
  questionKey = RIVALRY_OPEN_KEY,
  actorId = null,
  rivalId = null,
  now = null,
} = {}) {
  const roleName = String(role || '').trim()
  if (!roleName) return null
  const key = String(questionKey || RIVALRY_OPEN_KEY).trim() || RIVALRY_OPEN_KEY
  const row = get(
    'SELECT * FROM agent_rivalry_bias WHERE role = ? AND question_key = ?',
    roleName, key,
  ) || get(
    'SELECT * FROM agent_rivalry_bias WHERE role = ? AND question_key = ?',
    roleName, RIVALRY_OPEN_KEY,
  )
  const storedRival = String(row?.rival_id || '').trim() || null
  const guardRival = String(rivalId || storedRival || '').trim() || null
  const blocked = selfVoteBlocked(actorId, guardRival)
  if (!row) {
    return {
      role: roleName, questionKey: key, rivalId: guardRival,
      rivalName: guardRival ? actorName(guardRival) : null,
      bias: 0, decay: 0, effective: 0, open: true, blocked, updatedAt: null,
    }
  }
  const at = now instanceof Date ? now.getTime()
    : typeof now === 'number' ? now
      : now ? Date.parse(now) : Date.now()
  const updated = Date.parse(row.updated_at)
  const ageDays = Number.isFinite(at) && Number.isFinite(updated)
    ? Math.max(0, (at - updated) / 86400000)
    : 0
  const baseFactor = Math.max(0.05, Math.min(1, Number(row.decay) || 0.5))
  const decay = Number(Math.pow(baseFactor, ageDays / RIVALRY_BIAS_HALF_LIFE_DAYS).toFixed(4))
  const base = blocked ? 0 : clampBias(row.bias)
  const appliedRival = storedRival || guardRival
  return {
    role: roleName,
    questionKey: key,
    rivalId: appliedRival,
    rivalName: appliedRival ? actorName(appliedRival) : null,
    bias: Number(base.toFixed(4)),
    decay,
    effective: Number((base * decay).toFixed(4)),
    open: Number(row.open) === 1,
    blocked,
    updatedAt: row.updated_at,
  }
}

/**
 * Schreibt den gelernten Bias. Der Selbst-Vote-Guard sitzt am Schreibpfad:
 * eine Zeile, die den Actor gegen sich selbst richtet, entsteht gar nicht.
 */
export function setRivalryBias({
  role = '',
  questionKey = '',
  actorId = null,
  rivalId = null,
  bias = 0,
  decay = 0.5,
  now = null,
} = {}) {
  const roleName = String(role || '').trim()
  const key = String(questionKey || '').trim()
  if (!roleName || !key || key === RIVALRY_OPEN_KEY) {
    throw Object.assign(new Error('Rivalitaets-Bias braucht Rolle und Frage'), {
      code: 'bad_request', feld: 'questionKey',
    })
  }
  if (selfVoteBlocked(actorId, rivalId)) {
    throw Object.assign(new Error('Selbst-Vote ist geblockt'), {
      code: 'bad_request', feld: 'rivalId',
    })
  }
  const at = now instanceof Date ? now.toISOString() : now || nowIso()
  const factor = Math.max(0.05, Math.min(1, Number(decay) || 0.5))
  run(
    `INSERT INTO agent_rivalry_bias(role, question_key, rival_id, bias, decay, open, updated_at)
     VALUES (?, ?, ?, ?, ?, 0, ?)
     ON CONFLICT(role, question_key) DO UPDATE SET
       rival_id = excluded.rival_id, bias = excluded.bias,
       decay = excluded.decay, open = 0, updated_at = excluded.updated_at`,
    roleName, key, String(rivalId || ''), clampBias(bias), factor, at,
  )
  return get('SELECT * FROM agent_rivalry_bias WHERE role = ? AND question_key = ?', roleName, key)
}

export function rivalryFor(actorId) {
  const id = String(actorId || '')
  if (!id) return null
  const identity = get('SELECT role FROM guild_identities WHERE id = ?', id)
  const role = String(identity?.role || '')
  if (!role) return null
  const row = get('SELECT * FROM agent_rivalry WHERE role = ?', role)
  if (!row || (row.a_id !== id && row.b_id !== id)) return null
  const own = row.a_id === id
  return {
    role,
    rivalId: own ? row.b_id : row.a_id,
    rivalName: actorName(own ? row.b_id : row.a_id),
    rounds: Number(row.rounds) || 0,
    wins: Number(own ? row.a_wins : row.b_wins) || 0,
    losses: Number(own ? row.b_wins : row.a_wins) || 0,
    ownScore: Number(own ? row.a_score : row.b_score) || 0,
    rivalScore: Number(own ? row.b_score : row.a_score) || 0,
    lastJobId: row.last_job_id || null,
    updatedAt: row.updated_at,
  }
}

export function rivalryDirective(actorId) {
  const rivalry = rivalryFor(actorId)
  if (!rivalry) return ''
  return [
    `Rivale: ${rivalry.rivalName}.`,
    `Runden ${rivalry.rounds}, du ${rivalry.wins}:${rivalry.losses}, Schnitt ${rivalry.ownScore.toFixed(2)} gegen ${rivalry.rivalScore.toFixed(2)}.`,
    'Ein Lauf ohne Contract-Fehler und mit belegter Abgabe zaehlt; ein lauterer Auftritt nicht.',
  ].join(' ')
}
