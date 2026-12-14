// Falsifizierung vor der Abnahme: `evil-twin` (Lillith) liefert `verdict` und
// `findings`. Ein Block ist eine Rueckmeldung, kein Fehlschlag — er kostet eine
// Planrunde, keinen Grabstein.
//
// Zwei Dinge, die hier zusammen gehoeren und vorher auseinanderliefen:
// - Gelesen wird der ganze Baum (`blockingSweep`), nicht nur der Stufenjob.
//   Das Urteil des evil-twin-Kindes ist das Urteil der Stufe. Das Gate zaehlte
//   es, der Replan nicht — die Mission blockte ohne zweite Planrunde.
// - Gezaehlt wird je Revision. Ein neuer Scope bekommt seinen Deckel zurueck;
//   die alte Runde ist nicht die neue.
import { get, run } from '../db.mjs'
import { config, nowIso } from '../store.mjs'
import { trace } from '../trace.mjs'
import { blockingSweep } from './gate.mjs'

// Zwei Runden heisst zwei Replans: die erste Falsifizierung oeffnet Runde 1,
// die zweite Runde 2, die dritte blockt. Name und Zahl sagen dasselbe.
export const MAX_FALSIFICATION_ROUNDS = 2

export function falsificationEnabled() {
  return config.planFalsification !== false
}

// Runden zaehlen ohne Schemawechsel: jede Falsifizierung schreibt genau einen
// Trace-Eintrag mit Mission und Revision. `json_extract` liest das Feld; ein
// LIKE auf Text zaehlte auch eine Mission, deren ID in einem Fehlertext steht.
export function falsificationRounds(missionId, revision) {
  const row = get(
    `SELECT COUNT(*) AS n FROM events
      WHERE type = 'mission.falsification_block'
        AND json_extract(data, '$.missionId') = ?
        AND json_extract(data, '$.revision') = ?`,
    String(missionId),
    Number(revision) || 1,
  )
  return Number(row?.n || 0)
}

// null heisst: niemand blockt, die Stufe darf weiter. Sonst traegt die
// Entscheidung die Runde, die Punkte und ob der Deckel erreicht ist.
export function falsificationDecision(mission, job) {
  const findings = blockingSweep(job)
  if (!findings.length) return null
  const revision = Number(mission.revision) || 1
  const round = falsificationRounds(mission.id, revision) + 1
  const points = findings
    .map((finding) => finding.required_correction || finding.problem)
    .filter(Boolean)
  return {
    findings: findings.length,
    points,
    round,
    max: MAX_FALSIFICATION_ROUNDS,
    revision,
    abort: round > MAX_FALSIFICATION_ROUNDS,
    message: `Falsifizierung nach ${round} Runden offen: ${points.join(' | ')}`.slice(0, 900),
  }
}

// Die offenen Punkte gehen als neue Planungsrunde zurueck. Der Review-Text
// steht bereits in `previous` und damit im naechsten Plan-Prompt; ein zweiter
// Uebergabekanal waere eine zweite Wahrheit. Bei `abort` schreibt nur der
// Aufrufer — der Block gehoert zum Marker, nicht hierher.
export async function recordFalsification(mission, stage, job, decision) {
  await trace('mission.falsification_block', {
    missionId: mission.id,
    revision: decision.revision,
    stage: stage.stage,
    jobId: job.id,
    befunde: decision.findings,
    runde: decision.round,
    max: decision.max,
    weiter: decision.abort ? 'block' : 'replan',
  })
  if (decision.abort) return
  const at = nowIso()
  // Die abgewiesene Planrunde ist nicht angenommen: ihre persistierten
  // Schritte werden verworfen, damit die neue Runde dieselbe Revision neu
  // schreiben kann — sonst blockiert der Persistenz-Guard den besseren Plan
  // und die Pruefstufe liest den verworfenen Stand.
  run('DELETE FROM mission_steps WHERE mission_id = ? AND revision = ?', mission.id, decision.revision)
  run(
    "UPDATE mission_stages SET state = 'pending', job_id = NULL, updated_at = ? WHERE mission_id = ? AND stage = 'plan'",
    at, mission.id,
  )
  run(
    "UPDATE missions SET stage = 'plan', replan_pending = 1, stall_at = NULL, updated_at = ? WHERE id = ? AND state = 'running'",
    nowIso(), mission.id,
  )
}
