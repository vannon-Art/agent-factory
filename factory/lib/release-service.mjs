// Release-Gate: Wenn Mission/Schwarm fertig sind, wird ein diffbarer,
// persistenter Freigabevorschlag erzeugt. Erst ein expliziter Approve-Aufruf
// fuehrt Git aus. Danach laufen Destillation, gewichtetes Self-Improvement und
// Cleanup/Tree-Validierung parallel im Hintergrund — ohne Tests zu starten.
//
// Aufteilung: `release/git.mjs` (git/gh), `release/store.mjs` (DB + Config),
// `release/markers.mjs` (Missions-Marker), `release/background.mjs` (Nachlauf).
// Dieses Modul orchestriert nur noch und re-exportiert die oeffentliche API
// unveraendert, damit kein Aufrufer angefasst werden muss.
import { all, get, run } from './db.mjs'
import { newId, nowIso } from './store.mjs'
import { trace } from './trace.mjs'
import { assertSessionActive, getSession } from './session-repo.mjs'
import { RELEASE_TONES, evidenceLine, normalizeReleaseActions, normalizeTone } from './domain/release.mjs'
import { TERMINAL, bad, blocked } from './release/common.mjs'
import {
  claimRelease, getRelease, refreshRelease, releaseConfig, releaseForScope, setRelease,
} from './release/store.mjs'
import { runGhMerge, runGhPr, runGitCommit, runGitPush, snapshot, verifyReleaseSnapshot } from './release/git.mjs'
import { hasSuccessfulPush, markMissionBlocked, markMissionComplete, markMissionWaiting } from './release/markers.mjs'
import { startBackgroundWork } from './release/background.mjs'

export {
  armSessionRelease, listReleases, releaseSummary, saveReleaseConfig,
} from './release/store.mjs'
export { resumeReleaseBackground } from './release/background.mjs'
export { advanceReleases } from './release/advance.mjs'
export {
  claimRelease, getRelease, refreshRelease, releaseConfig, releaseForScope, setRelease,
}
export { markMissionBlocked, markMissionComplete, markMissionWaiting }

function evidenceFromJobs(jobs, tone, fileCount = 0) {
  const done = jobs.filter((job) => job.state === 'complete' && (job.exit === null || Number(job.exit) === 0)).length
  const failed = jobs.filter((job) => ['failed', 'blocked', 'retired', 'complete_with_errors'].includes(job.state) || (job.exit !== null && Number(job.exit) !== 0)).length
  const proof = []
  for (const job of jobs) {
    let contract = null
    // Bestand: ein kaputter Contract faellt auf null; die Evidence-Liste bleibt leer.
    try { contract = JSON.parse(job.contract || 'null') } catch {}
    const evidence = Array.isArray(contract?.evidence) ? contract.evidence : []
    for (const entry of evidence) {
      if (typeof entry === 'string') proof.push(entry)
      else if (entry?.path) proof.push(`${entry.path}${entry.line ? `:${entry.line}` : ''}`)
      if (proof.length >= 2) break
    }
    if (proof.length >= 2) break
  }
  const summary = evidenceLine({
    jobCount: jobs.length,
    fileCount,
    evidence: proof.join(', ') || `${done} complete, ${failed} failed`,
    tone,
  })
  return { done, failed, proof, summary }
}

function releasePayload({ scopeType, scopeId, sessionId, missionId, snap, tone, mode, jobs }) {
  const evidence = evidenceFromJobs(jobs, tone, snap.files)
  return {
    id: newId('release'),
    scope_type: scopeType,
    scope_id: scopeId,
    session_id: sessionId || null,
    mission_id: missionId || null,
    state: 'ready',
    mode,
    tone,
    evidence: evidence.summary,
    diff: snap.diff || '',
    diff_stat: snap.diffStat || '',
    job_count: evidence.done,
    file_count: snap.files || 0,
    branch: snap.branch || null,
    remote: snap.remote || null,
    base: snap.base || null,
    head_sha: snap.head || null,
    snapshot_hash: snap.snapshotHash || null,
    diff_truncated: snap.diffTruncated ? 1 : 0,
    operations: JSON.stringify([]),
    background: JSON.stringify({ state: 'idle', trigger: null, distill: null, selfImprovement: null, cleanup: null }),
    error: snap.error || null,
    created_at: nowIso(),
    updated_at: nowIso(),
  }
}

