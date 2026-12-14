// Basis-Prüfung vor jeder Phase: Ist `origin/main` noch der Stand, den die
// Mission meint? Ein veralteter Stand ist kein Detail — die Aufgabe kann sich
// zwischen zwei Phasen erledigt haben.
//
// Der Prüf-Zeitpunkt und der gefundene Commit landen im Ledger (Trace). Ein
// bewegter Stand wird übernommen; macht er die Aufgabe sinnlos, endet die
// Mission mit einem benannten Grund statt still weiterzulaufen.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { all, get, run } from '../db.mjs'
import { nowIso } from '../store.mjs'
import { trace } from '../trace.mjs'
import { repoById, repoForPath } from '../github/store.mjs'
import { getWorkspace } from '../workspaces.mjs'
import { blockMission } from './markers.mjs'
import { BASELINE_KEY as KEY, readBaseline } from './baseline-note.mjs'

export { baselineNote, readBaseline } from './baseline-note.mjs'

const execFileAsync = promisify(execFile)
const PATH_TOKEN = /[A-Za-z0-9_@./-]+\.(?:mjs|js|jsx|ts|tsx|json|md|css|html|yml|yaml)/g

async function git(args, cwd, { allowFailure = false, timeoutMs = 60000 } = {}) {
  try {
    const { stdout, stderr } = await execFileAsync('git', args, {
      cwd,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_PAGER: 'cat' },
      timeout: Math.max(1, timeoutMs),
      windowsHide: true,
      maxBuffer: 16 * 1024 * 1024,
      encoding: 'utf8',
    })
    return { ok: true, stdout: String(stdout || '').trim(), stderr: String(stderr || '').trim() }
  } catch (error) {
    const result = {
      ok: false,
      stdout: String(error.stdout || '').trim(),
      stderr: String(error.stderr || '').trim(),
    }
    if (!allowFailure) throw new Error(`git ${args[0]}: ${result.stderr || result.stdout || error.message}`)
    return result
  }
}

// Der Fabrik-Klon, in dem die Session arbeitet. Nur ein Klon, den die Fabrik
// selbst angelegt hat, zaehlt; ein beliebiger Workspace bleibt ohne Repo.
export function boundRepoId(session) {
  const root = session?.workspace ? getWorkspace(session.workspace)?.root : null
  return root ? repoForPath(root)?.id || null : null
}

// Vor der ersten Phase: Basis merken. Ein git-Fehler darf den Missionsstart
// nicht reissen; er steht als `mission.baseline_error` im Ledger.
export async function applyMissionBaseline(mission) {
  try { await recordMissionBaseline(mission) } catch (error) {
    await trace('mission.baseline_error', { missionId: mission.id, fehler: error.message })
  }
}

// Vor jeder Phase: true heisst weiter, false heisst benannt blockiert.
export async function applyBaselineBeforeStage(mission) {
  if (!mission?.repo_id) return true
  const check = await checkMissionBaseline(mission)
  if (check.blocked) return false
  if (check.moved) {
    await trace('mission.baseline_applied', {
      missionId: mission.id, from: check.from, to: check.to, dateien: (check.files || []).length,
    })
  }
  return true
}

function writeBaseline(missionId, value) {
  run(
    `INSERT INTO meta(key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    KEY(String(missionId)), JSON.stringify(value),
  )
}

// Ziele sind die Pfade und Symbole, die der Plan dieser Revision nennt. Ohne
// Plan gibt es keine geratenen Ziele: dann wird der Stand nur übernommen.
export function missionTargets(mission) {
  const revision = Number(mission?.revision) || 1
  const rows = all(
    'SELECT title, purpose, expected_result, acceptance FROM mission_steps WHERE mission_id = ? AND revision = ?',
    mission.id, revision,
  )
  const text = [
    mission.goal || '', mission.scope || '', mission.acceptance || '',
    ...rows.flatMap((row) => [row.title, row.purpose, row.expected_result, row.acceptance]),
  ].join('\n')
  const paths = [...new Set((text.match(PATH_TOKEN) || []).map((value) => value.replace(/^\.\//, '')))]
  const symbols = [...new Set(
    [...text.matchAll(/\b([A-Za-z_$][\w$]{2,})\s*\(/g)].map((match) => match[1]),
  )]
  const literals = [...new Set(
    [...text.matchAll(/["'`]([^"'`\n]{6,120})["'`]/g)].map((match) => match[1].trim()),
  )]
  return { paths, symbols, literals }
}

