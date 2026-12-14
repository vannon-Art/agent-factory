// Git- und gh-Aufrufe des Release-Gates: Snapshot, Commit, Push, PR, Merge.
// Alles asynchron; `spawnSync` blockierte Event-Loop, HTTP und Heartbeat.
import path from 'node:path'
import { createHash } from 'node:crypto'
import { existsSync, realpathSync } from 'node:fs'
import { ROOT } from '../store.mjs'
import { assertCleanAttribution, commitMessageGuard, isForbiddenReleasePath } from '../domain/release.mjs'
import { DIFF_LIMIT, blocked, execFileAsync } from './common.mjs'
import { releaseConfig } from './store.mjs'
import { hasSuccessfulPush } from './markers.mjs'

export function repositoryRoot() {
  return path.resolve(process.env.FACTORY_RELEASE_ROOT || ROOT)
}

// `git` ist absichtlich asynchron: `spawnSync` blockierte den Event-Loop, und
// damit HTTP, UI und Heartbeat, solange ein Snapshot lief. `execFile` gibt die
// Kontrolle zwischen den Aufrufen zurueck; das Zeitbudget kommt von aussen.
export async function git(args, { allowFailure = false, timeoutMs = 30000 } = {}) {
  const root = repositoryRoot()
  if (!existsSync(root)) throw blocked(`Release-Repo existiert nicht: ${root}`)
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_PAGER: 'cat' }
  try {
    const { stdout, stderr } = await execFileAsync('git', args, {
      cwd: root,
      env,
      encoding: 'utf8',
      timeout: Math.max(1, timeoutMs),
      windowsHide: true,
      maxBuffer: 32 * 1024 * 1024,
    })
    return {
      ok: true,
      status: 0,
      stdout: String(stdout || '').trim(),
      stderr: String(stderr || '').trim(),
      signal: null,
      timedOut: false,
    }
  } catch (error) {
    const timedOut = Boolean(error.killed) || error.code === 'ETIMEDOUT'
    const output = {
      ok: false,
      status: typeof error.code === 'number' ? error.code : null,
      stdout: String(error.stdout || '').trim(),
      stderr: String(error.stderr || '').trim(),
      signal: error.signal || null,
      timedOut,
    }
    if (timedOut) throw blocked(`git ${args.join(' ')}: Zeitbudget ueberschritten (${timeoutMs} ms)`)
    if (!output.ok && !allowFailure) {
      throw blocked(`git ${args.join(' ')}: ${output.stderr || output.stdout || error.message || 'Fehler'}`)
    }
    return output
  }
}

function parseStatus(text) {
  return String(text || '')
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      // `git()` trimmt stdout; damit fehlt der ersten Zeile das fuehrende
      // Leerzeichen und ein festes `slice(3)` schneidet den Dateinamen ab
      // (` M app.txt` -> `pp.txt`). Die Regex trifft beide Formen.
      const match = line.match(/^(.{1,2})\s+(.+)$/)
      if (!match) return null
      const code = match[1]
      let file = match[2].trim()
      let from = null
      if (file.includes(' -> ')) {
        const parts = file.split(' -> ')
        from = parts.shift().trim().replace(/^"|"$/g, '')
        file = parts.pop().trim()
      }
      return { code, file: file.replace(/^"|"$/g, ''), from }
    })
    .filter(Boolean)
}

// Ein Budget statt eines Timeouts pro Aufruf: `left()` sagt, wie viel Zeit fuer
// den gesamten Snapshot noch da ist, `timeout()` bricht mit Grund ab, sobald
// nichts mehr uebrig ist. Kein stiller Kurz-Timeout, keine stumme Kuerzung.
export function snapshotBudget(ms = snapshotBudgetMs()) {
  const deadline = Date.now() + ms
  return {
    ms,
    left: () => Math.max(0, deadline - Date.now()),
    timeout: (fallback = 30000) => {
      const left = Math.max(0, deadline - Date.now())
      if (left <= 0) throw blocked(`Release-Snapshot ueberschreitet das Budget von ${ms} ms`)
      return Math.max(1, Math.min(left, fallback))
    },
  }
}

