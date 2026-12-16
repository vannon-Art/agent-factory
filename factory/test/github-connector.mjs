// GitHub-Konnektor: OAuth-URL und -Tausch (ohne Netz, mit injiziertem fetch),
// Verbindungs-State (Single-Use), Repo-Klon gegen ein lokales Bare-Repo und
// echte Worktrees. Dazu die HTTP-Routen des Daemons mit eigener DB.
// Kein Test spricht github.com an; der Token bleibt in der DB.
import path from 'node:path'
import os from 'node:os'
import net from 'node:net'
import http from 'node:http'
import { spawn, execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtempSync } from 'node:fs'
import { rm, mkdir, writeFile, access } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'

const execFileAsync = promisify(execFile)
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.github-connector')
// Eigene DB in einem eigenen Prozessordner, bevor irgendein lib-Modul sie
// oeffnet. Vorher lag die DB direkt in `os.tmpdir()`, und `FACTORY_DATA_DIR`
// war damit das geteilte `/tmp`. Der Konnektor legt seine QA-Worktrees unter
// `<DATA_DIR>/github/qa/...` ab; wo `/tmp/github` einem anderen Benutzer
// gehoert, scheitert dann jeder Worktree mit EACCES und der Tiefenlauf ist rot,
// ohne dass am Code etwas falsch waere. Ein Ordner je Prozess nimmt dem Lauf
// diese Abhaengigkeit — zwei Laeufe auf einem Host stoeren sich nicht mehr.
const UNIT_DIR = mkdtempSync(path.join(os.tmpdir(), 'factory-github-connector-'))
const UNIT_DB = path.join(UNIT_DIR, 'unit.db')
process.env.FACTORY_DB = UNIT_DB
process.env.FACTORY_DATA_DIR = UNIT_DIR

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

await rm(TMP, { recursive: true, force: true })
await mkdir(TMP, { recursive: true })

// --- 1. OAuth: URL, Konfiguration, Tausch ----------------------------------
process.env.GITHUB_CLIENT_ID = 'test-client'
process.env.GITHUB_CLIENT_SECRET = 'test-secret'
process.env.GITHUB_REDIRECT_URI = 'http://127.0.0.1:1/api/github/oauth/callback'

const { oauthConfig, requireConfig, authorizeUrl, exchangeCode } = await import('../lib/github/oauth.mjs')

const cfg = oauthConfig(7717)
const url = new URL(authorizeUrl({ ...cfg, state: 'abc123' }))
ok('oauth.url_params',
  url.origin === 'https://github.com' && url.pathname === '/login/oauth/authorize' &&
  url.searchParams.get('client_id') === 'test-client' &&
  url.searchParams.get('state') === 'abc123' &&
  url.searchParams.get('redirect_uri') === cfg.redirectUri &&
  url.searchParams.get('scope').includes('repo'),
  `scope=${url.searchParams.get('scope')}`)

const saved = [process.env.GITHUB_CLIENT_ID, process.env.GITHUB_CLIENT_SECRET]
process.env.GITHUB_CLIENT_ID = ''
process.env.GITHUB_CLIENT_SECRET = ''
let unconfigured = null
try { requireConfig(7717) } catch (error) { unconfigured = error.code }
ok('oauth.require_config_blocks', unconfigured === 'conflict', `code=${unconfigured}`)
process.env.GITHUB_CLIENT_ID = saved[0]
process.env.GITHUB_CLIENT_SECRET = saved[1]

const fakeFetch = (body, status = 200) => async () => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
})
const exchanged = await exchangeCode({
  code: 'c0de', clientId: 'id', clientSecret: 'secret', redirectUri: 'http://x/cb',
  fetchImpl: fakeFetch({ access_token: 'gho_test', scope: 'repo,read:user', token_type: 'bearer' }),
})
ok('oauth.exchange_success', exchanged.token === 'gho_test' && exchanged.scopes === 'repo,read:user')
let exchangeError = ''
try {
  await exchangeCode({
    code: 'c0de', clientId: 'id', clientSecret: 'secret', redirectUri: 'http://x/cb',
    fetchImpl: fakeFetch({ error: 'bad_verification_code' }, 200),
  })
} catch (error) { exchangeError = error.code }
ok('oauth.exchange_rejects', exchangeError === 'conflict', `code=${exchangeError}`)

