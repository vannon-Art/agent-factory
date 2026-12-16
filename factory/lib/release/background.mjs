// Hintergrundarbeit nach einer menschlichen Freigabe: Destillation,
// Self-Improvement-Notiz und Cleanup. Laeuft ohne Tests zu starten.
import path from 'node:path'
import { existsSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { all, get } from '../db.mjs'
import { nowIso } from '../store.mjs'
import { trace } from '../trace.mjs'
import { recordSessionNote } from '../session-repo.mjs'
import { getRelease, releaseConfig, setRelease } from './store.mjs'
import { git, repositoryRoot, snapshot } from './git.mjs'

// Ein Crash zwischen Notiz und Status-Write darf beim Resume keine zweite
// Notiz erzeugen. Der Schluessel ist die Herkunft (`source`), nicht die Zeit —
// `job_id` ist fuer Job-IDs reserviert, eine Release-ID dort waere eine Luege
// in der Spalte und wuerde spaetere Joins brechen.
const releaseSource = (release) => `release:${release.id}`

async function backgroundDistill(release) {
  if (!release.sessionId) return { skipped: true, reason: 'keine Session' }
  if (get(`SELECT 1 AS x FROM session_notes WHERE session_id = ? AND source = ? AND role = 'distill' LIMIT 1`,
    release.sessionId, releaseSource(release))) {
    return { skipped: true, reason: 'Notiz existiert bereits' }
  }
  const note = recordSessionNote({
    source: releaseSource(release),
    sessionId: release.sessionId,
    role: 'distill',
    status: 'complete',
    weight: 1,
    contract: { summary: `Release-Evidenz: ${release.evidence}`, evidence: release.diffStat ? [release.diffStat] : [] },
  })
  return { skipped: false, noteId: note?.id || null, weight: Number(note?.weight || 1) }
}

async function backgroundSelfImprovement(release) {
  if (!release.sessionId) return { skipped: true, reason: 'keine Session' }
  if (get(`SELECT 1 AS x FROM session_notes WHERE session_id = ? AND source = ? AND role = 'self-improvement' LIMIT 1`,
    release.sessionId, releaseSource(release))) {
    return { skipped: true, reason: 'Notiz existiert bereits' }
  }
  const jobs = release.sessionId ? all('SELECT role, state, exit, contract FROM jobs WHERE session_id = ?', release.sessionId) : []
  const failed = jobs.filter((job) => ['failed', 'blocked', 'retired', 'complete_with_errors'].includes(job.state) || (job.exit !== null && Number(job.exit) !== 0))
  const roles = [...new Set(failed.map((job) => job.role))].slice(0, 5)
  const summary = failed.length
    ? `Self-Improvement: ${failed.length} fehlgeschlagene Schritte (${roles.join(', ') || 'unbekannt'}); naechster Lauf soll diese Pfade frueher pruefen.`
    : `Self-Improvement: ${jobs.length} Schritte ohne Fehler; Ablauf und Evidenzpfad beibehalten.`
  const note = recordSessionNote({
    sessionId: release.sessionId,
    source: releaseSource(release),
    role: 'self-improvement',
    status: failed.length ? 'partial' : 'complete',
    weight: 0.9,
    contract: { summary, evidence: release.diffStat ? [release.diffStat] : [] },
  })
  return { skipped: false, noteId: note?.id || null, weight: 0.9, failed: failed.length, roles }
}

async function backgroundCleanup(release) {
  const result = { worktreePruned: false, treeStatus: '', clean: false, removed: [], testsRun: false }
  try {
    const prune = await git(['worktree', 'prune'], { allowFailure: true })
    result.worktreePruned = prune.ok
    const snap = await snapshot()
    result.treeStatus = snap.statusText || ''
    result.clean = Boolean(snap.repo && !snap.dirty)
    if (snap.unsafe?.length) result.removed.push('protected-paths-not-removed')
    const tmp = path.join(repositoryRoot(), '.factory-release-tmp')
    if (existsSync(tmp)) {
      await rm(tmp, { recursive: true, force: true })
      result.removed.push('.factory-release-tmp')
    }
    if (releaseConfig().cleanupTmp) {
      const testTmp = path.join(repositoryRoot(), 'factory', 'test', '.tmp')
      if (existsSync(testTmp)) {
        await rm(testTmp, { recursive: true, force: true })
        result.removed.push('factory/test/.tmp')
      }
    }
  } catch (error) {
    result.error = error.message
  }
  return result
}

// Ein Release darf nur einen Hintergrundlauf haben. Der Zustand steht in der
// Release-Zeile; dieses Set ist der Prozessschutz gegen zwei Resumes im selben
// Tick, kein zweiter Zustand.
const running = new Set()
const pending = new Set()

// Test- und Shutdown-Cleanup braucht einen echten Join statt eines Sleeps:
// sonst liest runBackgroundWork nach closeDb weiter und der Prozess endet mit
// "database is not open", obwohl alle fachlichen Pruefungen gruen sind.
export function backgroundSettled() {
  return Promise.allSettled([...pending])
}

async function runBackgroundWork(id, trigger, release) {
  const results = await Promise.allSettled([
    backgroundDistill(release),
    backgroundSelfImprovement(release),
    backgroundCleanup(release),
  ])
  const value = (index) => results[index].status === 'fulfilled' ? results[index].value : { error: results[index].reason?.message || 'Fehler' }
  const payload = {
    state: 'complete',
    trigger,
    startedAt: getRelease(id)?.background?.startedAt || nowIso(),
    finishedAt: nowIso(),
    distill: value(0),
    selfImprovement: value(1),
    cleanup: value(2),
  }
  setRelease(id, { background: JSON.stringify(payload) })
  await trace('release.background', { releaseId: id, trigger, ...payload }).catch(() => {})
}

export function startBackgroundWork(id, trigger) {
  const release = getRelease(id)
  if (!release) return false
  if (running.has(id)) return false
  running.add(id)
  setRelease(id, { background: JSON.stringify({ state: 'running', trigger, startedAt: nowIso() }) })
  const task = runBackgroundWork(id, trigger, release)
  pending.add(task)
  void task.finally(() => { running.delete(id); pending.delete(task) }).catch(() => {})
  return true
}

export async function resumeReleaseBackground() {
  const rows = all(`SELECT * FROM releases WHERE state = 'complete' AND background LIKE '%"state":"running"%'`)
  // Gestartet, nicht gefunden: ein zweiter Resume im selben Tick darf keine
  // zweite Destillation schreiben.
  let started = 0
  for (const row of rows) if (startBackgroundWork(row.id, 'resume')) started += 1
  return started
}
