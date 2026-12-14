// Eine Wahrheit fuer die Frage "ist das eine Pruefrolle".
//
// Vorher stand die Antwort an drei Stellen und widersprach sich:
//   - `relation/base.mjs` fuehrte neun Rollen (Buchfuehrung der Befunde),
//   - `review-independence.mjs` fuehrte sechs, davon `reviewer` und `auditor`
//     ohne Rollendatei — die Rollen existierten nur in dieser Liste,
//   - `contracts/output.json` fuehrte vier (Pflichtnachweis im Contract).
// Dieselbe Rolle war damit je nach Leser Pruefer oder nicht. Diese Datei ist
// die einzige Quelle; die anderen lesen daraus. Der Drift-Test
// (`factory/test/catalog-drift.mjs`) prueft, dass keine zweite Liste entsteht.
//
// Aufgenommen ist jede Rolle, die fremde Arbeit abnimmt UND eine Rollendatei
// unter `factory/roles/` besitzt. `reviewer` und `auditor` sind entfallen: sie
// hatten nie eine Datei, keinen Sitz und keinen Auftraggeber.
export const REVIEW_ROLES = Object.freeze([
  'crosscheck',
  'red-team',
  'static-analyst',
  'evil-twin',
  'gate',
  'preflight',
  'post-commit',
  'harden',
  'test-agent',
])

export const REVIEW_ROLE_SET = new Set(REVIEW_ROLES)

export function isReviewRole(role) {
  return REVIEW_ROLE_SET.has(String(role || '').trim().toLowerCase())
}
