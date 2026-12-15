// Smart-Routing: Schluessel mit RPM-Gedaechtnis, Cooldown und gelernter Grenze.
// Kein Key-Wert verlaesst diesen Prozess: nach aussen geht nur provider#key#n.
// Jeder Provider hat seinen eigenen Pool; ein laufender Job bleibt auf seinem Pool.
import { isVisionModel } from './model-capabilities.mjs'
import { activeProvider, activeProviderId, getProvider, providerModel, providers } from './providers.mjs'
import { contextFitsCapability } from './model-capabilities.mjs'
import { fresh, keyId, memory, persist, poolFor } from './routing/keystore.mjs'
import { routingMetrics, routingSavings, routingStability } from './routing/metrics.mjs'
import { config } from './store.mjs'
import { isProduction } from '../shared/runtime-mode.mjs'
import { keyFreeAt, pruneRpm, resolveWindowMs as resolveWindowMsPure, waitFrom } from './routing/window.mjs'
import { BUDGET_COOLDOWN_MS, onBrake, onError, onSuccess, snapshotFor, throttleScopeFor } from './routing/calibration.mjs'
import { keyTimeline, recordKeyEvent } from './routing/timeline.mjs'

// Pool-Zustand, Key-Lesen und die P0-Metriken liegen in eigenen Modulen.
// Diese Re-Exporte halten die oeffentliche Flaeche des Routers unveraendert.
export { flushRouting, keyCount, keyId, keyValue, keyValueFor, loadKeys, reloadKeys } from './routing/keystore.mjs'
export { routingMetrics } from './routing/metrics.mjs'

// Das RPM-Fenster ist eine gleitende Minute. Die reine Rechnung (Freigabe,
// Wartezeit, Deckel) steht in `routing/window.mjs` und bekommt den Zeitpunkt
// uebergeben; hier wird die Uhr genau einmal gelesen. Ein Test setzt den
// Zeitpunkt selbst, statt auf die Uhr des Hosts zu warten.
// Der Laufzeitmodus entscheidet, ob der Testhaken scharf ist. Die reine
// Funktion kennt den Modus nicht; hier wird er einmal eingesetzt, damit ein
// Aufrufer (und der Modustest) dieselbe Antwort bekommt wie der Router.
export function resolveWindowMs(env = process.env) {
  return resolveWindowMsPure(env, { production: isProduction })
}

const WINDOW_MS = resolveWindowMs()

export const rpmWindowMs = () => WINDOW_MS
function prune(entry) {
  entry.rpm = pruneRpm(entry.rpm, Date.now(), WINDOW_MS)
}

// Bei vollgelaufenem TPM-Limit zaehlt nicht der aelteste Call, sondern der
// aelteste Token-Block, nach dessen Ablauf wieder Platz ist.
function tpmFreeAt(states, tpmLimit, now) {
  const tokens = states
    .flatMap((state) => state.tokens || [])
    .sort((a, b) => a.at - b.at)
  let used = tokens.reduce((sum, token) => sum + token.n, 0)
  for (const token of tokens) {
    if (used < tpmLimit) return now
    used -= token.n
    if (used < tpmLimit) return token.at + WINDOW_MS
  }
  return now + WINDOW_MS
}

export async function routingSnapshot(providerId = activeProviderId()) {
  const m = memory(rpmLimitFor(providerId), providerId)
  const keys = poolFor(providerId).map((_, i) => {
    const s = m.keys[keyId(providerId, i)] || fresh(rpmLimitFor(providerId))
    const now = Date.now()
    prune(s)
    const cutoff = now - WINDOW_MS
    s.tokens = (s.tokens || []).filter((t) => t.at > cutoff)
    const limit = rpmLimitFor(providerId)
    return {
      key: keyId(providerId, i),
      provider: providerId,
      rpm: s.rpm.length,
      tpm: s.tokens.reduce((n, t) => n + t.n, 0),
      inflight: s.inflight || 0,
      learnedLimit: effectiveCap(limit, s.learnedLimit), // dieselbe Grenze wie pickKey
      cooldownMs: Math.max(0, s.cooldownUntil - now),
      // Die UI muss "abgelehnt" von "ausgelastet" unterscheiden koennen: ein
      // Key im 3-s-Cooldown ist wieder da, ein abgelehnter nicht.
      authRejected: Boolean(s.authRejected),
      latency: Math.round(s.latency),
      ok: s.ok,
      err: s.err,
      ...snapshotFor(s, { limit, now }),
      timeline: keyTimeline(keyId(providerId, i), 12),
    }
  })
  return {
    ...routingMeta(providerId, keys.length, rpmLimitFor(providerId)),
    provider: providerId,
    keys,
    metrics: routingMetrics(),
    savings: routingSavings(),
    stability: routingStability(),
  }
}

