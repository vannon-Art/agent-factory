// Gamma-Kalibrierung als Werkzeug, nicht als Zahl.
//
// Die Formel in `context-gamma.mjs` hat einen freien Parameter: rho_max. Der
// Default 0.03 ist eine Setzung. Dieses Modul schaetzt rho_max aus echten
// Prompt-Faellen (Abschnitte je Job plus gebuchte Qualitaet) und verweigert die
// Schaetzung unterhalb einer benannten Mindestfallzahl. Es schreibt NICHTS in
// `GAMMA_PROVIDER_RHO_MAX`: die Tabelle bleibt leer, solange niemand einen
// gemessenen Wert je Provider eintraegt.
//
// Modell der Schaetzung (eine Annahme, ausgesprochen): Gamma ist ein Mass fuer
// die Guete des Kontexts, also wird rho_max so gewaehlt, dass Gamma den
// gebuchten `quality_score` je Fall am besten trifft (kleinste
// Fehlerquadratsumme ueber einem festen Raster). Das ist eine Kalibrierung
// gegen beobachtete Qualitaet, keine Kausalaussage.
import { all, mapStores, withGlobal } from '../db.mjs'
import { rho, tau } from './context-gamma.mjs'
// Keine eigene Kopie: `clamp01` hat eine Fassung in `weighting.mjs`.
import { clamp01 } from '../weighting.mjs'

/**
 * Mindestfallzahl je Provider. Unter 30 Faellen ist ein einzelner Ausreisser
 * im Tail schon ein Drittel der Stichprobe; die Zahl ist eine Setzung, damit
 * das Werkzeug nicht mit drei Zeilen eine Kalibrierung behauptet.
 */
export const GAMMA_CALIBRATION_MIN_CASES = 30

/** Suchraster fuer rho_max. 0.2 ist die Obergrenze, nicht ein Zielwert. */
export const GAMMA_CALIBRATION_GRID = Object.freeze({ min: 0, max: 0.2, step: 0.001 })

const round6 = (value) => Number(Number(value).toFixed(6))

/** Gamma, das die Formel fuer diese Abschnitte bei diesem rho_max liefert. */
export function predictGamma(atoms = [], rhoMax = 0) {
  const list = Array.isArray(atoms) ? atoms : []
  let sum = 0
  for (const atom of list) {
    const x = Number(atom?.position_x)
    if (!Number.isFinite(x) || atom?.found === false) continue
    const priority = Number.isFinite(Number(atom?.priority)) ? Number(atom.priority) : 1
    sum += priority * rho(x, rhoMax) * tau(atom?.format_flags)
  }
  return Math.exp(-sum)
}

/**
 * Kleinste Fehlerquadratsumme zwischen vorhergesagtem Gamma und gebuchter
 * Qualitaet. Ergebnis: rho_max, rmse und die Fallzahl. Unter `minCases` gibt es
 * `refused: true` und `rhoMax: null` — keine Zahl aus zu wenig Zeilen.
 */
export function estimateRhoMax(cases = [], { minCases = GAMMA_CALIBRATION_MIN_CASES, grid = GAMMA_CALIBRATION_GRID } = {}) {
  const usable = (Array.isArray(cases) ? cases : []).filter((entry) => {
    const atoms = Array.isArray(entry?.atoms) ? entry.atoms : []
    const located = atoms.filter((atom) => atom && atom.found !== false && Number.isFinite(Number(atom.position_x)))
    return located.length > 0 && Number.isFinite(Number(entry?.quality))
  })
  const n = usable.length
  const minimum = Math.max(1, Number(minCases) || GAMMA_CALIBRATION_MIN_CASES)
  if (n < minimum) {
    return { rhoMax: null, n, minCases: minimum, sse: null, rmse: null, refused: true, reason: `n=${n} < ${minimum}` }
  }
  const min = Number(grid?.min) || 0
  const max = Math.max(min, Number(grid?.max) || 0.2)
  const step = Math.max(0.000001, Number(grid?.step) || 0.001)
  let best = { rhoMax: min, sse: Infinity }
  for (let value = min; value <= max + step / 2; value += step) {
    let sse = 0
    for (const entry of usable) {
      const predicted = predictGamma(entry.atoms, value)
      const target = clamp01(entry.quality)
      sse += (predicted - target) ** 2
    }
    if (sse < best.sse) best = { rhoMax: round6(value), sse }
  }
  return {
    rhoMax: best.rhoMax,
    n,
    minCases: minimum,
    sse: round6(best.sse),
    rmse: round6(Math.sqrt(best.sse / n)),
    refused: false,
    reason: null,
  }
}

function parseAtoms(value) {
  if (Array.isArray(value)) return value
  if (typeof value !== 'string' || !value.trim()) return []
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

/**
 * Faelle aus echten Zeilen: Abschnitte, Qualitaet und Provider des Jobs. Ohne
 * Provider gibt es keinen Provider-Override, deshalb ist er Pflicht.
 */
export function collectGammaCases(provider = '') {
  // Telemetrie ist global, jobs liegen je Workspace im eigenen Store: ein
  // SQL-JOIN über die Schichtgrenze lieferte still 0 Zeilen. Provider je
  // Store lesen und die Telemetrie im Speicher verbinden.
  const providerByJob = new Map()
  for (const hit of mapStores(() => all(
    `SELECT id, provider FROM jobs WHERE provider IS NOT NULL`,
  ))) {
    for (const job of Array.isArray(hit.value) ? hit.value : []) providerByJob.set(job.id, job.provider)
  }
  const rows = withGlobal(() => all(
    `SELECT job_id, context_atoms, quality_score
       FROM agent_work_telemetry
      WHERE context_atoms NOT IN ('', '[]')`,
  )).flatMap((entry) => {
    const jobProvider = providerByJob.get(entry.job_id)
    if (!jobProvider) return []
    return [{ context_atoms: entry.context_atoms, quality_score: entry.quality_score, provider: jobProvider }]
  })
  const wanted = String(provider || '').toLowerCase()
  return rows
    .filter((row) => !wanted || String(row.provider || '').toLowerCase() === wanted)
    .map((row) => ({
      provider: String(row.provider || ''),
      quality: Number(row.quality_score),
      atoms: parseAtoms(row.context_atoms),
    }))
}

/** Fertiger Bericht fuer einen Provider (oder alle, wenn leer). */
export function calibrationReport(provider = '') {
  return { provider: String(provider || ''), ...estimateRhoMax(collectGammaCases(provider)) }
}
