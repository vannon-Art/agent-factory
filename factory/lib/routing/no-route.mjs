// Warum kein Kandidat? Ein Fehlschlag ohne Grund ist wertlos. Diese Datei
// prueft je in Frage kommendem Provider die Fakten, die `chooseRoute` benutzt:
// Schluessel, Pool-Aufnahme, Gewicht, stale, Kontextfenster, freie Slots.
// Ergebnis ist ein Grundcode und ein Satz, der ihn belegt.
import { activeProviderId, getProvider, providerModel, providers } from '../providers.mjs'
import { keyCount, providerCapacity, rpmLimitFor } from '../router.mjs'
import { capabilityInputBytes } from '../model-capabilities.mjs'

const bytes = (value) => `${Math.round(Number(value) / 1024)} KB`

// Ein Pin kann im Pool mehrerer Provider liegen. Genau die muessen genannt
// werden, sonst zeigt der Fehler nur den aktiven Provider.
function candidateProviders(pin, boundProvider) {
  // Zuerst die Provider, die den Pin im Pool haben (der Pin ist die Absicht),
  // danach die gebundene/aktive Route. Sonst nennt der Fehler den aktiven
  // Provider, obwohl der Pin woanders liegt.
  const ids = []
  if (pin) {
    for (const provider of providers()) {
      if ((provider.models || []).some((model) => model.id === pin && model.pool === true)) ids.push(provider.id)
    }
  }
  ids.push(boundProvider, activeProviderId())
  return [...new Set(ids.filter(Boolean))]
}

function explainProvider(id, { pin, contextBytes, config }) {
  const provider = getProvider(id)
  if (!provider) return { code: 'unknown_provider', text: `${id}: unbekannter Provider` }
  const keys = keyCount(id)
  const pooled = (provider.models || []).filter((model) => model.pool === true)
  if (pin) {
    const selected = providerModel(provider, pin, undefined, false)
    const record = (provider.models || []).find((model) => model.id === (selected?.id || pin))
    if (!record) return { code: 'pin_unknown', text: `${id}: Modell ${pin} unbekannt (${keys} Schluessel)` }
    if (record.pool !== true) return { code: 'pin_not_pooled', text: `${id}: ${pin} nicht im Pool (${keys} Schluessel)` }
    if (record.stale === true) return { code: 'pin_stale', text: `${id}: ${pin} ist stale` }
    if (Number(record.weight ?? 1) <= 0) return { code: 'pin_paused', text: `${id}: ${pin} hat Gewicht 0 (pausiert)` }
    const fits = selected?.capability ? capabilityInputBytes(selected.capability) : Number(selected?.contextWindow || 0) * 4
    if (contextBytes + 16384 > fits) {
      return { code: 'pin_context', text: `${id}: ${pin} Kontext ${bytes(fits)} < ${bytes(contextBytes + 16384)} Bedarf` }
    }
    if (keys === 0) return { code: 'no_key', text: `${id}: ${pin} im Pool, aber kein Schluessel` }
  }
  if (!keys && !pooled.length) return { code: 'no_key', text: `${id}: kein Schluessel, kein Pool-Modell` }
  if (!keys) return { code: 'no_key', text: `${id}: kein Schluessel (${pooled.length} Pool-Modelle)` }
  const capacity = providerCapacity(id, rpmLimitFor(id, Number(config?.rpmLimit || 0)))
  if (pooled.length === 0) return { code: 'pool_empty', text: `${id}: ${keys} Schluessel, kein Modell im Pool` }
  if (capacity.freeSlots === 0) {
    return {
      code: 'capacity',
      text: `${id}: kein freier Platz (${capacity.inUse} belegt, ${capacity.cooldown} im Cooldown${capacity.tpmSaturated ? ', TPM voll' : ''})`,
    }
  }
  return { code: 'no_candidate', text: `${id}: ${keys} Schluessel, ${pooled.length} Pool-Modelle, ${capacity.freeSlots} frei — kein Kandidat` }
}

/**
 * @param {object} input
 * @param {string} input.model Modellwunsch (Job-Pin), leer im Spread
 * @param {string} input.providerId gebundener Provider (Resume), sonst ''
 * @returns {{reason: string, text: string, details: Array<{provider: string, code: string, text: string}>}}
 */
export function noRouteReason({ model = '', providerId = '', contextBytes = 0, config = {} } = {}) {
  const pin = String(model || '').trim()
  const details = candidateProviders(pin, providerId)
    .map((id) => ({ provider: id, ...explainProvider(id, { pin, contextBytes, config }) }))
  const reason = details.find((entry) => entry.code !== 'no_candidate')?.code || 'no_candidate'
  const kopf = pin ? `Pin ${pin}` : `aktiv ${activeProviderId()}`
  return { reason, text: `${kopf}; ${details.map((entry) => entry.text).join('; ')}`, details }
}
