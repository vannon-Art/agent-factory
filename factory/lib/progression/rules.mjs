// Die Regeln der Progressionsdomaene: XP-Werte, Levelschwellen, Meilensteine
// und die reine Ableitung von Level und Kalibrierung. Keine DB, kein Netz —
// die Sätze hier sind der Vertrag, den Test und UI lesen.

export const XP_RULES = Object.freeze({
  job_success: Object.freeze({ xp: 25, label: 'Auftrag sauber abgeschlossen' }),
  job_verified_bonus: Object.freeze({ xp: 5, label: 'Valider Contract & Output-Nachweis' }),
  job_warn: Object.freeze({ xp: 10, label: 'Abschluss mit Warnungen (complete_with_errors)' }),
  clean_delegation: Object.freeze({ xp: 15, label: 'Saubere Delegation an Kind-Auftrag' }),
  receipt_chain_complete: Object.freeze({ xp: 12, label: 'Vollstaendige Belegkette durchlaufen' }),
  ping_answered: Object.freeze({ xp: 8, label: 'Offener Ping beantwortet' }),
  mission_stage_verified: Object.freeze({ xp: 20, label: 'Nachgewiesene Mission-Stufe abgeschlossen' }),
  job_failed: Object.freeze({ xp: 0, label: 'Fehlgeschlagen — Aktivitaet ohne Erfolgs-XP' }),
  job_cancelled: Object.freeze({ xp: 0, label: 'Abgebrochen — Aktivitaet ohne Erfolgs-XP' }),
  job_blocked: Object.freeze({ xp: 0, label: 'Blockiert — Aktivitaet ohne Erfolgs-XP' }),
})

export const LEVEL_THRESHOLDS_BASE = Object.freeze([0, 40, 140, 320])

export const MILESTONE_DEFS = Object.freeze([
  { id: 'first_clean_job', label: 'Erster sauberer Abschluss', test: (s) => s.cleanJobs >= 1 },
  { id: 'clean_delegation', label: 'Saubere Delegation', test: (s) => s.delegations >= 1 },
  { id: 'full_receipt_chain', label: 'Vollstaendige Belegkette', test: (s) => s.receiptChains >= 1 },
  { id: 'mission_contributor', label: 'Missions-Stufe bewiesen', test: (s) => s.missionStages >= 1 },
  { id: 'streak_three', label: '3 saubere Abschluesse', test: (s) => s.cleanJobs >= 3 },
  { id: 'veteran_ten', label: '10 bewiesene Beitraege', test: (s) => s.cleanJobs + s.delegations + s.missionStages >= 10 },
])

// Kein zweites `safeParse`: die eine Fassung steht in `skills/shared.mjs`. Die
// dortige Datei hat keine Importe, also entsteht keine Kante zurueck und kein
// Zyklus. Der Re-Export haelt die Aufrufer in `snapshot.mjs` und `ledger.mjs`
// unveraendert.
export { safeParse } from '../skills/shared.mjs'

export function calibrateLevelThresholds(historyStats = {}) {
  const sampleJobs = Number(historyStats.sampleJobs || 0)
  const medianRoleXp = Number(historyStats.medianRoleXp || 0)
  if (sampleJobs < 12 || medianRoleXp <= 0) {
    return {
      thresholds: [...LEVEL_THRESHOLDS_BASE],
      basis: sampleJobs > 0 ? 'calibrated_baseline' : 'default_baseline',
      sampleJobs,
      medianRoleXp,
    }
  }
  // Skaliert Level 2-4 moderat am historischen Rollen-Median, ohne unter sinnvolle Mindestgrenzen zu fallen.
  const l2 = Math.max(30, Math.min(90, Math.round(medianRoleXp * 0.85)))
  const l3 = Math.max(l2 + 70, Math.min(280, Math.round(medianRoleXp * 2.4)))
  const l4 = Math.max(l3 + 120, Math.min(600, Math.round(medianRoleXp * 4.8)))
  return {
    thresholds: [0, l2, l3, l4],
    basis: 'history_median_calibrated',
    sampleJobs,
    medianRoleXp,
  }
}

export function levelForXp(xp, thresholds = LEVEL_THRESHOLDS_BASE) {
  const n = Math.max(0, Number(xp) || 0)
  const [t1, t2, t3, t4] = thresholds
  if (n >= t4) {
    return { level: 4, currentFloor: t4, nextThreshold: null, progressPct: 100 }
  }
  if (n >= t3) {
    return {
      level: 3,
      currentFloor: t3,
      nextThreshold: t4,
      progressPct: Math.min(99, Math.round(((n - t3) / Math.max(1, t4 - t3)) * 100)),
    }
  }
  if (n >= t2) {
    return {
      level: 2,
      currentFloor: t2,
      nextThreshold: t3,
      progressPct: Math.min(99, Math.round(((n - t2) / Math.max(1, t3 - t2)) * 100)),
    }
  }
  return {
    level: 1,
    currentFloor: t1,
    nextThreshold: t2,
    progressPct: Math.min(99, Math.round((n / Math.max(1, t2)) * 100)),
  }
}
