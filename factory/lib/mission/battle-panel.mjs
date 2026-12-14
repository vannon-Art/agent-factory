// Die Besetzung des Battles: eine Stelle fuer Sitze, Sicht und Veto-Recht.
//
// Vorher stand das Panel als literale Fuenferliste in `battle.mjs`, und
// "Team-Lead" war nur ein Wort in einer Anforderung. Ein Veto, das kein Sitz
// aussprechen kann, feuert im echten Lauf nie — dann ist die Regel Doku.
//
// Deshalb sitzen `team-lead` und `department-manager` jetzt selbst im Panel und
// haben ein eigenes Veto-Recht: ihre Ablehnung ist ein Veto, keine Mehrheit.
// Ein Veto ist die Einstimmigkeit dieser beiden Veto-Sitze: rejecten beide,
// ist der Kauf gestoppt; ein einzelner Lead-Reject ist nur eine Nein-Stimme.
// Die Besetzung ist reine Daten; die
// Regeln stehen in `battle-rules.mjs`, die Ausfuehrung in `battle-floor.mjs`.

export const BATTLE_SEATS = Object.freeze([
  Object.freeze({ role: 'thinker', lens: 'Strategie und Zielbild', veto: false }),
  Object.freeze({ role: 'evil-twin', lens: 'Falsifikation und unbelegte Annahmen', veto: false }),
  Object.freeze({ role: 'red-team', lens: 'Risiko, Missbrauch und Nebenwirkungen', veto: false }),
  Object.freeze({ role: 'static-analyst', lens: 'Evidenz, Belege und Konsistenz', veto: false }),
  Object.freeze({ role: 'crosscheck', lens: 'Gegenpruefung und Widersprueche', veto: false }),
  Object.freeze({ role: 'team-lead', lens: 'Abnahme, Zuschnitt und Teamfuehrung', veto: true }),
  Object.freeze({ role: 'department-manager', lens: 'Bereichsschnitt, Ressourcen und Folgelast', veto: true }),
])

/** Sitze als Rollen-Sicht: was Antworten und Stimmen brauchen. */
export const BATTLE_PANEL = Object.freeze(BATTLE_SEATS.map((seat) => Object.freeze({
  role: seat.role,
  lens: seat.lens,
})))

export const BATTLE_PANEL_ROLES = Object.freeze(BATTLE_SEATS.map((seat) => seat.role))

/** Zahl der Sitze. Jeder Sitz gibt genau eine Antwort und eine Stimme. */
export const BATTLE_OF = BATTLE_PANEL.length

/** Sitze mit eigenem Veto-Recht. Nur diese Rollen koennen ein Veto aussprechen. */
export const TEAM_LEAD_ROLES = Object.freeze(
  BATTLE_SEATS.filter((seat) => seat.veto).map((seat) => seat.role),
)

export function hasVetoRight(role) {
  return TEAM_LEAD_ROLES.includes(String(role || ''))
}
