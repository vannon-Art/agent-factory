// Der Heartbeat der Missionen: Stufen weiterschieben, verwaiste Jobs
// einsammeln, nach einer Scope-Aenderung neu einordnen, Push-Intents abgeben.
import { all, get, run, tx } from '../db.mjs'
import { nowIso } from '../store.mjs'
import { trace } from '../trace.mjs'
import { isTerminalState } from '../domain/hierarchy.mjs'

import { evidenceRoot, stageGate, treeState } from './gate.mjs'
import { reportStall } from './report.mjs'
import { stageDefinition } from './stages.mjs'
import { enqueueStage } from './schedule.mjs'
import { blockMission, completeMission } from './markers.mjs'
import { applyBaselineBeforeStage } from './baseline.mjs'
import { withMissionLock } from './lock.mjs'
import {
  completeStepsForStage, nextStage,
} from './plan.mjs'
import { planCandidate } from './plan-candidate.mjs'
import { falsificationDecision, falsificationEnabled, recordFalsification } from './falsification.mjs'
import { stageRetryCount, stageRetryLimit } from './stage-retry.mjs'
import { escalateOrBlock } from './battle-store.mjs'

// Eine Stufe wird nur weitergegeben, wenn ihr kompletter Delegationsbaum
// terminal und fehlerfrei ist — kein "complete" des Managers darf eine noch
// laufende Kinderkette überholen.
let advancing = false

// Ein fehlgeschlagener Release-Versuch darf nicht endlos wiederholen: der
// Snapshot kostet Sekunden, und ein Heartbeat, der ihn ewig neu startet,
// blockiert nichts, aber er kommt nie an. Nach drei Fehlversuchen blockt die
// Mission sichtbar. Der Zaehler liegt in `missions.release_attempts`, damit ein
// Neustart nicht wieder bei null beginnt.
const RELEASE_MAX_ATTEMPTS = 3

// Fuer den Test sichtbar: derselbe Schreibpfad wie runPendingRelease.
export function noteReleaseAttempt(missionId) {
  run('UPDATE missions SET release_attempts = release_attempts + 1, updated_at = ? WHERE id = ?', nowIso(), missionId)
  return Number(get('SELECT release_attempts FROM missions WHERE id = ?', missionId)?.release_attempts || 0)
}

export function clearReleaseAttempts(missionId) {
  run('UPDATE missions SET release_attempts = 0 WHERE id = ?', missionId)
}

export function advanceMissions() {
  return withMissionLock(async () => {
    if (advancing) return { advanced: [], releases: [] }
    advancing = true
    try {
      return await advanceMissionsInner()
    } finally {
      advancing = false
    }
  }).then(async (result) => {
    // Release-Vorbereitung laeuft NACH der Lock-Freigabe. Der Snapshot macht
    // git-Aufrufe; unter dem Lock blockierte er Heartbeat, HTTP, resume und
    // jeden zweiten Advance. Vor dem Schreiben wird der Zustand erneut gelesen,
    // damit ein zwischenzeitlicher Advance kein zweites Release baut.
    for (const intent of result.releases) await runPendingRelease(intent)
    return result.advanced
  })
}

