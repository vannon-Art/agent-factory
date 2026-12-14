// Der Weg aus dem Block fuer einen laufenden Job: ein Einwand oder ein
// Rundenlimit wird ein Battle, kein Grabstein.
//
// Eigene Datei, weil `finish.mjs` die Reihenfolge haelt und nicht die Regeln.
// Ohne Mission gibt es keinen Streit, den ein Panel entscheiden koennte — dann
// bleibt der alte Blockpfad, und das ist der einzige Fall dafuer.
import { trace } from '../../trace.mjs'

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