export function snapshotBudgetMs() {
  const fromEnv = Number(process.env.FACTORY_RELEASE_SNAPSHOT_MS)
  if (Number.isFinite(fromEnv) && fromEnv > 0) return Math.min(fromEnv, 120000)
  return releaseConfig().snapshotMs || 20000
}

function sameRealPath(a, b) {
  try { return realpathSync.native(a) === realpathSync.native(b) } catch { return path.resolve(a) === path.resolve(b) }
}

export async function snapshot(budget = snapshotBudget()) {
  const root = await git(['rev-parse', '--show-toplevel'], { allowFailure: true, timeoutMs: budget.timeout() })
  if (!root.ok) return { repo: false, error: 'Kein Git-Repository' }
  // `git rev-parse --show-toplevel` steigt in Elternverzeichnisse auf. Ein
  // Release-Root, der selbst kein Repo ist, darf deshalb nicht still das
  // Projekt-Repo darüber freigeben — sonst zeigt das Gate auf den falschen Baum.
  if (!sameRealPath(root.stdout, repositoryRoot())) {
    return { repo: false, error: `Kein Git-Repository: ${repositoryRoot()}` }
  }
  const branchResult = await git(['rev-parse', '--abbrev-ref', 'HEAD'], { allowFailure: true, timeoutMs: budget.timeout() })
  const branch = branchResult.stdout || 'HEAD'
  const remote = releaseConfig().remote
  const remoteResult = await git(['remote', 'get-url', remote], { allowFailure: true, timeoutMs: budget.timeout() })
  // Ein Repo ohne Remote ist ein gueltiger lokaler Stand, kein Fehler: es gibt
  // nichts zu pushen, aber sehr wohl etwas zu committen. Deshalb wird der
  // Snapshot vollstaendig erhoben und nur `remoteMissing` markiert; ein Fehler
  // bleibt echten Problemen (kein Repo, geschuetzte Pfade) vorbehalten.
  const remoteUrl = remoteResult.ok && remoteResult.stdout ? remoteResult.stdout : null
  const statusText = (await git(['status', '--porcelain=v1', '-uall'], { allowFailure: true, timeoutMs: budget.timeout() })).stdout
  const files = parseStatus(statusText)
  const unsafe = files.filter((entry) => isForbiddenReleasePath(entry.file))
  const untracked = files.filter((entry) => entry.code.includes('??'))
  const diff = (await git(['diff', '--no-color', '--unified=3', 'HEAD'], { allowFailure: true, timeoutMs: budget.timeout() })).stdout
  const stat = (await git(['diff', '--stat', 'HEAD'], { allowFailure: true, timeoutMs: budget.timeout() })).stdout
  // Neue Dateien sind oft der eigentliche Agentenbeitrag. Ihr Inhalt wird
  // begrenzt in den Diff aufgenommen, statt nur den Dateinamen zu zeigen.
  // Sequenziell statt Promise.all: das Budget soll den ganzen Vorgang deckeln,
  // nicht 20 parallele git-Prozesse auf einmal starten.
  const untrackedDiffs = []
  for (const entry of untracked.filter((item) => !isForbiddenReleasePath(item.file)).slice(0, 20)) {
    const shown = await git(['diff', '--no-color', '--no-index', '--', '/dev/null', entry.file], { allowFailure: true, timeoutMs: budget.timeout() })
    untrackedDiffs.push(shown.stdout || `?? ${entry.file}`)
  }
  const untrackedText = untrackedDiffs.length ? `\n\n${untrackedDiffs.join('\n')}` : ''
  const moreUntracked = untracked.length > 20
    ? `\n\nWeitere nicht angezeigte untracked Dateien (${untracked.length - 20}): ${untracked.slice(20).map((entry) => entry.file).join(', ')}`
    : ''
  // Geschuetzte Dateien (z. B. .env) duerfen nie im Freigabefenster landen.
  const fullDiff = unsafe.length ? '' : `${diff}${untrackedText}`.trim()
  const head = (await git(['rev-parse', 'HEAD'], { allowFailure: true, timeoutMs: budget.timeout() })).stdout || ''
  const clipped = fullDiff.length > DIFF_LIMIT
    ? `${fullDiff.slice(0, DIFF_LIMIT)}\n\n[... Diff gekuerzt, ${fullDiff.length} Zeichen]${moreUntracked}`
    : `${fullDiff}${moreUntracked}`
  return {
    repo: true,
    root: root.stdout,
    branch,
    remote,
    remoteUrl,
    remoteMissing: !remoteUrl,
    head,
    snapshotHash: createHash('sha256')
      .update([head, branch, remote, remoteUrl || '', statusText, fullDiff].join('\0'))
      .digest('hex'),
    base: releaseConfig().base,
    dirty: files.length > 0,
    files: files.length,
    paths: [...new Set(files.flatMap((entry) => [entry.from, entry.file]).filter(Boolean))],
    unsafe,
    diff: clipped,
    diffTruncated: fullDiff.length > DIFF_LIMIT || untracked.length > 20,
    diffStat: stat || (files.length ? `${files.length} Datei(en), keine Zeilenstatistik` : ''),
    untracked: untracked.map((entry) => entry.file),
    statusText,
    error: unsafe.length ? `Geschuetzte Pfade im Arbeitsbaum: ${unsafe.map((entry) => entry.file).join(', ')}` : null,
  }
}