// Effektiver Deckel je Key: learnedLimit schneidet immer. limit=0 heisst
// kein vordefinierter Deckel — dann zaehlt allein das Gelernte. Vorher
// fiel ein unbekanntes Limit auf 40 zurueck und deckelte jeden Key.
function effectiveCap(limit, learned) {
  const learnedNum = Number(learned) || 0
  const base = learnedNum > 0 ? learnedNum : Math.max(0, Number(limit) || 0)
  return Math.max(1, base)
}

export function rpmLimitFor(providerId = activeProviderId(), fallback = 0) {
  // Kein vordefiniertes Limit: diese Zahl ist nur der Startpunkt, von dem
  // aus der Key seine eigene Grenze lernt. Die gelernte Grenze setzt der
  // Bremspunkt (echter 429), nicht diese Funktion — sie wird in
  // pickKey/providerCapacity immer mit learnedLimit geschnitten
  // (cap = min(limit, learnedLimit), 0 heisst kein Deckel). Ziel des
  // Lernens: rund 90 Prozent des Bremspunkts, mit Peak-Probe bei freiem
  // Budget (routing/calibration.mjs). Der Deckel kommt aus der Provider-Konfig
  // (`providers/index.json`, `rpmLimit` 20-120), nicht aus einem globalen
  // 40er-Fallback; FACTORY_RPM_LIMIT bleibt ein expliziter Betreiber-Notdeckel
  // fuer Messlaeufe.
  const override = Number(process.env.FACTORY_RPM_LIMIT || 0)
  if (override > 0) return override
  const provider = getProvider(providerId)
  const capability = provider ? providerModel(provider, provider.defaultModel || provider.models[0]?.id || '').capability : null
  const capabilityLimit = Number(capability?.rpmLimit || 0)
  const configured = capabilityLimit > 0 ? capabilityLimit : Number(provider?.rpmLimit || 0)
  if (configured > 0) return Math.max(1, configured)
  const fb = Number(fallback) || 0
  return fb > 0 ? Math.max(1, fb) : 0
}

// Freie Slots je Provider. Die Route waehlt nicht nur nach Key-Anzahl, sondern
// nach tatsaechlich freiem RPM-Fenster; laufende Aufrufe blockieren ihren Slot
// bereits, bevor der HTTP-Call startet.
export function providerCapacity(providerId = activeProviderId(), limit = 0) {
  const keys = poolFor(providerId)
  const provider = getProvider(providerId)
  const capability = provider ? providerModel(provider, provider.defaultModel || provider.models[0]?.id || '').capability : {}
  const tpmLimit = Number(capability.tpmLimit) || 0
  if (!keys.length) {
    return {
      provider: providerId,
      keyCount: 0,
      freeSlots: 0,
      inUse: 0,
      cooldown: 0,
      utilization: 1,
      tpmLimit,
      tpmUsed: 0,
      tpmSaturated: false,
      inflightLimit: Number(capability.inflightLimit) || 0,
    }
  }
  const m = memory(limit, providerId)
  const now = Date.now()
  const tokenCutoff = now - WINDOW_MS
  let freeSlots = 0
  let inUse = 0
  let cooldown = 0
  let tpmUsed = 0
  for (let i = 0; i < keys.length; i++) {
    const s = m.keys[keyId(providerId, i)]
    prune(s)
    s.tokens = (s.tokens || []).filter((token) => token.at > tokenCutoff)
    tpmUsed += s.tokens.reduce((sum, token) => sum + token.n, 0)
    const cap = effectiveCap(limit, s.learnedLimit)
    const used = s.rpm.length + (s.inflight || 0)
    inUse += used
    // Ein abgelehnter oder im Cooldown gebundener Schluessel liefert keine
    // freien Slots. Sonst bewertet der Router einen toten Key wie einen freien
    // und schickt Arbeit in einen 401 oder in einen bereits 429-gesperrten
    // Provider, statt auf eine gesunde Route auszuweichen.
    const cooling = s.cooldownUntil > now
    if (cooling) cooldown += 1
    freeSlots += s.authRejected || cooling ? 0 : Math.max(0, cap - used)
  }
  const total = keys.length * Math.max(1, limit)
  return {
    provider: providerId,
    keyCount: keys.length,
    freeSlots,
    inUse,
    cooldown,
    utilization: total ? Math.min(1, inUse / total) : 1,
    tpmLimit,
    tpmUsed,
    tpmSaturated: tpmLimit > 0 && tpmUsed >= tpmLimit,
    inflightLimit: Number(capability.inflightLimit) || 0,
  }
}

