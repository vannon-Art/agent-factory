// P4-Nachtrag: die Prompt-Groesse ist der Prompt in UTF-8-Bytes, frisch vor
// jeder Routing-Entscheidung gemessen — nicht eine Momentaufnahme vor der
// Werkzeugschleife und nicht die Antwort in UTF-16-Zeichen.
//
// Zwei belegte Bug-Klassen (LILLITH-Befund, von VANNON vor dem Fix am Code
// bestaetigt): `factory/lib/llm.mjs` mass `promptBytes` einmal vor der Schleife
// und nutzte ihn danach fuer `contextFits` — obwohl `messages` durch
// FINAL_PROMPT, stepHook-Notiz, Assistant-Antworten und jedes Tool-Ergebnis
// waechst. Und der Abschluss-Report reichte `content.length` in UTF-16-Code-
// Units an `contextFits`, also die Antwort statt des Prompts.
//
// Der erste Anlauf prueft nur `promptBytesOf` und `contextFits` zusammengesteckt.
// LILLITH hat das per Mutation widerlegt: `promptBytesOf(messages)` an der
// Routing-Zeile durch `promptBytesOf([])` ersetzt, Suite blieb 12 PASS/Exit 0.
// Deshalb laeuft hier jetzt der echte `chat()`-Pfad mit gestubbtem Transport:
// `globalThis.fetch` wird ersetzt, es geht kein Byte ins Netz, aber Routing,
// Werkzeugschleife und Telemetrie sind die echten.
//
// Grenzen, die hier NICHT geprueft werden und nicht als geprueft gelten:
// - ein echter Provider mit echter 400-Antwort (Live-Abnahme),
// - ein Prompt, der erst nach dem letzten Request waechst: der Schleifenabbruch
//   erreicht diesen Zustand nicht, siehe Kommentar bei der Telemetrie-Pruefung.
//
// Routing braucht einen Schluessel-Pool (Provider-Template 'agnes' + ein
// Dummy-Key) und eine DB. Beides wird hier in ein eigenes Temp-Verzeichnis
// gelegt und am Ende entfernt.
import path from 'node:path'
import { mkdir, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.llm-budget-data')

await rm(TMP, { recursive: true, force: true })
await mkdir(TMP, { recursive: true })
process.env.FACTORY_DATA_DIR = TMP
process.env.FACTORY_DB = path.join(TMP, 'factory.db')
process.env.FACTORY_PROVIDER = 'agnes'
// Zwei Dummy-Keys: ein 500er setzt den benutzten Key in Cooldown. Mit nur
// einem Key wartet die Schleife auf das Cooldown-Ende und setzt die Route auf 0
// zurueck — der Fall landete dann wieder auf Route 0 statt auf der Eskalation.
// Mit zwei Keys laeuft die Kette wie im Betrieb weiter.
process.env.AGNES_API_KEY = 'llm-budget-fixture-1,llm-budget-fixture-2'
process.env.FACTORY_RPM_LIMIT = '100'

const { chat, promptBytesOf } = await import('../lib/llm.mjs')
const { contextFits } = await import('../lib/router.mjs')
const { closeDb } = await import('../lib/db.mjs')

let checks = 0
let failed = 0
const ok = (name, cond, detail = '') => {
  checks += 1
  if (cond) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

// --- 1. Bytes, nicht UTF-16-Einheiten ---------------------------------------
const umlautMessages = [{ role: 'user', content: 'ä'.repeat(10) }]
const umlautJson = JSON.stringify(umlautMessages)
ok('llmBudget.utf8_bytes_not_code_units',
  promptBytesOf(umlautMessages) === Buffer.byteLength(umlautJson, 'utf8') &&
  promptBytesOf(umlautMessages) - umlautJson.length === 10,
  `bytes=${promptBytesOf(umlautMessages)} json.length=${umlautJson.length}`)

const emojiMessages = [{ role: 'user', content: '😀'.repeat(5) }]
const emojiJson = JSON.stringify(emojiMessages)
ok('llmBudget.surrogate_pairs_count_four_bytes',
  promptBytesOf(emojiMessages) - emojiJson.length === 10,
  `bytes=${promptBytesOf(emojiMessages)} json.length=${emojiJson.length}`)

// Escaping ist ASCII: dort sind Bytes und UTF-16-Einheiten gleich. Der Wert
// muss trotzdem beides sein, sonst misst der Helfer etwas anderes als JSON.
const escapedMessages = [{ role: 'tool', content: 'a"b\\c\n' }]
const escapedJson = JSON.stringify(escapedMessages)
ok('llmBudget.json_escapes_counted',
  promptBytesOf(escapedMessages) === Buffer.byteLength(escapedJson, 'utf8') &&
  promptBytesOf(escapedMessages) === escapedJson.length &&
  escapedJson.length > escapedMessages[0].content.length,
  `bytes=${promptBytesOf(escapedMessages)} len=${escapedJson.length} roh=${escapedMessages[0].content.length}`)

// --- 2. Rand- und Reinheitsfaelle --------------------------------------------
ok('llmBudget.empty_and_invalid_measurable',
  promptBytesOf([]) === 2 && promptBytesOf(null) === 2 && promptBytesOf(undefined) === 2,
  `leer=${promptBytesOf([])} null=${promptBytesOf(null)}`)

const purityInput = [{ role: 'user', content: 'kurz' }]
const purityBefore = purityInput.length
promptBytesOf(purityInput)
ok('llmBudget.helper_is_pure',
  purityInput.length === purityBefore && purityInput[0].content === 'kurz',
  `laenge=${purityInput.length}`)

// --- 3. Budget-Grenze des Fallback-Pfads (4 Byte/Token) ----------------------
// `contextFits` ohne Registry-Capability rechnet 4 Byte pro Kontext-Token.
ok('llmBudget.fallback_boundary_inclusive',
  contextFits({ contextWindow: 1000 }, 4000) === true &&
  contextFits({ contextWindow: 1000 }, 4001) === false,
  `4000=${contextFits({ contextWindow: 1000 }, 4000)} 4001=${contextFits({ contextWindow: 1000 }, 4001)}`)
// Gefunden, nicht gefixt: der Fallback-Pfad in `factory/lib/router.mjs` hat
// keinen Guard fuer negative Bytes (`-1 <= 4000` ist true), waehrend
// `contextFitsCapability` `used < 0` ablehnt. `router.mjs` liegt ausserhalb
// dieses Scopes; hier steht nur der Capability-Zweig, der den Guard hat.
ok('llmBudget.capability_rejects_negative',
  contextFits({ capability: { maxInputTokens: 1000, bytesPerToken: 2 } }, -1) === false)

// --- 4. Registry-Capability-Pfad (maxInputTokens x bytesPerToken) ------------
const capable = { capability: { maxInputTokens: 1000, bytesPerToken: 2 } }
ok('llmBudget.capability_boundary_inclusive',
  contextFits(capable, 2000) === true && contextFits(capable, 2001) === false)

// --- 5. Wachstum: der Prompt faellt aus dem Budget, nicht die Antwort -------
const trail = [
  { role: 'system', content: 'Du bist ein Werkstattagent.' },
  { role: 'user', content: 'Pruefe die Progressionsdomaene.' },
]
const model = { contextWindow: 1000 }
const beforeBytes = promptBytesOf(trail)
const beforeFits = contextFits(model, beforeBytes)

trail.push({ role: 'assistant', content: '', tool_calls: [{ id: 'call-1', type: 'function', function: { name: 'read_file', arguments: '{"path":"factory/lib/skills.mjs"}' } }] })
trail.push({ role: 'tool', content: 'x'.repeat(4200) })
const afterBytes = promptBytesOf(trail)
const afterFits = contextFits(model, afterBytes)

ok('llmBudget.tool_result_grows_prompt',
  afterBytes - beforeBytes >= 4200,
  `vorher=${beforeBytes} nachher=${afterBytes}`)
ok('llmBudget.grown_prompt_changes_decision',
  beforeFits === true && afterFits === false,
  `vorher=${beforeBytes}/${beforeFits} nachher=${afterBytes}/${afterFits}`)
// Eine Antwort mit 4200 Zeichen waere in UTF-16-Einheiten genauso gross; der
// Unterschied zeigt sich erst in Bytes und an der frischen Messung. Der alte
// Fehler haette `beforeBytes` fuer den zweiten Schritt weiterverwendet und den
// Prompt faelschlich als passend gemeldet.
ok('llmBudget.no_stale_snapshot_contract',
  contextFits(model, beforeBytes) === true && contextFits(model, promptBytesOf(trail)) === false)

// --- 6. FINAL_PROMPT und stepHook-Notiz zaehlen mit -------------------------
const stepTrail = [{ role: 'user', content: 'Start' }]
const t0 = promptBytesOf(stepTrail)
stepTrail.push({ role: 'user', content: 'Das Werkzeugbudget ist erschoepft. Rufe keine Tools mehr auf.' })
const t1 = promptBytesOf(stepTrail)
stepTrail.push({ role: 'user', content: 'Neuer Board-Beitrag waehrend des Turns.' })
const t2 = promptBytesOf(stepTrail)
ok('llmBudget.final_and_midturn_notes_count',
  t1 > t0 && t2 > t1 && t2 - t0 > 60,
  `t0=${t0} t1=${t1} t2=${t2}`)

// --- 7. Der echte chat()-Pfad, Transport gestubbt ---------------------------
// Route: nur die Modellfelder, die `buildRequest` und `contextFits` benutzen.
const mk = (id, window) => ({
  providerId: 'agnes',
  model: {
    id,
    baseUrl: 'http://stub.localhost/v1',
    auth: 'bearer',
    supportsTools: true,
    maxTokens: 64,
    ...(window === undefined ? {} : { contextWindow: window }),
  },
})
const toolCall = (name, args) => ({ id: `call-${name}`, type: 'function', function: { name, arguments: JSON.stringify(args) } })
const jsonResponse = (payload, status = 200) => new Response(JSON.stringify(payload), { status, headers: { 'Content-Type': 'application/json' } })
const completion = (message) => jsonResponse({
  id: 'stub',
  choices: [{ index: 0, message }],
  usage: { prompt_tokens: 1, completion_tokens: 1 },
})

// requestStub: zeichnet jeden echten Request auf (Body = das, was rausging).
function requestStub(handler) {
  const requests = []
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body)
    requests.push({ url, body })
    return handler(body, requests)
  }
  return requests
}
const realFetch = globalThis.fetch