export async function runGitCommit(release, message, snapshotOverride = null) {
  const snap = snapshotOverride || await snapshot()
  if (!snap.repo) throw blocked('Kein Git-Repository')
  if (snap.unsafe.length) throw blocked(`Commit verweigert: geschuetzte Pfade im Baum (${snap.unsafe.map((entry) => entry.file).join(', ')})`)
  if (snap.diffTruncated) throw blocked('Diff ist gekuerzt; ungesehene Aenderungen werden nicht committed. Bitte Aenderungen aufteilen.')
  const subject = commitMessageGuard(String(message || release.evidence || `Release ${release.id}`).slice(0, 180))
  if (!snap.dirty) return { commitSha: null, skipped: true }
  await git(['add', '-A'])
  // Zwischen Snapshot und add kann eine Datei entstehen. Nur Pfade stagen,
  // die im eingefrorenen Diff standen; alles andere wird zurueckgerollt.
  const allowed = new Set((snap.paths || []).map((entry) => String(entry)))
  if (!allowed.size) throw blocked('Snapshot ohne Dateiliste; bitte Release neu vorbereiten')
  const staged = (await git(['diff', '--cached', '--name-only', '-z'])).stdout.split('\0').filter(Boolean)
  const unexpected = staged.filter((entry) => !allowed.has(entry) || isForbiddenReleasePath(entry))
  if (unexpected.length) {
    await git(['reset', '--', ...unexpected], { allowFailure: true })
    throw blocked(`Commit verweigert: Dateien ausserhalb des freigegebenen Snapshots (${unexpected.join(', ')})`)
  }
  const body = [
    `Release: ${release.evidence}`,
    `Scope: ${release.scope_type}:${release.scope_id}`,
    `Dateien: ${snap.files}`,
    `Diff: ${release.diffStat || 'siehe Release'}`,
    `Release-ID: ${release.id}`,
  ].join('\n')
  assertCleanAttribution(body, 'Commit-Body')
  // Beide Werte oder keiner: ohne gesetzte Identity gilt die Git-Konfiguration
  // des Repos. Eine halbe Identity wuerde einen Commit mit leerem Namen
  // erzeugen; das ist ein Konfigurationsfehler, kein stiller Fallback.
  const identity = releaseConfig()
  if (Boolean(identity.identityName) !== Boolean(identity.identityEmail)) {
    throw blocked('Release-Identity unvollstaendig: identityName und identityEmail gemeinsam setzen oder beide leer lassen')
  }
  const identityArgs = identity.identityName && identity.identityEmail
    ? ['-c', `user.name=${identity.identityName}`, '-c', `user.email=${identity.identityEmail}`]
    : []
  const committed = await git([
    ...identityArgs,
    'commit', '-m', subject, '-m', body,
  ])
  const sha = (await git(['rev-parse', 'HEAD'])).stdout
  return { commitSha: sha, skipped: false, output: committed.stdout }
}

