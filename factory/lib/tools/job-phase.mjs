// Die Phase eines Jobs kommt aus dem Arbeitsschritt, nicht aus dem Vertrag,
// den ein früherer Versuch hinterlassen hat. Eine Mission trägt ihre aktuelle
// Stufe; nur wenn keine Mission existiert, fällt die Auflösung auf den
// gespeicherten Contract zurück (das bleibt Sache von resolveCapabilities).
import { get } from '../db.mjs'

export const STAGE_PHASES = Object.freeze({
  plan: 'plan',
  'plan-review': 'review',
  implement: 'work',
  'adversarial-review': 'review',
  harden: 'work',
  'final-gate': 'review',
  push: 'review',
})

export function phaseForStage(stage) {
  return STAGE_PHASES[String(stage || '').trim()] || null
}

// Akzeptiert eine Job-Zeile oder eine Job-ID. Eine fehlende Mission ist kein
// Fehler: der Aufrufer fällt dann auf Contract-Phase/Status zurück.
export function phaseForJob(jobOrId) {
  if (!jobOrId) return null
  const job = typeof jobOrId === 'string'
    ? get('SELECT id, mission_id FROM jobs WHERE id = ?', jobOrId)
    : jobOrId
  if (!job?.mission_id) return null
  const mission = get('SELECT stage FROM missions WHERE id = ?', job.mission_id)
  return phaseForStage(mission?.stage)
}
