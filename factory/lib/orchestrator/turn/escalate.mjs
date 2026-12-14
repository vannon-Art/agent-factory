// Der Weg aus dem Block fuer einen laufenden Job: ein Einwand oder ein
// Rundenlimit wird ein Battle, kein Grabstein.
//
// Eigene Datei, weil `finish.mjs` die Reihenfolge haelt und nicht die Regeln.
// Ohne Mission gibt es keinen Streit, den ein Panel entscheiden koennte — dann
// bleibt der alte Blockpfad, und das ist der einzige Fall dafuer.
import { trace } from '../../trace.mjs'

// Kein Ergebnis ist kein Abschluss: erst nach oben eskalieren, dann den
// Ausgang schreiben. Das Battle uebernimmt den Streit, aber der Job bleibt
// ein Fehlschlag: er hat kein Ergebnis geliefert. Der Contract-Fehler wird
// geraeumt, damit der Job nicht als `invalid_contract` endet, obwohl das
// Panel laeuft; der Grund steht in `turn.resultFailure`.
export async function escalateResultFailure(turn) {
  if (!turn.resultFailure || turn.battleStarted) return
  const escalated = await escalateForJob(turn, {
    problem: turn.resultFailure,
    findings: [turn.resultFailure],
  })
  if (!escalated) return
  turn.battleStarted = true
  turn.contractError = null
  turn.childFailure = null
  await trace('job.result_escalated', {
    jobId: turn.job.id,
    role: turn.job.role,
    missionId: turn.job.missionId || turn.job.mission_id,
    grund: turn.resultFailure.slice(0, 200),
  })
}

export async function escalateForJob(turn, { problem, findings = [] } = {}) {
  const job = turn.job
  if (!job.missionId && !job.mission_id) return null
  try {
    const { escalateJobToBattle } = await import('../../mission/battle-store.mjs')
    const started = await escalateJobToBattle(job, {
      problem,
      findings,
      resumeStage: job.missionStage || null,
    })
    if (started) {
      await trace('manager.battle_escalation', {
        jobId: job.id,
        role: job.role,
        missionId: job.missionId || job.mission_id,
        problem: String(problem || '').slice(0, 200),
      })
    }
    return started
  } catch (error) {
    // Ein Fehler beim Einordnen darf den Abschluss nicht kaputt machen. Er ist
    // sichtbar, nicht still.
    await trace('manager.battle_escalation_error', { jobId: job.id, fehler: error.message })
    return null
  }
}