// Ein Intent ist eine Mission, die die Push-Stufe erreicht hat. Der Aufruf ist
// idempotent: prepareMissionRelease findet ein bestehendes Release und gibt es
// zurueck, statt ein zweites anzulegen.
async function runPendingRelease({ missionId }) {
  const current = get('SELECT * FROM missions WHERE id = ?', missionId)
  // Nur der Zustand entscheidet: die Push-Stufe ist kein Modelljob, also bleibt
  // stage_index auf der final-gate-Stufe stehen. Doppelte Vorbereitung faengt
  // prepareMissionRelease selbst ab (bestehendes Release wird zurueckgegeben).
  if (!current || current.state !== 'running') return
  // Nach einer Blockade und einem manuellen resume bekommt die Mission einen
  // frischen Versuchsrahmen; sonst waere der naechste Lauf sofort wieder
  // blockiert, ohne den Snapshot ueberhaupt zu versuchen.
  if (Number(current.release_attempts || 0) >= RELEASE_MAX_ATTEMPTS) clearReleaseAttempts(missionId)
  const attempt = noteReleaseAttempt(missionId)
  try {
    const { prepareMissionRelease } = await import('../release-service.mjs')
    await prepareMissionRelease(current)
    clearReleaseAttempts(missionId)
  } catch (error) {
    // Der Versuch kann Sekunden gedauert haben; der Stand von vorhin ist
    // veraltet. Ein CAS gegen den alten Stand wuerde nie greifen und die
    // Mission still auf `running` stehen lassen.
    const fresh = get('SELECT * FROM missions WHERE id = ?', missionId) || current
    const giveUp = attempt >= RELEASE_MAX_ATTEMPTS
    await trace('release.retry', {
      missionId,
      attempt,
      max: RELEASE_MAX_ATTEMPTS,
      blockiert: giveUp,
      error: String(error?.message || '').slice(0, 200),
    })
    if (!giveUp) return
    // Zaehler bleibt stehen: der Block ist der Beweis, nicht der Wunsch.
    await blockMission(fresh, 'push', `Release-Vorbereitung ${RELEASE_MAX_ATTEMPTS}× fehlgeschlagen: ${error.message}`)
  }
}

