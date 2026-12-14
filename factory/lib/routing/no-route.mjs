// Warum kein Kandidat? Ein Fehlschlag ohne Grund ist wertlos. Diese Datei
// prueft je in Frage kommendem Provider die Fakten, die `chooseRoute` benutzt:
// Schluessel, Pool-Aufnahme, Gewicht, stale, Kontextfenster, Bildlesen, freie
// Slots. Ergebnis ist ein Grundcode und ein Satz, der ihn belegt.
//
// `diagnoseProvider` ist rein: es bekommt die Fakten, die der Aufrufer
// gemessen hat. Nur so ist jeder Grund einzeln pruefbar (`model-pool.mjs`),
// statt gegen einen Live-Pool raten zu muessen.
import { activeProviderId, getProvider, providerModel, providers } from '../providers.mjs'
import { keyCount, providerCapacity, rpmLimitFor } from '../router.mjs'
import { capabilityInputBytes, isVisionModel } from '../model-capabilities.mjs'
import { routableModels } from '../provider-catalog.mjs'

const bytes = (value) => `${Math.round(Number(value) / 1024)} KB`
// Dieselbe Reservierung, die `chooseRoute` vom Fenster abzieht.
const RESERVE_BYTES = 16384

// Ein Pin kann im Pool mehrerer Provider liegen. Genau die muessen genannt
// werden, sonst zeigt der Fehler nur den aktiven Provider.
function candidateProviders(pin, boundProvider) {
  const ids = []
  if (pin) {
    for (const provider of providers()) {
      if ((provider.models || []).some((model) => model.id === pin && model.pool === true)) ids.push(provider.id)
    }
  }
  ids.push(boundProvider, activeProviderId())
  return [...new Set(ids.filter(Boolean))]
}

function inputBytesOf(model) {
  return model?.capability ? capabilityInputBytes(model.capability) : Number(model?.contextWindow || 0) * 4
}

// Ein Provider ohne routbares Modell: die Meldung nennt, welche Modelle im Pool
// liegen und warum sie ausfallen. "kein Kandidat" war vorher das Etikett fuer
// drei verschiedene Ursachen (stale, Gewicht 0, Kontext).
function pooledProblem(id, provider, { contextBytes, visionOnly }) {
  const pooled = (provider.models || []).filter((model) => model.pool === true)
  if (!pooled.length) return { code: 'pool_empty', text: `${id}: kein Modell im Pool (0 ausgewaehlt)` }
  const routable = routableModels(provider)
  if (!routable.length) {
    const stale = pooled.filter((model) => model.stale === true).map((model) => model.id)
    const paused = pooled.filter((model) => model.stale !== true && Number(model.weight ?? 1) <= 0).map((model) => model.id)
    const teile = []
    if (stale.length) teile.push(`${stale.length} stale (${stale.slice(0, 3).join(', ')})`)
    if (paused.length) teile.push(`${paused.length} mit Gewicht 0 (${paused.slice(0, 3).join(', ')})`)
    return {
      code: stale.length && !paused.length ? 'pool_stale' : paused.length && !stale.length ? 'pool_paused' : 'pool_inactive',
      text: `${id}: kein routbares Pool-Modell (${pooled.length} im Pool: ${teile.join(', ') || 'alle ausgeschlossen'})`,
    }
  }
  if (visionOnly) {
    const seeing = routable.filter((model) => isVisionModel(model))
    if (!seeing.length) {
      return { code: 'vision_missing', text: `${id}: kein Pool-Modell liest Bilder (${routable.length} routbar, keines mit Bilderkennung)` }
    }
  }
  const usable = visionOnly ? routable.filter((model) => isVisionModel(model)) : routable
  const fitting = usable.filter((model) => contextBytes + RESERVE_BYTES <= inputBytesOf(model))
  if (!fitting.length) {
    const widest = usable.reduce((best, model) => (inputBytesOf(model) > inputBytesOf(best) ? model : best), usable[0])
    return {
      code: 'context',
      text: `${id}: kein Pool-Modell passt zum Kontext (${bytes(contextBytes + RESERVE_BYTES)} Bedarf, groesstes Fenster ${widest.id} = ${bytes(inputBytesOf(widest))})`,
    }
  }
  return null
}

