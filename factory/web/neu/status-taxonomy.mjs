// Status-Taxonomie (Phase 1 des Factory-UI-Plans): Eine ehrliche
// Abbildung von Runtime-Zuständen auf Anzeige-Klassen. Blockiert ist
// nicht Fehler, langsam ist nicht tot, fertig ist in der Liste erst
// einmal nur fertig — geprüft ist es erst mit Evidenz aus dem
// Job-Detail. Diese Datei ist pur (kein React, kein DOM), damit
// Tests und alle Ansichten dieselbe Wahrheit lesen.
export const ACTIVE_STATES = new Set(['running', 'claimed'])
export const WAITING_STATES = new Set(['queued', 'waiting'])

export function jobGroupState(state) {
  const value = String(state || '')
  if (ACTIVE_STATES.has(value)) return 'laeuft'
  if (WAITING_STATES.has(value)) return 'wartet'
  if (value === 'blocked') return 'blockiert'
  if (value === 'complete' || value === 'done') return 'fertig'
  if (value === 'failed' || value === 'cancelled' || value === 'complete_with_errors') return 'fehler'
  return 'sonstig'
}

function ageSeconds(job, nowMs) {
  const stamp = job?.lastActivityAt || job?.startedAt || job?.createdAt || null
  if (!stamp) return null
  const at = Date.parse(stamp)
  if (!Number.isFinite(at)) return null
  return Math.max(0, Math.floor((nowMs - at) / 1000))
}

function duration(seconds) {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return 'unbekannt'
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return mins > 0 ? `${mins}:${String(secs).padStart(2, '0')}` : `${secs}s`
}

export function jobStatusTaxonomy(job, nowMs = Date.now()) {
  const state = String(job?.state || '')
  const group = jobGroupState(state)
  const age = ageSeconds(job, nowMs)
  if (group === 'wartet') {
    return { kind: 'waiting', label: 'Wartend', tone: 'wait', symbol: '⏳', detail: age !== null ? `seit ${duration(age)}` : 'Zeit unbekannt' }
  }
  if (group === 'laeuft') {
    // Veraltet-getrennt nur mit echter Aktivitätszeit: Ohne
    // lastActivityAt ist "seit Start" kein Beweis für Stillstand.
    if (job?.lastActivityAt && age !== null && age > 120) {
      return { kind: 'stale', label: 'Veraltet-getrennt', tone: '', symbol: '◌', detail: `Letzte Aktivität vor ${duration(age)}` }
    }
    return { kind: 'running', label: 'Läuft', tone: 'run', symbol: '▸', detail: age !== null ? `läuft seit ${duration(age)}` : 'Startzeit unbekannt' }
  }
  if (group === 'blockiert') {
    return {
      kind: 'blocked', label: 'Blockiert', tone: 'wait', symbol: '⚠',
      detail: job?.error ? `Grund: ${String(job.error).slice(0, 160)}` : 'Grund unbekannt',
    }
  }
  if (group === 'fehler') {
    return {
      kind: 'error',
      label: state === 'cancelled' ? 'Abgebrochen' : 'Fehler',
      tone: 'bad', symbol: '✗',
      detail: job?.error ? `Ursache: ${String(job.error).slice(0, 160)}` : 'Ursache unbekannt',
    }
  }
  if (group === 'fertig') {
    const evidence = job?.evidenceCount ?? job?.contract?.evidence?.length ?? null
    if (typeof evidence === 'number' && evidence > 0) {
      return { kind: 'done-verified', label: 'Fertig-geprüft', tone: 'ok', symbol: '✓', detail: `${evidence} Beleg${evidence === 1 ? '' : 'e'}` }
    }
    return { kind: 'done-unverified', label: 'Fertig-unverifiziert', tone: '', symbol: '✓', detail: 'Evidenz steht im Job-Detail' }
  }
  return { kind: 'unknown', label: 'Unbekannt', tone: '', symbol: '?', detail: state ? `Zustand: ${state}` : 'Kein Zustand gemeldet' }
}