// --- 1b. Issue-Discovery: Suche, oeffentliches Lesen, Einzelabruf ----------
const { listIssues, getIssue } = await import('../lib/github/api.mjs')
const issuePayload = {
  number: 42,
  title: 'Add unit tests',
  state: 'open',
  body: 'Bitte tests/test_backup_verify.py ergaenzen.',
  html_url: 'https://github.com/owner/repo/issues/42',
  labels: [{ name: 'good first issue' }],
  comments: 2,
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-02T00:00:00Z',
}
const issueFetch = async (url) => {
  const target = String(url)
  if (target.includes('/search/issues')) {
    return new Response(JSON.stringify({ items: [issuePayload, { ...issuePayload, number: 43, pull_request: {} }] }), { status: 200, headers: { 'content-type': 'application/json' } })
  }
  if (/\/issues\/42$/.test(target)) {
    return new Response(JSON.stringify(issuePayload), { status: 200, headers: { 'content-type': 'application/json' } })
  }
  return new Response(JSON.stringify([issuePayload, { ...issuePayload, number: 44, pull_request: {} }]), { status: 200, headers: { 'content-type': 'application/json' } })
}
const searched = await listIssues('owner/repo', { token: 'gho_test', query: 'unit tests', fetchImpl: issueFetch })
ok('issues.search_query_filters_pull_requests',
  searched.length === 1 && searched[0].number === 42 && searched[0].pullRequest === false,
  `count=${searched.length} numbers=${searched.map((issue) => issue.number).join(',')}`)
const anonymous = await listIssues('owner/repo', { fetchImpl: issueFetch })
ok('issues.anonymous_read', anonymous.length === 1 && anonymous[0].number === 42, `count=${anonymous.length}`)
const oneIssue = await getIssue('owner/repo', 42, { fetchImpl: issueFetch })
ok('issues.get_by_number', oneIssue.number === 42 && oneIssue.body.includes('test_backup_verify.py') && oneIssue.labels[0] === 'good first issue',
  `number=${oneIssue.number} labels=${oneIssue.labels.join(',')}`)

// --- 2. Store: State und Pfad-/Ref-Validierung ------------------------------
const { putState, takeState, checkBranch, checkFullName, connectionToken, saveConnection, connection } = await import('../lib/github/store.mjs')
putState('state-einmal')
const first = takeState('state-einmal')
const second = takeState('state-einmal')
ok('store.state_single_use', first === true && second === false, `erster=${first}, zweiter=${second}`)

const rejects = (fn) => {
  try { fn(); return false } catch { return true }
}
ok('store.rejects_path_and_ref_tricks',
  rejects(() => checkFullName('a/b/c')) &&
  rejects(() => checkFullName('a/')) &&
  rejects(() => checkFullName('../evil')) &&
  rejects(() => checkBranch('-böse')) &&
  rejects(() => checkBranch('feature/../main')) &&
  rejects(() => checkBranch('a//b')) &&
  checkBranch('feature/worktree-1') === 'feature/worktree-1',
  'owner/repo und normale Branches bleiben erlaubt')

// --- 3. Echter Klon + echte Worktrees (lokales Bare-Repo) -------------------
const src = path.join(TMP, 'src')
const bare = path.join(TMP, 'origin.git')
await mkdir(src, { recursive: true })
await writeFile(path.join(src, 'README.md'), '# quelle\n')
const git = (args, cwd) => execFileAsync('git', args, {
  cwd,
  env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  encoding: 'utf8',
  windowsHide: true,
})
await git(['init', '-q', '-b', 'main'], src)
await git(['add', '.'], src)
await git(['-c', 'user.email=test@example.invalid', '-c', 'user.name=Test', 'commit', '-q', '-m', 'initial'], src)
await git(['clone', '-q', '--bare', src, bare], TMP)

const service = await import('../lib/github/service.mjs')
saveConnection({ login: 'tester', token: 'gho_test', scopes: 'repo' })
const ghRoot = path.join(TMP, 'gh')
const remoteFetch = fakeFetch({
  full_name: 'owner/repo',
  default_branch: 'main',
  clone_url: `file://${bare}`,
  html_url: 'https://example.invalid/owner/repo',
})

const repo = await service.connectRepo('owner/repo', { fetchImpl: remoteFetch, root: ghRoot, allowFileUrls: true })
await access(path.join(repo.local_path, 'README.md'))
ok('repo.connect_clones', repo.full_name === 'owner/repo' && repo.default_branch === 'main',
  repo.local_path)

const again = await service.connectRepo('owner/repo', { fetchImpl: remoteFetch, root: ghRoot, allowFileUrls: true })
ok('repo.connect_is_idempotent', again.existing === true && again.id === repo.id)

// GitHub-Reponamen sind case-insensitiv; ein zweiter Default-Branch beim
// Reconnect aktualisiert die Zeile, statt den alten Namen weiterzuerzaehlen.
const trunkFetch = fakeFetch({ full_name: 'Owner/Repo', default_branch: 'trunk', clone_url: `file://${bare}` })
const upper = await service.connectRepo('OWNER/REPO', { fetchImpl: trunkFetch, root: ghRoot, allowFileUrls: true })
ok('repo.identity_case_insensitive_and_branch_updated',
  upper.existing === true && upper.id === repo.id && upper.default_branch === 'trunk',
  `id=${upper.id === repo.id}, branch=${upper.default_branch}`)