// Stage 7 heisst "Push". Ein Repo ohne Remote hat nichts zu pushen — das ist
// ein lokaler Abschluss, kein Fehler. Nur ein fehlendes Repo oder ein echter
// Snapshot-Fehler (z. B. geschuetzte Pfade im Baum) blockieren die Mission.
function releaseBlockedReason(snap) {
  if (!snap.repo) return snap.error || 'Kein Git-Repository'
  return snap.error || ''
}

// Ein lokales Release hat nichts zu pushen; der Commit ist der Abschluss.
// Eine Stelle statt vier identischer `runRelease(..., ['push'], {trigger:'local'})`.
const finishLocal = (release) => runRelease(release, ['push'], { trigger: 'local' })

export async function prepareMissionRelease(mission) {
  if (!mission?.id) throw bad('Mission fehlt')
  const session = getSession(mission.session_id)
  // Snapshot ausserhalb des Lock-Aufrufers: er darf hier Sekunden kosten,
  // ohne Heartbeat, HTTP oder einen zweiten Advance zu blockieren.
  const snap = await snapshot()
  // Nach dem Snapshot (Sekunden) ist der uebergebene Missionsstand veraltet.
  // Marker entscheiden ueber den JETZT gelesenen Stand, nicht ueber den, der
  // vor dem Snapshot gueltig war — sonst blockt ein CAS gegen sich selbst.
  // Dasselbe gilt fuer den Release: waehrend des Snapshots kann eine Freigabe
  // gestartet sein; ein vorher gelesenes `ready` darf sie nicht zuruecksetzen.
  const freshMission = () => get('SELECT * FROM missions WHERE id = ?', mission.id) || mission
  const existing = releaseForScope('mission', mission.id)
  const cfg = releaseConfig()
  const jobs = session ? all('SELECT * FROM jobs WHERE session_id = ? ORDER BY rowid ASC', session.id) : []
  const blockedReason = releaseBlockedReason(snap)
  const localOnly = Boolean(snap.repo && snap.remoteMissing)
  const payload = releasePayload({
    scopeType: 'mission', scopeId: mission.id, sessionId: session?.id, missionId: mission.id,
    snap: blockedReason ? { ...snap, diff: '', diffStat: '', files: 0, error: blockedReason } : snap,
    tone: cfg.tone, mode: cfg.mode, jobs,
  })
  if (existing) {
    if (['complete', 'awaiting_pr', 'running'].includes(existing.state) || hasSuccessfulPush(existing)) return existing
    payload.state = blockedReason ? 'blocked' : 'ready'
    const refreshed = refreshRelease(existing, payload)
    if (blockedReason) await markMissionBlocked(freshMission(), `Push blockiert: ${blockedReason}`)
    else await markMissionWaiting(freshMission(), refreshed.id)
    await trace('release.refresh', { releaseId: refreshed.id, missionId: mission.id, state: refreshed.state })
    // Ohne Remote wird auch ein erneuertes Release sofort lokal abgeschlossen.
    if (!blockedReason && localOnly) return finishLocal(refreshed)
    return refreshed
  }
  if (blockedReason) {
    payload.state = 'blocked'
    const claim = claimRelease(payload)
    if (!claim.inserted) return claim.release
    await markMissionBlocked(freshMission(), `Push blockiert: ${blockedReason}`)
    await trace('release.blocked', { releaseId: payload.id, missionId: mission.id, reason: payload.error })
    return claim.release
  }
  const claim = claimRelease(payload)
  // Ein paralleler Heartbeat war schneller: der Gewinner fuehrt, der Verlierer
  // meldet nur den Konflikt. Kein zweiter Stufenwechsel, kein zweites Release.
  if (!claim.inserted) {
    await trace('release.conflict', { releaseId: claim.release?.id, missionId: mission.id, state: claim.release?.state })
    return claim.release
  }
  await markMissionWaiting(freshMission(), payload.id)
  await trace('release.ready', { releaseId: payload.id, missionId: mission.id, sessionId: session?.id, mode: cfg.mode, tone: cfg.tone, files: payload.file_count })
  // Lokal: Stage 7 ist mit dem Commit erledigt. Kein Warten auf einen
  // Push-Button, den es ohne Remote nicht geben kann.
  if (localOnly) return finishLocal(getRelease(payload.id))
  // Nie autonom direkt auf den Basisbranch pushen: der PR-Button soll die
  // letzte Freigabe bleiben. Auf main bleibt das Release deshalb stehen.
  if (cfg.mode === 'autonomous' && !snap.dirty && snap.branch !== snap.base) {
    return runRelease(getRelease(payload.id), ['push'], { trigger: 'auto' })
  }
  return claim.release
}