async function advanceMissionsInner() {
  const missions = all(`SELECT * FROM missions WHERE state = 'running' ORDER BY created_at ASC`)
  const advanced = []
  const releases = []
  for (const mission of missions) {
    // Eine Scope-Aenderung hat die alte Arbeit verworfen; sobald der
    // abgebrochene Stufenjob terminal ist, wird die Stufe unter der aktuellen
    // Revision neu eingeordnet. Das ist die deterministische Haelfte: der
    // Nutzer muss nicht hoffen, dass das Modell von selbst neu delegiert.
    if (Number(mission.replan_pending) === 1) {
      const replanStage = mission.stage
      // Dieselbe Definition wie Resume und Einordnung: "bekannt" heisst hier
      // nicht "Pflichtstufe". Vorher warf `stageIndexOf('team-meeting')` -1 und
      // ein Battle ohne Plan galt als "Stufe ausserhalb des Plans".
      const replanDefinition = stageDefinition(replanStage)
      if (!replanDefinition) {
        await blockMission(mission, String(replanStage || ''), 'Stufe unbekannt: keine Pflichtstufe und kein Vorlauf')
        continue
      }
      if (replanDefinition.prelude) {
        // Der Vorlauf hat keinen Stufenprompt; eine Neuordnung kann ihn nicht
        // einordnen. Der Grund steht da, statt dass der Heartbeat ihn zweimal
        // pro Takt gegen dieselbe Wand laufen laesst.
        await blockMission(
          mission,
          replanStage,
          'Neuordnung am Vorlauf team-meeting nicht moeglich: Battle wieder oeffnen und neu freigeben, dann resume',
        )
        continue
      }
      const replanCurrent = get(
        'SELECT * FROM mission_stages WHERE mission_id = ? AND stage = ?',
        mission.id,
        replanStage,
      )
      const previous = replanCurrent?.job_id
        ? get('SELECT id, state FROM jobs WHERE id = ?', replanCurrent.job_id)
        : null
      if (previous && !isTerminalState(previous.state)) {
        // Ein Nutzer, der gerade eingegriffen hat, darf nicht wieder ins
        // Schweigen laufen: derselbe Watchdog wie fuer laufende Stufen.
        await reportStall(mission, replanCurrent, previous)
        continue
      }
      if (!(await applyBaselineBeforeStage(mission))) continue
      try {
        const { job } = await enqueueStage(mission, replanStage, mission.stage_step_id || null)
        await trace('mission.replanned', {
          missionId: mission.id,
          revision: Number(mission.revision) || 1,
          stage: replanStage,
          stepId: mission.stage_step_id || null,
          jobId: job.id,
        })
        advanced.push(mission.id)
      } catch (error) {
        // enqueueStage hat den Stand bereits gebumpt, bevor es scheiterte:
        // der CAS-Marker braucht den aktuellen Stand, nicht den vom Loop-Start.
        const fresh = get('SELECT * FROM missions WHERE id = ?', mission.id) || mission
        await blockMission(fresh, replanStage, `Neuordnung nach Scope-Aenderung fehlgeschlagen: ${error.message}`)
      }
      continue
    }
    // Die aktuelle Stufe ist die persistierte ID, nicht der Index. Alle
    // Leser benutzen dieselbe Adresse: (mission_id, stage).
    const current = get(
      'SELECT * FROM mission_stages WHERE mission_id = ? AND stage = ?',
      mission.id,
      mission.stage,
    )
    if (!current) {
      await blockMission(mission, String(mission.stage || ''), 'Aktuelle Stufe hat keine Zeile')
      continue
    }
    if (!current.job_id) {
      // Der Zustand 'starting' ohne Job-ID existiert nur als Altbestand aus der
      // Zeit vor der vorab geschriebenen Job-ID. Eine frische Zeile hat sie
      // immer. Ein Upgrade darf keine laufende Mission blocken: genau ein
      // passender Auftrag wird adoptiert, mehrere sind mehrdeutig, keiner wird
      // neu eingeordnet — jeweils mit Trace.
      if (current.state === 'starting') {
        const legacy = all(
          `SELECT id FROM jobs_active WHERE role = 'orchestrator' AND mission_id = ?
             AND state IN ('queued', 'running') AND task LIKE ? ORDER BY created_at DESC LIMIT 2`,
          mission.id,
          `%AUTONOME MISSION ${mission.id}%`,
        )
        if (legacy.length === 1) {
          run(
            `UPDATE mission_stages SET job_id = ?, state = 'running', updated_at = ? WHERE mission_id = ? AND stage = ?`,
            legacy[0].id, nowIso(), mission.id, current.stage,
          )
          await trace('mission.legacy_adopted', {
            missionId: mission.id, stage: current.stage, jobId: legacy[0].id,
          })
          current.job_id = legacy[0].id
          current.state = 'running'
        } else if (legacy.length > 1) {
          await blockMission(mission, current.stage, 'Altbestand: mehrere Kandidaten fuer die Stufe, Adoption mehrdeutig')
          continue
        } else {
          await trace('mission.stage_recovered', {
            missionId: mission.id, stage: current.stage, grund: 'Altbestand ohne Job-ID, kein Kandidat',
          })
          try {
            await enqueueStage(mission, current.stage, current.step_id || null)
          } catch (error) {
            const fresh = get('SELECT * FROM missions WHERE id = ?', mission.id) || mission
            await blockMission(fresh, current.stage, `Altbestand ohne Job-ID konnte nicht neu starten: ${error.message}`)
          }
          continue
        }
      } else if (current.state === 'pending') {
        // Stufe wurde nie eingeordnet: Mission und Stufen entstehen in einer
        // Transaktion, und enqueueStage setzt 'starting' noch im selben Tick
        // (kein await davor). Ein 'pending' auf der aktuellen Stufe heisst
        // also: der Prozess ist zwischen INSERT und Einordnung gestorben.
        // Ohne diesen Zweig liefe die Mission fuer immer — der Stall-Report
        // steigt ohne started_at aus, das Gate hat ohne Job nichts zu pruefen.
        await blockMission(mission, current.stage, 'Stufe wurde nie eingeordnet (kein Job, kein Startzeitpunkt)')
      }
      continue
    }
    const job = get('SELECT * FROM jobs WHERE id = ?', current.job_id)
    if (!job) {
      // Adoption ueber job_id: die Zeile nennt den Job, er existiert aber nicht
      // (Crash vor dem Insert). Kein task-LIKE-Raten — die Stufe wird mit
      // derselben Adresse neu eingeordnet, sichtbar im Trace.
      await trace('mission.stage_recovered', {
        missionId: mission.id,
        stage: current.stage,
        stepId: current.step_id || null,
        verloreneJobId: current.job_id,
        grund: 'job_id zeigt auf keinen Job',
      })
      try {
        await enqueueStage(mission, current.stage, current.step_id || null)
        advanced.push(mission.id)
        continue
      } catch (error) {
        const freshMission = get('SELECT * FROM missions WHERE id = ?', mission.id) || mission
        await blockMission(
          freshMission,
          current.stage,
          `Stufe ${current.stage} konnte nach verlorener Job-ID nicht neu starten: ${error.message}`,
        )
      }
      continue
    }
    // Stillstand ist ein Zustand, kein Schweigen. Eine Stufe, die laenger als
    // missionStageStallMs laeuft, schreibt einen Bericht mit dem, was sie weiss.
    await reportStall(mission, current, job)
    if (job.state === 'queued' || job.state === 'running' || job.state === 'waiting') continue
    const tree = treeState(job.id, current.stage, evidenceRoot(mission))
    if (tree.active > 0) continue
    // Falsifizierung vor der Abnahme. Das Urteil kann im Stufenjob stehen oder
    // in einem Kind (`evil-twin`); gelesen wird beides ueber dieselbe Sammlung,
    // die das Gate zaehlt. Der Block steht VOR dem Gate: `stageGate` liest ein
    // blockierendes Urteil als Stufenfehler und wuerde die Mission beenden. Ein
    // Falsifizierer ist aber kein Fehlschlag, sondern eine Rueckmeldung — sie
    // braucht eine neue Runde, keinen Grabstein.
    if (current.stage === 'plan-review' && falsificationEnabled()) {
      const decision = falsificationDecision(mission, job)
      if (decision) {
        await recordFalsification(mission, current, job, decision)
        if (decision.abort) {
          await blockMission(mission, current.stage, decision.message)
          continue
        }
        advanced.push(mission.id)
        continue
      }
    }
    const gate = stageGate(job, current.stage, evidenceRoot(mission))
    // Planstufe im zweiten Zug, entschaerft: delegiert wurde, der eigene
    // Contract traegt die Abnahme aber nicht (Status, Exit oder Gate).
    // Solange der Kindbaum sauber ist, traegt die Runtime die Stufe: Plan
    // aus dem Kind-Ergebnis, sonst mechanischer Split, sonst die feste
    // Folge ohne Plan (Kandidat ohne Schritte). Kein Retry, keine Blockade
    // — nur die fehlende Delegation selbst bleibt ein Fehlversuch, weil
    // ohne Kind nichts abzuleiten ist.
    let derivedPlan
    if (current.stage === 'plan' && tree.failed === 0 && tree.gateFailed === 0
      && (gate || Number(job.exit) !== 0)) {
      const delegated = Number(get('SELECT COUNT(*) AS n FROM jobs WHERE parent_id = ?', job.id)?.n || 0) > 0
      if (delegated) {
        derivedPlan = await planCandidate(mission, 'plan', job, { mechanical: true })
          || { plan: null, write: () => {} }
        await trace('mission.plan_derived', {
          missionId: mission.id, stage: 'plan', jobId: job.id,
          schritte: derivedPlan.plan?.steps?.length || 0,
        })
      }
    }
    if (!derivedPlan && (Number(job.exit) !== 0 || tree.failed > 0 || tree.gateFailed > 0 || gate)) {
      const error = `Stufe ${current.stage} fehlgeschlagen (Job exit ${job.exit}, Baumfehler ${tree.failed}, Gatefehler ${tree.gateFailed}, ${gate || 'ok'})`
      // Fehlversuch ist kein Grabstein: begrenzt neu starten, dann erst blocken.
      const retries = stageRetryCount(mission.id, current.stage)
      const maxRetries = stageRetryLimit()
      if (retries < maxRetries) {
        try {
          await enqueueStage(mission, current.stage, current.step_id || null, {
            retryNote: `Wiederholung ${retries + 1} von ${maxRetries} fuer Stufe ${current.stage}. Vorversuch ${job.id} endete ohne Abnahme: ${error}. Behebe genau diesen Punkt — bei der Planstufe heisst das: delegiere die Arbeit zuerst an Kind-Jobs; den Plan liest die Runtime danach aus dem Kind-Ergebnis, er muss nicht im selben Zug stehen.`,
          })
          await trace('mission.stage_retry', { missionId: mission.id, stage: current.stage,
            jobId: job.id, versuch: retries + 1, maxVersuche: maxRetries, fehler: error })
          advanced.push(mission.id)
          continue
        } catch (retryError) {
          await trace('mission.stage_retry_error', { missionId: mission.id, stage: current.stage, fehler: retryError.message })
        }
      }
      // Fehlversuche sind kein Grabstein. Was die Runtime nicht einordnen
      // kann, geht ins Battle: die Pruefer entscheiden, nicht der Zaehler.
      await escalateOrBlock(mission.id, {
        problem: error,
        findings: [gate, `exit ${job.exit}`].filter(Boolean),
        resumeStage: current.stage,
      })
      continue
    }
    // Der Plan ersetzt die starre index+1-Folge, ohne die Stufenmechanik
    // (Gate, Prompt, Job) zu verdoppeln. Ohne Plan bleibt der alte Pfad. Der
    // Kandidat entscheidet jetzt schon die Wegewahl mit; geschrieben wird er
    // erst unten, zusammen mit dem Stufenabschluss.
    const candidate = derivedPlan || await planCandidate(mission, current.stage, job)
    const next = nextStage(mission.id, mission.revision, current.stage, {
      completedStage: current.stage,
      plan: candidate?.plan || null,
      falsify: falsificationEnabled(),
    })
    if (next === null) {
      // Der wortwoertliche "nicht einordenbar"-Fall. Kein Block, kein
      // Nachfragen: der Streit geht zwingend ins Battle.
      await escalateOrBlock(mission.id, {
        problem: 'Plan-Abhaengigkeit nicht aufloesbar: kein Schritt der naechsten Stufe ist bereit',
        findings: derivedPlan?.plan?.steps?.map((step) => step.id) || [],
        resumeStage: current.stage,
      })
      continue
    }
    if (next.done) {
      // Abschluss ist ein Marker wie jeder andere. Ohne CAS wuerde ein spaet
      // fertig werdender Job eine zwischenzeitlich resumed Mission abschliessen.
      const finished = await completeMission(mission, current.stage)
      if (finished) advanced.push(mission.id)
      continue
    }
    tx(() => {
      // Erst der Plan, dann der Abschluss: `completeStepsForStage` liest den
      // Plan, den diese Stufe abgenommen hat. Beides faellt oder steht.
      if (candidate) candidate.write()
      run(`UPDATE mission_stages SET state = 'complete', updated_at = ? WHERE mission_id = ? AND stage = ?`,
        nowIso(), mission.id, current.stage)
      run('UPDATE missions SET stall_at = NULL WHERE id = ?', mission.id)
      completeStepsForStage(mission.id, Number(mission.revision) || 1, current.stage, job.id)
    })
    if (candidate?.plan) {
      await trace('mission.plan', {
        missionId: mission.id,
        revision: Number(mission.revision) || 1,
        steps: candidate.plan.steps.length,
      })
    }
    if (stageDefinition(next.stage)?.gate === true) {
      // Die Gate-Marke der Stufe entscheidet, nicht ihr Name. Vorher stand hier
      // `next.stage === 'push'`; die `gate: true` in `stages.mjs` war Deko und
      // eine zweite Gate-Stufe waere als Modelljob eingeordnet worden.
      // Die Push-Stufe ist kein Modelljob mehr: Sie wird ein persistentes
      // Release-Gate. Ohne Repo/Remote bleibt der ehrliche Blocked-Pfad.
      // Der Snapshot selbst laeuft ausserhalb des Locks (runPendingRelease).
      releases.push({ missionId: mission.id })
      advanced.push(mission.id)
      continue
    }
    if (!(await applyBaselineBeforeStage(mission))) continue
    try {
      await enqueueStage(mission, next.stage, next.stepId || null)
      advanced.push(mission.id)
    } catch (error) {
      const fresh = get('SELECT * FROM missions WHERE id = ?', mission.id) || mission
      await blockMission(fresh, next.stage, `Stufe ${next.stage} konnte nicht starten: ${error.message}`)
    }
  }
  return { advanced, releases }
}