// Ein fremdes Verzeichnis am Zielpfad wird nicht geloescht: der Nutzer
// bekommt die Entscheidung zurueck, statt still Daten zu verlieren.
const foreign = path.join(ghRoot, 'repos', 'fremd__repo')
await mkdir(foreign, { recursive: true })
await writeFile(path.join(foreign, 'wichtig.txt'), 'nicht loeschen')
const foreignFetch = fakeFetch({ full_name: 'fremd/repo', default_branch: 'main', clone_url: `file://${bare}` })
let foreignCode = ''
try { await service.connectRepo('fremd/repo', { fetchImpl: foreignFetch, root: ghRoot, allowFileUrls: true }) } catch (error) { foreignCode = error.code }
let foreignKept = false
// Testaufbau: Fehler absichtlich ignoriert
try { await access(path.join(foreign, 'wichtig.txt')); foreignKept = true } catch {}
ok('repo.never_deletes_foreign_directory', foreignCode === 'conflict' && foreignKept, `code=${foreignCode}`)

// Eine DB-Zeile ohne Klon ist keine Verbindung: neu klonen statt "existing".
await rm(repo.local_path, { recursive: true, force: true })
const repaired = await service.connectRepo('owner/repo', { fetchImpl: remoteFetch, root: ghRoot, allowFileUrls: true })
let repairedClone = false
// Testaufbau: Fehler absichtlich ignoriert
try { await access(path.join(repaired.local_path, 'README.md')); repairedClone = true } catch {}
ok('repo.reconnects_missing_clone', repaired.existing === false && repairedClone, `existing=${repaired.existing}`)

const added = await service.addWorktree(repo.id, 'feature/one', { root: ghRoot })
const listed = await service.listWorktrees(repo.id, { root: ghRoot })
ok('worktree.add_and_list',
  added.created === true && listed.some((item) => item.branch === 'feature/one' && !item.primary),
  listed.map((item) => `${item.branch || 'detached'}${item.primary ? '*' : ''}`).join(', '))

// `feature/x` und `feature__x` sind zwei Branches und duerfen nicht denselben
// Ordner beanspruchen.
const slash = await service.addWorktree(repo.id, 'feature/x', { root: ghRoot })
const double = await service.addWorktree(repo.id, 'feature__x', { root: ghRoot })
ok('worktree.slug_collision_free', slash.path !== double.path, `${path.basename(slash.path)} != ${path.basename(double.path)}`)

const removed = await service.removeWorktree(repo.id, added.path, { root: ghRoot })
const afterRemove = await service.listWorktrees(repo.id, { root: ghRoot })
ok('worktree.remove',
  removed.removed === added.path && !afterRemove.some((item) => item.branch === 'feature/one'))

let branchConflict = ''
try { await service.addWorktree(repo.id, 'main', { root: ghRoot }) } catch (error) { branchConflict = error.code }
ok('worktree.rejects_existing_branch', branchConflict === 'conflict', `code=${branchConflict}`)

const outsideDir = path.join(TMP, 'aussen')
await mkdir(outsideDir, { recursive: true })
await writeFile(path.join(outsideDir, 'bleibt.txt'), 'aussen')
let outside = ''
try { await service.removeWorktree(repo.id, outsideDir, { root: ghRoot }) } catch (error) { outside = error.code }
let outsideKept = false
// Testaufbau: Fehler absichtlich ignoriert
try { await access(path.join(outsideDir, 'bleibt.txt')); outsideKept = true } catch {}
ok('worktree.remove_is_bounded', outside === 'conflict' && outsideKept, `code=${outside}, datei=${outsideKept}`)
// --- 3b. Branch-Uebersicht, PR und QA-Plan --------------------------------
const work = repaired.local_path
await git(['checkout', 'main'], work)
await git(['checkout', '-b', 'feature/clean'], work)
await writeFile(path.join(work, 'clean.txt'), 'clean branch\n')
await git(['add', 'clean.txt'], work)
await git(['-c', 'user.email=test@example.invalid', '-c', 'user.name=Test', 'commit', '-q', '-m', 'clean feature'], work)
await git(['push', '-q', 'origin', 'feature/clean'], work)

await git(['checkout', '-b', 'feature/conflict'], work)
await writeFile(path.join(work, 'README.md'), '# konflikt-zweig\n')
await git(['add', 'README.md'], work)
await git(['-c', 'user.email=test@example.invalid', '-c', 'user.name=Test', 'commit', '-q', '-m', 'conflict feature'], work)
await git(['push', '-q', 'origin', 'feature/conflict'], work)
// Drei weitere saubere Branches: fuenf Kandidaten, damit ein Deckel von 3
// ueberhaupt greifen kann.
for (const name of ['feature/extra-1', 'feature/extra-2', 'feature/extra-3']) {
  await git(['checkout', 'main'], work)
  await git(['checkout', '-b', name], work)
  await writeFile(path.join(work, `${name.split('/')[1]}.txt`), `${name}\n`)
  await git(['add', '.'], work)
  await git(['-c', 'user.email=test@example.invalid', '-c', 'user.name=Test', 'commit', '-q', '-m', name], work)
  await git(['push', '-q', 'origin', name], work)
}
await git(['checkout', 'main'], work)
await writeFile(path.join(work, 'README.md'), '# main moved\n')
await git(['add', 'README.md'], work)
await git(['-c', 'user.email=test@example.invalid', '-c', 'user.name=Test', 'commit', '-q', '-m', 'main moved'], work)
await git(['push', '-q', 'origin', 'main'], work)