// 7a) Werkzeug-Ergebnis treibt Route 0 ueber ihr Budget: die Route wechselt
// VOR dem zweiten Call, statt den zu kleinen Kontext an den Provider zu
// schicken. Budget 10 Kontext-Token = 40 Byte: der Startprompt (35 Byte) passt
// hinein, das `list_dir`-Ergebnis nicht mehr.
let requests = requestStub((body, all) => (
  all.length === 1
    ? completion({ role: 'assistant', content: '', tool_calls: [toolCall('list_dir', { path: 'factory/lib' })] })
    : completion({ role: 'assistant', content: 'fertig' })
))
const toolRun = await chat({
  config: { requestTimeoutMs: 5000 },
  messages: [{ role: 'user', content: 'Start' }],
  routes: [mk('m-small', 10), mk('m-big', 100000)],
  maxSteps: 3,
  limitRpm: 100,
  role: 'editor',
  jobId: 'llm-budget-tool',
})
const toolModels = requests.map((r) => r.body.model)
const toolMessages = requests[1].body.messages
ok('llmBudget.tool_result_escalates_route',
  toolModels.join(',') === 'm-small,m-big' && toolRun.model === 'm-big',
  `requests=${toolModels.join(',')} model=${toolRun.model} bytes=${promptBytesOf(toolMessages)}`)
