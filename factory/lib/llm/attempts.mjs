// Buchhaltung eines LLM-Aufrufs: Fehlversuche je Fehlercode und abgelehnte
// Schluessel. Kein Zustand ueber Aufrufe hinweg, keine zweite Wahrheit.
//
// Ein Zaehler je Fehlercode, Budget aus der Tabelle. Vorher lagen zwei getrennte
// Zaehler (`transportFailures`, `limitFailures`) und drei Zahlen (3 Versuche,
// 250 ms, 150 ms) in `llm.mjs` — die Tabelle besitzt beides.
import { keyCount, keyId } from '../router.mjs'
import { trace } from '../trace.mjs'
import { keyRejected, providerDown } from './errors.mjs'
import { attemptBudget, classifyStatus } from './status.mjs'

export function createAttemptBook({ jobId, role }) {
  const attempts = {}
  // Abgelehnte Schluessel dieses Aufrufs (Key-ID -> Status/Body). Kein Zustand
  // ueber Aufrufe hinweg: 401/403 sagen etwas ueber den Schluessel,
  // `keys_busy` sagt etwas ueber das Fenster.
  const rejections = new Map()
  const bump = (rule) => {
    attempts[rule.code] = (attempts[rule.code] || 0) + 1
    return attempts[rule.code]
  }
  const noteTransportFailure = async (route, reason, status, detail = {}, rule = classifyStatus(status)) => {
    const versuch = bump(rule)
    const max = attemptBudget(rule, keyCount(route.providerId))
    await trace('llm.transport_fehler', {
      jobId,
      role,
      provider: route.providerId,
      modell: route.model.id,
      grund: reason,
      status,
      versuch,
      max,
      ...detail,
    })
    if (versuch >= max) {
      throw providerDown(reason, { status, versuche: versuch })
    }
  }
  // Sobald jeder Schluessel des Providers abgelehnt wurde, ist der Cooldown die
  // Folge und nicht die Ursache. Vorher endete ein 401 als `keys_busy (cool:<ms>)`
  // — der Providertext lag nur im Trace, und ein toter Key sah aus wie ein
  // volles RPM-Fenster. Live am 07.12.2026 genau so aufgetreten.
  // `requireAll: false` fuer den Cooldown-Fall: wenn gar kein Key mehr greift,
  // ist eine vorhandene Ablehnung die bessere Auskunft als "Fenster voll" —
  // sonst verliert eine Mischung aus 429 und 401 die Auth-Aussage.
  const rejectionFor = (route, { requireAll = true } = {}) => {
    const total = keyCount(route.providerId)
    if (!total) return null
    let last = null
    let found = 0
    for (let i = 0; i < total; i += 1) {
      const entry = rejections.get(keyId(route.providerId, i))
      if (entry) { found += 1; last = entry } else if (requireAll) return null
    }
    if (!found) return null
    return keyRejected(last.status, last.body, `${route.providerId}/${route.model.id}`)
  }
  return {
    bump,
    noteTransportFailure,
    rejectionFor,
    noteRejection: (key, entry) => rejections.set(key, entry),
  }
}