export function pushVerificationProblem(remoteSha, localSha) {
  if (!remoteSha || !localSha) return `Remote ${remoteSha || '?'} != lokal ${localSha || '?'}`
  if (remoteSha !== localSha) return `Remote ${remoteSha} != lokal ${localSha}`
  return ''
}

export async function runGitPush(release) {
  const snap = await snapshot()
  if (!snap.repo || !snap.remoteUrl) throw blocked('Kein Git-Remote konfiguriert')
  if (snap.branch === 'HEAD') throw blocked('Detached HEAD: kein Push ohne Branch')
  if (!release.branch || snap.branch !== release.branch) throw blocked(`Branch hat sich seit der Freigabe geaendert (${release.branch || '?'} -> ${snap.branch}); bitte neu vorbereiten`)
  if (release.remote && snap.remote !== release.remote) throw blocked('Remote hat sich seit der Freigabe geaendert; bitte neu vorbereiten')
  const localSha = (await git(['rev-parse', 'HEAD'])).stdout
  const upstream = await git(['rev-parse', '--abbrev-ref', '@{u}'], { allowFailure: true })
  const args = upstream.ok
    ? ['push', '--porcelain', snap.remote, release.branch]
    : ['push', '--porcelain', '--set-upstream', snap.remote, release.branch]
  const pushed = await git(args)
  // Ein Exit-Code ist nur die Behauptung des lokalen git-Prozesses. Der
  // tatsaechliche Remote-Stand wird separat gelesen und gegen HEAD geprueft —
  // sonst wuerde ein stiller Hook-/Proxy-Fehlschlag als erfolgreicher Push
  // im Release stehen. `ls-remote` ist read-only und braucht keinen Fetch.
  const remoteRef = await git(['ls-remote', '--heads', snap.remote, release.branch], { allowFailure: true })
  if (!remoteRef.ok || !remoteRef.stdout) {
    throw blocked(`Push nicht verifiziert: Remote-Ref ${snap.remote}/${release.branch} ist nicht lesbar`)
  }
  const remoteSha = String(remoteRef.stdout).split(/\s+/)[0]
  const problem = pushVerificationProblem(remoteSha, localSha)
  if (problem) throw blocked(`Push nicht verifiziert: ${problem}`)
  return {
    branch: release.branch,
    remote: snap.remote,
    output: pushed.stdout,
    upstream: upstream.ok,
    localSha,
    remoteSha,
    verified: true,
  }
}

export async function ghAvailable() {
  try {
    await execFileAsync('gh', ['--version'], { encoding: 'utf8', timeout: 10000, windowsHide: true })
    return true
  } catch { return false }
}