export async function pickKey(limit, providerId = activeProviderId()) {
  const keys = poolFor(providerId)
  if (!keys.length) {
    throw Object.assign(new Error('keine Schluessel konfiguriert'), { code: 'no_key' })
  }
  const m = memory(limit, providerId)
  const now = Date.now()
  const provider = getProvider(providerId)
  const capability = provider ? providerModel(provider, provider.defaultModel || provider.models[0]?.id || '').capability : {}
  const tpmLimit = Number(capability.tpmLimit) || 0
  const inflightLimit = Number(capability.inflightLimit) || 0
  const tokenCutoff = now - WINDOW_MS
  const tpmUsed = keys.reduce((sum, _, index) => {
    const state = m.keys[keyId(providerId, index)]
    state.tokens = (state.tokens || []).filter((token) => token.at > tokenCutoff)
    return sum + state.tokens.reduce((n, token) => n + token.n, 0)
  }, 0)
  // Ein bekanntes TPM-Limit ist eine echte Kapazitaetsgrenze, kein Dashboard-
  // Wert. Sobald das beobachtete Fenster voll ist, wird kein weiterer Call
  // gestartet; der naechste Versuch wartet auf das gleitende Minutenfenster.
  if (tpmLimit > 0 && tpmUsed >= tpmLimit) {
    const stateList = keys.map((_, index) => m.keys[keyId(providerId, index)])
    const waitMs = waitFrom(tpmFreeAt(stateList, tpmLimit, now), now, WINDOW_MS)
    throw Object.assign(new Error(`TPM-Limit erreicht (${tpmUsed}/${tpmLimit})`), { code: 'keys_busy', waitMs })
  }
  const candidates = []
  for (let i = 0; i < keys.length; i++) {
    const s = m.keys[keyId(providerId, i)]
    prune(s)
    const cap = effectiveCap(limit, s.learnedLimit)
    // 401/403 sind eine Aussage ueber den Schluessel, nicht ueber das Fenster.
    // Der 1500-ms-Cooldown fragte denselben toten Key alle 1,5 s erneut: live
    // am 09.12.2026 waren 364 Calls auf zwei Keys zu 100 % 401.
    if (s.authRejected) continue
    if (s.cooldownUntil > now) continue
    if (inflightLimit > 0 && (s.inflight || 0) >= inflightLimit) continue
    // Inflight zaehlt mit: sonst greifen drei parallele Jobs alle auf denselben
    // letzten freien Slot und laufen in eine vermeidbare 429-Kaskade.
    if (s.rpm.length + (s.inflight || 0) >= cap) continue
    candidates.push({ index: i, rpm: s.rpm.length, latency: s.latency })
  }
  if (!candidates.length) {
    // Alle Schluessel abgelehnt ist keine Kapazitaetsfrage. Der Aufrufer bekommt
    // die Ablehnung mit Providertext (Exit 91), nicht `keys_busy` (Exit 3) —
    // sonst sieht ein toter Key aus wie ein volles Fenster.
    const rejected = keys
      .map((_, index) => m.keys[keyId(providerId, index)].authRejected)
      .filter(Boolean)
    if (rejected.length === keys.length) {
      const last = rejected[rejected.length - 1]
      throw Object.assign(
        new Error(`alle Schluessel abgelehnt (HTTP ${last.status}${last.reason ? `: ${last.reason}` : ''})`),
        { code: 'key_rejected', status: last.status, body: last.reason || '' },
      )
    }
    const capFor = (state) => effectiveCap(limit, state.learnedLimit)
    const freeAt = keys.reduce((earliest, _, index) => {
      const state = m.keys[keyId(providerId, index)]
      // Ein abgelehnter Schluessel wird nie frei: er darf die Wartezeit der
      // uebrigen nicht bestimmen.
      if (state.authRejected) return earliest
      const cooldownAt = state.cooldownUntil > now ? state.cooldownUntil : keyFreeAt(state, capFor(state), now, WINDOW_MS)
      return Math.min(earliest, cooldownAt)
    }, Number.POSITIVE_INFINITY)
    const waitMs = waitFrom(freeAt, now, WINDOW_MS)
    const active = keys
      .map((_, index) => m.keys[keyId(providerId, index)])
      .filter((state) => !state.authRejected)
    // Alle benutzbaren Schluessel sind bereits im Cooldown: ein Warten auf
    // diesen Provider bringt erst nach dem Cooldown etwas. Der Aufrufer kann
    // deshalb sofort auf die naechste Route wechseln, solange es eine gibt.
    const allCooling = active.length > 0 && active.every((state) => state.cooldownUntil > now)
    const detail = keys.map((_, index) => {
      const state = m.keys[keyId(providerId, index)]
      return `${keyId(providerId, index)}=rpm:${state.rpm.length},inflight:${state.inflight || 0},cap:${capFor(state)},cool:${Math.max(0, state.cooldownUntil - now)}`
    }).join(' ') + (tpmLimit > 0 ? ` tpm:${tpmUsed}/${tpmLimit}` : '') + ` freiIn:${waitMs}`
    throw Object.assign(new Error(`alle Schluessel gesperrt (${detail})`), { code: 'keys_busy', waitMs, allCooling })
  }
  candidates.sort((a, b) => a.rpm - b.rpm || a.latency - b.latency)
  const chosen = candidates[0].index
  m.keys[keyId(providerId, chosen)].inflight = (m.keys[keyId(providerId, chosen)].inflight || 0) + 1
  return chosen
}

