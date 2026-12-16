// Stage 7 ohne Remote: Ein lokales Projekt hat nichts zu pushen, aber sehr
// wohl etwas zu committen. Der Test faehrt genau den Fall, der vorher als
// mission-FAIL endete:
//   - Repo ohne Remote, unsauberer Baum, Session-Release -> lokal committed,
//     `push: skipped`, Release `complete`, kein `release.blocked`,
//   - dieselbe Lage fuer eine Mission (Release-Pfad am final-gate),
//   - kein Git-Repo -> weiterhin `blocked` (der Schutz bleibt),
//   - `runGitPush` ohne Remote wirft weiterhin (kein stiller Fake-Push).
// Aufbau wie releases.mjs: Temp-Repo, echte DB, keine Netzverbindung.
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.release-local')
const REPO = path.join(TMP, 'repo')
const EMPTY = path.join(TMP, 'kein-repo')
await rm(TMP, { recursive: true, force: true })
await mkdir(REPO, { recursive: true })
await mkdir(EMPTY, { recursive: true })
process.env.FACTORY_DATA_DIR = path.relative(ROOT, TMP)
process.env.FACTORY_DB = path.relative(ROOT, path.join(TMP, 'factory.db'))
process.env.FACTORY_RELEASE_ROOT = REPO
process.env.FACTORY_WORKERS = '0'

const git = (args, cwd = REPO) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()

let failed = 0
let closeDb = null
let settleBackground = null
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

