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
// Stufe des Jobs fuer Rollen-Grenzen in den Tool-Definitionen. Kinder erben
// die Mission ueber `mission_id`; fuer Altbestand ohne Bindung laeuft die
// Elternkette mit.''
export function stageForJob(jobOrId) {
  if (!jobOrId) return null
  let current = typeof jobOrId === 'string' ? jobOrId : jobOrId.id
  for (let depth = 0; depth < 8 && current; depth += 1) {
    const job = get('SELECT id, mission_id, parent_id FROM jobs WHERE id = ?', current)
    if (!job) return null
    if (job.mission_id) {
      const mission = get('SELECT stage FROM missions WHERE id = ?', job.mission_id)
      return mission?.stage || null
    }
    current = job.parent_id || null
  }
  return null
}

export function phaseForJob(jobOrId) {
  if (!jobOrId) return null
  const job = typeof jobOrId === 'string'
    ? get('SELECT id, mission_id FROM jobs WHERE id = ?', jobOrId)
    : jobOrId
  if (!job?.mission_id) return null
  const mission = get('SELECT stage FROM missions WHERE id = ?', job.mission_id)
  return phaseForStage(mission?.stage)
}
