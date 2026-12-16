// Messwerkzeug fuer rho_max je Provider. Es behauptet keine Kalibrierung.
//
// Aufruf: node factory/tools/gamma-calibration.mjs [--provider anthropic] [--json]
//
// Ausgabe je Provider: Fallzahl, Schaetzwert, RMSE und ob die Mindestfallzahl
// erreicht ist. Unter `GAMMA_CALIBRATION_MIN_CASES` Faellen ist der Schaetzwert
// `null` und der Grund steht da. `GAMMA_PROVIDER_RHO_MAX` wird von diesem
// Werkzeug NIE geschrieben: ein gemessener Wert wird von Hand eingetragen, mit
// Fallzahl im Kommentar. Bis dahin gilt der Default.
import { all } from '../lib/db.mjs'
import {
  GAMMA_CALIBRATION_MIN_CASES,
  calibrationReport,
} from '../lib/analytics/gamma-calibration.mjs'
import { GAMMA_PROVIDER_RHO_MAX, GAMMA_RHO_MAX } from '../lib/analytics/context-gamma.mjs'

const argv = process.argv.slice(2)
const asJson = argv.includes('--json')
const providerArg = argv.includes('--provider') ? argv[argv.indexOf('--provider') + 1] || '' : ''

const providers = providerArg
  ? [providerArg]
  : all(
    `SELECT DISTINCT j.provider AS provider
       FROM agent_work_telemetry t JOIN jobs j ON j.id = t.job_id
      WHERE j.provider IS NOT NULL AND t.context_atoms NOT IN ('', '[]')
      ORDER BY j.provider`,
  ).map((row) => String(row.provider))

const reports = providers.map((provider) => calibrationReport(provider))
const output = {
  measuredAt: new Date().toISOString().slice(0, 10),
  defaultRhoMax: GAMMA_RHO_MAX,
  minCases: GAMMA_CALIBRATION_MIN_CASES,
  overrides: GAMMA_PROVIDER_RHO_MAX,
  reports,
}

if (asJson) {
  process.stdout.write(`${JSON.stringify(output, null, 2)}\n`)
} else {
  console.log(`rho_max Default ${GAMMA_RHO_MAX} · Mindestfallzahl ${GAMMA_CALIBRATION_MIN_CASES} je Provider`)
  console.log(`Provider-Overrides eingetragen: ${Object.keys(GAMMA_PROVIDER_RHO_MAX).length}`)
  if (!reports.length) console.log('Keine Provider mit gemessenen Abschnitten in der Telemetrie.')
  for (const report of reports) {
    const head = `${report.provider || '(ohne Provider)'}: n=${report.n}`
    if (report.refused) {
      console.log(`${head} — Schaetzwert null (${report.reason})`)
      continue
    }
    console.log(`${head} — rho_max ${report.rhoMax}, RMSE ${report.rmse}, SSE ${report.sse}`)
    console.log(`  Eintrag nur von Hand: { '${report.provider}': ${report.rhoMax} } — Fallzahl ${report.n} im Kommentar nennen.`)
  }
  console.log('Die Tabelle bleibt leer, bis ein Mensch einen gemessenen Wert eintraegt.')
}
