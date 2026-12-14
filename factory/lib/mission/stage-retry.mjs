import { all, withGlobal } from '../db.mjs'
import { config } from '../store.mjs'
import { safeParse } from '../skills/shared.mjs'

// Stufen-Wiederholung (Audit, Dice-Lauf): ein einzelner fehlgeschlagener
// Stufenjob blockierte die Mission sofort. Die Stufe startet begrenzt neu
// (Konfig `stageRetries`, Default 2), der Zaehler steht in den Retry-Traces
// — kein neuer Zustand, keine Schema-Aenderung, Neustarts zaehlen mit.
export function stageRetryLimit() {
  const raw = Number(config.stageRetries ?? 2)
  return Number.isFinite(raw) ? Math.max(0, Math.min(5, Math.trunc(raw))) : 2
}

export function stageRetryCount(missionId, stage) {
  let count = 0
  // Events sind globaler Bestand — im Workspace-Store der Mission stehen sie nicht.
  for (const row of withGlobal(() => all("SELECT data FROM events WHERE type = 'mission.stage_retry' ORDER BY seq ASC"))) {
    const data = safeParse(row.data, {})
    if (data.missionId === missionId && data.stage === stage) count += 1
  }
  return count
}
