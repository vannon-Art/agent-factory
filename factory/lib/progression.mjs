// Progressionsdomaene: deterministische Ableitung und persistentes Ledger fuer
// Agentenprofile, XP, Level 1-4, Meilensteine, Belegketten und Quellenreferenzen.
// Keine XP fuer Polls, Renderzyklen, Atmosphaere oder Fehler/Abbrueche.
//
// Fassade seit dem Schnitt vom 12.12.2026: gleiche Exportnamen wie vorher,
// Koerper nach Verantwortung in lib/progression/*
// (rules → ledger → snapshot). Kein Aufrufer musste angefasst werden.
export {
  LEVEL_THRESHOLDS_BASE,
  MILESTONE_DEFS,
  XP_RULES,
  calibrateLevelThresholds,
  levelForXp,
} from './progression/rules.mjs'
export { syncProgression } from './progression/ledger.mjs'
export { mintCoins, coinView, XP_PER_COIN } from './progression/coins.mjs'
export { agentProgression, progressionSnapshot } from './progression/snapshot.mjs'