await service.syncRepo(repo.id)
const pullFetch = async () => new Response(JSON.stringify([{
  number: 12, title: 'Clean feature', state: 'open', html_url: 'https://example.invalid/pull/12',
  head: { ref: 'feature/clean' }, base: { ref: 'main' }, updated_at: '2026-12-09T00:00:00Z',
}]), { status: 200, headers: { 'content-type': 'application/json' } })
const overview = await service.branchOverview(repo.id, { token: 'gho_test', fetchImpl: pullFetch })
const cleanRow = overview.branches.find((row) => row.name === 'feature/clean')
const conflictRow = overview.branches.find((row) => row.name === 'feature/conflict')
ok('overview.branch_rows', Boolean(cleanRow) && Boolean(conflictRow), overview.branches.map((row) => row.name).join(','))
ok('overview.ahead_behind', cleanRow?.ahead === 1 && cleanRow?.behind === 1 && conflictRow?.ahead >= 1 && conflictRow?.behind === 1,
  JSON.stringify({ clean: [cleanRow?.ahead, cleanRow?.behind], conflict: [conflictRow?.ahead, conflictRow?.behind] }))
ok('overview.conflict_detected', conflictRow?.conflict === true, `conflict=${conflictRow?.conflict}`)
ok('overview.pull_mapped', cleanRow?.pull?.number === 12, `pr=${cleanRow?.pull?.number}`)
ok('overview.no_write', !('fetch' in overview), 'overview shape is read-only')

const integration = await import('../lib/github/integration.mjs')
const plan = await integration.buildIntegrationPlan(repo.id, { fetchImpl: pullFetch })
ok('qa.plan_max_parallel', plan.maxParallel === 3 && plan.waves.every((wave) => wave.length <= 3),
  JSON.stringify(plan.waves))
// Eine Zahl fuer Plan, Meldung und Ausfuehrung: rohes `maxParallel` 7 wird auf
// 3 gedeckelt, geschnitten wird mit dem Deckel, und kein Branch faellt aus der
// Welle. Fuenf Kandidaten ergeben 3 + 2.
const cappedPlan = await integration.buildIntegrationPlan(repo.id, { fetchImpl: pullFetch, maxParallel: 7 })
const cappedFlat = cappedPlan.waves.flat()
ok('qa.wave_cap_single_source',
  cappedPlan.maxParallel === 3 && cappedFlat.length === cappedPlan.branches.length &&
  cappedFlat.length === 5 && cappedPlan.waves.map((wave) => wave.length).join(',') === '3,2',
  JSON.stringify({ max: cappedPlan.maxParallel, waves: cappedPlan.waves.map((wave) => wave.length), planned: cappedPlan.branches.length }))
const foreignWave = integration.waveSegments(['a', 'b', 'c', 'd', 'e'], 3)
ok('qa.wave_segments_keep_all',
  foreignWave.length === 2 && foreignWave.every((segment) => segment.length <= 3) &&
  foreignWave.flat().length === 5 && integration.waveSegments(['a', 'b', 'c', 'd', 'e'], 7).flat().length === 5,
  JSON.stringify(foreignWave))
ok('qa.plan_conflict_risk', plan.branches.some((row) => row.branch === 'feature/conflict' && row.riskLevel === 2),
  JSON.stringify(plan.branches.map((row) => [row.branch, row.riskLevel])))

const run = await integration.createIntegrationRun(repo.id, { fetchImpl: pullFetch })
ok('qa.latest_run', integration.latestIntegrationRun(repo.id)?.id === run.id,
  `latest=${integration.latestIntegrationRun(repo.id)?.id || '—'}`)
let trustError = ''
try { await integration.startIntegrationRun(run.id, { fetchImpl: pullFetch }) } catch (error) { trustError = error.code }
ok('qa.trust_gate', trustError === 'github_trust_required' && run.state === 'planned', `code=${trustError}, state=${run.state}`)
integration.trustRepo(repo.id, true)
ok('qa.trust_persisted', integration.repoTrust(repo.id) === true)
// Ausfuehrung: jeder geplante Branch bekommt eine Zustandszeile, auch in der
// zweiten Welle. Gemeldete Zahl (fuenf) und ausgeuebte Zahl sind gleich.
// Der Klon braucht eine Committer-Identitaet: `git rebase` schreibt Commits,
// und die Identitaet des Testrechners ist keine Eigenschaft der Pipeline.
await git(['config', 'user.email', 'test@example.invalid'], repaired.local_path)
await git(['config', 'user.name', 'Test'], repaired.local_path)
const execRun = await integration.createIntegrationRun(repo.id, { fetchImpl: pullFetch, maxParallel: 7 })
const execDone = await integration.startIntegrationRun(execRun.id, {
  fetchImpl: pullFetch,
  reviewFn: async () => ({ approved: true, reason: 'Testfreigabe' }),
})
const touched = execDone.branches.filter((row) => row.state !== 'planned').length
ok('qa.wave_executes_every_planned_branch',
  execDone.plan.maxParallel === 3 && execDone.plan.branches.length === 5 && touched === 5 &&
  execDone.branches.some((row) => row.state === 'complete') && execDone.branches.some((row) => row.state === 'needs_team'),
  JSON.stringify({ max: execDone.plan.maxParallel, planned: execDone.plan.branches.length, touched, states: execDone.branches.map((row) => row.branch + ':' + row.state + ':' + row.error) }))
