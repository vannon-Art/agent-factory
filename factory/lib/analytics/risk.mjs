// Risikokennzahlen aus echten Zeilen. Zwei Zahlen, zwei Fragen:
//
// - CVaR zum Niveau 0.10 ueber `agent_work_telemetry.quality_score` je Agent:
//   "Wie schlecht sind die schlechtesten zehn Prozent?" Der Mittelwert einer
//   Verteilung ist dafuer blind.
// - Wilson-Untergrenze (z = 1.96, 97,5 % einseitig) aus `completed`/`failed`: "Welche
//   Erfolgsquote ist bei dieser Stichprobe noch plausibel?" Eine Quote von
//   8/10 ist keine 80-%-Aussage.
//
// Beide Werte werden nur berechnet und lesbar gemacht. Keine Produktformel,
// kein Score-Umbau: die gewichtete Summe in `guild/ranking.mjs` bleibt
// unveraendert. Unterhalb der Mindeststichprobe gibt es `null` plus Grund —
// keine erfundene Zahl.
import { all } from '../db.mjs'
import { jobSucceeded } from '../job-ledger.mjs'
// Keine eigene Kopie: `clamp01` hat eine Fassung in `weighting.mjs`.
import { clamp01 } from '../weighting.mjs'

/** Tail-Niveau des CVaR. 0.10 heisst: die schlechtesten zehn Prozent. */
export const CVAR_ALPHA = 0.10

/**
 * Mindeststichprobe, ab der CVaR angezeigt wird: 37. Entscheidung des
 * Eigentuemers vom 11.12.2026 auf Grund des Laufs, der 40 gemischte Zeilen
 * durch den echten Pfad bucht (`factory/tools/cvar-sample-size.mjs`).
 * Ab n=37 bleibt jede weitere
 * Aenderung unter `CVAR_STABILITY_EPSILON = 0.01`.
 *
 * Die frueheren 36 waren zirkulaer: der Lauf reichte `CVAR_MIN_SAMPLES` selbst
 * an `cvarLowerTail` durch, begann also erst bei 36 und konnte nur 36
 * bestaetigen. Eine Schwelle, die sich selbst bestaetigt, ist keine Messung.
 * Deshalb misst `cvarStability` mit `CVAR_STABILITY_MIN_SAMPLES` und liefert
 * `stableFrom` als Ergebnis; 37 ist der kleinste Wert, den dieser Lauf deckt.
 * Eine 32 aus einem Fremdlauf ohne Datei im Repo ist kein Beleg und bleibt es.
 * Aendert sich die Mischung, laeuft das Werkzeug neu — dann gilt die neue Zahl,
 * nicht diese.
 */
export const CVAR_MIN_SAMPLES = 37

/** z der Wilson-Untergrenze (97,5 % einseitig). 1,96, nicht 1,645: konservativ. */
export const WILSON_Z = 1.96

/**
 * Ab welcher Aenderung gilt der Tail als stabil? 0.01 ist eine Setzung, keine
 * Messung: ein Prozentpunkt Sprung im schlechtesten Tail ist die Schwelle, ab
 * der ein neuer Messlauf die Aussage noch verschiebt. Der Wert ist bewusst
 * klein und benannt, damit `cvarStability` und die Doku dieselbe Zahl nennen.
 */
export const CVAR_STABILITY_EPSILON = 0.01

const round4 = (value) => Number(Number(value).toFixed(4))

/**
 * CVaR (Expected Shortfall) der unteren Tail. `tail` ist die Anzahl der
 * betrachteten Zeilen, `value` deren Mittelwert. Liegen weniger als
 * `minSamples` gueltige Werte vor, ist `value` null und `reason` nennt die Zahl.
 */
export function cvarLowerTail(scores, { alpha = CVAR_ALPHA, minSamples = CVAR_MIN_SAMPLES } = {}) {
  const values = (Array.isArray(scores) ? scores : [])
    .filter((value) => value !== null && value !== undefined && value !== '')
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value))
    .sort((a, b) => a - b)
  const n = values.length
  const level = clamp01(alpha) || CVAR_ALPHA
  const minimum = Math.max(1, Math.floor(Number(minSamples) || CVAR_MIN_SAMPLES))
  if (n < minimum) {
    return { value: null, n, tail: 0, alpha: level, minSamples: minimum, reason: `n=${n} < ${minimum}` }
  }
  const tail = Math.max(1, Math.ceil(n * level))
  const worst = values.slice(0, tail)
  const mean = worst.reduce((sum, value) => sum + value, 0) / worst.length
  return { value: round4(clamp01(mean)), n, tail, alpha: level, minSamples: minimum, reason: null }
}

/**
 * Mittelwert ueber **alle** Episoden. Das ist die ehrliche Vergleichsbasis zum
 * CVaR. Ein Mittel nur ueber die Erfolge ist keine Baseline, sondern eine
 * Auswahl: es wirft genau die Faelle weg, die das Risiko ausmachen.
 */
