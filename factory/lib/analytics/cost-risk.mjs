// Streuungsadjustierte Kosten. Ein Mittelwert je Job ist blind fuer die Form:
// zehn Laeufe mit 6000 Tokens und fuenf Laeufe mit 0 plus fuenf mit 12000 haben
// denselben Mittelwert, aber nicht dasselbe Risiko. Deshalb:
//
//   K_adj = K_mittel * (1 + lambda_K * CV)
//
// `CV` ist der Variationskoeffizient (Standardabweichung / Mittelwert) der
// Tokens je Job aus `agent_work_telemetry`. `lambda_K = 0.5` ist eine Setzung,
// kein Messwert: sie verdoppelt die Strafe bei CV = 2 nicht, sie macht die
// Streuung nur sichtbar. Wer den Wert kalibriert, aendert diese eine Konstante
// und nennt die Messung.
//
// Die Funktion rechnet nur. Sie liest keine DB und schreibt keinen Score.

/** Gewicht der Streuung. Setzung, keine Messung. */
export const COST_CV_LAMBDA_K = 0.5

/** Nenner des Kostenscores. 12000 Tokens je Job waren die alte feste Skala. */
export const COST_NORM_TOKENS = 12000

/** Unter zwei Messungen gibt es keine Streuung, nur einen Wert. */
export const COST_MIN_SAMPLES = 2

const round4 = (value) => Number(Number(value).toFixed(4))
const roundInt = (value) => Math.round(Number(value) || 0)

function validCosts(values) {
  return (Array.isArray(values) ? values : [])
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value) && value >= 0)
}

/**
 * Variationskoeffizient der per-Versuch-Kosten. `mean = 0` hat keinen
 * sinnvollen Nenner; dann ist CV 0 und der Grund nennt das.
 */
export function coefficientOfVariation(values) {
  const list = validCosts(values)
  const n = list.length
  if (!n) return { value: null, n: 0, mean: 0, sd: 0, reason: 'keine Kostenmessung' }
  const mean = list.reduce((sum, value) => sum + value, 0) / n
  if (!mean) return { value: 0, n, mean: 0, sd: 0, reason: 'Mittelwert 0' }
  // Population-Streuung: die Zeilen sind die betrachtete Grundgesamtheit, nicht
  // eine Stichprobe aus einer groesseren Population. Der Unterschied zu n-1
  // ist bei den hier relevanten n klein und wird nicht als Genauigkeit verkauft.
  const variance = list.reduce((sum, value) => sum + (value - mean) ** 2, 0) / n
  const sd = Math.sqrt(variance)
  return { value: round4(sd / mean), n, mean: round4(mean), sd: round4(sd), reason: null }
}

/**
 * Streuungsadjustierte Kosten je Versuch. Unter `minSamples` bleibt es beim
 * Mittelwert; `basis` und `reason` sagen das, statt eine Streuung zu erfinden.
 */
export function spreadAdjustedCost(values, { lambdaK = COST_CV_LAMBDA_K, minSamples = COST_MIN_SAMPLES } = {}) {
  const list = validCosts(values)
  const minimum = Math.max(1, Math.floor(Number(minSamples) || COST_MIN_SAMPLES))
  const lambda = Math.max(0, Number(lambdaK) || 0)
  const spread = coefficientOfVariation(list)
  const mean = spread.mean
  if (spread.n < minimum) {
    return {
      samples: spread.n, mean, cv: 0, sd: spread.sd, lambdaK: lambda,
      adjusted: mean, basis: spread.n ? 'mean_no_spread' : 'none',
      reason: spread.n ? `n=${spread.n} < ${minimum}` : spread.reason,
    }
  }
  return {
    samples: spread.n, mean, cv: spread.value, sd: spread.sd, lambdaK: lambda,
    adjusted: round4(mean * (1 + lambda * spread.value)), basis: 'spread',
    reason: spread.reason,
  }
}

/** Kostenscore aus adjustierten Kosten. Hoeher ist besser. */
export function costScoreFrom(adjusted, { norm = COST_NORM_TOKENS } = {}) {
  const value = Math.max(0, Number(adjusted) || 0)
  const scale = Math.max(1, Number(norm) || COST_NORM_TOKENS)
  return round4(Math.max(0, Math.min(1, 1 - Math.min(1, value / scale))))
}

/** Ganze Tokens fuer die Anzeige, ohne die Rechnung zu runden. */
export function roundedTokens(value) {
  return roundInt(value)
}