// --- 3c. Force-Push nur mit namentlicher Zustimmung -----------------------
// Ein vorhandener Integrations-Ref auf dem Remote wird beim naechsten Lauf
// ueberschrieben. Das ist Force und braucht eine Zustimmung, die genau diesen
// Ref nennt. Ohne sie: kein Worktree, kein Push, Zustand `needs_approval`.
// `git rebase` schreibt Commits; der Klon braucht eine Identitaet, die nicht
// von der Konfiguration des Testrechners abhaengt.
await git(['config', 'user.email', 'test@example.invalid'], repaired.local_path)
await git(['config', 'user.name', 'Test'], repaired.local_path)
const remoteRefs = async () => {
  const { stdout } = await git(['ls-remote', '--heads', 'origin', 'refs/heads/factory/integration/*'], repaired.local_path)
  return Object.fromEntries(String(stdout).trim().split('\n').filter(Boolean).map((line) => {
    const [hash, ref] = line.split('\t')
    return [ref.replace('refs/heads/', ''), hash]
  }))
}
// Der Wellen-Block oben hat Integrations-Refs auf dem Remote hinterlassen.
// Der Force-Block macht eine Aussage ueber den Guard und nicht ueber die
// Vorgeschichte des Testremotes: erst raeumen, dann genau einen Ref anlegen.
for (const ref of Object.keys(await remoteRefs())) {
  await git(['push', '-q', 'origin', '--delete', ref], work)
}
await git(['push', '-q', 'origin', 'main:refs/heads/factory/integration/feature/clean'], work)
const beforeForce = await remoteRefs()
let forceError = null
const forceRun = await integration.createIntegrationRun(repo.id, { fetchImpl: pullFetch })
try {
  await integration.startIntegrationRun(forceRun.id, {
    fetchImpl: pullFetch,
    reviewFn: async () => ({ approved: true, reason: 'Testfreigabe' }),
  })
} catch (error) { forceError = error }
const blockedRun = integration.getIntegrationRun(forceRun.id)
const afterBlocked = await remoteRefs()
ok('qa.force_requires_named_approval',
  forceError?.code === 'github_force_approval_required' && blockedRun.state === 'needs_approval' &&
  /origin\/factory\/integration\/feature\/clean/.test(String(forceError.message)) &&
  blockedRun.branches.every((row) => ['planned', 'needs_team', 'needs_review', 'skipped'].includes(row.state)) &&
  JSON.stringify(beforeForce) === JSON.stringify(afterBlocked),
  JSON.stringify({ code: forceError?.code, state: blockedRun.state, message: forceError?.message, untouched: JSON.stringify(beforeForce) === JSON.stringify(afterBlocked) }))
let approvedRun = blockedRun
for (const ref of blockedRun.review?.needsApproval || []) {
  approvedRun = integration.approveForcePush(forceRun.id, { branch: ref, approvedBy: 'operator-test' })
}
ok('qa.force_approval_stored',
  approvedRun.state === 'approved' &&
  (blockedRun.review?.needsApproval || []).length === 1 &&
  approvedRun.review.forcePush.includes('factory/integration/feature/clean') &&
  approvedRun.review.forcePushBy === 'operator-test',
  JSON.stringify({ state: approvedRun.state, forcePush: approvedRun.review?.forcePush }))
let foreignApproval = ''
try { integration.approveForcePush(forceRun.id, { branch: 'factory/integration/fremd' }) } catch (error) { foreignApproval = error.code }
ok('qa.force_approval_bounded', foreignApproval === 'bad_request', `code=${foreignApproval}`)
const forced = await integration.startIntegrationRun(forceRun.id, { fetchImpl: pullFetch })
const afterForce = await remoteRefs()
ok('qa.force_push_runs_after_approval',
  forced.state === 'partial' && forced.branches.find((row) => row.branch === 'feature/clean')?.state === 'complete' &&
  afterForce['factory/integration/feature/clean'] !== beforeForce['factory/integration/feature/clean'],
  JSON.stringify({ state: forced.state, vorher: beforeForce['factory/integration/feature/clean'], nachher: afterForce['factory/integration/feature/clean'] }))