export async function observe(providerId, index, { status, ms, limit, tokens, park = true, body = '' }) {
  const m = memory(limit, providerId)
  const s = m.keys[keyId(providerId, index)]
  if (!s) return
  const now = Date.now()
  s.rpm.push(now)
  s.inflight = Math.max(0, (s.inflight || 0) - 1)
  if (tokens > 0) {
    s.tokens = [...(s.tokens || []).filter((t) => t.at > now - WINDOW_MS), { at: now, n: tokens }]
  }
  prune(s)
  const id = keyId(providerId, index)
  if (status === 401 || status === 403) {
    s.err += 1
    // Der Providertext ist die einzige Auskunft, die ein abgelehnter Schluessel
    // hergibt. Er bleibt im Zustand, damit `pickKey` ihn spaeter nennen kann.
    // Kein Cooldown: 1500 ms hiessen, denselben toten Key alle 1,5 s erneut zu
    // fragen. Die Sperre endet mit `reloadKeys()`.
    s.authRejected = { at: now, status, reason: String(body || '').slice(0, 300) }
    onError(s, { now, status })
    recordKeyEvent({ keyId: id, provider: providerId, kind: 'auth_rejected', state: s, status, detail: s.authRejected.reason })
  } else if (status === 429) {
    s.err += 1
    // Ein 429 ist eine Klasse, kein Befund. Nur ein Text, der ausdruecklich die
    // ANFRAGEN pro Minute nennt, setzt den Bremspunkt. Ein TPM-Limit, ein
    // Tagesbudget oder ein 429 ohne Text sind eine Pause — sonst zog ein
    // grosser Prompt die RPM-Grenze dauerhaft nach unten.
    const scope = throttleScopeFor(body)
    if (scope === 'requests') {
      // Bremspunkt: die tatsaechlich beobachtete Last im Fenster, nicht der
      // Provider-Wunsch. Das Ziel liegt bei 90 Prozent davon; die Bremse gilt
      // erst nach dem zweiten 429 im Fenster und verfaellt nach einer ruhigen
      // Phase wieder (routing/calibration.mjs).
      onBrake(s, { limit: limit || rpmLimitFor(providerId), now, observedRpm: s.rpm.length })
      s.cooldownUntil = now + 3000
      recordKeyEvent({ keyId: id, provider: providerId, kind: 'brake', state: s, status, detail: `Brake ${s.brakeRpm} · Safe ${s.safeRpm}` })
    } else {
      if (scope === 'budget') {
        onError(s, { now, status })
        s.cooldownUntil = now + BUDGET_COOLDOWN_MS
      } else {
        onError(s, { now, status })
        s.cooldownUntil = now + 3000
      }
      recordKeyEvent({
        keyId: id,
        provider: providerId,
        kind: scope === 'tokens' ? 'throttle_tokens' : scope === 'budget' ? 'throttle_budget' : 'throttle_unknown',
        state: s,
        status,
        detail: `kein RPM-Beleg · ${String(body || '').slice(0, 120) || 'ohne Providertext'}`,
      })
    }
  } else if (status >= 200 && status < 300) {
    s.ok += 1
    s.latency = s.latency * 0.7 + Math.max(50, ms) * 0.3
    onSuccess(s, { limit: limit || rpmLimitFor(providerId), now, observedRpm: s.rpm.length })
    recordKeyEvent({ keyId: id, provider: providerId, kind: 'success', state: s, status })
  } else {
    s.err += 1
    onError(s, { now, status })
    // Ein 5xx ist ein Provider-Fehler, kein Key-Problem: `park: false` laesst den
    // Key sofort wieder zu, damit der Aufrufer wirklich erneut senden kann statt
    // in Cooldown zu laufen und dieselbe Ablehnung dreimal zu zaehlen.
    if (park) s.cooldownUntil = now + 1500
    recordKeyEvent({ keyId: id, provider: providerId, kind: 'error', state: s, status, detail: String(body || '').slice(0, 160) })
  }
  persist(id, s, status === 429 || status === 401 || status === 403)
}