export async function prepareSessionRelease(sessionId) {
  const id = String(sessionId || '').trim()
  if (!id) throw bad('Session fehlt')
  const session = assertSessionActive(id, {
    missingCode: 'not_found',
    missingMessage: 'Session unbekannt',
    inactiveCode: 'session_closed',
    closedMessage: 'Session ist geschlossen',
    archivedMessage: 'Session ist geschlossen',
  })
  const existing = releaseForScope('session', id)
  const jobs = all('SELECT * FROM jobs WHERE session_id = ? ORDER BY rowid ASC', id)
  if (!jobs.length) throw blocked('Keine Jobs in dieser Session')
  const active = jobs.filter((job) => !TERMINAL.has(job.state))
  if (active.length) throw blocked(`Session noch nicht fertig: ${active.length} aktive Jobs`)
  const snap = await snapshot()
  const cfg = releaseConfig()
  const blockedReason = releaseBlockedReason(snap)
  const localOnly = Boolean(snap.repo && snap.remoteMissing)
  const payload = releasePayload({
    scopeType: 'session', scopeId: id, sessionId: id, missionId: null,
    snap: blockedReason ? { ...snap, diff: '', diffStat: '', files: 0, error: blockedReason } : snap,
    tone: cfg.tone, mode: cfg.mode, jobs,
  })
  if (existing) {
    // Zweiter Schwarm in derselben Session: ein abgeschlossenes Release wird
    // fuer den neuen terminalen Lauf wiederverwendet, aber nicht waehrend
    // eines laufenden/awaiting Releases.
    const newerJob = existing.state === 'complete' && existing.completedAt
      ? get('SELECT 1 AS x FROM jobs WHERE session_id = ? AND created_at > ? LIMIT 1', id, existing.completedAt)
      : null
    if (['awaiting_pr', 'running'].includes(existing.state)) return existing
    if (existing.state === 'complete' && !newerJob) return existing
    if (existing.state !== 'complete' && hasSuccessfulPush(existing)) return existing
    payload.state = blockedReason ? 'blocked' : 'ready'
    const refreshed = refreshRelease(existing, payload)
    await trace('release.refresh', { releaseId: refreshed.id, sessionId: id, state: refreshed.state })
    if (!blockedReason && localOnly) return finishLocal(refreshed)
    return refreshed
  }
  if (blockedReason) {
    payload.state = 'blocked'
    const claim = claimRelease(payload)
    if (!claim.inserted) return claim.release
    await trace('release.blocked', { releaseId: payload.id, sessionId: id, reason: payload.error })
    return claim.release
  }
  const claim = claimRelease(payload)
  if (!claim.inserted) {
    await trace('release.conflict', { releaseId: claim.release?.id, sessionId: id, state: claim.release?.state })
    return claim.release
  }
  run('UPDATE sessions SET release_armed = 1, updated_at = ? WHERE id = ?', nowIso(), id)
  await trace('release.ready', { releaseId: payload.id, sessionId: id, mode: cfg.mode, tone: cfg.tone, files: payload.file_count })
  if (localOnly) return finishLocal(getRelease(payload.id))
  if (cfg.mode === 'autonomous' && !snap.dirty && snap.branch !== snap.base) return runRelease(getRelease(payload.id), ['push'], { trigger: 'auto' })
  return claim.release
}

import { withGlobal } from './db.mjs'

function operationEntry(action, status, detail = {}) {
  return { action, status, at: nowIso(), ...detail }
}