let reviewedPlan = null
let reviewError = ''
try {
  await integration.startIntegrationRun(run.id, {
    fetchImpl: pullFetch,
    reviewFn: async (planned) => { reviewedPlan = planned; return { approved: false, reason: 'Testverweigerung' } },
  })
} catch (error) { reviewError = error.code }
const denied = integration.getIntegrationRun(run.id)
ok('qa.model_review_gate', reviewError === 'github_review_required' && reviewedPlan?.id === run.id,
  `code=${reviewError}, reviewed=${Boolean(reviewedPlan)}`)
ok('qa.model_review_stored', denied.state === 'needs_review' && denied.review?.reason === 'Testverweigerung',
  `state=${denied.state}, reason=${denied.review?.reason || ''}`)
// Ein abgeschlossener Lauf darf nicht per Review wieder auf approved springen;
// sonst waere ein zweiter Push auf factory/integration/<branch> moeglich.
const { run: sqlRun } = await import('../lib/db.mjs')
sqlRun("UPDATE github_integration_runs SET state = 'complete' WHERE id = ?", run.id)
let replayError = ''
try {
  await integration.reviewIntegrationRun(run.id, { reviewFn: async () => ({ approved: true, reason: 'Replay' }) })
} catch (error) { replayError = error.code }
const afterReplay = integration.getIntegrationRun(run.id)
ok('qa.review_state_guard', replayError === 'conflict' && afterReplay.state === 'complete',
  `code=${replayError}, state=${afterReplay.state}`)
integration.trustRepo(repo.id, false)

let captured = null
const prFetch = async (url, init) => {
  captured = { url: String(url), body: JSON.parse(init.body) }
  return new Response(JSON.stringify({
    number: 13, title: 'Review', state: 'open', html_url: 'https://example.invalid/pull/13',
    head: { ref: 'feature/clean' }, base: { ref: 'main' }, updated_at: '2026-12-09T00:00:00Z',
  }), { status: 201, headers: { 'content-type': 'application/json' } })
}
const createdPull = await service.createPullRequest(repo.id, {
  head: 'feature/clean', base: 'main', title: 'Review', token: 'gho_test', fetchImpl: prFetch,
})
ok('pr.request_shape',
  createdPull.number === 13 && captured?.body?.head === 'feature/clean' && captured?.body?.base === 'main' && captured?.body?.title === 'Review',
  JSON.stringify(captured))

const exposed = service.connectedRepos()[0]
ok('store.connected_repos_hide_host_paths',
  !('clone' in exposed) && !('worktreesRoot' in exposed),
  Object.keys(exposed).join(','))
const leaked = JSON.stringify([connection(), service.connectedRepos()])
ok('connection.token_never_serialized',
  typeof connectionToken() === 'string' && connectionToken() === 'gho_test' && !leaked.includes('gho_test'),
  `token in status/db-shape: ${leaked.includes('gho_test')}`)

// --- 4. HTTP-Routen des Daemons -------------------------------------------
const freePort = async () => {
  const probe = net.createServer()
  await new Promise((resolve) => probe.listen(0, '127.0.0.1', resolve))
  const port = probe.address().port
  await new Promise((resolve) => probe.close(resolve))
  return port
}
const port = await freePort()
const base = `http://127.0.0.1:${port}`
const serverEnv = {
  ...process.env,
  FACTORY_PORT: String(port),
  FACTORY_DB: path.join(TMP, 'server.db'),
  FACTORY_DATA_DIR: TMP,
  FACTORY_PROVIDER: 'agnes',
  FACTORY_RPM_LIMIT: '100',
  FACTORY_WORKERS: '1',
  GITHUB_CLIENT_ID: 'route-client',
  GITHUB_CLIENT_SECRET: 'route-secret',
  GITHUB_REDIRECT_URI: `http://127.0.0.1:${port}/api/github/oauth/callback`,
  AGENT_KEYS: '',
  AGENT_KEYS_FILE: '',
  AGNES_API_KEY: '',
  AGNES_API_KEYS: '',
}
for (const key of ['FACTORY_MODEL', 'FACTORY_BASE_URL', 'FACTORY_API_KEY', 'FACTORY_ROUTE_STRATEGY', 'FACTORY_TOKEN']) {
  delete serverEnv[key]
}
const daemon = spawn(process.execPath, [path.join(ROOT, 'factory', 'server.mjs')], {
  cwd: ROOT,
  env: serverEnv,
  stdio: ['ignore', 'pipe', 'pipe'],
})
let log = ''
daemon.stdout.on('data', (chunk) => (log += chunk))
daemon.stderr.on('data', (chunk) => (log += chunk))

const call = async (url, options = {}) => {
  const response = await fetch(base + url, options)
  const text = await response.text()
  let body = {}
  // Testaufbau: Fehler absichtlich ignoriert
  try { body = JSON.parse(text) } catch {}
  return { status: response.status, body, text }
}
const waitForServer = async () => {
  for (let i = 0; i < 100; i += 1) {
    // Testaufbau: Fehler absichtlich ignoriert
    try { if ((await fetch(base + '/api/health')).ok) return true } catch {}
    await sleep(100)
  }
  return false
}