export function meanScore(scores) {
  const values = (Array.isArray(scores) ? scores : [])
    .filter((value) => value !== null && value !== undefined && value !== '')
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value))
  const n = values.length
  if (!n) return { value: null, n: 0, reason: 'keine Messläufe' }
  const mean = values.reduce((sum, value) => sum + value, 0) / n
  return { value: round4(clamp01(mean)), n, reason: null }
}

/**
 * Mittel nur ueber die Erfolge. Diese Funktion existiert fuer den Vergleich,
 * nicht fuer das Ranking: sie zeigt, wie viel eine Baseline-Wahl allein
 * bewegt. `successAt` ist die Schwelle, ab der ein Lauf als Erfolg zaehlt.
 */
export function meanOfSuccesses(scores, { successAt = 0.5 } = {}) {
  const threshold = Number(successAt)
  const values = (Array.isArray(scores) ? scores : [])
    .filter((value) => value !== null && value !== undefined && value !== '')
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value))
  const successes = values.filter((value) => value >= (Number.isFinite(threshold) ? threshold : 0.5))
  if (!successes.length) return { value: null, n: 0, of: values.length, successAt: threshold, reason: 'keine Erfolge in der Stichprobe' }
  const mean = successes.reduce((sum, value) => sum + value, 0) / successes.length
  return { value: round4(clamp01(mean)), n: successes.length, of: values.length, successAt: threshold, reason: null }
}

/**
 * Die Qualitaetskomponente fuer das Ranking. Ueber der Mindeststichprobe gilt
 * der untere Tail (CVaR); darunter der Mittelwert ueber alle Episoden mit
 * benanntem Grund. `null` gibt es nur, wenn gar keine Messung vorliegt.
 */
export function qualityRisk(scores, { alpha = CVAR_ALPHA, minSamples = CVAR_MIN_SAMPLES } = {}) {
  const cvar = cvarLowerTail(scores, { alpha, minSamples })
  const mean = meanScore(scores)
  if (cvar.value !== null) {
    return {
      value: cvar.value, basis: 'cvar', mean: mean.value, n: cvar.n, tail: cvar.tail,
      alpha: cvar.alpha, minSamples: cvar.minSamples, cvar: cvar.value, cvarReason: null, reason: null,
    }
  }
  if (mean.value !== null) {
    return {
      value: mean.value, basis: 'mean_all', mean: mean.value, n: mean.n, tail: 0,
      alpha: cvar.alpha, minSamples: cvar.minSamples, cvar: null, cvarReason: cvar.reason,
      reason: cvar.reason,
    }
  }
  return {
    value: null, basis: 'none', mean: null, n: 0, tail: 0,
    alpha: cvar.alpha, minSamples: cvar.minSamples, cvar: null, cvarReason: cvar.reason,
    reason: cvar.reason,
  }
}

/**
 * Wilson-Untergrenze eines Anteils. `completed` und `failed` sind Zaehler, keine
 * Quoten. Ohne Beobachtung: null plus Grund.
 */
export function wilsonLower(completed, failed, { z = WILSON_Z } = {}) {
  const success = Math.max(0, Number(completed) || 0)
  const failure = Math.max(0, Number(failed) || 0)
  const n = success + failure
  if (!n) return { value: null, n: 0, rate: null, z, reason: 'keine abgeschlossenen oder fehlgeschlagenen Jobs' }
  const rate = success / n
  const zed = Math.max(0, Number(z) || WILSON_Z)
  const denominator = 1 + (zed * zed) / n
  const centre = rate + (zed * zed) / (2 * n)
  const margin = zed * Math.sqrt((rate * (1 - rate)) / n + (zed * zed) / (4 * n * n))
  return {
    value: round4(clamp01((centre - margin) / denominator)),
    n,
    rate: round4(rate),
    z: zed,
    reason: null,
  }
}

/**
 * Eigenes Mindest-n der Stabilitaetsmessung. Bewusst 1 und nicht
 * `CVAR_MIN_SAMPLES`: eine Messung, die erst ab der Schwelle anfaengt, kann nur
 * die Schwelle bestaetigen. `CVAR_MIN_SAMPLES` ist die Mindeststichprobe der
 * Anzeige, nicht die Bedingung, die sie begruendet.
 */
export const CVAR_STABILITY_MIN_SAMPLES = 1

/**
 * Tail-Streuung ueber die wachsende Stichprobe: fuer jedes n der CVaR der
 * ersten n Zeilen und die Aenderung zum vorherigen n. Gemessen wird mit einem
 * eigenen, kleinen Mindest-n (`CVAR_STABILITY_MIN_SAMPLES`), damit `stableFrom`
 * ein Ergebnis ist und keine Voraussetzung. `stableFrom` ist das kleinste n,
 * ab dem jede weitere Aenderung unter `epsilon` bleibt; null, solange die
 * Reihe bis zum Ende schwankt.
 */