async function runRelease(release, requestedActions, options = {}) {
  // Release-Zeilen sind globaler Bestand; Git- und Snapshot-Arbeit ist
  // datenbankfrei und laeuft im selben Aufruf weiter.
  return withGlobal(() => runReleaseInStore(release, requestedActions, options))
}

async function runReleaseInStore(release, requestedActions, { trigger = 'human', commitMessage = '' } = {}) {
  const requested = normalizeReleaseActions(requestedActions)
  // Nach einem erfolgreichen Push ist der Commit unveraenderlich. Ein PR-/Merge-
  // Retry darf niemals nachtraeglich neue Arbeitsbaum-Aenderungen committen.
  const alreadyPushed = hasSuccessfulPush(release)
  const actions = alreadyPushed ? requested.filter((action) => ['pr', 'merge'].includes(action)) : requested
  if (!actions.length) throw blocked('Push ist bereits erfolgt; nur PR oder Merge sind moeglich')
  const ops = [...release.operations]
  let current = release
  const claim = run(
    `UPDATE releases SET state = 'running', error = NULL, operations = ?, updated_at = ?
     WHERE id = ? AND state IN ('ready', 'blocked', 'failed', 'awaiting_pr')`,
    JSON.stringify(ops), nowIso(), current.id,
  )
  if (!claim.changes) throw Object.assign(new Error('Release ist bereits in Bearbeitung oder abgeschlossen'), { code: 'conflict' })
  try {
    let verified = await verifyReleaseSnapshot(current)
    // `verifyReleaseSnapshot` liefert bei einem lokalen Release den vollen
    // Snapshot (inkl. dirty/paths) — der Commit braucht ihn. Nur wenn er ohne
    // Pruefung zurueckkommt und gepusht werden soll, wird frisch gemessen.
    if (!verified && actions.includes('push')) verified = await snapshot()
    const localOnly = Boolean(verified && !verified.remoteUrl)
    const commitCurrent = async (snap, extra = {}) => {
      const result = await runGitCommit(current, commitMessage || current.evidence, snap)
      ops.push(operationEntry('commit', 'ok', { ...result, ...extra }))
      if (result.commitSha) current = { ...current, commitSha: result.commitSha }
      const after = await snapshot()
      current = { ...current, headSha: after.head || current.headSha, snapshotHash: after.snapshotHash || current.snapshotHash }
      setRelease(current.id, {
        commit_sha: result.commitSha, commit_message: commitMessage || current.evidence,
        head_sha: current.headSha, snapshot_hash: current.snapshotHash, operations: JSON.stringify(ops),
      })
      return result
    }
    if (actions.includes('commit')) {
      await commitCurrent(verified || null)
    } else if (actions.includes('push')) {
      if (!verified?.repo) throw blocked('Kein Git-Repository')
      if (verified.dirty) {
        // Ohne Remote ist ein unsauberer Baum kein Grund zu blockieren: die
        // Aenderung ist der eigentliche Agentenbeitrag und wird lokal committed.
        if (!localOnly) throw blocked('Arbeitsbaum ist nicht sauber; Commit-Aktion oder sauberer Stand noetig')
        await commitCurrent(verified, { localOnly: true })
      }
    }
    if (actions.includes('push')) {
      if (localOnly) {
        ops.push(operationEntry('push', 'skipped', { reason: 'Kein Git-Remote konfiguriert; lokal abgeschlossen' }))
        setRelease(current.id, { operations: JSON.stringify(ops), error: null })
      } else {
        const result = await runGitPush(current)
        ops.push(operationEntry('push', 'ok', result))
        current = { ...current, branch: result.branch, remote: result.remote }
        setRelease(current.id, { branch: result.branch, remote: result.remote, operations: JSON.stringify(ops) })
      }
    }
    // Bei einem Retry nach fehlgeschlagenem Merge existiert der PR schon;
    // nicht ein zweites Mal anlegen, sondern direkt weiterarbeiten.
    if (actions.includes('pr') && !current.prUrl) {
      const result = await runGhPr(current)
      ops.push(operationEntry('pr', 'ok', result))
      current = { ...current, prUrl: result.prUrl }
      setRelease(current.id, { pr_url: result.prUrl, operations: JSON.stringify(ops) })
    }
    if (actions.includes('merge')) {
      const result = await runGhMerge(current)
      ops.push(operationEntry('merge', 'ok', result))
      setRelease(current.id, { operations: JSON.stringify(ops) })
    }
    const complete = actions.includes('merge') || actions.includes('pr') || actions.includes('push')
    // Im autonomen Modus darf die Runtime pushen, aber der PR-Button bleibt
    // die letzte menschliche Freigabe. Die Mission ist dann noch nicht fertig.
    // Ohne Remote gibt es keinen PR: lokal ist das Release fertig, nicht
    // "wartet auf Freigabe".
    const awaitPr = trigger === 'auto' && !localOnly && actions.includes('push') && !actions.includes('pr') && !actions.includes('merge')
    const state = awaitPr ? 'awaiting_pr' : complete ? 'complete' : actions.length ? 'ready' : current.state
    run('UPDATE releases SET state = ?, completed_at = ?, operations = ?, error = NULL, updated_at = ? WHERE id = ?',
      state, state === 'complete' ? nowIso() : null, JSON.stringify(ops), nowIso(), current.id)
    if (state === 'complete') await markMissionComplete(current)
    const saved = getRelease(current.id)
    await trace('release.complete', { releaseId: current.id, trigger, actions, state, localOnly })
    if (trigger === 'human' && actions.some((action) => ['push', 'pr', 'merge'].includes(action))) {
      startBackgroundWork(saved.id, trigger)
    }
    return saved
  } catch (error) {
    const state = error.code === 'release_blocked' ? 'blocked' : 'failed'
    run('UPDATE releases SET state = ?, error = ?, operations = ?, updated_at = ? WHERE id = ?', state, error.message, JSON.stringify(ops), nowIso(), current.id)
    await trace('release.error', { releaseId: current.id, trigger, actions, state, error: error.message })
    throw error
  }
}

