// Routing im Turn: Missionsstufen wechseln zwischen den Anbietern des Pools.
// Pruefrollen laufen nur auf unabhaengigen Routen (anderer Anbieter UND andere
// Modellfamilie als jeder Einreicher, D4); scheitert eine, folgt die naechste
// unabhaengige Route, nie still das Ersteller-Modell.
import { EXIT } from '../core/status.mjs'
import {
  REVIEW_ROLES, isReviewRole, isIndependentRoute, independenceProofFor, normalizeSubmissions,
} from '../core/review-independence.mjs'
import { RuntimeError } from './errors.mjs'

export { REVIEW_ROLES, isReviewRole, independenceProofFor }

// Fruehere Jobs derselben Mission in Erstellungsreihenfolge; nur sie zaehlen
// fuer Wechsel und Rollentrennung, nie fremde Missionen oder Einzeljobs.
export function routeHistory(store, job) {
  if (!job?.missionId) return []
  const jobs = store.listJobs().filter((entry) => entry.missionId === job.missionId)
  const index = jobs.findIndex((entry) => entry.id === job.id)
  const earlier = index >= 0 ? jobs.slice(0, index) : jobs.filter((entry) => entry.id !== job.id)
  return earlier
    .map((entry) => ({
      role: entry.role,
      providerId: entry.result?.provider?.providerId ?? null,
      model: entry.result?.provider?.model ?? null,
    }))
    .filter((entry) => entry.model)
}

// Ein Einstieg fuer alle Rollen: Basis-Rangfolge (Wechsel nach der letzten
// Route) plus Unabhaengigkeitsfilter fuer Pruefrollen. Pruefrollen bekommen
// bei mindestens einem unabhaengigen Kandidaten ausschliesslich unabhaengige
// Routen (auch als Failover); sonst die Basis-Rangfolge mit Vermerk.
export function planRoutes(pool, { role, history = [] } = {}) {
  const routes = Array.isArray(pool) ? pool : []
  if (routes.length === 0) return { routes: [], independence: null }
  const last = history[history.length - 1] || null
  const lastIndex = last ? routes.findIndex((route) => route.model === last.model && route.provider.id === last.providerId) : -1
  const start = lastIndex >= 0 ? (lastIndex + 1) % routes.length : 0
  const ordered = routes.map((_, offset) => routes[(start + offset) % routes.length])
  if (!isReviewRole(role)) {
    const primary = ordered.find((route) => route.model !== last?.model) || ordered[0]
    return { routes: [primary, ...routes.filter((route) => route !== primary)], independence: null }
  }
  const submissions = normalizeSubmissions(history.filter((entry) => !isReviewRole(entry.role)))
  const independent = ordered.filter((route) => isIndependentRoute(route, submissions))
  if (independent.length > 0) {
    const primary = independent.find((route) => route.model !== last?.model) || independent[0]
    return {
      routes: [primary, ...independent.filter((route) => route !== primary)],
      independence: { submissions, diverse: true, note: null },
    }
  }
  const note = submissions.length === 0 ? 'no_submission'
    : (new Set(routes.map((route) => route.provider.id)).size === 1 ? 'single_provider' : 'no_independent_candidate')
  return { routes: ordered, independence: { submissions, diverse: false, note } }
}

function candidatesOf(route) {
  if (Array.isArray(route.keys) && route.keys.length > 0) return route.keys
  if (route.apiKey) return [{ apiKey: route.apiKey, keyName: route.keyName }]
  return [{ apiKey: null, keyName: null }]
}

const keyLabel = (candidate) => candidate?.keyName || 'keyless'

function providerMeta(route, candidate) {
  return { providerId: route.provider.id, model: route.model, keyName: keyLabel(candidate) }
}

function isRetryableProviderError(error) {
  if (error?.code === 'key_rejected') return true
  if (error?.code !== 'provider_unavailable') return false
  // Netz-, Timeout- und leere/ungueltige Antworten tragen keinen HTTP-Status;
  // der Router probiert trotzdem den naechsten Key bzw. Anbieter.
  if (!Number.isInteger(error?.status)) return true
  // 404 heisst Modell/Route fehlt beim Anbieter: kein Key-/Anbieterwechsel,
  // die Route fliegt aus der Rotation statt blind weiterzurotieren.
  return error.status === 429 || error.status >= 500
}

