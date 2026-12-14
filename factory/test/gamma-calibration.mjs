// Abnahme des Kalibrierwerkzeugs: Schaetzung aus echten Zeilen, Verweigerung
// unter der Mindestfallzahl, und die Override-Tabelle bleibt leer.
//
// Die Zeilen fuer den DB-Pfad entstehen durch dieselbe Buchung wie im Betrieb
// (`recordAgentWorkTelemetry`) mit synthetischen Jobs. Die Genauigkeit des
// Schaetzers wird an konstruierten Faellen geprueft, deren Zielwert exakt aus
// der Formel kommt — nicht an einem Wunschergebnis.
import path from 'node:path'
import { mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'

const TMP = mkdtempSync(path.join(os.tmpdir(), 'factory-gcal-'))
process.env.FACTORY_DATA_DIR = TMP
process.env.FACTORY_DB = path.join(TMP, 'gcal.db')

let checks = 0
let failed = 0
const ok = (name, condition, detail = '') => {
  checks += 1
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

const {
  GAMMA_CALIBRATION_MIN_CASES,
  estimateRhoMax,
  predictGamma,
  collectGammaCases,
  calibrationReport,
} = await import('../lib/analytics/gamma-calibration.mjs')
const { GAMMA_PROVIDER_RHO_MAX, GAMMA_RHO_MAX } = await import('../lib/analytics/context-gamma.mjs')
const { run, closeDb } = await import('../lib/db.mjs')
const { recordAgentWorkTelemetry } = await import('../lib/skill-telemetry.mjs')

const ATOMS = [{ atom_id: 'a1', position_x: 0.5, format_flags: { whitespace: 'none', casing: 'none' }, priority: 1, found: true }]
const cases = (count, rhoMax) => Array.from({ length: count }, (_, index) => ({
  provider: 'prov-a',
  quality: predictGamma(ATOMS, rhoMax),
  atoms: ATOMS,
  index,
}))

const now = new Date().toISOString()

try {
  ok('gcal.min_cases_named', GAMMA_CALIBRATION_MIN_CASES === 30, `minCases=${GAMMA_CALIBRATION_MIN_CASES}`)
  ok('gcal.overrides_stay_empty', Object.keys(GAMMA_PROVIDER_RHO_MAX).length === 0, 'keine erfundene Kalibrierung')
  ok('gcal.default_untouched', GAMMA_RHO_MAX === 0.03)

  const refused = estimateRhoMax(cases(GAMMA_CALIBRATION_MIN_CASES - 1, 0.05))
  ok('gcal.refuses_below_min', refused.refused === true && refused.rhoMax === null && /n=29/.test(refused.reason || ''), refused.reason)

  const fit = estimateRhoMax(cases(40, 0.05))
  ok('gcal.recovers_known_rho', fit.refused === false && Math.abs(fit.rhoMax - 0.05) <= 0.002 && fit.rmse < 0.002,
    `rho=${fit.rhoMax}, rmse=${fit.rmse}, n=${fit.n}`)
  const fitHigh = estimateRhoMax(cases(40, 0.12))
  ok('gcal.recovers_second_value', Math.abs(fitHigh.rhoMax - 0.12) <= 0.002, `rho=${fitHigh.rhoMax}`)

  const flat = estimateRhoMax(Array.from({ length: 30 }, (_, index) => ({
    provider: 'prov-a', quality: 1, atoms: [], index,
  })))
  ok('gcal.no_atoms_is_no_case', flat.refused === true && flat.n === 0, flat.reason)

  // --- echter Pfad: Jobs + Buchung, Provider aus der Job-Zeile -------------
  run("INSERT INTO agents (id, role, owner, state, jobs, tokens, created_at) VALUES ('ag-gcal', 'editor', 'test', 'active', 0, 0, ?)", now)
  const casesFromDb = 30
  for (let index = 0; index < casesFromDb; index += 1) {
    const jobId = `gcal-job-${index}`
    run("INSERT INTO jobs (id, role, task, provider, model, state, status, exit, created_at) VALUES (?, 'editor', 'Auftrag', 'prov-a', 'm1', 'complete', 'complete', 0, ?)", jobId, now)
    const good = index % 5 !== 0
    recordAgentWorkTelemetry({
      id: jobId, agent_id: 'ag-gcal', role: 'editor', job_kind: 'work',
      state: good ? 'complete' : 'blocked', status: good ? 'complete' : 'blocked',
      exit: good ? 0 : 96,
      task: 'Auftrag mit Nachweis in factory/lib/analytics/context-gamma.mjs.',
      started_at: now, finished_at: now, created_at: now,
      contract: JSON.stringify(good
        ? { role: 'editor', status: 'complete', summary: 'ok', evidence: ['factory/lib/analytics/context-gamma.mjs:1', 'npm run test'] }
        : {}),
      contextSections: {
        sections: ATOMS,
        gamma: { value: predictGamma(ATOMS, 0.05), atoms: 1, located: 1, missing: 0, rhoMax: 0.05, reason: null },
      },
    }, { agentId: 'ag-gcal' })
  }
  const collected = collectGammaCases('prov-a')
  ok('gcal.collects_real_rows', collected.length === casesFromDb && collected.every((entry) => entry.provider === 'prov-a' && entry.atoms.length === 1),
    `${collected.length} Faelle`)
  const report = calibrationReport('prov-a')
  ok('gcal.report_from_rows', report.refused === false && Number.isFinite(report.rhoMax) && report.n === casesFromDb,
    `rho=${report.rhoMax}, rmse=${report.rmse}`)
  ok('gcal.report_unknown_provider', calibrationReport('gibtsnicht').refused === true)
  ok('gcal.table_after_run_empty', Object.keys(GAMMA_PROVIDER_RHO_MAX).length === 0)
} finally {
  closeDb()
  // Testaufbau: Fehler absichtlich ignoriert
  try { rmSync(TMP, { recursive: true, force: true }) } catch {}
}

console.log(`gamma-calibration: ${checks} Pruefungen, ${failed} Fehler`)
process.exitCode = failed ? 1 : 0
