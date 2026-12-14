// Gate-Politik: die eine Quelle für „fail closed“ und „Warnung erlaubt“.
//
// Regel: Jede Prüfung blockiert. Eine Warnung ist nur für Funktionen erlaubt,
// die ohne Schlüssel, Netz oder Copilot-Features nicht belastbar messbar sind —
// und nur, wenn sie in der Oberfläche sichtbar als „experimentell“ etikettiert
// ist und in `docs/GATE-POLICY.md` steht. Kein stiller Skip, kein `|| true`.
export const EXPERIMENTAL = Object.freeze([
  {
    id: 'bench-live',
    label: 'Live-Benchmark',
    why: 'Braucht echte Provider-Schlüssel und Netz. Ohne beides ist die Zahl nicht belastbar.',
  },
  {
    id: 'e2e-live',
    label: 'Live-Provider-Lauf',
    why: 'Prüft echte Modellantworten. Ein Fixture-Lauf ersetzt diesen Nachweis nicht.',
  },
])

export const EXPERIMENTAL_IDS = Object.freeze(EXPERIMENTAL.map((entry) => entry.id))

export function isExperimental(id) {
  return EXPERIMENTAL_IDS.includes(String(id))
}

// Ein Satz für die Oberfläche: was ist experimentell, was blockiert.
export const GATE_SENTENCE = 'Alle Prüfungen blockieren. Nur als experimentell markierte Funktionen dürfen warnen.'
