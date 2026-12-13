// Ein Blocked-Marker ist eine Entscheidung ueber einen gelesenen Zustand. Bis er
// schreibt, kann ein Mensch den Scope umgestellt oder resumed haben. Dann ist der
// Marker veraltet und darf `running` nicht mit `blocked` ueberschreiben — sonst
// steht eine Mission still, die gerade jemand entsperrt hat.
// Geprueft wird der Compare-and-Set in blockMission() direkt (der Release-Pfad
// ruft ihn ausserhalb des Locks, deshalb ist er exportiert).
import path from 'node:path'
import { mkdir } from 'node:fs/promises'
import { removeTree } from './lib/tmp-cleanup.mjs'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.mission-markers-test')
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
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

try {
  const { init, shutdown } = await import('../lib/orchestrator.mjs')
  await init()
  const { createSession } = await import('../lib/session-repo.mjs')
  const { startMission, getMission, blockMission, completeMission, updateMissionScope, resumeMission, MISSION_STAGES } = await import('../lib/mission.mjs')
  const { all, get } = await import('../lib/db.mjs')

  const session = createSession({ name: 'Marker-CAS', project: 'factory' })
  const started = await startMission({ goal: 'Marker-Test: ein veralteter Block darf resume nicht ueberschreiben.', sessionId: session.id })
  const mission = started.mission
  const stage0 = MISSION_STAGES[0].id

  const initial = get('SELECT * FROM missions WHERE id = ?', mission.id)
  const initialStage = get('SELECT * FROM mission_stages WHERE mission_id = ? AND stage = ?', mission.id, stage0)
  ok(
    'marker.setup',
    initial?.state === 'running' && initialStage?.state === 'running' && Boolean(initialStage?.job_id),
    JSON.stringify({ state: initial?.state, stage: initialStage?.state }),
  )

  const blockedCount = () => Number(get(`SELECT COUNT(*) AS n FROM events WHERE type = 'mission.blocked' AND data LIKE ?`, `%${mission.id}%`)?.n || 0)
  const skipped = () => all(`SELECT data FROM events WHERE type = 'mission.marker_skipped' ORDER BY seq ASC`)
    .map((row) => { try { return JSON.parse(row.data) } catch { return null } })
    .filter((event) => event?.missionId === mission.id)

  // Ein Mensch steuert um, waehrend der Marker noch unterwegs ist: der Stand
  // (updated_at) aendert sich, der Zustand bleibt 'running'.
  const stale = get('SELECT * FROM missions WHERE id = ?', mission.id)
  await sleep(10)
  await updateMissionScope(mission.id, { scope: 'Marker-Test: engerer Scope.', acceptance: 'Mission bleibt lauffaehig.' })
  const revised = get('SELECT * FROM missions WHERE id = ?', mission.id)
  ok(
    'marker.scope_bumped',
    revised?.state === 'running' && revised?.updated_at !== stale.updated_at,
    JSON.stringify({ alt: stale.updated_at, neu: revised.updated_at, replan: revised?.replan_pending }),
  )

  const appliedStale = await blockMission(stale, stage0, 'veralteter Marker aus dem alten Stand')
  const afterStale = get('SELECT * FROM missions WHERE id = ?', mission.id)
  const stageAfterStale = get('SELECT * FROM mission_stages WHERE mission_id = ? AND stage = ?', mission.id, stage0)
  ok('marker.cas_rejects_stale', appliedStale === false, `return ${appliedStale}`)
  ok(
    'marker.state_survives',
    afterStale?.state === 'running' && stageAfterStale?.state !== 'blocked',
    JSON.stringify({ mission: afterStale?.state, stage: stageAfterStale?.state }),
  )
  ok('marker.no_block_event', blockedCount() === 0, `${blockedCount()} mission.blocked`)

  const skipEvents = skipped()
  ok(
    'marker.skip_traced',
    skipEvents.length === 1 &&
      skipEvents[0]?.erwartet?.state === 'running' &&
      skipEvents[0]?.gefunden?.updatedAt === revised.updated_at &&
      skipEvents[0]?.stage === stage0,
    JSON.stringify(skipEvents[0] || null).slice(0, 200),
  )

  // Frischer Stand blockt weiterhin — der CAS darf echte Marker nicht verhindern.
  const fresh = get('SELECT * FROM missions WHERE id = ?', mission.id)
  const appliedFresh = await blockMission(fresh, stage0, 'Stufe kaputt: echter Marker')
  const blockedMission = get('SELECT * FROM missions WHERE id = ?', mission.id)
  const blockedStage = get('SELECT * FROM mission_stages WHERE mission_id = ? AND stage = ?', mission.id, stage0)
  ok(
    'marker.applies_fresh',
    appliedFresh === true && blockedMission?.state === 'blocked' && blockedStage?.state === 'blocked' &&
      blockedCount() === 1,
    JSON.stringify({ return: appliedFresh, mission: blockedMission?.state, stage: blockedStage?.state, events: blockedCount() }),
  )

  // Zweiter Marker auf einer bereits blockierten Mission: kein zweites Event.
  const again = await blockMission(blockedMission, stage0, 'Doppelter Marker')
  ok(
    'marker.no_double_block',
    again === false && blockedCount() === 1 && skipped().length === 2,
    JSON.stringify({ return: again, blocked: blockedCount(), skipped: skipped().length }),
  )

  // Resume nach menschlichem Eingriff: der alte Marker darf ihn nicht kippen.
  const beforeResume = get('SELECT * FROM missions WHERE id = ?', mission.id)
  const resumed = await resumeMission(mission.id, { note: 'Marker-Test: resume nach Block.' })
  const resumedState = get('SELECT * FROM missions WHERE id = ?', mission.id)
  const resumedStage = get('SELECT * FROM mission_stages WHERE mission_id = ? AND stage = ?', mission.id, stage0)
  const lateMarker = await blockMission(beforeResume, stage0, 'Marker aus der Zeit vor dem resume')
  const finalState = get('SELECT * FROM missions WHERE id = ?', mission.id)
  ok(
    'marker.resume_holds',
    resumedState?.state === 'running' && resumedStage?.state === 'running' && Boolean(resumedStage?.job_id) &&
      lateMarker === false && finalState?.state === 'running' && blockedCount() === 1,
    JSON.stringify({ resume: resumedState?.state, marker: lateMarker, final: finalState?.state, job: resumedStage?.job_id ? 'ja' : 'nein' }),
  )
  ok(
    'marker.skip_reason',
    skipped().length === 3 && /Zustand oder Stand/.test(String(skipped().at(-1)?.grund || '')),
    JSON.stringify(skipped().at(-1) || null).slice(0, 200),
  )

  // Ohne Zeitstempel gibt es keinen Stand, gegen den man schreiben koennte. Der
  // Marker muss ablehnen statt auf `state` allein zurueckzufallen — sonst
  // schluckt ein alter Marker eine frisch resumed Mission.
  const noStamp = { ...finalState, updated_at: null }
  const skippedBefore = skipped().length
  const appliedNoStamp = await blockMission(noStamp, stage0, 'Marker ohne Stand')
  const afterNoStamp = get('SELECT * FROM missions WHERE id = ?', mission.id)
  const noStampEvents = skipped()
  ok(
    'marker.no_timestamp_rejected',
    appliedNoStamp === false && afterNoStamp?.state === 'running' &&
      noStampEvents.length === skippedBefore + 1 && noStampEvents.at(-1)?.grund === 'kein_zeitstempel',
    JSON.stringify({ return: appliedNoStamp, state: afterNoStamp?.state, grund: noStampEvents.at(-1)?.grund }),
  )

  // Abschluss ist ein Marker: ein spaet fertiger Job darf eine zwischenzeitlich
  // umgesteuerte Mission nicht abschliessen.
  const second = await startMission({ goal: 'Marker-Test: Abschluss darf resume nicht ueberschreiben.', sessionId: session.id })
  const secondMission = second.mission
  const secondStage = MISSION_STAGES[0].id
  const completeSkipped = () => all(`SELECT data FROM events WHERE type = 'mission.complete_skipped' ORDER BY seq ASC`)
    .map((row) => { try { return JSON.parse(row.data) } catch { return null } })
    .filter((event) => event?.missionId === secondMission.id)
  const completeTraced = (id) => Number(get(`SELECT COUNT(*) AS n FROM events WHERE type = 'mission.complete' AND data LIKE ?`, `%${id}%`)?.n || 0)

  const staleComplete = get('SELECT * FROM missions WHERE id = ?', secondMission.id)
  await sleep(10)
  await updateMissionScope(secondMission.id, { scope: 'Abschluss-Test: engerer Scope.', acceptance: 'Mission bleibt lauffaehig.' })
  const appliedStaleComplete = await completeMission(staleComplete, secondStage)
  const afterStaleComplete = get('SELECT * FROM missions WHERE id = ?', secondMission.id)
  const stageAfterStaleComplete = get('SELECT * FROM mission_stages WHERE mission_id = ? AND stage = ?', secondMission.id, secondStage)
  ok(
    'complete.cas_rejects_stale',
    appliedStaleComplete === false && afterStaleComplete?.state === 'running' &&
      stageAfterStaleComplete?.state !== 'complete' && completeSkipped().length === 1,
    JSON.stringify({ return: appliedStaleComplete, mission: afterStaleComplete?.state, stage: stageAfterStaleComplete?.state, skipped: completeSkipped().length }),
  )

  const freshComplete = get('SELECT * FROM missions WHERE id = ?', secondMission.id)
  const appliedComplete = await completeMission(freshComplete, secondStage)
  const afterComplete = get('SELECT * FROM missions WHERE id = ?', secondMission.id)
  const stageAfterComplete = get('SELECT * FROM mission_stages WHERE mission_id = ? AND stage = ?', secondMission.id, secondStage)
  ok(
    'complete.applies_fresh',
    appliedComplete === true && afterComplete?.state === 'complete' &&
      stageAfterComplete?.state === 'complete' && completeTraced(secondMission.id) === 1 &&
      completeSkipped().length === 1,
    JSON.stringify({ return: appliedComplete, mission: afterComplete?.state, stage: stageAfterComplete?.state, traced: completeTraced(secondMission.id) }),
  )

  // Der Release-Marker laeuft ausserhalb des missionLock. Auch er entscheidet
  // ueber einen gelesenen Stand: ein blindes UPDATE (der alte Fehler) haette
  // einen zwischenzeitlichen resume ueberschrieben. Zusaetzlich muss der
  // Push-Index aus der Stufenliste kommen, nicht aus einer hart kodierten 6.
  const { markMissionWaiting, markMissionBlocked } = await import('../lib/release-service.mjs')
  const pushIndex = MISSION_STAGES.findIndex((entry) => entry.id === 'push')
  const third = await startMission({ goal: 'Release-Marker: CAS und abgeleiteter Push-Index.', sessionId: session.id })
  const thirdMission = third.mission
  const releaseSkipped = () => all(`SELECT data FROM events WHERE type = 'mission.marker_skipped' ORDER BY seq ASC`)
    .map((row) => { try { return JSON.parse(row.data) } catch { return null } })
    .filter((event) => event?.missionId === thirdMission.id)

  const staleRelease = get('SELECT * FROM missions WHERE id = ?', thirdMission.id)
  await sleep(10)
  await updateMissionScope(thirdMission.id, { scope: 'Release-Marker: engerer Scope.', acceptance: 'Mission bleibt lauffaehig.' })
  const appliedStaleWaiting = await markMissionWaiting(staleRelease, 'rel-stale')
  const afterStaleWaiting = get('SELECT * FROM missions WHERE id = ?', thirdMission.id)
  ok(
    'marker.release_rejects_stale',
    appliedStaleWaiting === false && afterStaleWaiting?.state === 'running' &&
      afterStaleWaiting?.stage !== 'push' && releaseSkipped().length === 1,
    JSON.stringify({ return: appliedStaleWaiting, state: afterStaleWaiting?.state, stage: afterStaleWaiting?.stage, skipped: releaseSkipped().length }),
  )

  const freshRelease = get('SELECT * FROM missions WHERE id = ?', thirdMission.id)
  const appliedWaiting = await markMissionWaiting(freshRelease, 'rel-fresh')
  const afterWaiting = get('SELECT * FROM missions WHERE id = ?', thirdMission.id)
  const pushRow = get('SELECT * FROM mission_stages WHERE mission_id = ? AND stage = ?', thirdMission.id, 'push')
  ok(
    'marker.release_applies_fresh',
    appliedWaiting === true && afterWaiting?.state === 'awaiting_release' &&
      afterWaiting?.stage_index === pushIndex && pushIndex === MISSION_STAGES.length - 1 &&
      pushRow?.state === 'awaiting_release',
    JSON.stringify({ return: appliedWaiting, state: afterWaiting?.state, index: afterWaiting?.stage_index, push: pushRow?.state }),
  )

  const freshBlocked = get('SELECT * FROM missions WHERE id = ?', thirdMission.id)
  const appliedBlocked = await markMissionBlocked(freshBlocked, 'Push blockiert: Test')
  const afterBlocked = get('SELECT * FROM missions WHERE id = ?', thirdMission.id)
  ok(
    'marker.release_blocks_awaiting',
    appliedBlocked === true && afterBlocked?.state === 'blocked' && afterBlocked?.stage_index === pushIndex,
    JSON.stringify({ return: appliedBlocked, state: afterBlocked?.state, index: afterBlocked?.stage_index }),
  )

  await shutdown?.()
} catch (error) {
  failed += 1
  console.log(`FAIL  marker.crash — ${error?.stack || error}`)
}

console.log(failed ? `${failed} Marker-Pruefung(en) rot` : 'Marker-Pruefungen gruen (veralteter Block ueberschreibt keinen resume)')
process.exit(failed ? 1 : 0)
