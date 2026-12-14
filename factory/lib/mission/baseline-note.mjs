// Die gepruefte Basis als Prompt-Zeile und ihr Meta-Schluessel. Eigene Datei,
// weil `stages.mjs` sie liest: die Pruefung selbst zieht Marker und Trace nach
// sich, und dieser Import waere ein Zyklus.
import { get } from '../db.mjs'

export const BASELINE_KEY = (missionId) => `mission.baseline.${missionId}`

export function readBaseline(missionId) {
  const row = get('SELECT value FROM meta WHERE key = ?', BASELINE_KEY(String(missionId || '')))
  if (!row?.value) return null
  try {
    const parsed = JSON.parse(row.value)
    return parsed && typeof parsed === 'object' ? parsed : null
  } catch {
    return null
  }
}

// Der Prompt der naechsten Phase traegt die gepruefte Basis. Ohne diesen Satz
// arbeitet das Modell auf einem Stand, den niemand genannt hat.
export function baselineNote(missionId) {
  const stored = readBaseline(missionId)
  if (!stored?.commit) return ''
  const files = Array.isArray(stored.files) && stored.files.length
    ? ` Betroffene Dateien: ${stored.files.slice(0, 10).join(', ')}${stored.files.length > 10 ? ' …' : ''}.`
    : ''
  return `GEPRUEFTE BASIS: origin/${stored.branch || 'main'} @ ${String(stored.commit).slice(0, 12)} (geprueft ${stored.at}).${files}`
}
