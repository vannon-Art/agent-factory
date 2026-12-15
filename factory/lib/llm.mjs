// Modellaufruf mit Werkzeugschleife, Key-Rotation, Provider-Fallback und harter Schrittgrenze.
// Der Koerper ist nach Verantwortung getrennt; hier steht die Schleife:
//   `llm/prompt.mjs`             — Prompt-Groesse und Abschlussfloskel.
//   `llm/setup.mjs`              — Stufen, Capability, Werkzeuge, Rangfolge.
//   `llm/attempts.mjs`           — Fehlversuche je Code, abgelehnte Schluessel.
//   `llm/key-wait.mjs`           — endliches Warten auf einen freien Slot.
//   `llm/compression-hooks.mjs`  — Verdichtung an Runde und Modellwechsel.
import { pickKey, observe, contextFits, keyId, keyCount, rpmLimitFor } from './router.mjs'
import { trace } from './trace.mjs'
import { buildRequest, usageTokens } from './llm/request.mjs'
import { runToolCalls } from './llm/tool-calls.mjs'
import { chatResult, usageCounters } from './llm/result.mjs'
import { chooseReasoningEffort, recordReasoningChoice } from './reasoning.mjs'
import { keysBusy } from './llm/errors.mjs'
import { SERVER_RULE, attemptBudget, classifyStatus } from './llm/status.mjs'
import { FINAL_PROMPT, promptBytesOf } from './llm/prompt.mjs'
import { prepareChat } from './llm/setup.mjs'
import { createAttemptBook } from './llm/attempts.mjs'
import { createKeyWaiter } from './llm/key-wait.mjs'
import { createOutcomeLog } from './llm/outcomes.mjs'
import { handleHttpError } from './llm/http-error.mjs'
import { noteModelCall } from './routing/model-health.mjs'
import { compressBeforeSwitch, compressTurn } from './llm/compression-hooks.mjs'