export function modelConfig(wanted, providerId) {
  const provider = getProvider(providerId) || activeProvider()
  // Der globale FACTORY_BASE_URL-Override gilt nur fuer den aktiven Provider.
  // Sonst koennte ein Custom-Ziel den Key eines per Spread gewaehlten Providers
  // an die falsche Base-URL schicken.
  const allowGlobalBase = String(providerId || activeProviderId()) === String(activeProviderId())
  return providerModel(provider, wanted || undefined, undefined, allowGlobalBase)
}

export function contextFits(model, bytes) {
  // Die Registry liefert bereits das konservative Input-Budget (Context minus
  // Output-Reservierung) und die Byte-pro-Token-Schaetzung. Alte Aufrufer mit
  // einem nackten Modellobjekt bleiben auf dem bisherigen 4-Byte-Fallback.
  const capability = model?.capability
  if (capability) return contextFitsCapability(capability, bytes)
  return Number(bytes) <= Number(model?.contextWindow || 0) * 4
}

// Die UI liest hier den echten Zustand: Endpoint, erwartetes Limit aus
// Key-Anzahl x Provider-RPM, freie Slots fuer Parallelitaet und den
// Vision-Pool fuer den Art-Director. Keine Zahl in der UI wird geschaetzt.
function routingMeta(providerId, keyCount, limit) {
  const provider = getProvider(providerId)
  const model = modelConfig(undefined, providerId)
  let endpoint = String(model.baseUrl || '')
  // Bestand: ein unbrauchbarer Endpoint/URL faellt auf den Rohwert; die Anzeige bleibt lesbar.
  try { endpoint = new URL(endpoint).origin } catch {}
  const capacity = providerCapacity(providerId, limit)
  const visionPool = []
  for (const p of providers().filter((entry) => !entry.retired)) {
    for (const m of p.models || []) {
      if (m.pool === true && isVisionModel(m)) visionPool.push({ provider: p.id, providerName: p.name, model: m.id })
    }
  }
  return {
    providerName: provider?.name || providerId,
    endpoint,
    // Dieselbe Aufloesung wie model-router.mjs: eine Anzeige, die den
    // Config-Wert ignoriert, meldet 'spread', waehrend der Router 'pinned'
    // faehrt. Das war eine Luege im Dashboard, keine Anzeige-Vorliebe.
    strategy: String(process.env.FACTORY_ROUTE_STRATEGY || config.routeStrategy || 'spread'),
    rpmLimit: limit,
    expectedLimit: keyCount * limit,
    keyCount,
    freeSlots: capacity.freeSlots,
    inUse: capacity.inUse,
    utilization: capacity.utilization,
    vision: { pool: visionPool, artDirector: visionPool[0] || null },
  }
}