export async function recordMissionBaseline(mission) {
  if (!mission?.id || !mission.repo_id) return { recorded: false, reason: 'kein_repo' }
  const repo = repoById(mission.repo_id)
  const fetched = await git(['fetch', '--prune', 'origin'], repo.local_path, { allowFailure: true, timeoutMs: 120000 })
  const head = await git(['rev-parse', '--verify', `refs/remotes/origin/${repo.default_branch}`], repo.local_path, { allowFailure: true, timeoutMs: 10000 })
  if (!head.ok) {
    await trace('mission.baseline_missing', {
      missionId: mission.id, repoId: repo.id, branch: repo.default_branch,
      grund: fetched.ok ? 'origin-branch-fehlt' : 'fetch-fehlgeschlagen',
    })
    return { recorded: false, reason: 'kein_remote_stand' }
  }
  const value = {
    repoId: repo.id,
    branch: repo.default_branch,
    commit: head.stdout,
    at: nowIso(),
    files: [],
  }
  writeBaseline(mission.id, value)
  await trace('mission.baseline', {
    missionId: mission.id, repoId: repo.id, branch: repo.default_branch,
    commit: head.stdout, checkedAt: value.at,
  })
  return { recorded: true, ...value }
}

// Vor jeder Phase. Ergebnis:
//   { moved:false, commit }                    — Stand unverändert
//   { moved:true, from, to, files }            — Stand übernommen
//   { moved:true, blocked:'ziel_weg'|'funktion_umbenannt'|'ziel_erledigt' }
export async function checkMissionBaseline(mission) {
  if (!mission?.id || !mission.repo_id) return { moved: false, reason: 'kein_repo' }
  const repo = repoById(mission.repo_id)
  const stored = readBaseline(mission.id)
  if (!stored?.commit) {
    const recorded = await recordMissionBaseline(mission)
    return { moved: false, commit: recorded.commit || null, reason: recorded.reason || 'erster_stand' }
  }
  const fetched = await git(['fetch', '--prune', 'origin'], repo.local_path, { allowFailure: true, timeoutMs: 120000 })
  const head = await git(['rev-parse', '--verify', `refs/remotes/origin/${repo.default_branch}`], repo.local_path, { allowFailure: true, timeoutMs: 10000 })
  if (!head.ok) {
    await trace('mission.baseline_checked', {
      missionId: mission.id, repoId: repo.id, commit: stored.commit,
      checkedAt: nowIso(), moved: false, grund: fetched.ok ? 'origin-branch-fehlt' : 'fetch-fehlgeschlagen',
    })
    return { moved: false, commit: stored.commit, reason: 'kein_remote_stand' }
  }
  const checkedAt = nowIso()
  if (head.stdout === stored.commit) {
    writeBaseline(mission.id, { ...stored, at: checkedAt })
    await trace('mission.baseline_checked', {
      missionId: mission.id, repoId: repo.id, branch: repo.default_branch,
      commit: stored.commit, checkedAt, moved: false,
    })
    return { moved: false, commit: stored.commit, checkedAt }
  }

  const changed = await git(['diff', '--name-only', stored.commit, head.stdout], repo.local_path, { allowFailure: true, timeoutMs: 30000 })
  const deleted = await git(['diff', '--diff-filter=D', '--name-only', stored.commit, head.stdout], repo.local_path, { allowFailure: true, timeoutMs: 30000 })
  const changedFiles = changed.ok ? changed.stdout.split(/\r?\n/).filter(Boolean) : []
  const deletedFiles = deleted.ok ? deleted.stdout.split(/\r?\n/).filter(Boolean) : []
  const targets = missionTargets(mission)

  // 1. Ziel-Datei weg: die Aufgabe hat keinen Gegenstand mehr.
  const gone = targets.paths.filter((file) => deletedFiles.includes(file))
  if (gone.length) {
    const reason = `origin/${repo.default_branch} hat Ziel-Dateien entfernt: ${gone.join(', ')} (${stored.commit.slice(0, 7)} -> ${head.stdout.slice(0, 7)})`
    await trace('mission.baseline_blocked', {
      missionId: mission.id, repoId: repo.id, grund: 'ziel_weg', from: stored.commit,
      to: head.stdout, checkedAt, dateien: gone,
    })
    await blockMission(mission, mission.stage, reason)
    return { moved: true, blocked: 'ziel_weg', from: stored.commit, to: head.stdout, files: gone }
  }

  // 2. Funktion umbenannt: der Plan nennt ein Symbol, das im neuen Stand nicht
  //    mehr existiert. Nur für Dateien, die der Plan selbst nennt.
  for (const file of targets.paths) {
    if (!changedFiles.includes(file)) continue
    const before = await git(['show', `${stored.commit}:${file}`], repo.local_path, { allowFailure: true, timeoutMs: 15000 })
    const after = await git(['show', `${head.stdout}:${file}`], repo.local_path, { allowFailure: true, timeoutMs: 15000 })
    if (!before.ok || !after.ok) continue
    const lost = targets.symbols.filter((symbol) => before.stdout.includes(symbol) && !after.stdout.includes(symbol))
    if (lost.length) {
      const reason = `origin/${repo.default_branch} hat ${file} umbenannt: ${lost.join(', ')} fehlt (${stored.commit.slice(0, 7)} -> ${head.stdout.slice(0, 7)})`
      await trace('mission.baseline_blocked', {
        missionId: mission.id, repoId: repo.id, grund: 'funktion_umbenannt', from: stored.commit,
        to: head.stdout, checkedAt, datei: file, symbole: lost,
      })
      await blockMission(mission, mission.stage, reason)
      return { moved: true, blocked: 'funktion_umbenannt', from: stored.commit, to: head.stdout, files: [file] }
    }
  }

  // 3. Ziel schon erledigt: der neue Stand enthält bereits das im Plan
  //    genannte Literal, der alte nicht. Nur ein belegbares Literal zählt;
  //    Prosa wird nicht geraten.
  for (const file of targets.paths) {
    if (!changedFiles.includes(file)) continue
    const before = await git(['show', `${stored.commit}:${file}`], repo.local_path, { allowFailure: true, timeoutMs: 15000 })
    const after = await git(['show', `${head.stdout}:${file}`], repo.local_path, { allowFailure: true, timeoutMs: 15000 })
    if (!before.ok || !after.ok) continue
    const done = targets.literals.filter((literal) => !before.stdout.includes(literal) && after.stdout.includes(literal))
    if (done.length) {
      const reason = `origin/${repo.default_branch} hat das Ziel bereits erledigt: ${file} enthält ${done.map((value) => `"${value}"`).join(', ')}`
      await trace('mission.baseline_blocked', {
        missionId: mission.id, repoId: repo.id, grund: 'ziel_erledigt', from: stored.commit,
        to: head.stdout, checkedAt, datei: file, literale: done,
      })
      await blockMission(mission, mission.stage, reason)
      return { moved: true, blocked: 'ziel_erledigt', from: stored.commit, to: head.stdout, files: [file] }
    }
  }

  // 4. Stand übernehmen: der nächste Prompt nennt die neue Basis und die
  //    betroffenen Dateien. Kein stilles Weiterlaufen auf altem Stand.
  writeBaseline(mission.id, {
    repoId: repo.id, branch: repo.default_branch, commit: head.stdout, at: checkedAt, files: changedFiles.slice(0, 50),
  })
  await trace('mission.baseline_moved', {
    missionId: mission.id, repoId: repo.id, branch: repo.default_branch,
    from: stored.commit, to: head.stdout, checkedAt, dateien: changedFiles.length,
    liste: changedFiles.slice(0, 20),
  })
  return { moved: true, from: stored.commit, to: head.stdout, files: changedFiles, checkedAt }
}

export { KEY as BASELINE_KEY }
