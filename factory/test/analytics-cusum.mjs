// Abnahme: CUSUM als reine Funktion. Alarm nach n Episoden, Deeskalation nach
// m erholten Episoden, kein erneuter Alarm ohne neue Drift, kein Lauf ohne
// Ende. Die Stufe kommt aus derselben `ESCALATION`-Skala wie der Report.
import path from 'node:path'
import { mkdtempSync, rmSync } from 'node:fs'
import os from 'node:os'

const TMP = mkdtempSync(path.join(os.tmpdir(), 'factory-cusum-'))
process.env.FACTORY_DATA_DIR = TMP
process.env.FACTORY_DB = path.join(TMP, 'cusum.db')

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
  CUSUM_H,
  CUSUM_K,
  CUSUM_MU0,
  CUSUM_RECOVERY_SAMPLES,
  QUALITY_DROP_LEVELS,
  cusumQuality,
  qualityEscalationLevel,
} = await import('../lib/analytics/cusum.mjs')
const { ESCALATION } = await import('../lib/weighting.mjs')
const { closeDb } = await import('../lib/db.mjs')

// 0.9 haelt S auf 0. Ab dem ersten 0.6 steigt S um 0.1 je Episode; nach fuenf
// Episoden ist die Grenze 0.5 erreicht. Danach drei Episoden auf Zielniveau.
const SERIES = [0.9, 0.6, 0.6, 0.6, 0.6, 0.6, 0.8, 0.8, 0.8]

try {
  ok('cusum.constants_named', CUSUM_MU0 === 0.75 && CUSUM_K === 0.05 && CUSUM_H === 0.5 && CUSUM_RECOVERY_SAMPLES === 3,
    `mu0=${CUSUM_MU0}, k=${CUSUM_K}, h=${CUSUM_H}, recovery=${CUSUM_RECOVERY_SAMPLES}`)
  const run = cusumQuality(SERIES)
  ok('cusum.alarm_after_n', run.alarmAt === 6 && run.alarms === 1,
    `alarmAt=${run.alarmAt}, alarms=${run.alarms}`)
  ok('cusum.deescalation_after_m', run.deescalationAt === 9 && run.state === 'recovered',
    `deescalationAt=${run.deescalationAt}, state=${run.state}`)
  ok('cusum.recovered_level_ok', qualityEscalationLevel(run) === 'ok',
    `level=${qualityEscalationLevel(run)}, s=${run.s}, peak=${run.peakS}`)
  ok('cusum.no_endless_loop', run.points.length === SERIES.length && Number.isFinite(run.s) && Number.isFinite(run.peakS),
    `punkte=${run.points.length}`)
  ok('cusum.reset_after_alarm', run.points[5].alarm === true && run.points[5].s === 0,
    JSON.stringify(run.points[5]))
  ok('cusum.level_at_alarm', qualityEscalationLevel({ h: 0.5, ratio: 1 }) === 'escalate' &&
    qualityEscalationLevel({ h: 0.5, ratio: 0.2 }) === 'ok' &&
    qualityEscalationLevel({ h: 0.5, ratio: 2 }) === 'fail',
    'ok < warn < escalate < fail')
  ok('cusum.level_uses_escalation_table', QUALITY_DROP_LEVELS === ESCALATION.qualityDrop &&
    ESCALATION.qualityDrop.consumer.includes('cusum'),
    ESCALATION.qualityDrop.consumer)
  const noData = cusumQuality([])
  ok('cusum.no_data', noData.state === 'no_data' && noData.alarmAt === null &&
    qualityEscalationLevel(noData) === 'unknown', noData.reason)
  const flat = cusumQuality(Array(20).fill(0.9))
  ok('cusum.good_run_quiet', flat.alarms === 0 && flat.state === 'ok' && flat.points.length === 20,
    `alarms=${flat.alarms}`)
  const oneAlarm = cusumQuality([0.6, 0.6, 0.6, 0.6, 0.6, 0.8, 0.8, 0.8, 0.9, 0.9])
  ok('cusum.no_repeat_alarm_without_drift', oneAlarm.alarms === 1,
    `alarms=${oneAlarm.alarms}`)
} finally {
  closeDb()
  // Aufraeumen: der Temp-Ordner dieser Suite hat nach dem Lauf keinen Wert;
  // ein Fehler beim Loeschen darf den Befund nicht verdecken.
  try { rmSync(TMP, { recursive: true, force: true }) } catch {}
}

console.log(`analytics-cusum: ${checks} Pruefungen, ${failed} Fehler`)
process.exitCode = failed ? 1 : 0
