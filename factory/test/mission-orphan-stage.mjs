// Der stille Tod: stirbt der Prozess zwischen dem INSERT von Mission+Stufen
// und enqueueStage, bleibt die aktuelle Stufe 'pending' ohne Job und ohne
// started_at. Weder Stall-Report (braucht started_at) noch Gate (braucht Job)
// greift — die Mission laeuft fuer immer, ohne Trace. Dieser Test erzwingt
// genau diesen Zustand und prueft, dass der naechste Advance blockt.
import path from 'node:path'
import { mkdir } from 'node:fs/promises'
import { removeTree } from './lib/tmp-cleanup.mjs'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.mission-orphan-test')
await removeTree(TMP)
await mkdir(TMP, { recursive: true })
process.env.FACTORY_DATA_DIR = path.relative(ROOT, TMP)
process.env.FACTORY_DB = path.relative(ROOT, path.join(TMP, 'factory.db'))
process.env.FACTORY_WORKERS = '0'

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

try {
  const { init, shutdown } = await import('../lib/orchestrator.mjs')
  await init()
  const { createSession } = await import('../lib/session-repo.mjs')
  const { startMission, advanceMissions, getMission, MISSION_STAGES } = await import('../lib/mission.mjs')
  const { all, get, run } = await import('../lib/db.mjs')

  const session = createSession({ name: 'Orphan-Stage', project: 'factory' })
  const started = await startMission({ goal: 'Orphan-Test: Stufe ohne Job muss blocken.', sessionId: session.id })
  const mission = started.mission
  const stage0 = MISSION_STAGES[0].id

  const healthy = get('SELECT * FROM mission_stages WHERE mission_id = ? AND stage = ?', mission.id, stage0)
  ok(
    'orphan.setup',
    getMission(mission.id).state === 'running' && healthy?.state === 'running' && Boolean(healthy?.job_id),
    JSON.stringify({ state: healthy?.state, job: healthy?.job_id ? healthy.job_id.slice(-6) : null }),
  )

  // Genau das Crash-Fenster: Stufe zurueck auf 'pending', kein Job, keine
  // Startzeit. Alles andere an der Mission bleibt unveraendert.
  run(
    `UPDATE mission_stages SET state = 'pending', job_id = NULL, started_at = NULL, error = NULL, report = ''
     WHERE mission_id = ? AND stage = ?`,
    mission.id, stage0,
  )
  const corrupted = get('SELECT * FROM mission_stages WHERE mission_id = ? AND stage = ?', mission.id, stage0)
  ok(
    'orphan.corrupt',
    corrupted?.state === 'pending' && !corrupted?.job_id && !corrupted?.started_at,
    JSON.stringify({ state: corrupted?.state, job: corrupted?.job_id, started: corrupted?.started_at }),
  )

  const blockedBefore = Number(get(`SELECT COUNT(*) AS n FROM events WHERE type = 'mission.blocked'`)?.n || 0)
  await advanceMissions()

  const afterMission = getMission(mission.id)
  const afterStage = get('SELECT * FROM mission_stages WHERE mission_id = ? AND stage = ?', mission.id, stage0)
  ok(
    'orphan.blocked',
    afterMission.state === 'blocked' && afterStage?.state === 'blocked',
    JSON.stringify({ mission: afterMission.state, stage: afterStage?.state }),
  )
  ok(
    'orphan.reason',
    /nie eingeordnet/.test(String(afterStage?.error || '')),
    String(afterStage?.error || '').slice(0, 120),
  )

  const blockedEvents = all(`SELECT data FROM events WHERE type = 'mission.blocked' ORDER BY seq ASC`)
  const matching = blockedEvents.filter((row) => {
    try { return JSON.parse(row.data)?.missionId === mission.id } catch { return false }
  })
  ok(
    'orphan.trace',
    blockedBefore >= 0 && matching.length === 1,
    `${matching.length} mission.blocked fuer ${mission.id.slice(-6)}`,
  )

  // Zweiter Advance darf nicht doppelt blocken: die Mission ist nicht mehr
  // 'running', also sieht der Loop sie gar nicht erst.
  await advanceMissions()
  const blockedAgain = all(`SELECT data FROM events WHERE type = 'mission.blocked'`)
    .filter((row) => { try { return JSON.parse(row.data)?.missionId === mission.id } catch { return false } })
  ok('orphan.no_double_block', blockedAgain.length === 1, `${blockedAgain.length} Events`)

  // Eine gesunde Mission darf nicht mitgerissen werden.
  const healthyStart = await startMission({ goal: 'Orphan-Test: gesunde Mission bleibt unberuehrt.', sessionId: session.id })
  const healthyMission = healthyStart.mission
  await advanceMissions()
  const healthyState = getMission(healthyMission.id)
  const healthyStage = get('SELECT * FROM mission_stages WHERE mission_id = ? AND stage = ?', healthyMission.id, stage0)
  ok(
    'orphan.healthy_untouched',
    healthyState.state === 'running' && healthyStage?.state === 'running' && Boolean(healthyStage?.job_id),
    JSON.stringify({ mission: healthyState.state, stage: healthyStage?.state }),
  )

  // Adoption ueber job_id, nicht ueber den Task-Text: die Stufe zeigt auf einen
  // Job, der nicht existiert. Ein fremder queued-Job mit demselben Missions-Text
  // darf NICHT adoptiert werden; die Stufe wird unter derselben Adresse neu
  // eingeordnet und der Verlust im Trace benannt.
  const lostRun = await startMission({ goal: 'Orphan-Test: verlorene Job-ID.', sessionId: session.id })
  const lostMission = lostRun.mission
  const lostJobId = 'job_verloren_fuer_orphan_test'
  run(`UPDATE mission_stages SET state = 'starting', job_id = ? WHERE mission_id = ? AND stage = ?`,
    lostJobId, lostMission.id, stage0)
  const decoyId = 'job_fremder_text_orphan_test'
  run(
    `INSERT INTO jobs(id, role, task, state, created_at) VALUES (?, 'orchestrator', ?, 'queued', ?)`,
    decoyId, `AUTONOME MISSION ${lostMission.id} · STUFE 1/7: Planung`, new Date().toISOString(),
  )
  await advanceMissions()
  const recovered = get('SELECT * FROM mission_stages WHERE mission_id = ? AND stage = ?', lostMission.id, stage0)
  ok(
    'orphan.job_id_recovered',
    Boolean(recovered?.job_id) && recovered.job_id !== lostJobId && recovered.job_id !== decoyId &&
      recovered.state === 'running',
    JSON.stringify({ job: String(recovered?.job_id || '').slice(-6), state: recovered?.state }),
  )
  const recoveredEvents = all(`SELECT data FROM events WHERE type = 'mission.stage_recovered'`)
    .filter((row) => { try { return JSON.parse(row.data)?.missionId === lostMission.id } catch { return false } })
  ok('orphan.job_id_trace', recoveredEvents.length === 1, `${recoveredEvents.length} stage_recovered`)
  ok(
    'orphan.decoy_untouched',
    get('SELECT state FROM jobs WHERE id = ?', decoyId)?.state === 'queued' &&
      !get('SELECT stage FROM mission_stages WHERE job_id = ?', decoyId),
    'fremder Auftrag mit gleichem Text wurde nicht adoptiert',
  )

  await shutdown?.()
} catch (error) {
  failed += 1
  console.log(`FAIL  orphan.crash — ${error?.stack || error}`)
}

console.log(failed ? `${failed} Mission-Orphan-Pruefung(en) rot` : 'Mission-Orphan-Pruefungen gruen (verwaiste Stufe blockt)')
process.exit(failed ? 1 : 0)