export async function runGhPr(release) {
  // Reihenfolge ist Teil der Aussage: erst der Zustand, den der Baum selbst
  // beantworten kann, dann das Werkzeug. Vorher kam `gh fehlt` vor der
  // Branch-Bindung — ein falscher Branch wurde als fehlende Umgebung gemeldet,
  // und auf einem Host ohne `gh` war die Bindung nicht pruefbar, obwohl sie es
  // ohne das Werkzeug ist.
  const snap = await snapshot()
  if (!snap.repo || !snap.remoteUrl) throw blocked('Kein Git-Remote fuer PR')
  if (!release.branch || snap.branch !== release.branch) throw blocked(`Branch hat sich seit der Freigabe geaendert (${release.branch || '?'} -> ${snap.branch}); bitte neu vorbereiten`)
  if (release.remote && snap.remote !== release.remote) throw blocked('Remote hat sich seit der Freigabe geaendert; bitte neu vorbereiten')
  if (release.branch === release.base) throw blocked(`PR braucht einen Arbeitsbranch, nicht ${release.branch}`)
  if (!await ghAvailable()) throw blocked('GitHub CLI (gh) ist nicht installiert; PR nicht ausgefuehrt')
  const title = `Release ${release.id.slice(-8)}: ${release.evidence}`.slice(0, 120)
  const body = [
    `## Release \`${release.id}\``,
    '',
    release.evidence,
    '',
    '## Aenderungen',
    `- Scope: \`${release.scope_type}:${release.scope_id}\``,
    `- Schritte: ${release.jobCount}`,
    `- Dateien: ${release.fileCount}`,
    `- Branch: \`${release.branch}\` → \`${release.base}\``,
    '',
    '## Diffstat',
    '```',
    release.diffStat || '—',
    '```',
    '',
    '## Freigabe',
    'Ueber den Agent-Factory-Leitstand menschlich freigegeben. Kein automatischer Merge ohne explizite Freigabe.',
  ].join('\n')
  assertCleanAttribution(body, 'PR-Body')
  assertCleanAttribution(title, 'PR-Titel')
  const result = await git(['--version'], { allowFailure: true })
  if (!result.ok) throw blocked('git nicht verfuegbar')
  let text = ''
  try {
    const created = await execFileAsync('gh', ['pr', 'create', '--base', release.base, '--head', release.branch, '--title', title, '--body', body], {
      cwd: repositoryRoot(), encoding: 'utf8', timeout: 60000, windowsHide: true,
      env: { ...process.env, GH_PROMPT_DISABLED: '1' },
    })
    text = `${created.stdout || ''}\n${created.stderr || ''}`.trim()
  } catch (error) {
    text = `${error.stdout || ''}\n${error.stderr || ''}`.trim()
    throw blocked(`gh pr create: ${text || error.message || 'Fehler'}`)
  }
  const url = text.match(/https:\/\/github\.com\/\S+\/pull\/\d+/)?.[0] || text.split(/\s+/).find((part) => /^https?:\/\//.test(part)) || null
  if (!url) throw blocked(`gh pr create lieferte keine PR-URL: ${text.slice(0, 500)}`)
  return { prUrl: url, output: text }
}

export async function runGhMerge(release) {
  // Derselbe Grundsatz wie bei `runGhPr`: Zustand vor Werkzeug.
  if (!release.pr_url) throw blocked('Merge braucht einen PR')
  let text = ''
  try {
    const merged = await execFileAsync('gh', ['pr', 'merge', release.pr_url, '--merge'], {
      cwd: repositoryRoot(), encoding: 'utf8', timeout: 60000, windowsHide: true,
      env: { ...process.env, GH_PROMPT_DISABLED: '1' },
    })
    text = `${merged.stdout || ''}\n${merged.stderr || ''}`.trim()
  } catch (error) {
    // Ein fehlendes Binary ist keine Aussage ueber den PR: eigener Grund,
    // damit die Meldung nicht wie ein abgelehnter Merge aussieht.
    if (error.code === 'ENOENT') throw blocked('GitHub CLI (gh) ist nicht installiert; Merge nicht ausgefuehrt')
    text = `${error.stdout || ''}\n${error.stderr || ''}`.trim()
    throw blocked(`gh pr merge: ${text || error.message || 'Fehler'}`)
  }
  return { output: text }
}

// Der Diff im Popup muss der Stand sein, der spaeter committed wird. Ein
// zwischenzeitlicher HEAD-/Arbeitsbaum-Wechsel blockiert die Freigabe, statt
// unbemerkt fremde Aenderungen mitzupushen. Nach einem Push ist der Snapshot
// bewusst nicht mehr massgeblich (Retry fuer PR/Merge).
export async function verifyReleaseSnapshot(release) {
  if (release.state === 'awaiting_pr' || hasSuccessfulPush(release)) return null
  const snap = await snapshot()
  // Ohne Remote ist der Snapshot trotzdem gueltig: der lokale Commit-Pfad
  // braucht HEAD und Hash, keinen Push. Nur Repo- und Baumfehler blockieren.
  if (!snap.repo || snap.error) throw blocked(snap.error || 'Git-Repo nicht bereit')
  if (!release.headSha || !release.snapshotHash) throw blocked('Release hat keinen eingefrorenen Snapshot; bitte neu vorbereiten')
  if (snap.head !== release.headSha) throw blocked('HEAD hat sich seit der Freigabe geaendert; bitte Release neu vorbereiten')
  if (snap.branch !== release.branch || snap.remote !== release.remote) throw blocked('Branch/Remote hat sich seit der Freigabe geaendert; bitte neu vorbereiten')
  if (snap.snapshotHash !== release.snapshotHash) throw blocked('Arbeitsbaum hat sich seit der Freigabe geaendert; bitte Diff neu pruefen')
  return snap
}