ok('llmBudget.escalation_happens_before_the_call',
  toolModels.filter((m) => m === 'm-small').length === 1 &&
  toolMessages.some((m) => m.role === 'tool') &&
  promptBytesOf(toolMessages) > 10 * 4,
  `small_calls=${toolModels.filter((m) => m === 'm-small').length} bytes=${promptBytesOf(toolMessages)}`)
globalThis.fetch = realFetch

// 7b) Fallback-Route (Index > 0) eskaliert ebenfalls vor dem Call: erste Route
// antwortet 500, die zweite ist zu klein fuer die stepHook-Notiz, die dritte
// bekommt den Prompt. Kein Request darf an die zu kleine Route gehen.
requests = requestStub((body, all) => {
  if (all.length === 1) return jsonResponse({ error: 'stub 500' }, 500)
  return completion({ role: 'assistant', content: 'fertig' })
})
let hookCalls = 0
const fallbackRun = await chat({
  config: { requestTimeoutMs: 5000 },
  messages: [{ role: 'user', content: 'Start' }],
  routes: [mk('m-a', 100000), mk('m-b', 10), mk('m-c', 100000)],
  maxSteps: 2,
  limitRpm: 100,
  role: 'editor',
  jobId: 'llm-budget-fallback',
  stepHook: async () => {
    hookCalls += 1
    return hookCalls === 1 ? '' : 'x'.repeat(400)
  },
})
const fallbackModels = requests.map((r) => r.body.model)
ok('llmBudget.fallback_route_escalates_before_call',
  fallbackModels.join(',') === 'm-a,m-c' && fallbackRun.model === 'm-c' && fallbackRun.fallbacks === 2,
  `requests=${fallbackModels.join(',')} model=${fallbackRun.model} fallbacks=${fallbackRun.fallbacks}`)
