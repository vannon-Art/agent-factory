// Atomizer: mechanische Zerlegung ohne Modell (Mission-Planstufe).
//
// Die Fassade haelt nur die oeffentliche Exportliste; der Koerper liegt nach
// Verantwortung getrennt:
//   `atomizer/config.mjs`     — Grenzen und Stufen.
//   `atomizer/mechanical.mjs` — reine Regeln, kein Modell, keine DB, kein Netz.
//   `atomizer/research.mjs`   — deterministisches Research + Vorpruefung.
//   `atomizer/work-packages.mjs` — granulare Pakete + Lauf-Persistenz.
// Die semantische Schicht (bezahlter Modell-Fallback) wurde entfernt: sie
// hatte keinen Aufrufer ausser dem toten `atomizeGoal`-Pfad der Gilde —
// ein Code-Rest ohne Leser, kein zweiter Weg zur Zerlegung.
export {
  ATOMIZER_MAX_GOAL_CHARS,
  ATOMIZER_MAX_STEPS,
  ATOMIZER_MIN_BUDGET,
  ATOMIZER_STAGE_IDS,
  ATOMIZER_VERSION,
} from './atomizer/config.mjs'

export { splitMechanical } from './atomizer/mechanical.mjs'
export { researchProject, precheckPackage } from './atomizer/research.mjs'
export { buildWorkPackages, atomizeProject, getAtomizeRun } from './atomizer/work-packages.mjs'
