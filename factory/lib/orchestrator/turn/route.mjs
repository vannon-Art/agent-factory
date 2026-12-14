// Routenwahl eines Turns. Sie liegt vor dem Prompt: ohne routbares Modell
// gibt es keinen Prompt. Der Job faellt hier mit `no_pool_model` (94) aus,
// nicht mit einem stillen Default-Modell.
import { config } from '../../store.mjs'
import { run } from '../../db.mjs'
import { trace } from '../../trace.mjs'
import { activeProviderId } from '../../providers.mjs'
import { capabilityInputBytes } from '../../model-capabilities.mjs'
import { chooseRoute, releaseRoute } from '../../model-router.mjs'
import { noRouteReason } from '../../routing/no-route.mjs'
import { transition } from '../../domain/transitions.mjs'

export async function selectTurnRoute(turn) {
  const { job } = turn
  // Der Agent traegt sein beim Spawn gewaehltes Modell. Ein explizites Job-
  // Modell bleibt hart; sonst darf der Router unter den freien APIs verteilen.
  // Ein Resume bleibt in der Delegationskette: Provider und Modell stehen
  // bereits in der Job-Zeile, nicht im Agenten-Gedaechtnis. Der Provider wird
  // mitgegeben, sonst loest ein gepinntes Modell gegen den falschen Pool auf.
  const boundProvider = turn.resumed ? (job.provider || '') : ''
  const boundModel = turn.resumed ? (job.model || '') : ''
  const routeInput = {
    role: job.role,
    jobId: job.id,
    task: job.task,
    model: job.model || '',
    preferredModel: turn.agent?.model || '',
    preferredProvider: turn.agent?.provider || '',
    config,
    contextBytes: Buffer.byteLength(`${job.task || ''}${job.context || ''}`, 'utf8'),
    ...(boundProvider ? { providerId: boundProvider } : {}),
  }
  let selection = chooseRoute(routeInput)
  // Ein retiretes Modell oder ein entfernter Key darf die Kette nicht hart
  // abbrechen. Genau einmal ungebunden neu routen und den Bruch sichtbar tracen.
  if (!selection && boundProvider) {
    await trace('routing.bound_fallback', {
      jobId: job.id,
      role: job.role,
      provider: boundProvider,
      model: boundModel || null,
    })
    selection = chooseRoute({
      ...routeInput,
      model: '',
      providerId: '',
      preferredModel: boundModel || turn.agent?.model || '',
      preferredProvider: boundProvider,
    })
  }
  const providerId = selection?.providerId || turn.agent?.provider || activeProviderId()
  // Kein stiller Rueckfall auf das Default-Modell: der Pool ist die
  // Routing-Entscheidung, auch fuer einen expliziten Pin. Ohne Auswahl und
  // ohne routbares Pool-Modell endet der Job mit einem klaren Fehler statt
  // mit einem ungefragten Provider-Call.
  const model = selection?.model || null
  if (!model) await refuseNoRoute({ job, providerId, boundProvider, contextBytes: routeInput.contextBytes })
  turn.selection = selection
  turn.providerId = providerId
  turn.model = model
  turn.allowGlobalBase = providerId === activeProviderId()
  turn.activeRoutes = routeQueue(turn, routeInput, selection, boundProvider)
  await announceRoute(turn)
}

// Der Fehlschlag nennt den Grund: welcher Provider keine Schluessel hat, welcher
// Pin nicht im Pool liegt, welcher Kontext nicht passt oder wo das Fenster voll
// ist. "Pool-Auswahl, Gewicht, stale, Kontext pruefen" war eine Aufforderung,
// keine Diagnose — der Job starb mit Exit 94 und ohne Namen.
async function refuseNoRoute({ job, providerId, boundProvider, contextBytes }) {
  const diagnosis = noRouteReason({ model: job.model || '', providerId: boundProvider, role: job.role, contextBytes, config })
  await trace('routing.no_pool_model', {
    jobId: job.id,
    role: job.role,
    grund: diagnosis.reason,
    detail: diagnosis.text,
    provider: providerId,
    pin: job.model || null,
  })
  const error = new Error(`kein routbares Pool-Modell (${diagnosis.reason}): ${diagnosis.text}`)
  error.code = 'no_pool_model'
  error.reason = diagnosis.reason
  throw error
}