globalThis.fetch = realFetch

// 7c) Ohne Budget-Angabe wird Route 0 nicht geprueft: `contextFits` kann gegen
// 0 Byte rechnen und wuerde jeden Prompt ablehnen. Das ist der bewahrte
// Ist-Zustand — ob das Produkt ihn will, ist eine Entscheidung des Owners, hier
// steht nur, was passiert. [VERMUTUNG] Absicht, nicht belegt.
requests = requestStub(() => completion({ role: 'assistant', content: 'fertig' }))
const noBudgetRun = await chat({
  config: { requestTimeoutMs: 5000 },
  messages: [{ role: 'user', content: 'Start' }],
  routes: [mk('m-nobudget'), mk('m-big', 100000)],
  maxSteps: 1,
  limitRpm: 100,
  role: 'editor',
  jobId: 'llm-budget-nobudget',
  stepHook: async () => 'x'.repeat(400),
})
ok('llmBudget.route0_without_budget_is_not_checked',
  requests.map((r) => r.body.model).join(',') === 'm-nobudget' && noBudgetRun.model === 'm-nobudget',
  `requests=${requests.map((r) => r.body.model).join(',')}`)
globalThis.fetch = realFetch

// 7d) Passt keine weitere Route, endet der Lauf als abgeschnitten — der Prompt
// geht NICHT an die zu kleine Route, und die Telemetrie meldet die Groesse des
// letzten echten Requests, nicht das danach gewachsene Array (D2). Mit dem
// alten Code waere die Zahl `false` (gewachsenes Array), hier ist sie `true`
// (der Request passte) — genau darin liegt der Unterschied.
requests = requestStub((body, all) => (
  all.length === 1
    ? completion({ role: 'assistant', content: '', tool_calls: [toolCall('list_dir', { path: 'factory/lib' })] })
    : completion({ role: 'assistant', content: 'unerwartet' })
))
const breakRun = await chat({
  config: { requestTimeoutMs: 5000 },
  messages: [{ role: 'user', content: 'Start' }],
  routes: [mk('m-only', 10)],
  maxSteps: 3,
  limitRpm: 100,
  role: 'editor',
  jobId: 'llm-budget-break',
})
const breakRequestBytes = promptBytesOf(requests[0].body.messages)
const grownBytes = breakRequestBytes + 1200
ok('llmBudget.break_reports_last_request_bytes',
  breakRun.abgeschnitten === true &&
  requests.length === 1 &&
  breakRun.contextFits === true &&
  contextFits(mk('m-only', 10).model, breakRequestBytes) === true &&
  contextFits(mk('m-only', 10).model, grownBytes) === false,
  `requests=${requests.length} requestBytes=${breakRequestBytes} contextFits=${breakRun.contextFits} grownFits=${contextFits(mk('m-only', 10).model, grownBytes)}`)
