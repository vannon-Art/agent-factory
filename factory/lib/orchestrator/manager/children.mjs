// Kind-Ergebnisse gegen den Parent: ein Fehlversuch, der spaeter ersetzt
// wurde, ist kein aktueller Abnahmegrund.
import { isFailedJob, isOpenJob } from '../../domain/hierarchy.mjs'
import { blockingFindings } from '../../domain/contract.mjs'
import { directChildren } from '../prompt.mjs'
import { get } from '../../db.mjs'

// Eine Reparatur ist ein spaeterer erfolgreicher Job derselben Rolle unter
// demselben Parent. Der alte Fehlversuch bleibt im Trace sichtbar, zaehlt aber
// nicht mehr als aktueller Abnahmegrund. Ohne diesen Schritt koennte ein
// Manager nach einem fehlgeschlagenen Kind nie wieder "complete" erreichen.
function replacedBySuccess(rows, row) {
  return rows.some((later) =>
    Number(later.rowid) > Number(row.rowid) &&
    later.role === row.role &&
    later.replaces_job_id === row.id &&
    later.state === 'complete' &&
    (later.exit === null || Number(later.exit) === 0),
  )
}

export function effectiveFailures(rows) {
  const failed = rows.filter(isFailedJob)
  return failed.filter((row) => !replacedBySuccess(rows, row))
}

// Offene Kinder: Exit 96 (blocked/partial) heisst "Arbeit offen", nicht
// "gescheitert". Sie duerfen den Parent nicht toeten, muessen aber sichtbar
// bleiben — sonst meldet ein Manager "fertig", obwohl ein Punkt offen ist.
export function effectiveOpen(rows) {
  return rows.filter((row) => isOpenJob(row) && !replacedBySuccess(rows, row))
}

// Ein blockierender Review ist ein Fehlschlag mit Exit 0. `state`/`exit`
// allein sagen darueber nichts aus, deshalb zaehlt das Urteil mit — sonst
// beendet der Parent sich als `complete`, obwohl sein Pruefer `block` sagte.
function blockingChildren(rows) {
  const replaced = new Set(rows.map((row) => String(row.replaces_job_id || '')).filter(Boolean))
  return rows.filter((row) => {
    if (replaced.has(row.id)) return false
    let contract = null
    try { contract = JSON.parse(row.contract || 'null') } catch { contract = null }
    return blockingFindings(contract).length > 0
  })
}

export function childFailureReason(jobId) {
  const rows = directChildren(jobId)
  const failed = effectiveFailures(rows)
  const failedIds = new Set(failed.map((row) => row.id))
  // In plan-review sind blockierende Pruefergebnisse der Zweck der Stufe: sie
  // gehen als Befund in die naechste Planrunde, nicht als Kind-Einwand ins Battle.
  const stage = get('SELECT m.stage FROM jobs j JOIN missions m ON m.id = j.mission_id WHERE j.id = ?', jobId)?.stage || ''
  const blocked = stage === 'plan-review' ? [] : blockingChildren(rows).filter((row) => !failedIds.has(row.id))
  if (!failed.length && !blocked.length) return null
  const parts = []
  if (failed.length) {
    parts.push(`${failed.length} Kind-Job(s) nicht erfolgreich: ${failed.map((row) => `${row.role}:${row.id}/${row.state || row.exit}`).join(', ')}`)
  }
  if (blocked.length) {
    parts.push(`${blocked.length} blockierte Abnahme(n): ${blocked.map((row) => `${row.role}:${row.id}/block`).join(', ')}`)
  }
  return parts.join(' · ')
}

// Der Grund fuer "fertig, aber mit offenem Punkt": kein Fehlschlag, ein
// Wartezustand. Er wird als Warnung am Job geschrieben, nicht als Blockade.
export function openChildReason(jobId) {
  const open = effectiveOpen(directChildren(jobId))
  if (!open.length) return null
  return `${open.length} Kind-Job(s) offen, nicht gescheitert: ${open.map((row) => `${row.role}:${row.id}/${row.state || row.exit}`).join(', ')}`
}