export async function approveRelease(id, input = {}) {
  const release = getRelease(id)
  if (!release) throw Object.assign(new Error('Release unbekannt'), { code: 'not_found' })
  if (release.state === 'complete') return release
  if (release.state === 'running') throw Object.assign(new Error('Release laeuft bereits'), { code: 'conflict' })
  const actions = normalizeReleaseActions(input.actions || (release.state === 'awaiting_pr' ? ['pr'] : ['push']))
  if (release.state === 'awaiting_pr' && !actions.includes('pr')) {
    throw bad('Dieses Release wartet auf den PR-Button; Push ist bereits erfolgt')
  }
  return runRelease(release, actions, { trigger: 'human', commitMessage: input.commitMessage || '' })
}

export async function setReleaseTone(id, tone) {
  const release = getRelease(id)
  if (!release) throw Object.assign(new Error('Release unbekannt'), { code: 'not_found' })
  if (release.state === 'complete') throw bad('Abgeschlossenes Release kann nicht umgestellt werden')
  const nextTone = normalizeTone(tone)
  const jobs = release.sessionId ? all('SELECT * FROM jobs WHERE session_id = ? ORDER BY rowid ASC', release.sessionId) : []
  const evidence = evidenceFromJobs(jobs, nextTone, release.fileCount)
  setRelease(id, { tone: nextTone, evidence: evidence.summary })
  await trace('release.tone', { releaseId: id, tone: nextTone })
  return getRelease(id)
}

// Ein Prozessabbruch mitten in Commit/Push hinterlaesst keinen ewig laufenden
// Zustand. Die Operation wird sichtbar blockiert; der Retry-Pfad kann sie
// anhand der gespeicherten Operations erneut aufnehmen.
export function recoverInterruptedReleases() {
  const rows = all(`SELECT id FROM releases WHERE state = 'running'`)
  for (const row of rows) {
    setRelease(row.id, {
      state: 'blocked',
      error: 'Daemon-Neustart waehrend der Git-Operation; Stand pruefen und erneut freigeben',
    })
  }
  return rows.length
}

export function releaseApiConfig() {
  return { ...releaseConfig(), tones: RELEASE_TONES }
}