globalThis.fetch = realFetch

// --- 8. Transportfehler duerfen kein Tool-Budget kosten ---------------------
// Dokumentierter Defekt: `step += 1` lief auch im Netz-`catch`, bei 401/403/429
// und bei „Antwort war kein JSON". Ein Job mit `maxSteps: 2` endete nach zwei
// kaputten Transporten mit „Budget erschoepft" (FINAL_PROMPT), obwohl das Modell
// nie ein Werkzeug gesehen hatte. Der Provider-Fehler wurde als Modellfehler
// verkauft.
//
// Neuer Vertrag (benannte Verhaltensaenderung): nach drei Transportfehlern
// bricht `chat()` mit `code: 'provider_unavailable'` ab, statt ein leeres
// Ergebnis mit `abgeschnitten` zurueckzugeben. Aufrufer behandeln `error.code`
// bereits (`no_key`, `keys_busy`).
const FINAL_MARKER = 'Werkzeugbudget ist erschoepft'
const hasFinalPrompt = (requestsList) => requestsList.some((r) =>
  (r.body.messages || []).some((m) => String(m.content || '').includes(FINAL_MARKER)))

// Der Transport, der auf DERSELBEN Route mehrfach scheitert, ohne dass ein
// Schluesselwechsel greift: HTTP 200 mit kaputtem Body. Genau dort lief der
// alte `step += 1` und hat das Modell-Budget verbraucht, obwohl das Modell nie
// geantwortet hat. (Ein 500er auf einer einzelnen Route schiebt dagegen schon
// `routeIndex` weiter und endet frueher — auch ein Defekt, aber ein anderer:
// `advance()` zaehlt den Wechsel, bevor es weiss, ob es eine naechste Route gibt.)
const garbageResponse = () => new Response('<html>proxy error</html>', { status: 200, headers: { 'Content-Type': 'text/html' } })

// 8a) Nur kaputte Transporte: kein Tool-Call, kein FINAL_PROMPT, sauberer Abbruch.
requests = requestStub(() => garbageResponse())
let transportError = null
let transportResult = null
try {
  transportResult = await chat({
    config: { requestTimeoutMs: 5000 },
    messages: [{ role: 'user', content: 'Start' }],
    routes: [mk('m-only', 100000)],
    maxSteps: 2,
    limitRpm: 100,
    role: 'editor',
    jobId: 'llm-budget-transport',
  })
} catch (error) {
  transportError = error
}
globalThis.fetch = realFetch
ok('llmBudget.transport_failure_is_not_budget_exhaustion',
  transportError?.code === 'provider_unavailable' &&
  transportResult === null &&
  !hasFinalPrompt(requests),
  `error=${transportError?.code || 'kein Fehler'} result=${transportResult ? 'Ergebnis' : 'null'} requests=${requests.length} final=${hasFinalPrompt(requests)}`)

// 8b) Genau drei Transportversuche, dann Schluss — nicht `steps + 1`.
ok('llmBudget.transport_retry_bounded',
  requests.length === 3,
  `requests=${requests.length}`)