async function runToolLoop({ llm, route, candidate, tools, messages, maxSteps, timeoutMs, ctx = null, jobId = '', eventLog = null }) {
  const working = messages.slice()
  for (let step = 0; step < maxSteps; step += 1) {
    if (ctx) ctx.steps = (ctx.steps || 0) + 1
    const reply = await llm.chat({
      baseUrl: route.provider.baseUrl,
      apiKey: candidate?.apiKey ?? null,
      model: route.model,
      messages: working,
      tools: tools.definitions,
      maxTokens: route.provider.maxTokens,
      timeoutMs,
    })
    // Herdzeichen: jede Runde sendet ein Event, damit SSE pulsiert und die
    // Buehne zeigt, dass der Job lebt – selbst wenn das Modell lange braucht.
    if (eventLog && typeof eventLog.append === 'function') {
      eventLog.append({ type: 'job.tick', jobId, payload: { seq: ctx.steps, tokens: ctx.usage?.total || 0 } })
    }
    if (ctx && reply.usage) {
      ctx.usage = {
        prompt: (ctx.usage?.prompt || 0) + (reply.usage.promptTokens || 0),
        completion: (ctx.usage?.completion || 0) + (reply.usage.completionTokens || 0),
        total: (ctx.usage?.total || 0) + (reply.usage.totalTokens || 0),
      }
    }
    if (!reply.toolCalls || reply.toolCalls.length === 0) return reply.content
    working.push({
      role: 'assistant',
      content: reply.content || null,
      tool_calls: reply.toolCalls.map((call) => ({
        id: call.id, type: 'function', function: { name: call.name, arguments: call.arguments },
      })),
    })
    for (const call of reply.toolCalls) {
      let content
      try {
        content = tools.execute(call.name, call.arguments)
      } catch (error) {
        content = JSON.stringify({ error: error?.message || String(error), code: error?.code || 'tool_failed' })
      }
      working.push({ role: 'tool', tool_call_id: call.id, content })
    }
  }
  throw new RuntimeError('contract_invalid', `Kein Ergebnisvertrag nach ${maxSteps} Schritten`, { exit: EXIT.contractInvalid })
}

// Fuehrt die Werkzeugschleife ueber Route, Keys und Pool-Failover. Jede
// versuchte Route erzeugt genau ein provider.resolved mit ihren Key-Slots;
// attempts sammelt nur Slot-Name, Code und Status, niemals Key-Werte.
export async function runWithRoutes({ llm, routes, tools, messages, maxSteps, timeoutMs, jobId, eventLog, ctx, keyPool = null }) {
  for (let routeIndex = 0; routeIndex < routes.length; routeIndex += 1) {
    const route = routes[routeIndex]
    const candidates = candidatesOf(route)
    eventLog.append({
      type: 'provider.resolved', jobId,
      payload: {
        providerId: route.provider.id, model: route.model,
        keyName: keyLabel(candidates[0]), keyNames: candidates.map(keyLabel),
      },
    })
    if (keyPool) {
      const keyed = Array.isArray(route.keys) && route.keys.length > 0
      if (!keyed) {
        const candidate = candidates[0]
        ctx.provider = providerMeta(route, candidate)
        try {
          return await runToolLoop({ llm, route, candidate, tools, messages, maxSteps, timeoutMs, ctx, jobId, eventLog })
        } catch (error) {
          ctx.attempts.push({ keyName: keyLabel(candidate), code: error?.code || 'runtime_error', status: Number.isInteger(error?.status) ? error.status : null })
          if (!isRetryableProviderError(error)) { throw error }
          if (routeIndex === routes.length - 1) throw error
          continue
        }
      }
      const tried = []
      for (let attemptIndex = 0; attemptIndex < candidates.length; attemptIndex += 1) {
        let lease
        try {
          lease = await keyPool.acquire({ providerId: route.provider.id, keys: candidates, exclude: tried })
        } catch (error) {
          if (error?.code === 'no_key') break
          throw error
        }
        const candidate = { apiKey: lease.apiKey, keyName: lease.keyName }
        ctx.provider = providerMeta(route, candidate)
        try {
          return await runToolLoop({ llm, route, candidate, tools, messages, maxSteps, timeoutMs, ctx, jobId, eventLog })
        } catch (error) {
          ctx.attempts.push({ keyName: keyLabel(candidate), code: error?.code || 'runtime_error', status: Number.isInteger(error?.status) ? error.status : null })
          if (!isRetryableProviderError(error)) { throw error }
          tried.push(candidate.apiKey)
          if (attemptIndex === candidates.length - 1 && routeIndex === routes.length - 1) throw error
        } finally {
          lease.release()
        }
      }
      continue
    }
    for (let keyIndex = 0; keyIndex < candidates.length; keyIndex += 1) {
      const candidate = candidates[keyIndex]
      ctx.provider = providerMeta(route, candidate)
      try {
        return await runToolLoop({ llm, route, candidate, tools, messages, maxSteps, timeoutMs, ctx, jobId, eventLog })
      } catch (error) {
        ctx.attempts.push({
          keyName: keyLabel(candidate),
          code: error?.code || 'runtime_error',
          status: Number.isInteger(error?.status) ? error.status : null,
        })
        if (!isRetryableProviderError(error)) throw error
        const lastKey = keyIndex === candidates.length - 1
        const lastRoute = routeIndex === routes.length - 1
        if (lastKey && lastRoute) throw error
      }
    }
  }
  throw new RuntimeError('contract_invalid', 'Kein Anbieter lieferte eine Antwort', { exit: EXIT.contractInvalid })
}
