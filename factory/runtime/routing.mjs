// Routing im Turn: jede Route hat exakt einen Provider und exakt einen Key.
// Bei einem Fehler probiert der Router die naechste Route aus dem Pool
// (naechster Provider oder naechster Key desselben Providers).
// Pruefrollen laufen nur auf unabhaengigen Routen (anderer Anbieter UND andere
// Modellfamilie als jeder Einreicher, D4).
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

async function runToolLoop({ llm, route, candidate, tools, messages, maxSteps, timeoutMs, ctx = null, jobId = '', eventLog = null, onUsage = null }) {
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
    // Echte usage-Zahlen an den Key-Router melden (TPM-Fenster des Keys).
    if (typeof onUsage === 'function' && reply.usage) onUsage(reply.usage)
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

// Fuehrt die Werkzeugschleife ueber Routen im Pool. Jede Route hat exakt
// einen Key; bei einem Fehler folgt naechste Route aus dem Pool (naechster
// Provider oder naechster Key desselben Providers).
// `keyPool` ist der Key-Router (factory/routing/router.mjs): er fuehrt je Key
// ein RPM-Fenster und vergibt Leases ueber die geordnete Routenliste hinweg.
function keyNamesFor(routes, providerId) {
  return routes
    .filter((route) => route?.provider?.id === providerId)
    .map((route) => route.keys?.[0]?.keyName ?? route.keyName ?? 'keyless')
}

export async function runWithRoutes({ llm, routes, tools, messages, maxSteps, timeoutMs, jobId, eventLog, ctx, keyPool = null }) {
  const resolveOnce = async (route, candidateKey, candidateName, onUsage = null) => {
    ctx.provider = { providerId: route.provider.id, model: route.model, keyName: candidateName }
    eventLog.append({
      type: 'provider.resolved', jobId,
      payload: {
        providerId: route.provider.id, model: route.model, keyName: candidateName,
        keyNames: keyNamesFor(routes, route.provider.id),
      },
    })
    return runToolLoop({ llm, route, candidate: { apiKey: candidateKey, keyName: candidateName }, tools, messages, maxSteps, timeoutMs, ctx, jobId, eventLog, onUsage })
  }
  if (keyPool && typeof keyPool.acquireRoute === 'function') {
    const tried = []
    let lastError = null
    for (;;) {
      let found
      try {
        found = await keyPool.acquireRoute({ routes, exclude: tried })
      } catch (error) {
        if (error?.code === 'no_key') break
        throw error
      }
      const route = found.route
      const lease = found.lease
      const [candidate] = route.keys ?? []
      const candidateKey = lease.apiKey ?? candidate?.apiKey ?? route.apiKey ?? null
      const candidateName = lease.keyName ?? candidate?.keyName ?? route.keyName ?? 'keyless'
      // Echte usage-Zahlen buchen ins TPM-Fenster genau dieses Keys.
      const onUsage = (usage) => {
        if (!candidateKey || typeof keyPool.recordTokens !== 'function') return
        const tokens = Number(usage?.totalTokens ?? ((usage?.promptTokens || 0) + (usage?.completionTokens || 0)))
        if (tokens > 0) keyPool.recordTokens({ providerId: route.provider.id, apiKey: candidateKey, tokens })
      }
      try {
        return await resolveOnce(route, candidateKey, candidateName, onUsage)
      } catch (error) {
        ctx.attempts.push({
          keyName: candidateName,
          code: error?.code || 'runtime_error',
          status: Number.isInteger(error?.status) ? error.status : null,
        })
        if (!isRetryableProviderError(error)) throw error
        lastError = error
        // Diesen Key nicht noch einmal im selben Lauf versuchen.
        tried.push(lease.apiKey ?? candidateKey ?? candidateName)
      } finally {
        lease.release()
      }
    }
    // Alle Keys des Pools erschoepft: den letzten echten Fehler zeigen,
    // nicht einen generischen Vertragsfehler daneben.
    if (lastError) throw lastError
    throw new RuntimeError('contract_invalid', 'Kein Anbieter lieferte eine Antwort', { exit: EXIT.contractInvalid })
  }
  for (let routeIndex = 0; routeIndex < routes.length; routeIndex += 1) {
    const route = routes[routeIndex]
    // Jede Route liefert genau einen Key (oder keinen bei lokalen Providern).
    const [candidate] = route.keys ?? []
    const candidateKey = candidate?.apiKey ?? route.apiKey ?? null
    const candidateName = candidate?.keyName ?? route.keyName ?? 'keyless'
    try {
      return await resolveOnce(route, candidateKey, candidateName)
    } catch (error) {
      ctx.attempts.push({
        keyName: candidateName,
        code: error?.code || 'runtime_error',
        status: Number.isInteger(error?.status) ? error.status : null,
      })
      if (!isRetryableProviderError(error)) throw error
      // Naechste Route probieren — es sei denn, wir waren auf der letzten.
      if (routeIndex === routes.length - 1) throw error
    }
  }
  throw new RuntimeError('contract_invalid', 'Kein Anbieter lieferte eine Antwort', { exit: EXIT.contractInvalid })
}
