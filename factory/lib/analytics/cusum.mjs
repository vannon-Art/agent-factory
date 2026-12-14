// CUSUM fuer Qualitaetsabfall. Eine reine Funktion, kein Timer, keine DB.
//
//   S_t = max(0, S_{t-1} + (mu0 - k - Q_t))
//
// `mu0` ist das Zielniveau, `k` die erlaubte Drift (halbe Toleranz), `h` die
// Alarmgrenze. Nach einem Alarm wird `S` auf 0 gesetzt, damit ein langer
// schlechter Lauf nicht bei jedem Schritt erneut alarmiert. Erholt sich die
// Qualitaet fuer `recoverySamples` Episoden in Folge auf mindestens `mu0`,
// deeskaliert der Zustand.
//
// Die Schwellen sind Setzungen, keine Messungen. Sie stehen hier als benannte
// Konstanten, damit Kalibrierung eine Zahl aendert und nicht die Formel.
//
// Die Stufe kommt aus `weighting.mjs`: derselbe `escalationLevel`, den der
// Report fuer Contract- und Budgetmetriken liest. Es gibt keine zweite Skala.
import { ESCALATION, escalationLevel } from '../weighting.mjs'

/** Zielniveau der Qualitaet. Setzung. */
export const CUSUM_MU0 = 0.75

/** Erlaubte Drift je Episode. Setzung. */
export const CUSUM_K = 0.05

/** Alarmgrenze. Setzung; ein Alarm ist eine Stufe, keine automatische Strafe. */
export const CUSUM_H = 0.5

/** So viele Episoden auf Zielniveau deeskalieren. Setzung. */
export const CUSUM_RECOVERY_SAMPLES = 3

const round4 = (value) => Number(Number(value).toFixed(4))

function finiteValues(values) {
  const list = Array.isArray(values) ? values : []
  return list
    .map((value, index) => ({ index, value: Number(value) }))
    .filter((entry) => Number.isFinite(entry.value))
}

/**
 * CUSUM ueber eine Qualitaetsreihe. `points` hat fuer jede gueltige Episode
 * den Stand nach der Buchung. `alarmAt` und `deescalationAt` sind 1-basierte
 * Positionen in der **gueltigen** Reihe, nicht in der Rohliste.
 */
export function cusumQuality(values, {
  mu0 = CUSUM_MU0,
  k = CUSUM_K,
  h = CUSUM_H,
  recoverySamples = CUSUM_RECOVERY_SAMPLES,
} = {}) {
  const target = Number(mu0)
  const drift = Math.max(0, Number(k) || 0)
  const limit = Math.max(0.000001, Number(h) || CUSUM_H)
  const recoveryLimit = Math.max(1, Math.floor(Number(recoverySamples) || CUSUM_RECOVERY_SAMPLES))
  const list = finiteValues(values)
  if (!list.length) {
    return {
      state: 'no_data', n: 0, points: [], s: 0, peakS: 0, h: limit, mu0: target, k: drift,
      recoverySamples: recoveryLimit, alarms: 0, alarmAt: null, deescalationAt: null,
      ratio: 0, reason: 'keine Qualitaetsmessung',
    }
  }

  let s = 0
  let peakS = 0
  let alarms = 0
  let alarmAt = null
  let deescalationAt = null
  let latched = false
  let recovered = 0
  const points = []

  for (let position = 0; position < list.length; position += 1) {
    const quality = list[position].value
    if (latched) {
      if (quality >= target) recovered += 1
      else recovered = 0
      if (recovered >= recoveryLimit) {
        latched = false
        deescalationAt = deescalationAt === null ? position + 1 : deescalationAt
        recovered = 0
        s = 0
        // Die alte Spitze darf den Level nach der Erholung nicht oben halten.
        peakS = 0
      }
    } else {
      // Rundung je Schritt: 5 * 0.1 ist in Gleitkomma 0.4999999999999999 und
      // wuerde eine Grenze von 0.5 um eine Episodenlaenge verfehlen.
      s = Number(Math.max(0, s + (target - drift - quality)).toFixed(6))
      if (s + 1e-9 >= limit) {
        alarms += 1
        alarmAt = alarmAt === null ? position + 1 : alarmAt
        latched = true
        recovered = 0
        peakS = Math.max(peakS, s)
        s = 0
      } else {
        peakS = Math.max(peakS, s)
      }
    }
    points.push({
      index: position + 1,
      value: round4(quality),
      s: round4(s),
      alarm: latched,
      deescalated: deescalationAt === position + 1,
    })
  }

  const state = deescalationAt !== null && !latched ? 'recovered' : latched ? 'alarm' : 'ok'
  // Nach der Erholung zaehlt der aktuelle Stand, nicht die alte Spitze. Sonst
  // bliebe eine einmal alarmierte Persona fuer immer auf `escalate` stehen.
  const ratio = state === 'alarm'
    ? round4(Math.max(s, peakS) / limit)
    : round4(s / limit)
  return {
    state, n: list.length, points, s: round4(s), peakS: round4(peakS), h: limit,
    mu0: target, k: drift, recoverySamples: recoveryLimit, alarms,
    alarmAt, deescalationAt, ratio, reason: null,
  }
}

/**
 * Eskalationsstufe aus dem CUSUM-Zustand. `qualityDrop` ist der eine Eintrag
 * in `ESCALATION`; die Stufen sind dieselben wie fuer jede andere Metrik.
 */
export function qualityEscalationLevel(result) {
  if (!result || result.state === 'no_data') return 'unknown'
  const limit = Number(result?.h)
  if (!Number.isFinite(limit) || limit <= 0) return 'unknown'
  const ratio = Number.isFinite(Number(result?.ratio)) ? Number(result.ratio) : 0
  return escalationLevel('qualityDrop', ratio)
}

/** Die benannte Schwelle, damit ein Test und die Doku dieselbe Zahl nennen. */
export const QUALITY_DROP_LEVELS = ESCALATION.qualityDrop
