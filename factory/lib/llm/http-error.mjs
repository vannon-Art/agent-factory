// Eine Antwort, die kein Erfolg ist: klassifizieren, buchen, entweder wechseln
// oder begruendet abbrechen. Der Aufrufer wiederholt die Schleife danach.
import { keyId, observe } from '../router.mjs'
import { noteModelCall } from '../routing/model-health.mjs'
import { trace } from '../trace.mjs'
import { badRequest } from './errors.mjs'
import { isOrphanToolCallError, repairOrphansOnce } from './tool-repair.mjs'

export async function handleHttpError({
  route, status, rawBody, rule, started, limitRpm, jobId, role,
  routes, state, advance, failedAttempt, noteTransportFailure, sleep, keyIndex, messages = null,
}) {
  // `park: false`: ein 5xx gehoert dem Provider, nicht dem Schluessel. Ohne
  // das parkte der Key 1500 ms, `pickKey` warf `keys_busy`, und der Job
  // starb nach einem einzigen Request an einem transienten 503.
  // Der Providertext geht mit: `observe` klassifiziert 429 danach (RPM, TPM,
  // Budget) und setzt nur bei einem RPM-Beleg den Bremspunkt. Ohne Body war
  // jeder 429 ein RPM-Limit.
  await observe(route.providerId, keyIndex, {
    status,
    ms: Date.now() - started,
    limit: limitRpm,
    park: rule.park,
    body: rawBody.slice(0, 300),
  })
  // Ein 5xx ist ein Urteil ueber das Modell, nicht nur ueber den Key: der
  // naechste Job soll diese Route nicht wieder als Sieger waehlen.
  noteModelCall({ provider: route.providerId, model: route.model.id, status, error: rawBody.slice(0, 200) })
  failedAttempt(route, status, started)
  const body = rawBody.slice(0, 300)
  await trace('llm.fehler', {
    jobId,
    role,
    key: keyId(route.providerId, keyIndex),
    provider: route.providerId,
    status,
    body,
  })
  // 400/404/422: der Request ist falsch, nicht der Provider. Wiederholen
  // wiederholt nur den Fehler, und ein Cooldown macht daraus ein Limit —
  // genau die Verwechslung, die fuer 401 behoben wurde, eine Klasse daneben.
  // Ein verwaister Tool-Call ist unsere Nachrichtenliste, nicht der Auftrag:
  // genau eine Bereinigung und ein neuer Versuch, statt Job-Tod mit 89.
  if (isOrphanToolCallError(status, rawBody)) {
    const repair = repairOrphansOnce(messages)
    await trace('llm.tool_call_repair', {
      jobId,
      role,
      provider: route.providerId,
      status,
      entfernt: repair.removed.length,
      ids: repair.removed.slice(0, 5),
      wiederholt: repair.changed,
    })
    if (repair.changed) return 'repaired'
  }
  if (rule.action === 'fail') {
    // Nicht jede Ablehnung ist ein 4xx: was die Tabelle nicht kennt (3xx, 1xx),
    // wirft `unexpected` mit Exit 99 — sonst behauptet der Aufruf
    // `bad_request` (89), waehrend die Tabelle 99 sagt.
    if (rule.code === 'bad_request') throw badRequest(status, body)
    throw Object.assign(
      new Error(`unerwarteter Status ${status}${body ? `: ${body}` : ''}`),
      { code: rule.code, status, body },
    )
  }
  // Ein 5xx ist kein Modellfehler, sondern ein kaputter Provider: mit einer
  // Alternative wird sofort gewechselt, ohne Alternative bleibt es beim
  // Retry — der zaehlt als Transportfehler, nicht als Modellschritt, und
  // nach drei Versuchen ohne Modellantwort bricht der Aufruf mit
  // `provider_unavailable` ab. Wichtig ist das `continue`: ein Fehlerbody
  // ist keine Antwort, sonst gilt ein gescheiterter Job als fertig.
  if (rule.action === 'retry' && state.routeIndex + 1 < routes.length && await advance(route, 'server_error')) return
  await sleep(rule.backoffMs)
  await noteTransportFailure(route, `http_${status}`, status, {}, rule)
}
