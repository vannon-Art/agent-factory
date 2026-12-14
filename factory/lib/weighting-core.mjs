// Die browserfaehige Haelfte der Gewichtsdefinition. Keine Imports, kein
// `node:url`, kein `node:fs`, kein Projektpfad.
//
// Warum die Trennung: der Leitstand laedt diese Datei als `/ui/weights.js`.
// Vorher lieferte der Server `weighting.mjs` — und das importiert `store.mjs`,
// das `node:url` und `process.env` beim Laden braucht. Im Bundle blieb davon
// ein leeres Objekt uebrig, und L4 starb beim Start mit
// `(0, ui.fileURLToPath) is not a function`. Ein Panel darf keine Daemon-
// Interna ziehen, nur weil es eine Schwelle anzeigt.
//
// Alles, was eine Projektkonfiguration braucht (Notizgewichte, Prompt-Tiers),
// bleibt in `weighting.mjs`. Beide Dateien zeigen auf dieselbe Tabelle hier,
// damit es weiterhin genau eine Definition gibt.
//
// Jede Skala hat Einheit, Bereich, Neutralwert, Besitzer und Verbraucher.
export const WEIGHT_SCALES = Object.freeze([
  {
    id: 'vector',
    area: 'routing',
    owner: 'model_scores.vector',
    unit: 'rating',
    min: 0,
    max: 1,
    neutral: 0.5,
    consumer: 'vectorScore()',
    meaning: 'Gelernter Qualitaetsvektor je Aufgabe, Provider und Modell; 0.5 ist Unwissen, nicht Mittelmaß.',
  },
  {
    id: 'pool',
    area: 'routing',
    owner: 'provider_models.weight',
    unit: 'preference',
    min: 0,
    max: 10,
    neutral: 1,
    consumer: 'preferenceBonus()',
    meaning: 'Nutzer-Praeferenz. 0 pausiert, 1 ist neutral, 10 ist maximal +0.27 auf einen Score von 0..~1.3.',
  },
  {
    id: 'note',
    area: 'context',
    owner: 'session_notes.weight',
    unit: 'trust',
    min: 0,
    max: 1,
    neutral: 0.5,
    consumer: 'noteScore()',
    meaning: 'Persistente Notiz. Der Digest rankt nach Gewicht, Rezenz und Evidenz statt nur nach Status.',
  },
  {
    id: 'promptTier',
    area: 'prompt',
    owner: 'promptPlan()',
    unit: 'share',
    min: 0,
    max: 1,
    neutral: 0,
    consumer: 'promptPlan()',
    meaning: 'Budgetanteil je Systemprompt-Ebene: P0 Mission/Contract, P1 Rolle, P2 Skills. Board und Session-Kontext laufen nicht ueber promptPlan, sondern ueber sessionDigest-Bytes.',
  },
  {
    id: 'typography',
    area: 'ui',
    owner: 'theme.css',
    unit: 'step',
    min: 400,
    max: 600,
    neutral: 400,
    consumer: '--fw-1..3',
    meaning: 'Schriftschnitt-Stufe. 400 traegt Daten, 500 traegt Labels, 600 traegt Titel; keine Ad-hoc-Werte.',
  },
])

export function clamp(value, min, max, fallback = min) {
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Math.max(min, Math.min(max, number))
}

// Die eine Fassung. `routing-policy` importiert und re-exportiert sie, die drei
// Analytics-Module importieren sie ebenfalls. Nur `NaN` ist 0 — unendliche
// Werte werden geklemmt, weil genau das `Math.min`/`Math.max` bedeuten.
export function clamp01(value) {
  const number = Number(value)
  if (Number.isNaN(number)) return 0
  return Math.max(0, Math.min(1, number))
}

// Einheitliche Pool-Praeferenz. Maximal +0.27, minimal -0.03: ein "10x" gibt
// es nicht, und die UI darf es auch nicht behaupten.
export function preferenceBonus(weight) {
  const normalized = clamp(weight, 0, 10, 1)
  return Number(((normalized - 1) * 0.03).toFixed(4))
}

function formatWeight(weight) {
  return Number.isInteger(weight) ? String(weight) : String(Number(weight.toFixed(2)))
}

export function preferenceLabel(weight) {
  const normalized = clamp(weight, 0, 10, 1)
  const bonus = preferenceBonus(normalized)
  if (normalized <= 0) return { weight: normalized, bonus, label: 'aus', neutral: false, off: true }
  const sign = bonus > 0 ? `+${bonus.toFixed(2)}` : bonus < 0 ? `−${Math.abs(bonus).toFixed(2)}` : 'neutral'
  return {
    weight: normalized,
    bonus,
    label: `${formatWeight(normalized)} · ${sign}`,
    neutral: bonus === 0,
    off: false,
  }
}

// Eine Schwelle ohne Verbraucher ist Doku. Deshalb traegt jeder Eintrag seinen
// echten Verbraucher — oder ausdruecklich `null`. Der 5xx-Pfad in llm.mjs
// eskaliert NICHT nach dieser Regel.
export const ESCALATION = Object.freeze({
  contractRejectRate: { warn: 0.05, escalate: 0.15, fail: 0.3, consumer: 'report-weights + job-ledger (contractValidity)', meaning: 'Anteil Versuche ohne gueltigen Contract (rejected / attempts)' },
  routeRegret: { warn: 0.05, escalate: 0.15, fail: 0.3, consumer: 'report-weights', meaning: '1 - gewaehlter Score / bester Score' },
  contextLossRate: { warn: 0.2, escalate: 0.4, fail: 0.6, consumer: 'report-weights (session.digest)', meaning: 'Verworfene Notizen / alle Notizen im Digest' },
  noteDropHigh: { warn: 1, escalate: 3, fail: 10, consumer: 'report-weights', meaning: 'Verworfene Notizen mit Gewicht >= 0.8' },
  errorPressure: { warn: 0.35, escalate: 0.6, fail: 0.8, consumer: null, meaning: 'Fehlversuche / Versuche eines Modells' },
  contractRetries: { warn: 1, escalate: 2, fail: 3, consumer: null, meaning: 'Format-Korrekturversuche pro Job' },
  promptBudgetUse: { warn: 0.8, escalate: 0.95, fail: 1.01, consumer: 'report-weights', meaning: 'Benutzte Tokens / Budget' },
  qualityDrop: { warn: 0.5, escalate: 0.9, fail: 1.5, consumer: 'analytics/cusum.mjs -> guild/ranking.mjs (qualityControl)', meaning: 'CUSUM S/h nach Qualitaetsabfall' },
})

export function escalationLevel(metric, value) {
  const spec = ESCALATION[metric]
  if (!spec) return 'unknown'
  const number = Number(value)
  if (!Number.isFinite(number)) return 'unknown'
  if (number >= spec.fail) return 'fail'
  if (number >= spec.escalate) return 'escalate'
  if (number >= spec.warn) return 'warn'
  return 'ok'
}