// S1: Der Executor bekommt die Rangfolge vom Router, nicht eine Providerliste.
// Ein gebundener Job behaelt seinen Provider als ersten Kandidaten; scheitert
// er (Key fehlt, Cooldown, 5xx), gilt die ungebundene Router-Rangfolge.
// Beides kommt aus derselben Bewertung, es gibt keine zweite Sortierung nach
// Rohgewicht. Ein Modellwunsch ist eine Praeferenz, keine Provider-Bindung:
// deshalb darf ein Job auf einen anderen Pool-Provider fallen (S2/Fallback).
// Contract-Advance: Die Kette ist veraenderlich. Ein Contract-Fehler ist eine
// Aussage ueber die Route, nicht nur ueber den Text; eine gescheiterte Route
// verlaesst die Kette, damit der naechste Versuch einen anderen Kandidaten
// bekommt, statt dasselbe Modell dreimal dasselbe falsche Format liefern zu
// lassen.
function routeQueue(turn, routeInput, selection, boundProvider) {
  const queue = selection?.routes || []
  if (!boundProvider && !turn.job.model) return queue
  const unbound = chooseRoute({ ...routeInput, model: '', providerId: '' })
  const seen = new Set()
  return [...queue, ...(unbound?.routes || [])].filter((route) => {
    const key = `${route.providerId}:${route.model.id}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

async function announceRoute(turn) {
  const { job, agent, model, providerId, selection, mode } = turn
  if (!job.model && agent && !agent.model) {
    run('UPDATE agents SET model = ?, provider = ? WHERE id = ?', model.id, providerId, agent.id)
    agent.model = model.id
    agent.provider = providerId
  }
  job.provider = providerId
  job.model = model.id
  transition(job.id, 'start', { started_at: job.startedAt, provider: providerId, model: model.id })
  await trace('routing.model', {
    jobId: job.id,
    role: job.role,
    scope: selection?.scope || null,
    provider: providerId,
    model: model.id,
    score: selection?.score ?? null,
    keys: selection?.keyCount ?? null,
    freeSlots: selection?.freeSlots ?? null,
    alternatives: selection?.alternatives || [],
  })
  await trace('job.workspace', {
    jobId: job.id,
    role: job.role,
    workspace: job.workspace || null,
    root: job.workspaceRoot,
    readOnly: job.workspaceReadOnly === true,
  })
  await trace('job.start', {
    jobId: job.id,
    role: job.role,
    provider: providerId,
    model: model.id,
    mode,
    workspace: job.workspace || null,
  })
}

// Der harte Deckel kommt aus derselben Capability-Registry wie Routing und
// max_tokens: Kontextfenster minus Output-Reservierung, umgerechnet mit der
// konservativen Byte-Schaetzung. Kein 24-KB-Mindestdeckel fuer kleine
// Modelle, der Prompt und Output zusammen ueber das echte Fenster schiebt.
export function hardLimitFor(turn) {
  const configuredLimit = Number(config.optimization.context.maxBytes || 0)
  const inputBytes = turn.model.capability
    ? capabilityInputBytes(turn.model.capability)
    : Math.max(512, turn.model.contextWindow * 3)
  return Math.min(
    configuredLimit > 0 ? configuredLimit : Number.MAX_SAFE_INTEGER,
    Math.max(512, inputBytes),
  )
}

// Die Route wird nur fuer die Modellschleife reserviert; danach darf der
// naechste Job den freien Platz sofort bekommen.
export function releaseTurnRoute(turn) {
  releaseRoute(turn.selection)
}
