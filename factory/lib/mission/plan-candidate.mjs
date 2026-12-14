// Der Plan-Kandidat einer Stufe: Manager-Contract, Kind-Ergebnisse oder
// mechanischer Split — geprueft hier, geschrieben erst mit dem Abschluss.
// Aus advance.mjs ausgelagert, damit die Datei unter der LOC-Grenze bleibt.
import { all } from '../db.mjs'
import { trace } from '../trace.mjs'
import { loadPlan, planFromContract, planStageJob, validatePlan, writePlan } from './plan.mjs'
import { splitMechanical } from '../atomizer.mjs'

// Der Plan ist ein Vertrag, kein Versprechen: er wird erst uebernommen, wenn
// das Gate der Stufe gruen ist — nicht davor. Der Kandidat wird hier geprueft
// und erst mit dem Stufenabschluss geschrieben (dieselbe Transaktion). Vorher
// stand er schon in `mission_steps`, waehrend die Mission blockiert war.
// Ein ungueltiger Plan blockt nicht die Mission — er wird verworfen und im
// Trace benannt; dann laeuft der alte Pfad weiter (kein stiller Fallback).
export async function planCandidate(mission, stage, job, { mechanical = false } = {}) {
  // Der Plan wird beim Abschluss PERSISTIERT (Audit Missionskette): ohne
  // Zeile in mission_steps las die Pruefstufe nur den fluechtigen Contract.
  // Geschrieben wird weiter erst mit dem Stufenabschluss (Vertrag unten).
  if (stage !== 'plan-review' && stage !== 'plan') return null
  const revision = Number(mission.revision) || 1
  if (loadPlan(mission.id, revision)) return null
  const source = stage === 'plan' ? job : planStageJob(mission)
  // Erst delegiert, dann gelesen: der Plan kommt aus dem Manager-Contract,
  // sonst aus den Kind-Ergebnissen, sonst aus dem mechanischen Split der
  // Runtime. Kein Zug muss Delegation und Plan gleichzeitig liefern.
  const sources = []
  const ownPlan = planFromContract(source)
  if (ownPlan) sources.push(ownPlan)
  if (stage === 'plan' && job) {
    for (const child of all(`SELECT contract FROM jobs WHERE parent_id = ? ORDER BY created_at DESC`, job.id)) {
      const childPlan = planFromContract(child)
      if (childPlan) sources.push(childPlan)
    }
    // Mechanik nur als Rettung (opt-in durch den Aufrufer): im Normalfluss
    // bleibt der Plan die Modell-Formulierung, sonst ersetzte der
    // deterministische Split die feste Sieben-Stufen-Folge.
    if (mechanical) {
      const split = splitMechanical(mission.goal, { context: mission.scope })
      if (split?.ok && split.steps?.length) sources.push({ steps: split.steps })
    }
  }
  for (const plan of sources) {
    const issue = validatePlan(plan)
    if (!issue) {
      return {
        plan,
        write: () => writePlan(mission.id, revision, plan, {
          scope: mission.scope,
          acceptance: mission.acceptance,
          author: source?.role || 'orchestrator',
        }),
      }
    }
    await trace('mission.plan_rejected', {
      missionId: mission.id,
      revision,
      error: String(issue).slice(0, 200),
    })
  }
  // Fehlender Plan degradiert sichtbar statt still (Audit): die Pruefung
  // laeuft ohne Quelle weiter, aber der Trace nennt es.
  await trace('mission.plan_missing', {
    missionId: mission.id, stage, revision,
    jobId: source?.id || job?.id || null,
    role: source?.role || job?.role || null,
  })
  return null
}