try {
  const up = await waitForServer()
  if (!up) console.log('SERVERLOG\n' + log.slice(-2000))
  ok('api.server_up', up, up ? `port ${port}` : log.slice(-400))
  const status = await call('/api/github/status')
  ok('api.status_unconnected',
    status.status === 200 && status.body.configured === true &&
    status.body.connected === false && Array.isArray(status.body.repos),
    `configured=${status.body.configured}, connected=${status.body.connected}`)

  const start = await call('/api/github/oauth/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: base },
    body: '{}',
  })
  const startUrl = start.body.url ? new URL(start.body.url) : null
  ok('api.oauth_start_url',
    start.status === 200 && startUrl?.searchParams.get('client_id') === 'route-client' &&
    Boolean(startUrl?.searchParams.get('state')),
    `status=${start.status}`)

  const state = startUrl?.searchParams.get('state') || ''
  const bad = await call('/api/github/oauth/callback?code=x&state=falsch')
  const firstCallback = await call(`/api/github/oauth/callback?code=x&state=${encodeURIComponent(state)}`)
  const replay = await call(`/api/github/oauth/callback?code=x&state=${encodeURIComponent(state)}`)
  ok('api.callback_state_single_use',
    bad.status === 400 && firstCallback.status !== 400 && replay.status === 400,
    `falsch=${bad.status}, gueltig=${firstCallback.status}, replay=${replay.status}`)

  const repos = await call('/api/github/repos')
  ok('api.repos_requires_connection',
    repos.status === 401 || repos.status === 409,
    `status=${repos.status}`)

  const connect = await call('/api/github/repos/connect', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: base },
    body: JSON.stringify({ fullName: '../boese' }),
  })
  ok('api.connect_validates_name', connect.status === 400, `status=${connect.status}`)

  const issuesNoRepo = await call('/api/github/issues')
  ok('api.issues_requires_repo_name',
    issuesNoRepo.status === 400 && issuesNoRepo.body.code === 'bad_request',
    `status=${issuesNoRepo.status}, code=${issuesNoRepo.body.code}`)

  const issueBadNumber = await call('/api/github/issues/abc?repo=owner/repo')
  ok('api.issue_rejects_bad_number',
    issueBadNumber.status === 409 && issueBadNumber.body.code === 'conflict',
    `status=${issueBadNumber.status}, code=${issueBadNumber.body.code}`)

  const logout = await call('/api/github/logout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: base },
    body: '{}',
  })
  ok('api.logout', logout.status === 200 && logout.body.connected === false)
} finally {
  daemon.kill()
}

// --- 5. OAuth-Erfolgsflow durch den echten Daemon ---------------------------
// Der Callback ist ohne Mock nicht pruefbar (GitHub lehnt den Testcode ab).
// Ein Preload tauscht nur die drei GitHub-Endpunkte; der Rest bleibt echt.
const preload = path.join(TMP, 'oauth-preload.mjs')
await writeFile(preload, [
  "const real = globalThis.fetch",
  "const json = (data) => new Response(JSON.stringify(data), { status: 200, headers: { 'content-type': 'application/json' } })",
  "globalThis.fetch = async (input, init) => {",
  "  const url = String(input)",
  "  if (url === 'https://github.com/login/oauth/access_token') return json({ access_token: 'gho_route', scope: 'repo,read:user', token_type: 'bearer' })",
  "  if (url === 'https://api.github.com/user') return json({ login: 'route-user' })",
  "  if (url.startsWith('https://api.github.com/user/repos')) return json([{ full_name: 'route/repo', private: false, default_branch: 'main', html_url: 'https://github.com/route/repo', description: null, updated_at: '2026-12-07T00:00:00Z' }])",
  "  if (url.startsWith('https://api.github.com/repos/route/repo/issues?')) return json([{ number: 7, title: 'Testfehler beheben', state: 'open', body: 'bitte fixen', labels: [{ name: 'bug' }], html_url: 'https://github.com/route/repo/issues/7', comments: 2, created_at: '2026-12-07T00:00:00Z', updated_at: '2026-12-07T00:00:00Z' }, { number: 9, title: 'PR kein Issue', state: 'open', body: '', labels: [], html_url: 'https://github.com/route/repo/pull/9', comments: 0, pull_request: { url: 'https://api.github.com/x/pulls/9' } }])",
  "  if (url === 'https://api.github.com/repos/route/repo/issues/7') return json({ number: 7, title: 'Testfehler beheben', state: 'open', body: 'bitte fixen', labels: [{ name: 'bug' }], html_url: 'https://github.com/route/repo/issues/7', comments: 2, created_at: '2026-12-07T00:00:00Z', updated_at: '2026-12-07T00:00:00Z' })",
  "  if (url === 'https://api.github.com/repos/route/repo/issues/8') return json({ number: 8, title: 'Eigentlich ein PR', state: 'open', body: '', labels: [], html_url: 'https://github.com/route/repo/pull/8', comments: 0, pull_request: { url: 'https://api.github.com/x/pulls/8' } })",
  "  if (url.startsWith('https://api.github.com/repos/route/repo')) return json({ full_name: 'route/repo', default_branch: 'main', private: false, clone_url: 'https://github.com/route/repo.git', html_url: 'https://github.com/route/repo' })",
  "  return real(input, init)",
  "}",
].join('\n'))

