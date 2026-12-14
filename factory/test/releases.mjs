// Release-Gate ohne echten Remote: temporaeres Repo, echtes Commit/Push in ein
// lokales Bare-Repo, danach Destill/Self-Improvement/Cleanup pruefen.
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.release-test')
const REPO = path.join(TMP, 'repo')
const BARE = path.join(TMP, 'remote.git')
await rm(TMP, { recursive: true, force: true })
await mkdir(REPO, { recursive: true })
await mkdir(BARE, { recursive: true })
process.env.FACTORY_DATA_DIR = path.relative(ROOT, TMP)
process.env.FACTORY_DB = path.relative(ROOT, path.join(TMP, 'factory.db'))
process.env.FACTORY_RELEASE_ROOT = REPO
process.env.FACTORY_WORKERS = '0'

const git = (args, cwd = REPO) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

try {
  git(['init', '-b', 'main'])
  git(['config', 'user.name', 'Release Test'])
  git(['config', 'user.email', 'release@example.invalid'])
  await writeFile(path.join(REPO, 'app.txt'), 'one\n')
  git(['add', 'app.txt'])
  git(['commit', '-m', 'initial'])
  git(['init', '--bare', BARE], TMP)
  git(['remote', 'add', 'origin', BARE])
  await writeFile(path.join(REPO, 'app.txt'), 'one\ntwo\n')
  await writeFile(path.join(REPO, 'new.txt'), 'fresh\n')

  const { createSession } = await import('../lib/session-repo.mjs')
  const { run } = await import('../lib/db.mjs')
  const releaseService = await import('../lib/release-service.mjs')
  // Neutrale Test-Identity: der Test prueft die Verdrahtung, nicht eine
  // persoenliche Adresse. Ohne gesetzte Werte gilt die Repo-Konfiguration.
  await releaseService.saveReleaseConfig({ identityName: 'Factory Test', identityEmail: 'factory@example.invalid' })
  const session = createSession({ name: 'Release-Test', project: 'release' })
  run(
    `INSERT INTO jobs(id, role, task, state, exit, session_id, contract, created_at)
     VALUES (?, ?, ?, 'complete', 0, ?, ?, ?)`,
    'release-job-1', 'editor', 'Aenderung', session.id,
    JSON.stringify({ role: 'editor', status: 'complete', evidence: [{ path: 'app.txt', line: 2 }] }),
    new Date().toISOString(),
  )

  const release = await releaseService.prepareSessionRelease(session.id)
  ok('release.prepare', release?.state === 'ready' && release.fileCount === 2 && release.branch === 'main', `${release?.state}/${release?.fileCount}/${release?.branch}`)
  ok('release.diff', release?.diff.includes('app.txt') && release?.diff.includes('+two') && release.diff.includes('+fresh'), String(release?.diff || '').slice(0, 80))
  ok('release.evidence', /Fertig: 1 Schritte/.test(release?.evidence || '') && release.evidence.includes('app.txt:2'), release?.evidence)

  const loopSession = createSession({ name: 'Release-Loop', project: 'release' })
  run(
    `INSERT INTO jobs(id, role, task, state, exit, session_id, contract, created_at)
     VALUES (?, ?, ?, 'complete', 0, ?, ?, ?)`,
    'release-job-loop', 'editor', 'Loop', loopSession.id,
    JSON.stringify({ role: 'editor', status: 'complete', evidence: [{ path: 'app.txt', line: 2 }] }),
    new Date().toISOString(),
  )
  releaseService.armSessionRelease(loopSession.id)
  await releaseService.advanceReleases()
  const loopRelease = releaseService.releaseForScope('session', loopSession.id)
  ok('release.loop_advance', loopRelease?.state === 'ready', `${loopRelease?.state}/${loopRelease?.mode}`)

  // Nach einer abgeschlossenen Mission darf derselbe terminale Job-Baum nicht
  // noch einmal als Session-Gate auftauchen. Erst ein wirklich neuer Job oeffnet
  // wieder ein Gate.
  const missionGateSession = createSession({ name: 'Release-Mission-Gate', project: 'release' })
  const missionAt = new Date(Date.now() - 1000).toISOString()
  run(
    `INSERT INTO jobs(id, role, task, state, exit, session_id, contract, created_at)
     VALUES (?, ?, ?, 'complete', 0, ?, ?, ?)`,
    'release-mission-job', 'editor', 'Mission fertig', missionGateSession.id,
    JSON.stringify({ role: 'editor', status: 'complete', evidence: [{ path: 'app.txt', line: 2 }] }),
    missionAt,
  )
  releaseService.armSessionRelease(missionGateSession.id)
  run(
    `INSERT INTO releases(id, scope_type, scope_id, session_id, state, mode, tone, evidence, diff, diff_stat,
       job_count, file_count, branch, remote, base, operations, background, created_at, updated_at, completed_at)
     VALUES (?, 'mission', ?, ?, 'complete', 'manual', 'sachlich', 'Fertig', '', '', 1, 1, 'main', 'origin', 'main', '[]', '{}', ?, ?, ?)`,
    'release-mission-gate', 'mission-gate-fake', missionGateSession.id, missionAt, missionAt, missionAt,
  )
  await releaseService.advanceReleases()
  ok('release.mission_complete_no_second_gate', !releaseService.releaseForScope('session', missionGateSession.id), 'kein Doppel-Gate')
  run(
    `INSERT INTO jobs(id, role, task, state, exit, session_id, contract, created_at)
     VALUES (?, ?, ?, 'complete', 0, ?, ?, ?)`,
    'release-mission-job-new', 'editor', 'Neuer flacher Lauf', missionGateSession.id,
    JSON.stringify({ role: 'editor', status: 'complete', evidence: [{ path: 'app.txt', line: 2 }] }),
    new Date(Date.now() + 1000).toISOString(),
  )
  await releaseService.advanceReleases()
  ok('release.flat_after_mission_gate', releaseService.releaseForScope('session', missionGateSession.id)?.state === 'ready', 'neues Gate fuer neuen Lauf')

  // Zwischen Popup und Klick darf kein anderer Stand gepusht werden.
  await writeFile(path.join(REPO, 'app.txt'), 'one\ntwo\nthree\n')
  let stale = null
  try {
    await releaseService.approveRelease(loopRelease.id, { actions: ['commit', 'push'], commitMessage: 'stale' })
  } catch (error) { stale = error }
  ok('release.stale_snapshot_blocked', stale?.code === 'release_blocked' && /Arbeitsbaum/.test(stale.message), stale?.message || 'kein Fehler')
  await writeFile(path.join(REPO, 'app.txt'), 'one\ntwo\n')
  const refreshedLoop = await releaseService.prepareSessionRelease(loopSession.id)
  ok('release.snapshot_refresh', refreshedLoop.id === loopRelease.id && refreshedLoop.state === 'ready', `${refreshedLoop.id}/${refreshedLoop.state}`)
  run(`UPDATE releases SET state = 'running' WHERE id = ?`, loopRelease.id)
  const recovered = releaseService.recoverInterruptedReleases()
  ok('release.running_recovery', recovered === 1 && releaseService.getRelease(loopRelease.id).state === 'blocked', String(recovered))

  const sarcastic = await releaseService.setReleaseTone(release.id, 'sarkastisch')
  ok('release.tone', sarcastic.tone === 'sarkastisch' && sarcastic.evidence.includes('kein Wunder'), sarcastic.evidence)

  const approved = await releaseService.approveRelease(release.id, { actions: ['commit', 'push'], commitMessage: 'Release-Gate Test' })
  const pushed = git(['--git-dir', BARE, 'rev-parse', 'refs/heads/main'], BARE)
  ok('release.commit_push', approved.state === 'complete' && approved.commitSha && pushed.length === 40, `${approved.state}/${approved.commitSha?.slice(0, 8)}/${pushed.slice(0, 8)}`)
  ok('release.identity', git(['log', '-1', '--format=%an <%ae>']) === 'Factory Test <factory@example.invalid>', git(['log', '-1', '--format=%an <%ae>']))
  let background = releaseService.getRelease(release.id).background
  for (let i = 0; i < 100 && background.state === 'running'; i += 1) {
    await new Promise((resolve) => setTimeout(resolve, 50))
    background = releaseService.getRelease(release.id).background
  }
  ok('release.background', background.state === 'complete' && background.distill?.noteId && background.selfImprovement?.noteId && background.cleanup?.testsRun === false, JSON.stringify(background).slice(0, 220))

  // Ein zweiter Schwarm in derselben Session bekommt wieder ein Gate, statt
  // dauerhaft am abgeschlossenen ersten Release zu haengen.
  await writeFile(path.join(REPO, 'app.txt'), 'one\ntwo\nnext-cycle\n')
  run(
    `INSERT INTO jobs(id, role, task, state, exit, session_id, contract, created_at)
     VALUES (?, ?, ?, 'complete', 0, ?, ?, ?)`,
    'release-job-cycle', 'editor', 'Cycle', session.id,
    JSON.stringify({ role: 'editor', status: 'complete', evidence: [{ path: 'app.txt', line: 3 }] }),
    new Date(Date.now() + 1000).toISOString(),
  )
  await releaseService.advanceReleases()
  const cycle = releaseService.releaseForScope('session', session.id)
  ok('release.second_cycle', cycle.id === release.id && cycle.state === 'ready' && cycle.diff.includes('next-cycle'), `${cycle.state}/${cycle.diff.length}`)
  await writeFile(path.join(REPO, 'app.txt'), 'one\ntwo\n')

  await releaseService.saveReleaseConfig({ mode: 'autonomous', tone: 'knapp' })
  // Autonom darf auf main nicht pushen: PR bleibt die letzte Freigabe.
  const mainSession = createSession({ name: 'Release-Auto-Main', project: 'release' })
  run(
    `INSERT INTO jobs(id, role, task, state, exit, session_id, contract, created_at)
     VALUES (?, ?, ?, 'complete', 0, ?, ?, ?)`,
    'release-job-main', 'editor', 'Auto Main', mainSession.id,
    JSON.stringify({ role: 'editor', status: 'complete', evidence: [{ path: 'app.txt', line: 2 }] }),
    new Date().toISOString(),
  )
  const autoMain = await releaseService.prepareSessionRelease(mainSession.id)
  ok('release.autonomous_holds_main', autoMain.state === 'ready' && autoMain.mode === 'autonomous', `${autoMain.state}/${autoMain.mode}`)

  git(['checkout', '-b', 'feature/release-auto'])
  await writeFile(path.join(REPO, 'auto.txt'), 'auto\n')
  git(['add', 'auto.txt'])
  git(['commit', '-m', 'auto branch'])
  const autoSession = createSession({ name: 'Release-Auto', project: 'release' })
  run(
    `INSERT INTO jobs(id, role, task, state, exit, session_id, contract, created_at)
     VALUES (?, ?, ?, 'complete', 0, ?, ?, ?)`,
    'release-job-2', 'editor', 'Auto', autoSession.id,
    JSON.stringify({ role: 'editor', status: 'complete', evidence: [{ path: 'app.txt', line: 2 }] }),
    new Date().toISOString(),
  )
  const auto = await releaseService.prepareSessionRelease(autoSession.id)
  ok('release.autonomous_awaiting_pr', auto.state === 'awaiting_pr' && auto.mode === 'autonomous', `${auto.state}/${auto.mode}`)
  const headBeforePr = git(['rev-parse', 'HEAD'])
  await writeFile(path.join(REPO, 'app.txt'), 'unreviewed-after-auto-push\n')
  let autoPrError = null
  try { await releaseService.approveRelease(auto.id, { actions: ['commit', 'push', 'pr'] }) } catch (error) { autoPrError = error }
  ok('release.pr_retry_no_commit', autoPrError?.code === 'release_blocked' && git(['rev-parse', 'HEAD']) === headBeforePr, `${autoPrError?.code}/${git(['rev-parse', 'HEAD']) === headBeforePr}`)
  await writeFile(path.join(REPO, 'app.txt'), 'one\ntwo\n')
  git(['checkout', '-b', 'wrong-branch'])
  let branchError = null
  try { await releaseService.approveRelease(auto.id, { actions: ['pr'] }) } catch (error) { branchError = error }
  ok('release.branch_binding', branchError?.code === 'release_blocked' && /Branch hat sich/.test(branchError.message), branchError?.message || 'kein Fehler')
  git(['checkout', 'feature/release-auto'])
  await releaseService.saveReleaseConfig({ mode: 'manual', tone: 'sachlich', remote: 'missing-remote' })
  const blockedSession = createSession({ name: 'Release-Blocked', project: 'release' })
  run(
    `INSERT INTO jobs(id, role, task, state, exit, session_id, contract, created_at)
     VALUES (?, ?, ?, 'complete', 0, ?, ?, ?)`,
    'release-job-blocked', 'editor', 'Blocked', blockedSession.id,
    JSON.stringify({ role: 'editor', status: 'complete', evidence: [{ path: 'app.txt', line: 2 }] }),
    new Date().toISOString(),
  )
  // Ein fehlender Remote ist kein Block mehr: Stage 7 wird lokal erledigt
  // (Commit, falls noetig) und der Push als uebersprungen vermerkt. Blockiert
  // wird nur noch ein fehlendes Repo oder ein kaputter Baum.
  const localOnly = await releaseService.prepareSessionRelease(blockedSession.id)
  const localPush = (localOnly.operations || []).find((entry) => entry.action === 'push')
  ok('release.missing_remote_local', localOnly.state === 'complete' && !localOnly.error && localPush?.status === 'skipped',
    `${localOnly.state}/${localPush?.status}/${localOnly.error || ''}`)
  await releaseService.saveReleaseConfig({ mode: 'manual', tone: 'sachlich', remote: 'origin' })

  await writeFile(path.join(REPO, '.env'), 'SECRET=do-not-show\n')
  const secretSession = createSession({ name: 'Release-Secret', project: 'release' })
  run(
    `INSERT INTO jobs(id, role, task, state, exit, session_id, contract, created_at)
     VALUES (?, ?, ?, 'complete', 0, ?, ?, ?)`,
    'release-job-secret', 'editor', 'Secret', secretSession.id,
    JSON.stringify({ role: 'editor', status: 'complete', evidence: [{ path: 'app.txt', line: 2 }] }),
    new Date().toISOString(),
  )
  const secret = await releaseService.prepareSessionRelease(secretSession.id)
  ok('release.secret_not_rendered', secret.state === 'blocked' && secret.diff === '' && /Geschuetzte Pfade/.test(secret.error || ''), `${secret.state}/${secret.diff.length}`)
  await rm(path.join(REPO, '.env'), { force: true })
} catch (error) {
  failed += 1
  console.error(`FAIL  release.lauf — ${error.message}`)
  console.error(error.stack)
} finally {
  const { closeDb } = await import('../lib/db.mjs')
  closeDb()
  await rm(TMP, { recursive: true, force: true }).catch(() => {})
}

console.log(failed ? `Release-Pruefungen: ${failed} FAIL` : 'Release-Pruefungen gruen')
process.exitCode = failed ? 1 : 0