// Route-Aufloesung, Warte-Deckel und Fallback-Wechsel des Modellaufrufs.
// Reine Verschiebung aus `llm.mjs`: gleiche Bedingungen, gleiche Trace-Felder.
import { getProvider, isRoutableModel, providerModel, routableProvider } from '../providers.mjs'
import { trace } from '../trace.mjs'

// S1: Der Executor waehlt nicht. Er bekommt die Rangfolge vom Router
// (`chooseRoute().routes`) und arbeitet sie der Reihe nach ab. Diese Funktion
// loest nur den Einzelfall ohne Router-Liste auf: ein gepinntes Modell, kein
// Fallback-Provider, keine zweite Sortierung nach Rohgewicht.
export function pinnedRoute(providerId, wantedModel, allowGlobalBase = false) {
  const provider = getProvider(providerId)
  // Dieselbe Regel wie der Scan: keylos ist ausfuehrbar, keylos ohne Pool nicht.
  if (!routableProvider(provider)) return []
  let model = providerModel(provider, wantedModel || undefined, undefined, allowGlobalBase)
  // Ein unbekanntes Pin-Modell darf nicht still auf das Default-Modell
  // zurueckfallen, nur weil dieses im Pool liegt.
  if (wantedModel && (!model.valid || !isRoutableModel(model))) model = null
  if (!model?.id || !isRoutableModel(model)) return []
  return [{ providerId, model }]
}

// Die Router-Rangfolge ist die Wahrheit. Nur ein direkter Aufruf ohne Liste
// bekommt den gepinnten Einzelfall.
export function resolveRoutes(routed, pinnedProvider, wantedModel, allowGlobalBase) {
  return Array.isArray(routed) && routed.length
    ? routed
    : pinnedRoute(pinnedProvider, wantedModel, allowGlobalBase)
}

// Der Deckel ist eine Obergrenze, nicht die Wartezeit. Die konkrete Dauer
// kommt aus dem RPM-Fenster (`error.waitMs`); eine feste 5000ms-Zahl ist keine
// Aussage ueber ein 60-s-Fenster und laesst legitime Wellen mit Exit 3 sterben.
// `FACTORY_KEY_WAIT_MS` ist der Betriebs-/Test-Schalter fuer die Obergrenze.
export function keyWaitCapMs(config) {
  return Math.max(50, Number(process.env.FACTORY_KEY_WAIT_MS || config.keyWaitMs || 60000))
}

// Der Wechsel auf die naechste Route ist ein Zustandswechsel mit Trace. Er
// bekommt den Zustand als Objekt, damit die Schleife in `chat` ihre Zaehler
// behaelt und dieses Modul nichts aus `llm.mjs` importieren muss.
export function createAdvance({ routes, state, jobId, role }) {
  return async function advance(from, reason) {
    state.routeIndex += 1
    const next = routes[state.routeIndex]
    if (!next) return false
    state.fallbacks += 1
    await trace('routing.fallback', {
      jobId,
      role,
      von: from.providerId,
      nach: next.providerId,
      vonModell: from.model.id,
      nachModell: next.model.id,
      grund: reason,
    })
    return true
  }
}
