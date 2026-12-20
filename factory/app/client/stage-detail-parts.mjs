// Gebuendelte Leerzeile der Detailakte: fehlende Sektionen stehen in einem
// Satz statt als sechs einzelne Betauerzeilen. Rein und testbar.
const has = (value) => Boolean(value)

export function emptyPartsFor({ job = null, provider = null, runEffort = null, errorInfo = null, deliverable = null, message = null } = {}) {
  const parts = []
  if (!has(job)) parts.push('Job')
  if (!has(provider)) parts.push('Provider')
  if (!has(runEffort)) parts.push('Laufdauer')
  if (!has(errorInfo) || !errorInfo.hasError) parts.push('Fehler')
  if (!has(deliverable)) parts.push('Lieferung')
  if (!has(message)) parts.push('Nachricht')
  return parts
}