// Die oeffentliche Prompt-Groesse bleibt hier erreichbar: `chat` und die
// Telemetrie lesen dieselbe Zahl, egal wer sie importiert.
export { promptBytesOf }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// Transportfehler sind keine Modellschritte. Netzfehler, abgelehnte Schluessel,
// Limits und Antworten, die kein JSON sind, sagen nichts ueber das Modell aus —
// sie duerfen ihm deshalb auch kein Werkzeugbudget wegnehmen. Nach drei
// Versuchen ohne eine einzige Modellantwort ist der Provider kaputt, nicht der
// Auftrag: dann bricht der Aufruf mit `provider_unavailable` ab, statt ein
// leeres Ergebnis mit „Budget erschoepft" zu liefern.
export async function chat({ config, messages, model: wantedModel, providerId: pinnedProvider, allowGlobalBase = false, routes: routed = null, fallbackReason = null, maxSteps, limitRpm, role, jobId, agentId = null, contract = null, sessionId = null, workspaceRoot = null, workspaceName = null, workspaceReadOnly = false, factoryWorktree = null, stepHook }) {
  // Stufen, Capability, Werkzeuge und Rangfolge kommen aus `llm/setup.mjs`;
  // danach steht fest, wer gefragt wird und womit.
  const { steps, toolDefs, routes, state, advance: rawAdvance } = await prepareChat({
    config, messages, model: wantedModel, providerId: pinnedProvider,
    allowGlobalBase, routes: routed, fallbackReason, maxSteps, role, jobId,
    contract, sessionId,
  })
  let content = ''
  let usage = null
  let usedKey = null
  let rotations = 0
  let lastProvider = routes[0].providerId
  let lastModel = routes[0].model
  // D2: Die Telemetrie gehoert zu dem Call, der rausging — nicht zu dem Array,
  // das danach noch Assistant-Antwort und Tool-Ergebnisse eingesammelt hat.
  // Deshalb wird die Groesse des letzten Requests gemerkt, nicht am Ende neu
  // gemessen und dem letzten Modell zugeordnet.
  let lastRequestBytes = null
  let lastSuccess = null
  // Ergebnisbuch: Fehlversuche je Route und die `outcomes` der Antwort.
  const { failedAttempt, outcomesFor } = createOutcomeLog()
  // Ein 429 ist eine Aussage des Providers: die Route ist gedrosselt und wird
  // nicht dadurch frei, dass man sie wiederholt anfragt. Dort bleibt es bei
  // einem Warteversuch und danach bei der naechsten Route. Mehrere Versuche
  // gelten fuer das volle Fenster vor dem Request (viele Wartende, ein Slot).
  let limitSeen = false
  // A2/O9: Warten ist endlich, aber ein Versuch reicht fuer eine Welle nicht.
  // Versuchsanzahl und Gesamtbudget liegen in `llm/key-wait.mjs`.
  const waitForSlot = createKeyWaiter({ config, jobId, role })

  // Vor jedem Wechsel auf eine andere Route wird der Kompressionsstatus der
  // Session gelesen: 0 = nicht anfassen, 1 = Agentenkontext verdichten. Das
  // passiert nur, wenn tatsaechlich ein naechstes Modell existiert. Der
  // Statuscheck und die Buchhaltung liegen in `llm/compression-hooks.mjs`.
  const advance = async (from, reason) => {
    const next = routes[state.routeIndex + 1]
    if (next) {
      await compressBeforeSwitch({
        messages, sessionId, jobId, agentId, role,
        nextModel: next.model, reason,
      })
    }
    return rawAdvance(from, reason)
  }

  let step = 1
  let finalAsked = false
  // Zaehler je Fehlercode und abgelehnte Schluessel liegen in
  // `llm/attempts.mjs`: ein Buch je Aufruf, kein Zustand ueber Aufrufe hinweg.
  const attemptsBook = createAttemptBook({ jobId, role })
  const { bump, noteTransportFailure, rejectionFor } = attemptsBook
  // Nach dem letzten Tool-Schritt bekommt das Modell genau eine Chance ohne
  // Tools. Sonst endet ein langer Rechercheauftrag mit leerem Content und
  // ohne CONTRACT, obwohl die Belege bereits im Kontext liegen.
  while (step <= steps + 1 && state.routeIndex < routes.length) {
    const finalOnly = step > steps
    if (finalOnly && !finalAsked && steps > 0 && messages.some((m) => m.role === 'tool')) {
      messages.push({ role: 'user', content: FINAL_PROMPT })
      finalAsked = true
      await trace('llm.finalize', { jobId, role, schritt: step })
    }
    // Mid-Turn: neue Board-Beitraege werden vor dem naechsten Modellschritt
    // eingespielt, nicht erst im naechsten Job. Ein einzelner Completion-Call
    // ohne Tool-Schritt kann naturgemaess nicht unterbrochen werden.
    if (stepHook) {
      const note = await stepHook()
      if (note) {
        messages.push({ role: 'user', content: note })
        await trace('board.midturn', { jobId, role, zeichen: note.length, schritt: step })
      }
    }
    const route = routes[state.routeIndex]
    // Turn-Ebene: erst verdichten, dann messen. Die Turn-Schwelle liegt unter
    // der Agent-Schwelle; ein kurzer Prompt wird nicht angefasst. Der Status
    // der Session entscheidet, ob das ueberhaupt passieren darf.
    await compressTurn({ messages, sessionId, jobId, agentId, role, model: route.model })
    // Frisch messen, nicht die Anfangshoehe: die Routing-Entscheidung gilt dem
    // Prompt, der jetzt rausgeht — mit allen Tool-Ergebnissen darin. Dieselbe
    // Zahl geht als `requestBytes` in den Request und in die Telemetrie.
    const requestBytes = promptBytesOf(messages)
    // Ohne Budget-Angabe kann `contextFits` nichts entscheiden: der Fallback
    // rechnet `bytes <= contextWindow * 4`, ohne Angabe also gegen 0. Ein
    // Modell ohne Daten wuerde damit jeden Prompt ablehnen; deshalb wird nur
    // geprueft, wenn es eine Angabe gibt.
    const hasBudget = Boolean(route.model?.capability) || Number(route.model?.contextWindow) > 0
    // Route 0 war frueher ausgenommen. [VERMUTUNG] Ob das Absicht war, steht
    // nirgends; beobachtbar war nur: der Prompt ging ungeprueft raus und der
    // Provider antwortete mit einem Fehler statt die Route zu wechseln. Geprueft
    // wird jetzt jede Route mit Budget-Angabe, jede Fallback-Route wie bisher.
    // Kleine Fallback-Kontexte duerfen den laufenden Job nicht zerschneiden:
    // die Rangfolge kennt kein Provider-Vorrecht.
    if ((hasBudget || state.routeIndex > 0) && !contextFits(route.model, requestBytes)) {
      if (!(await advance(route, 'context_too_small'))) break
      continue
    }

    let keyIndex
    try {
      keyIndex = await pickKey(rpmLimitFor(route.providerId, limitRpm), route.providerId)
    } catch (error) {
      if (error.code === 'keys_busy') {
        const rejected = rejectionFor(route, { requireAll: false })
        if (rejected) throw rejected
      }
      // A2: Ein gesperrter Key ist kein Urteil ueber das Modell. Ein kurzer
      // Cooldown ist aber auch kein Grund, die naechste Route zu verbrauchen:
      // erst abwarten, dann wechseln. Vorher zaehlte `advance('keys_busy')` den
      // Wechsel, bevor der Key wieder frei war — die Folgeroute bekam nie einen
      // Request, und der Job endete mit dem Limitfehler der ersten Route.
      // Nach einem HTTP-Fehler ist Warten keine Diagnose: sonst zieht der
      // Wartepfad die Kette auf Route 0 zurueck, der Transportzaehler kommt nie
      // auf drei und ein toter Provider endet als "alle Schluessel gesperrt".
      // Die letzte Route hat keinen Nachfolger; dort wird gewartet statt aufgegeben.
      const lastRoute = state.routeIndex >= routes.length - 1
      // Sind alle Schluessel dieser Route bereits im Cooldown und wartet eine
      // Alternative, ist Warten Verschwendung: die gedrosselte Route wird
      // nicht durch wiederholtes Fragen frei.
      if (error.code === 'keys_busy' && error.allCooling && !lastRoute && await advance(route, 'keys_cooling')) continue
      if (error.code === 'keys_busy' && await waitForSlot({ error, route, limitSeen, lastRoute })) continue
      // `no_key` ist dauerhaft und wartet nicht: naechster Kandidat.
      if (await advance(route, error.code || 'no_key')) continue
      throw error
    }

    lastProvider = route.providerId
    lastModel = route.model
    usedKey = keyId(route.providerId, keyIndex)
    const started = Date.now()
    await trace('routing.pick', {
      jobId,
      role,
      key: usedKey,
      modell: route.model.id,
      provider: route.providerId,
      schritt: step,
    })

    lastRequestBytes = requestBytes
    // Reasoning-Stufe pro Aufruf. Ohne belegte Capability bleibt das Feld leer:
    // ein unbekanntes Feld an einem Modell ohne Support ist ein Providerfehler.
    // Die Stufe wird am Job vermerkt, damit der Ledger sie spaeter vergleichen
    // kann statt sie zu raten.
    const lastUser = [...messages].reverse().find((msg) => msg.role === 'user')?.content || ''
    const reasoningEffort = chooseReasoningEffort({
      role,
      task: String(lastUser),
      provider: route.providerId,
      model: route.model.id,
      supportsThinking: route.model.capability?.supportsThinking === true,
      // Nennt die Capability erlaubte Stufen, wird darauf abgebildet: NVIDIA
      // fuehrt fuer mehrere Modelle `none|low|high`, `medium` waere dort ein 400.
      allowedEfforts: route.model.capability?.reasoningEfforts || null,
    })
    recordReasoningChoice(jobId, reasoningEffort)
    const request = buildRequest({ route, keyIndex, messages, toolDefs, finalOnly, config, reasoningEffort })
    let response
    let status = 0
    try {
      response = await fetch(request.url, request.init)
      status = response.status
    } catch (error) {
      // `park` kommt aus der Tabellenzeile: ein Netzfehler gehoert dem Provider,
      // nicht dem Schluessel — sonst parkt der Key und der zweite Versuch findet
      // keinen Schluessel statt einen zweiten Request.
      const netzRule = classifyStatus(0)
      await observe(route.providerId, keyIndex, { status: 0, ms: Date.now() - started, limit: limitRpm, park: netzRule.park })
      // Kein Byte angekommen: ein Urteil ueber die Route, nicht ueber den Key.
      noteModelCall({ provider: route.providerId, model: route.model.id, status: 0, error: error.message })
      failedAttempt(route, 0, started)
      await trace('llm.fehler', {
        jobId,
        role,
        key: usedKey,
        provider: route.providerId,
        fehler: error.message,
      })
      // Ein Netzfehler ist ein Transportproblem: kein `step += 1`.
      await sleep(netzRule.backoffMs)
      await noteTransportFailure(route, 'netz', 0, { fehler: error.message }, netzRule)
      continue
    }

    // Der Body wird genau einmal gelesen. Vorher las der 5xx-Zweig `errorBody`,
    // danach scheiterte `response.json()` am verbrauchten Stream und meldete
    // "kein JSON" — der Providerfehler war damit unlesbar.
    const rawBody = await response.text().catch(() => '')

    // Eine Tabelle entscheidet, was der Status bedeutet (`llm/status.mjs`).
    // Hier steht nur noch, was mit der Aktion zu tun ist — keine zweite
    // Klassifikation, kein zweites Exit-Mapping.
    const rule = classifyStatus(status)
    // Ein 429 ist eine Aussage ueber die Route. Ab hier hoechstens ein
    // Warteversuch, danach entscheidet die Rangfolge; der Cooldown des
    // Schluessels ist kein Grund, dieselbe gedrosselte Route zu wiederholen.
    if (rule.kind === 'limit') limitSeen = true
    if (rule.kind === 'auth' || rule.kind === 'limit') {
      // Der Providertext geht mit in den Key-Zustand: ohne ihn nennt `pickKey`
      // beim naechsten Mal nur "HTTP 401" und nicht "Invalid JWT". Ein Limit
      // hat keinen Keytext — dort bleibt es leer.
      await observe(route.providerId, keyIndex, {
        status,
        ms: Date.now() - started,
        limit: limitRpm,
        park: rule.park,
        // Auch ein 429 braucht seinen Text: nur "requests per minute" ist ein
        // RPM-Bremspunkt, "tokens per minute" oder ein Quota-Text nicht
        // (`routing/calibration.mjs`, `throttleScopeFor`). Vorher verwarf
        // dieser Zweig den Body und jeder 429 galt blind als RPM-Limit.
        body: rawBody.slice(0, 300),
      })
      failedAttempt(route, status, started)
      // Den Providertext sichern: er ist die einzige Auskunft, die ein toter
      // Key hergibt. 429 hat keinen Keytext — dort bleibt es beim Limitpfad.
      const rejectedBody = rule.kind === 'limit' ? '' : rawBody.slice(0, 300)
      await trace('routing.rotation', {
        jobId,
        role,
        key: usedKey,
        provider: route.providerId,
        status,
        hinweis: rule.kind === 'limit' ? 'Limit erreicht, naechster Schluessel' : 'Schluessel abgelehnt',
        ...(rejectedBody ? { body: rejectedBody } : {}),
      })
      rotations += 1
      await sleep(rule.backoffMs)
      // Bei einem Limit ist die naechste Route der naechste sinnvolle Schritt,
      // nicht das Warten auf den eigenen Cooldown: der Grund im Trace bleibt
      // `rpm_limit`. Vorher galt das nur fuer einen einzelnen Schluessel; mit
      // mehreren Schluesseln wartete der Aufruf 3 s auf denselben gedrosselten
      // Provider, obwohl die Rangfolge bereits eine freie Route hatte.
      if (rule.kind === 'limit' && state.routeIndex + 1 < routes.length && await advance(route, 'rpm_limit')) {
        continue
      }
      // Sind danach alle Schluessel dieses Providers abgelehnt, ist der Fehler
      // die Ablehnung selbst: kein Transportfehler, kein Cooldown, kein Retry.
      // Vorher sammelten 401er Transportfehler, bis `provider_unavailable` kam —
      // ein toter Key sah aus wie ein kaputter Provider.
      if (rule.kind === 'auth') {
        attemptsBook.noteRejection(usedKey, { status, body: rejectedBody })
        const rejected = rejectionFor(route)
        if (rejected) {
          if (state.routeIndex + 1 < routes.length && await advance(route, 'key_rejected')) continue
          throw rejected
        }
      }
      // 401/403/429 sind Schluessel- und Limitprobleme, keine Modellschritte.
      if (rule.kind === 'limit') {
        // Ein Umlauf je Schluessel, dann ist das Fenster die Auskunft. Vorher
        // zaehlte ein 429 als Transportfehler und endete als
        // `provider_unavailable (rpm_limit)` — ein Limit als Ausfall.
        if (bump(rule) > attemptBudget(rule, keyCount(route.providerId))) {
          throw keysBusy(`rpm_limit ${route.providerId}`)
        }
        continue
      }
      // Eine Ablehnung ist kein Transportfehler: der naechste Schluessel bekommt
      // seinen Versuch. Vorher zaehlte sie Richtung `provider_unavailable` und
      // ein 401 mit zwei Keys endete als "Provider nicht erreichbar".
      continue
    }

    if (!response.ok) {
      // Klassifikation und Buchung liegen in `llm/http-error.mjs`; der Aufruf
      // hier wiederholt die Schleife wie vorher.
      await handleHttpError({
        route, status, rawBody, rule, started, limitRpm, jobId, role,
        routes, state, advance, failedAttempt, noteTransportFailure, sleep, keyIndex, messages,
      })
      continue
    }

    let data
    try {
      data = JSON.parse(rawBody)
    } catch {
      // Ohne observe bliebe der Inflight-Zaehler fuer immer stehen.
      await observe(route.providerId, keyIndex, { status, ms: Date.now() - started, limit: limitRpm })
      failedAttempt(route, status, started)
      await trace('llm.fehler', {
        jobId,
        role,
        key: usedKey,
        provider: route.providerId,
        status,
        fehler: 'Antwort war kein JSON',
      })
      // Eine Antwort ohne JSON ist ein Providerproblem, kein "unbekannter
      // Status": desselben Budget wie 5xx, sonst kostet ein kaputter Body den
      // Job nach einem Versuch.
      const keinJson = SERVER_RULE
      await sleep(keinJson.backoffMs)
      await noteTransportFailure(route, 'kein_json', status, {}, keinJson)
      continue
    }
    usage = data.usage || usage
    const used = usageTokens(usage)
    lastSuccess = { route, ms: Date.now() - started, tokens: used }
    await observe(route.providerId, keyIndex, { status, ms: Date.now() - started, limit: limitRpm, tokens: used })
    // Ein Erfolg setzt den Fehlschlag-Zaehler dieses Modells zurueck.
    noteModelCall({ provider: route.providerId, model: route.model.id, status })
    await trace('routing.done', {
      jobId,
      role,
      key: usedKey,
      provider: route.providerId,
      modell: route.model.id,
      status,
      ms: Date.now() - started,
      tokens: used,
      ...usageCounters(usage, messages),
    })
    const message = data.choices?.[0]?.message || {}
    content = message.content || content
    const calls = message.tool_calls || []

    if (!calls.length) {
      return chatResult({
        content,
        usage,
        route,
        steps: step,
        key: usedKey,
        rotations,
        fallbacks: state.fallbacks,
        outcomes: outcomesFor(route, true, lastSuccess),
      })
    }

    // Ein Provider darf trotz fehlender Tools Tool-Calls liefern. Dann nicht
    // ausfuehren: das Budget ist vorbei, der Contract bleibt ehrlich ungueltig.
    if (finalOnly) {
      return chatResult({
        content,
        usage,
        route,
        steps: step,
        key: usedKey,
        abgeschnitten: true,
        rotations,
        fallbacks: state.fallbacks,
        outcomes: outcomesFor(route, true, lastSuccess),
      })
    }

    messages.push({ role: 'assistant', content: message.content || '', tool_calls: calls })

    await runToolCalls(calls, { messages, role, jobId, sessionId, workspaceRoot, workspaceName, workspaceReadOnly, factoryWorktree })
    step += 1
  }

  return chatResult({
    content,
    usage,
    route: { providerId: lastProvider, model: lastModel },
    steps,
    key: usedKey,
    abgeschnitten: true,
    rotations,
    fallbacks: state.fallbacks,
    outcomes: outcomesFor({ providerId: lastProvider, model: lastModel }, false, lastSuccess),
    // D2: die Antwortgroesse in UTF-16-Zeichen sagt nichts ueber den Prompt.
    // Gemeldet wird die Groesse des letzten tatsaechlichen Requests. Nur wenn
    // kein Request rausging (Abbruch direkt an der Budget-Pruefung), gibt es
    // keinen Bezug und es wird der aktuelle Prompt gemessen.
    contextFits: contextFits(lastModel, lastRequestBytes === null ? promptBytesOf(messages) : lastRequestBytes),
  })
}