const mockPort = await freePort()
const mockBase = `http://127.0.0.1:${mockPort}`
const mockEnv = {
  ...serverEnv,
  FACTORY_PORT: String(mockPort),
  FACTORY_DB: path.join(TMP, 'server-mock.db'),
  GITHUB_REDIRECT_URI: `http://127.0.0.1:${mockPort}/api/github/oauth/callback`,
}
const mockDaemon = spawn(process.execPath, ['--import', pathToFileURL(preload).href, path.join(ROOT, 'factory', 'server.mjs')], {
  cwd: ROOT,
  env: mockEnv,
  stdio: ['ignore', 'pipe', 'pipe'],
})
let mockLog = ''
mockDaemon.stdout.on('data', (chunk) => (mockLog += chunk))
mockDaemon.stderr.on('data', (chunk) => (mockLog += chunk))

const mockCall = async (url, options = {}) => {
  const response = await fetch(mockBase + url, options)
  const text = await response.text()
  let body = {}
  // Testaufbau: Fehler absichtlich ignoriert
  try { body = JSON.parse(text) } catch {}
  return { status: response.status, body, text }
}
const waitForMock = async () => {
  for (let i = 0; i < 100; i += 1) {
    // Testaufbau: Fehler absichtlich ignoriert
    try { if ((await fetch(mockBase + '/api/health')).ok) return true } catch {}
    await sleep(100)
  }
  return false
}

try {
  const up = await waitForMock()
  ok('oauth_flow.server_up', up, up ? `port ${mockPort}` : mockLog.slice(-400))
  const start = await mockCall('/api/github/oauth/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: mockBase },
    body: '{}',
  })
  const state = new URL(start.body.url || 'https://invalid').searchParams.get('state') || ''
  const callback = await mockCall(`/api/github/oauth/callback?code=test-code&state=${encodeURIComponent(state)}`)
  ok('oauth_flow.callback_stores_connection',
    callback.status === 200 && callback.text.includes('Verbunden'),
    `status=${callback.status}`)

  const connected = await mockCall('/api/github/status')
  ok('oauth_flow.status_shows_login',
    connected.status === 200 && connected.body.connected === true &&
    connected.body.login === 'route-user' && !JSON.stringify(connected.body).includes('gho_route'),
    `connected=${connected.body.connected}, login=${connected.body.login}`)

  const repos = await mockCall('/api/github/repos')
  ok('oauth_flow.repos_listed',
    repos.status === 200 && (repos.body.repos || []).some((repo) => repo.fullName === 'route/repo'),
    `status=${repos.status}, n=${(repos.body.repos || []).length}`)

  const issues = await mockCall('/api/github/issues?repo=route/repo')
  ok('oauth_flow.issues_listed_prs_filtered',
    issues.status === 200 && issues.body.repo === 'route/repo' &&
    (issues.body.issues || []).length === 1 && issues.body.issues[0].number === 7,
    `status=${issues.status}, n=${(issues.body.issues || []).length}`)

  const oneIssue = await mockCall('/api/github/issues/7?repo=route/repo')
  ok('oauth_flow.issue_detail',
    oneIssue.status === 200 && oneIssue.body.issue?.number === 7 &&
    String(oneIssue.body.issue?.title || '').includes('Testfehler'),
    `status=${oneIssue.status}`)

  const pullAsIssue = await mockCall('/api/github/issues/8?repo=route/repo')
  ok('oauth_flow.issue_rejects_pull_request',
    pullAsIssue.status === 409 && pullAsIssue.body.code === 'conflict',
    `status=${pullAsIssue.status}, code=${pullAsIssue.body.code}`)

  const logout = await mockCall('/api/github/logout', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: mockBase },
    body: '{}',
  })
  const after = await mockCall('/api/github/status')
  ok('oauth_flow.logout_clears',
    logout.status === 200 && after.body.connected === false,
    `connected=${after.body.connected}`)
} finally {
  mockDaemon.kill()
}

// DB, WAL und der QA-Ordner des Konnektors liegen im eigenen Prozessordner.
await rm(UNIT_DIR, { recursive: true, force: true }).catch(() => {})
// Klone, Bare-Repo und Daemon-DB sind Wegwerfmaterial; der Test hinterlaesst
// keinen Workspace im Baum.
await rm(TMP, { recursive: true, force: true }).catch(() => {})

if (failed) {
  console.log(`GitHub-Konnektor-Pruefungen rot: ${failed} FAIL`)
  process.exitCode = 1
} else {
  console.log('GitHub-Konnektor-Pruefungen gruen')
}