// 8c) Ein einzelner Transportfehler frisst keinen Modellschritt: der zweite
// Request geht mit Werkzeugen raus (nicht als finalOnly ohne Tools). Mit dem
// alten Code waere `step` nach dem kaputten Body schon bei 2 und der Request
// traege keine `tools`-Liste — genau das ist der Defekt.
requests = requestStub((body, all) => {
  if (all.length === 1) return garbageResponse()
  if (all.length === 2) return completion({ role: 'assistant', content: '', tool_calls: [toolCall('list_dir', { path: 'factory/lib' })] })
  return completion({ role: 'assistant', content: 'fertig' })
})
const surviveRun = await chat({
  config: { requestTimeoutMs: 5000 },
  messages: [{ role: 'user', content: 'Start' }],
  routes: [mk('m-only', 100000)],
  maxSteps: 1,
  limitRpm: 100,
  role: 'editor',
  jobId: 'llm-budget-survive',
})
globalThis.fetch = realFetch
const secondHadTools = Array.isArray(requests[1]?.body?.tools) && requests[1].body.tools.length > 0
ok('llmBudget.transport_failure_keeps_tool_budget',
  requests.length === 3 &&
  secondHadTools &&
  surviveRun.content === 'fertig' &&
  surviveRun.model === 'm-only',
  `requests=${requests.length} toolsImZweiten=${secondHadTools} content=${JSON.stringify(surviveRun.content)}`)

// 8d) Der gute Abschluss bleibt: wurde ein Werkzeug benutzt, kommt FINAL_PROMPT
// und der letzte Request geht ohne `tools` raus.
requests = requestStub((body, all) => (
  all.length === 1
    ? completion({ role: 'assistant', content: '', tool_calls: [toolCall('list_dir', { path: 'factory/lib' })] })
    : completion({ role: 'assistant', content: 'abschluss' })
))
const finalRun = await chat({
  config: { requestTimeoutMs: 5000 },
  messages: [{ role: 'user', content: 'Start' }],
  routes: [mk('m-only', 100000)],
  maxSteps: 1,
  limitRpm: 100,
  role: 'editor',
  jobId: 'llm-budget-final',
})
globalThis.fetch = realFetch
const finalRequest = requests[1]?.body || {}
ok('llmBudget.final_prompt_only_after_tool_result',
  requests.length === 2 &&
  Array.isArray(finalRequest.messages) &&
  finalRequest.messages.some((m) => String(m.content || '').includes(FINAL_MARKER)) &&
  finalRequest.tools === undefined &&
  finalRun.content === 'abschluss',
  `requests=${requests.length} final=${hasFinalPrompt(requests)} tools=${finalRequest.tools === undefined ? 'aus' : 'an'}`)

// 8e) 429 auf derselben Route (zwei Schluessel, also kein Einzelkey-Fallback)
// ist ebenfalls ein Transportfehler und kein Modellschritt. Der Fall steht am
// Ende, weil `observe` die Schluessel in den Cooldown schickt — alles danach
// wuerde auf `keys_busy` warten statt zu messen.
requests = requestStub(() => jsonResponse({ error: 'rate limited' }, 429))
let rateError = null
let rateResult = null
try {
  rateResult = await chat({
    config: { requestTimeoutMs: 5000 },
    messages: [{ role: 'user', content: 'Start' }],
    routes: [mk('m-only', 100000)],
    maxSteps: 2,
    limitRpm: 100,
    role: 'editor',
    jobId: 'llm-budget-429',
  })
} catch (error) {
  rateError = error
}
globalThis.fetch = realFetch
ok('llmBudget.rate_limit_is_transport_not_model_step',
  ['provider_unavailable', 'keys_busy'].includes(rateError?.code) &&
  rateResult === null &&
  requests.length <= 3 &&
  !hasFinalPrompt(requests),
  `error=${rateError?.code || 'kein Fehler'} requests=${requests.length} final=${hasFinalPrompt(requests)}`)

console.log(`${failed ? 'FAIL' : 'PASS'}  llmBudget (${checks} Pruefungen, ${failed} Fehler)`)
closeDb()
await rm(TMP, { recursive: true, force: true })
process.exitCode = failed ? 1 : 0