try {
  git(['init', '-b', 'main'])
  git(['config', 'user.name', 'Release Local Test'])
  git(['config', 'user.email', 'release-local@example.invalid'])
  await writeFile(path.join(REPO, 'app.txt'), 'one\n')
  git(['add', 'app.txt'])
  git(['commit', '-m', 'initial'])

  const { archiveSession, createSession } = await import('../lib/session-repo.mjs')
  const db = await import('../lib/db.mjs')
  const { all, run } = db
  closeDb = db.closeDb
  const releaseService = await import('../lib/release-service.mjs')
  settleBackground = (await import('../lib/release/background.mjs')).backgroundSettled
  const { runGitPush, snapshot, pushVerificationProblem } = await import('../lib/release/git.mjs')
  const { hasSuccessfulPush } = await import('../lib/release/markers.mjs')

  ok('remote.mismatch_blocked', pushVerificationProblem('a'.repeat(40), 'b'.repeat(40)) !== '', 'ungleiche SHAs')
  ok('remote.unverified_not_success', hasSuccessfulPush({ operations: [{ action: 'push', status: 'ok' }] }) === false,
    'ok ohne verified zaehlt nicht')

  // Der Snapshot ist ohne Remote vollstaendig: kein Fehler, nur die Marke.
  const snap = await snapshot()
  ok('local.snapshot_repo', snap.repo === true && snap.remoteUrl === null && snap.remoteMissing === true,
    `${snap.repo}/${snap.remoteUrl}/${snap.remoteMissing}`)
  ok('local.snapshot_no_error', !snap.error, String(snap.error || ''))

  const session = createSession({ name: 'Release-Local', project: 'release' })
  run(
    `INSERT INTO jobs(id, role, task, state, exit, session_id, contract, created_at)
     VALUES (?, ?, ?, 'complete', 0, ?, ?, ?)`,
    'release-local-job', 'editor', 'Lokale Aenderung', session.id,
    JSON.stringify({ role: 'editor', status: 'complete', evidence: [{ path: 'app.txt', line: 1 }] }),
    new Date().toISOString(),
  )
  await writeFile(path.join(REPO, 'app.txt'), 'one\ntwo\n')

  const release = await releaseService.prepareSessionRelease(session.id)
  const pushOp = (release.operations || []).find((entry) => entry.action === 'push')
  const commitOp = (release.operations || []).find((entry) => entry.action === 'commit')
  ok('local.session_complete', release?.state === 'complete' && !release.error, `${release?.state}/${release?.error || 'kein Fehler'}`)
  ok('local.session_push_skipped', pushOp?.status === 'skipped' && /Remote/.test(pushOp?.reason || ''), JSON.stringify(pushOp))
  ok('local.session_committed', Boolean(release?.commitSha) && commitOp?.localOnly === true, `${release?.commitSha?.slice(0, 8)}/${commitOp?.localOnly}`)
  ok('local.tree_clean', git(['status', '--porcelain']) === '', git(['status', '--porcelain']) || 'sauber')
  ok('local.commit_count', Number(git(['rev-list', '--count', 'HEAD'])) === 2, git(['rev-list', '--count', 'HEAD']))

  // Eine archivierte Session darf keinen Release mehr vorbereiten. Der Guard
  // sitzt vor dem Job-/Snapshot-Pfad; der Test fixiert Code und Wortlaut.
  const archivedSession = createSession({ name: 'Release-Archived', project: 'release' })
  archiveSession(archivedSession.id)
  let archivedReleaseError = null
  try {
    await releaseService.prepareSessionRelease(archivedSession.id)
  } catch (error) {
    archivedReleaseError = error
  }
  ok('local.archived_session_blocked',
    archivedReleaseError?.code === 'session_closed' && /geschlossen/.test(archivedReleaseError?.message || ''),
    `${archivedReleaseError?.code}/${archivedReleaseError?.message}`)

  // Die Mission existiert wirklich: sonst ist `markMissionComplete` ein No-op
  // und der Test belegt nur das Release, nicht den Missionszustand.
  const at = new Date().toISOString()
  run(`INSERT INTO missions(id, session_id, goal, scope, acceptance, revision, state, stage, stage_index, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    'mission-local', session.id, 'Lokaler Push-Fall', 'repo', 'ohne Remote lokal abschliessen', 1, 'running', 'push', 6, at, at)
  // Die Stufenzeilen muessen vor dem Release existieren: der Marker aktualisiert
  // sie per UPDATE und wuerde sonst ins Leere schreiben.
  const { getMission, MISSION_STAGES } = await import('../lib/mission.mjs')
  for (const stage of MISSION_STAGES) {
    run(`INSERT INTO mission_stages(mission_id, stage, state, updated_at) VALUES (?, ?, 'pending', ?)`,
      'mission-local', stage.id, at)
  }
  const missionRelease = await releaseService.prepareMissionRelease({
    id: 'mission-local', session_id: session.id, state: 'running', updated_at: at,
  })
  const missionPush = (missionRelease?.operations || []).find((entry) => entry.action === 'push')
  ok('local.mission_complete', missionRelease?.state === 'complete' && missionRelease.missionId === 'mission-local',
    `${missionRelease?.state}/${missionRelease?.missionId}`)
  ok('local.mission_push_skipped', missionPush?.status === 'skipped', JSON.stringify(missionPush))
  const localMission = getMission('mission-local')
  ok('local.mission_state_complete', localMission?.state === 'complete', `${localMission?.state}/${localMission?.stage}`)
  const pushStage = all(`SELECT state FROM mission_stages WHERE mission_id = 'mission-local' AND stage = 'push'`)[0]
  ok('local.push_stage_complete', pushStage?.state === 'complete', String(pushStage?.state || 'fehlt'))

  // Eine zwischenzeitlich blockierte Mission darf ein Release-Abschluss nicht
  // auf `complete` ziehen — Zustandsbesitz wie bei den anderen Markern.
  const blockedAt = new Date().toISOString()
  run(`INSERT INTO missions(id, session_id, goal, scope, acceptance, revision, state, stage, stage_index, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    'mission-blocked', session.id, 'Blockierter Lauf', 'repo', 'bleibt blockiert', 1, 'blocked', 'push', 6, blockedAt, blockedAt)
  const blockedRelease = await releaseService.prepareMissionRelease({
    id: 'mission-blocked', session_id: session.id, state: 'blocked', updated_at: blockedAt,
  })
  ok('local.blocked_stays_blocked',
    blockedRelease?.state === 'complete' && getMission('mission-blocked')?.state === 'blocked',
    `release=${blockedRelease?.state}, mission=${getMission('mission-blocked')?.state}`)

  const blockedEvents = all(`SELECT type FROM events WHERE type = 'release.blocked'`)
  ok('local.no_blocked_trace', blockedEvents.length === 0, `${blockedEvents.length} blocked-Events`)
  const completeTrace = all(`SELECT type FROM events WHERE type = 'release.complete'`)
  ok('local.complete_traced', completeTrace.length >= 2, `${completeTrace.length} complete-Events`)

  const pushed = await releaseService.approveRelease(release.id, { actions: ['push'] })
  ok('local.approve_idempotent', pushed?.state === 'complete', String(pushed?.state))

  let pushError = null
  try { await runGitPush(release) } catch (error) { pushError = error }
  ok('local.push_still_guarded', pushError?.code === 'release_blocked' && /Remote/.test(pushError.message), pushError?.message || 'kein Fehler')

  // Ein Push ist erst erfolgreich, wenn der Remote-SHA wirklich auf HEAD
  // steht. Der lokale Exit-Code allein reicht nicht.
  const BARE = path.join(TMP, 'remote.git')
  await mkdir(BARE, { recursive: true })
  git(['init', '--bare'], BARE)
  git(['remote', 'add', 'origin', BARE])
  await writeFile(path.join(REPO, 'app.txt'), 'one\ntwo\nthree\n')
  const pushSession = createSession({ name: 'Release-Push-Verify', project: 'release' })
  run(
    `INSERT INTO jobs(id, role, task, state, exit, session_id, contract, created_at)
     VALUES (?, ?, ?, 'complete', 0, ?, ?, ?)`,
    'release-push-job', 'editor', 'Push-Aenderung', pushSession.id,
    JSON.stringify({ role: 'editor', status: 'complete', evidence: [{ path: 'app.txt', line: 1 }] }),
    new Date().toISOString(),
  )
  const pushRelease = await releaseService.prepareSessionRelease(pushSession.id)
  const approvedPush = await releaseService.approveRelease(pushRelease.id, { actions: ['commit', 'push'] })
  const verifiedPush = (approvedPush?.operations || []).find((entry) => entry.action === 'push')
  const localHead = git(['rev-parse', 'HEAD'])
  const remoteHead = git(['rev-parse', 'main'], BARE)
  ok('remote.push_verified', verifiedPush?.status === 'ok' && verifiedPush?.verified === true && verifiedPush?.remoteSha === localHead,
    JSON.stringify({ status: verifiedPush?.status, verified: verifiedPush?.verified, remoteSha: verifiedPush?.remoteSha?.slice(0, 8) }))
  ok('remote.ref_matches_head', remoteHead === localHead, `${remoteHead.slice(0, 8)} = ${localHead.slice(0, 8)}`)

  // Ein Ordner ohne `.git` ist kein Release-Ziel und bleibt blockiert.
  process.env.FACTORY_RELEASE_ROOT = EMPTY
  const noRepo = await releaseService.prepareMissionRelease({
    id: 'mission-ohne-repo', session_id: null, state: 'running', updated_at: new Date().toISOString(),
  })
  ok('local.no_repo_blocked', noRepo?.state === 'blocked' && /Repository/.test(noRepo?.error || ''), `${noRepo?.state}/${noRepo?.error}`)
} catch (error) {
  failed += 1
  console.log(`FAIL  local.setup — ${error.stack || error.message}`)
} finally {
  // Windows: eine offene SQLite-Verbindung blockiert das Loeschen. Erst den
  // Background-Worker joinen, dann schliessen, dann mit kurzem Nachlauf
  // entfernen; sonst bleibt der Testrest nach einem gruenen Lauf im Baum.
  try { await settleBackground?.() } catch {}
  // Testaufbau: Fehler absichtlich ignoriert
  try { closeDb?.() } catch {}
  for (let i = 0; i < 30; i++) {
    try { await rm(TMP, { recursive: true, force: true }); break } catch { await new Promise((resolve) => setTimeout(resolve, 100)) }
  }
}

if (failed) {
  console.log(`${failed} Pruefung(en) rot`)
  process.exit(1)
}
console.log('Release-Pfad gruen (lokal ohne Remote, Push mit verifiziertem Remote-SHA)')