export function cvarStability(scores, { epsilon = CVAR_STABILITY_EPSILON, minSamples = CVAR_STABILITY_MIN_SAMPLES } = {}) {
  const list = Array.isArray(scores) ? scores : []
  const limit = Math.max(0, Number(epsilon) || CVAR_STABILITY_EPSILON)
  const rows = []
  let previous = null
  for (let index = 1; index <= list.length; index += 1) {
    const cvar = cvarLowerTail(list.slice(0, index), { minSamples })
    const delta = previous === null || cvar.value === null
      ? null
      : Math.abs(cvar.value - previous)
    if (cvar.value !== null) previous = cvar.value
    rows.push({ n: index, cvar: cvar.value, delta, enough: cvar.value !== null, reason: cvar.reason })
  }
  const measured = rows.filter((row) => row.enough)
  let stableFrom = null
  for (let index = 0; index < measured.length - 1; index += 1) {
    const rest = measured.slice(index)
    // Die Aenderung in das n selbst zaehlt: wer bei n springt, ist nicht ab n stabil.
    if (rest.every((row) => row.delta === null || row.delta < limit)) {
      stableFrom = measured[index].n
      break
    }
  }
  return { rows, measured, stableFrom, epsilon: limit, minSamples }
}

/** Beide Kennzahlen aus bereits gelesenen Zeilen. */
export function riskFromScores({ scores = [], completed = 0, failed = 0 } = {}) {
  return {
    cvar: cvarLowerTail(scores),
    wilson: wilsonLower(completed, failed),
  }
}

/** Erfuellt eine Job-Zeile die Zaehlregel aus `ranking.mjs` (completed)? */
export function countsAsCompleted(job = {}) {
  // Exit und Urteil, nicht nur Exit: ein `verdict: block` bei Exit 0 ist keine
  // gelieferte Arbeit. Die Regel steht in `job-ledger.mjs` (`jobSucceeded`),
  // damit Forum, Ledger, Rollenmodus und diese Zaehlung nicht vier Meinungen
  // ueber denselben Job haben.
  return jobSucceeded(job)
}

/**
 * Erfuellt eine Job-Zeile die Zaehlregel aus `ranking.mjs` (failed)?
 * Ein blockierendes Urteil bleibt hier draussen: es ist ein Befund, kein
 * abgestuerzter Job. Die Zaehlung deckt damit nicht mehr jeden Job ab, und das
 * ist die Aussage — nicht jede Zeile ist entweder Erfolg oder Fehler.
 */
export function countsAsFailed(job = {}) {
  if (job.state === 'failed' || job.state === 'cancelled' || job.state === 'blocked') return true
  return job.state === 'complete' && (Number(job.exit) !== 0 || Boolean(Number(job.contract_error || 0)))
}

/**
 * Dieselben zwei Kennzahlen fuer einen Agenten, direkt aus der DB gelesen:
 * Qualitaet je `agent_id` aus `agent_work_telemetry`, Erfolg/Fehler aus den
 * Jobs seiner Sitzplaetze. Das ist der Pfad fuer eine Einzelabfrage; die
 * Rangliste rechnet dieselben Formeln auf ihren bereits gelesenen Zeilen.
 */
export function agentRisk(agentId) {
  const id = String(agentId || '')
  if (!id) return { agentId: id, scores: 0, completed: 0, failed: 0, cvar: cvarLowerTail([]), wilson: wilsonLower(0, 0) }
  const scores = all(
    'SELECT quality_score FROM agent_work_telemetry WHERE agent_id = ? ORDER BY created_at ASC, id ASC',
    id,
  ).map((row) => Number(row.quality_score))
  // Identitaeten sind global, Jobs gehoeren dem Workspace. Kein Join ueber
  // Dateigrenzen: erst die IDs holen, dann die Jobs des aktuellen Projekts.
  const identityIds = all('SELECT id FROM guild_identities WHERE agent_id = ?', id).map((row) => row.id)
  const jobs = []
  for (let index = 0; index < identityIds.length; index += 400) {
    const part = identityIds.slice(index, index + 400)
    const marks = part.map(() => '?').join(', ')
    jobs.push(...all(
      `SELECT state, exit, status, contract, contract_error
         FROM jobs WHERE guild_identity_id IN (${marks})`,
      ...part,
    ))
  }
  const completed = jobs.filter(countsAsCompleted).length
  const failed = jobs.filter(countsAsFailed).length
  return {
    agentId: id,
    scores: scores.length,
    completed,
    failed,
    cvar: cvarLowerTail(scores),
    quality: qualityRisk(scores),
    wilson: wilsonLower(completed, failed),
  }
}