export function diagnoseProvider(id, { provider, keys, capacity, pin, contextBytes = 0, visionOnly = false } = {}) {
  if (!provider) return { code: 'unknown_provider', text: `${id}: unbekannter Provider` }
  if (pin) {
    const selected = providerModel(provider, pin, undefined, false)
    const record = (provider.models || []).find((model) => model.id === (selected?.id || pin))
    if (!record) return { code: 'pin_unknown', text: `${id}: Modell ${pin} unbekannt (${keys} Schluessel)` }
    if (record.pool !== true) return { code: 'pin_not_pooled', text: `${id}: ${pin} nicht im Pool (${keys} Schluessel)` }
    if (record.stale === true) return { code: 'pin_stale', text: `${id}: ${pin} ist stale` }
    if (Number(record.weight ?? 1) <= 0) return { code: 'pin_paused', text: `${id}: ${pin} hat Gewicht 0 (pausiert)` }
    const fits = inputBytesOf(selected)
    if (contextBytes + RESERVE_BYTES > fits) {
      return { code: 'pin_context', text: `${id}: ${pin} Kontext ${bytes(fits)} < ${bytes(contextBytes + RESERVE_BYTES)} Bedarf` }
    }
    if (keys === 0) return { code: 'no_key', text: `${id}: ${pin} im Pool, aber kein Schluessel` }
    if (capacity && capacity.freeSlots === 0) {
      return {
        code: 'capacity',
        text: `${id}: ${pin} kein freier Platz (${capacity.inUse} belegt, ${capacity.cooldown} im Cooldown${capacity.tpmSaturated ? ', TPM voll' : ''})`,
      }
    }
    return { code: 'no_candidate', text: `${id}: ${pin} routbar, aber nicht gewaehlt` }
  }
  if (keys === 0 && !(provider.models || []).some((model) => model.pool === true)) {
    return { code: 'no_key', text: `${id}: kein Schluessel, kein Pool-Modell` }
  }
  // Der Modell-Pool entscheidet vor dem Schluessel: ein Provider ohne
  // routbares Modell ist nicht "keine Kapazitaet".
  const pooled = (provider.models || []).filter((model) => model.pool === true)
  if (keys === 0 && !pooled.length) return { code: 'no_key', text: `${id}: kein Schluessel, kein Pool-Modell` }
  if (pooled.length) {
    const problem = pooledProblem(id, provider, { contextBytes, visionOnly })
    if (problem) return problem
  }
  if (!keys) return { code: 'no_key', text: `${id}: kein Schluessel (${pooled.length} Pool-Modelle)` }
  if (!pooled.length) return { code: 'pool_empty', text: `${id}: ${keys} Schluessel, kein Modell im Pool` }
  if (capacity && capacity.freeSlots === 0) {
    return {
      code: 'capacity',
      text: `${id}: kein freier Platz (${capacity.inUse} belegt, ${capacity.cooldown} im Cooldown${capacity.tpmSaturated ? ', TPM voll' : ''})`,
    }
  }
  return { code: 'no_candidate', text: `${id}: ${keys} Schluessel, ${routableModels(provider).length} routbare Pool-Modelle, ${capacity?.freeSlots ?? 0} frei — kein Kandidat` }
}

function explainProvider(id, { pin, contextBytes, config, role }) {
  const provider = getProvider(id)
  if (!provider) return { code: 'unknown_provider', text: `${id}: unbekannter Provider` }
  const keys = keyCount(id)
  const capacity = providerCapacity(id, rpmLimitFor(id, Number(config?.rpmLimit || 0)))
  return diagnoseProvider(id, {
    provider, keys, capacity, pin, contextBytes,
    visionOnly: String(role || '').toLowerCase() === 'art-director',
  })
}

/**
 * @param {object} input
 * @param {string} input.model Modellwunsch (Job-Pin), leer im Spread
 * @param {string} input.providerId gebundener Provider (Resume), sonst ''
 * @param {string} input.role Rolle des Jobs (Bildlesen, Modellwahl)
 * @returns {{reason: string, text: string, details: Array<{provider: string, code: string, text: string}>}}
 */
export function noRouteReason({ model = '', providerId = '', role = '', contextBytes = 0, config = {} } = {}) {
  const pin = String(model || '').trim()
  const details = candidateProviders(pin, providerId)
    .map((id) => ({ provider: id, ...explainProvider(id, { pin, contextBytes, config, role }) }))
  const reason = details.find((entry) => entry.code !== 'no_candidate')?.code || 'no_candidate'
  const kopf = pin ? `Pin ${pin}` : `aktiv ${activeProviderId()}`
  return { reason, text: `${kopf}; ${details.map((entry) => entry.text).join('; ')}`, details }
}
