// Vorbereitung eines LLM-Aufrufs: Stufenzahl, Capability, Werkzeuge und die
// Router-Rangfolge. Nach dieser Funktion ist entschieden, WER gefragt wird und
// WOMIT; die Schleife in `llm.mjs` wiederholt nur noch.
import { emitEvent } from '../events/emit.mjs'
import { trace } from '../trace.mjs'
import { toolDefsFor } from '../tools.mjs'
import { contractOrNull, resolveCapabilities } from '../tools/defs.mjs'
import { phaseForJob, stageForJob } from '../tools/job-phase.mjs'
import { createAdvance, resolveRoutes } from './keys.mjs'
import { fallbackReasonFor } from './fallback-reason.mjs'
import { guardRouteTools } from './tool-guard.mjs'

// Eine Zeile, damit llm.mjs und die Provider-Schicht dieselbe Aufloesung sehen.
// `phase` kommt nicht vom Modell, sondern aus der Mission-Stage des Jobs;
// ohne Mission entscheidet der gespeicherte Contract.
function resolveCapabilitySet(role, contract, phase = null, agentId = null) {
  return resolveCapabilities({ role, contract, phase: phase || undefined, agentId })
}

export async function prepareChat({
  config, messages, model: wantedModel, providerId: pinnedProvider,
  allowGlobalBase = false, routes: routed = null, fallbackReason = null,
  role, jobId, agentId = null, contract = null, sessionId = null, maxSteps,
}) {
  // maxSteps: 0 ist ein gueltiger Auftrag — genau ein Completion ohne
  // Werkzeuge. Vorher fiel die 0 auf den Config-Default zurueck, und die
  // Direktantwort bekam sechs Tool-Runden plus Abschlussfloskel.
  const steps = maxSteps === undefined || maxSteps === null
    ? Number(config.maxSteps || 6)
    : Math.max(0, Number(maxSteps) || 0)
  // Capability-Aufloesung: Rolle, tatsaechliche Mission-Stage (Fallback:
  // Contract) und Contract-Version. Dieselbe Funktion prueft execTool
  // serverseitig; sie ist die einzige Quelle.
  const jobContract = contractOrNull(contract)
  const actualPhase = jobId ? phaseForJob(jobId) : null
  const actualStage = jobId ? stageForJob(jobId) : null
  const capability = resolveCapabilitySet(role, jobContract, actualPhase, agentId)
  const toolDefs = steps > 0 ? toolDefsFor(role, { contract: jobContract, phase: actualPhase || undefined, stage: actualStage || undefined, agentId }) : []
  if (steps > 0 && jobId) {
    emitEvent('capability.resolved', {
      jobId,
      role: capability.role,
      phase: capability.phase,
      contractVersion: capability.contractVersion,
      tools: capability.tools,
    }, { correlationId: sessionId || jobId })
  }
  // Die Router-Rangfolge ist die Wahrheit. Nur ein direkter Aufruf ohne Liste
  // bekommt den gepinnten Einzelfall.
  let routes = resolveRoutes(routed, pinnedProvider, wantedModel, allowGlobalBase)
  if (!routes.length) {
    const error = new Error('keine Schlüssel konfiguriert')
    error.code = 'no_key'
    throw error
  }
  // Ein Turn mit Werkzeugen braucht eine Route, die sie aufrufen kann. Die
  // Pruefung sitzt vor dem ersten Request: danach waere sie eine Erklaerung,
  // kein Schutz. Ohne Werkzeugbedarf bleibt die Rangfolge unveraendert.
  routes = await guardRouteTools({ routes, needsTools: toolDefs.length > 0, role, jobId })

  if (routes[0].providerId !== pinnedProvider) {
    // Der Grund kommt aus Fakten, nicht aus einem Default: gepinnte Provider
    // ohne Schluessel heissen `no_key`, ein Modellwunsch woanders heisst
    // `pin_elsewhere`, sonst hat die Rangfolge entschieden (`route_ranked`).
    // Ein Contract-Advance reicht seinen eigenen Grund durch. Vorher stand hier
    // hartkodiert 'no_key' — auch bei zwei gueltigen Schluesseln.
    const reason = fallbackReasonFor({ pinnedProvider, routes, wantedModel, given: fallbackReason })
    await trace('routing.fallback', {
      jobId,
      role,
      von: pinnedProvider,
      nach: routes[0].providerId,
      grund: reason.grund,
      schluessel: reason.schluessel,
      pinInRangfolge: reason.inRoutes,
      reihenfolge: reason.reihenfolge,
    })
  }

  // Der Zustand gehoert der Schleife: `createAdvance` schreibt hinein, `chat`
  // liest ihn fuer Routenwahl und Fallback-Zaehler.
  const stateRef = { routeIndex: 0, fallbacks: 0 }

  return {
    steps,
    toolDefs,
    routes,
    state: stateRef,
    advance: createAdvance({ routes, state: stateRef, jobId, role }),
    contract: jobContract,
    capability,
    phase: actualPhase,
    messages,
  }
}
