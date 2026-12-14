// Modell-Pool je Provider: live entdeckte (/models) und manuell gepflegte
// Modelle. Die statische Registry (providers/index.json) bleibt der Default;
// diese Tabelle ist das Overlay fuer Allowlist, Preis, Free-Status und
// Routing-Gewicht. Kein Netz, keine Provider-Keys in diesem Modul.
import { all, get, run, tx } from './db.mjs'
import { newId, nowIso } from './store.mjs'
import { assertAgnesModel, isAgnesFlashModel } from './model-policy.mjs'

export const DEFAULT_WEIGHT = 1
export const MAX_WEIGHT = 10

// Modell-IDs sind Provider-Pfade: vendor/model, model:free, lokale Namen.
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:\/-]{0,199}$/
const FREE_RE = /(^|[:/])free$/i

const bad = (message) => Object.assign(new Error(message), { code: 'bad_request' })

export const isFreeModelId = (id) => FREE_RE.test(String(id || ''))

function intOrNull(value) {
  if (value === null || value === undefined || value === '') return null
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? Math.trunc(number) : null
}

// Preise kommen bei OpenAI-kompatiblen Providern pro Token (OpenRouter:
// pricing.prompt/completion). Nach aussen rechnen wir USD je 1M Tokens, weil
// niemand 0.0000015 lesen will. Negative Werte sind "unbekannt", nicht gratis.
function parsePricePerMillion(value) {
  if (value === null || value === undefined || value === '') return null
  const number = Number(value)
  if (!Number.isFinite(number) || number < 0) return null
  return Number((number * 1_000_000).toFixed(6))
}

function priceOrExisting(value, fallback) {
  if (value === null || value === undefined || value === '') return fallback
  const number = Number(value)
  if (!Number.isFinite(number) || number < 0) return fallback
  return Number(number.toFixed(6))
}

export function weightOr(value, fallback = DEFAULT_WEIGHT) {
  if (value === null || value === undefined || value === '') return fallback
  const number = Number(value)
  if (!Number.isFinite(number)) return fallback
  return Number(Math.max(0, Math.min(MAX_WEIGHT, number)).toFixed(2))
}

function modelFromPayload(entry) {
  if (!entry || typeof entry !== 'object') return null
  const id = String(entry.id || entry.model || entry.name || '').trim()
  if (!ID_RE.test(id)) return null
  const pricing = entry.pricing && typeof entry.pricing === 'object' && !Array.isArray(entry.pricing)
    ? entry.pricing
    : null
  const priceIn = pricing
    ? parsePricePerMillion(pricing.prompt ?? pricing.input ?? pricing.input_per_token)
    : null
  const priceOut = pricing
    ? parsePricePerMillion(pricing.completion ?? pricing.output ?? pricing.output_per_token)
    : null
  const contextWindow = intOrNull(
    entry.context_length ??
    entry.context_window ??
    entry.max_context_length ??
    entry.max_model_len ??
    entry.input_token_limit ??
    entry.top_provider?.context_length,
  )
  const maxOutputTokens = intOrNull(
    entry.max_completion_tokens ??
    entry.max_output_tokens ??
    entry.max_tokens ??
    entry.top_provider?.max_completion_tokens,
  )
  const priced = Boolean(pricing) && priceIn !== null && priceOut !== null
  const free = isFreeModelId(id) || (priced && priceIn === 0 && priceOut === 0)
  return {
    model: id,
    contextWindow,
    maxOutputTokens,
    priceIn,
    priceOut,
    free,
  }
}

/**
 * Normalisiert eine echte /models-Antwort. Akzeptiert `data`, `models` oder
 * eine nackte Liste; unbekannte Felder werden ignoriert, nicht erfunden.
 */
export function parseModelPayload(payload, { providerId = '' } = {}) {
  const list = Array.isArray(payload?.data)
    ? payload.data
    : Array.isArray(payload?.models)
      ? payload.models
      : Array.isArray(payload)
        ? payload
        : []
  const out = new Map()
  for (const entry of list) {
    const model = modelFromPayload(entry)
    // Der Provider entscheidet schon beim Einsammeln, nicht erst im Pool.
    if (model && providerId === 'agnes' && !isAgnesFlashModel(model.model)) continue
    if (model) out.set(model.model, model)
  }
  return [...out.values()]
}

/**
 * Eine Seite ist keine vollstaendige Liste. Ohne diese Pruefung wuerde der
 * Stale-Lauf die nicht gelieferten Seiten deaktivieren.
 */
export function payloadLooksComplete(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return true
  if (payload.has_more === true) return false
  if (payload.has_more === false) return true
  const token = payload.next_page_token ?? payload.nextPageToken ?? payload.next ?? payload.last_id ?? payload.lastId
  return !token
}

export function catalogRows(providerId) {
  return all('SELECT * FROM provider_models WHERE provider = ? ORDER BY model', providerId)
}

export function catalogModel(providerId, modelId) {
  return get('SELECT * FROM provider_models WHERE provider = ? AND model = ?', providerId, modelId) || null
}

/**
 * Manuelles Modell, Pool-Auswahl oder Update eines bestehenden Eintrags.
 * Nicht genannte Felder behalten den bisherigen Wert; ein Live-Fetch wird
 * dadurch nicht versehentlich von einer Gewichts-Aenderung ueberschrieben.
 *
 * `pool` ist die Nutzerauswahl: true legt das Modell in den Pool, false nimmt
 * es heraus (der Katalog-Eintrag mit Preis/Kontext bleibt als Kandidat). Ohne
 * explizites `pool` gilt: ein neuer manueller Eintrag ist eine Auswahl, ein
 * Gewicht > 0 auf einem Kandidaten ebenso. Gewicht 0 pausiert ein Pool-Modell,
 * nimmt es aber nicht heraus. Ein Re-Add startet mit Gewicht 1, damit es nicht
 * sofort wieder "aus" ist. `stale` wird nur durch eine bewusste Auswahl oder
 * ein positives Gewicht aufgehoben; das Modell wird dann als `manual`
 * adoptiert und vom naechsten Fetch nicht erneut abgeschaltet.
 */
export function upsertCatalogModel(providerId, input = {}) {
  const model = String(input.model || input.id || '').trim()
  if (!ID_RE.test(model)) throw bad('Modell-ID ungueltig')
  assertAgnesModel(providerId, model)
  const existing = catalogModel(providerId, model)
  const at = nowIso()
  let source = String(input.source || existing?.source || 'manual')
  const contextWindow = input.contextWindow === undefined
    ? existing?.context_window ?? null
    : intOrNull(input.contextWindow)
  const maxOutputTokens = input.maxOutputTokens === undefined
    ? existing?.max_output_tokens ?? null
    : intOrNull(input.maxOutputTokens)
  const priceIn = input.priceIn === undefined ? existing?.price_in ?? null : priceOrExisting(input.priceIn, existing?.price_in ?? null)
  const priceOut = input.priceOut === undefined ? existing?.price_out ?? null : priceOrExisting(input.priceOut, existing?.price_out ?? null)
  const free = typeof input.free === 'boolean' ? (input.free ? 1 : 0) : existing?.free ?? (isFreeModelId(model) ? 1 : 0)
  let weight = input.weight === undefined ? existing?.weight ?? DEFAULT_WEIGHT : weightOr(input.weight, existing?.weight ?? DEFAULT_WEIGHT)
  let pool
  if (typeof input.pool === 'boolean') pool = input.pool
  else if (existing) pool = existing.pool === 1
  else pool = true
  // Ein positives Gewicht auf einem Kandidaten ist die Auswahl; Gewicht 0 auf
  // einem Kandidaten waehlt nichts aus. Auf einem bereits gewaehlten Modell
  // pausiert Gewicht 0, ohne die Pool-Mitgliedschaft zu loeschen.
  if (input.pool === undefined && input.weight !== undefined && !(existing?.pool === 1)) pool = weight > 0
  // Re-Add eines pausierten Modells: sonst waere es sofort wieder aus.
  if (pool && input.weight === undefined && weight <= 0) weight = DEFAULT_WEIGHT
  let stale = typeof input.stale === 'boolean' ? (input.stale ? 1 : 0) : existing?.stale === 1 ? 1 : 0
  if (pool && (input.pool === true || (input.weight !== undefined && weight > 0))) {
    stale = 0
    if (existing?.stale === 1) source = 'manual'
  }
  const enabled = pool && stale === 0 && weight > 0 ? 1 : 0
  // Ein neues Modell mit explizitem, nicht-default Gewicht ist ebenfalls eine
  // Praeferenzaenderung und gehoert in die Historie; ein reiner Katalog-Fetch
  // mit Gewicht 1 bleibt aussen vor.
  const weightChanged = existing
    ? Number(existing.weight) !== Number(weight)
    : input.weight !== undefined && Number(weight) !== DEFAULT_WEIGHT
  run(
    `INSERT INTO provider_models(provider, model, source, context_window, max_output_tokens, price_in, price_out, free, weight, pool, enabled, stale, fetched_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(provider, model) DO UPDATE SET
       source = excluded.source,
       context_window = excluded.context_window,
       max_output_tokens = excluded.max_output_tokens,
       price_in = excluded.price_in,
       price_out = excluded.price_out,
       free = excluded.free,
       weight = excluded.weight,
       pool = excluded.pool,
       enabled = excluded.enabled,
       stale = excluded.stale,
       fetched_at = excluded.fetched_at`,
    providerId,
    model,
    source,
    contextWindow,
    maxOutputTokens,
    priceIn,
    priceOut,
    free,
    weight,
    pool ? 1 : 0,
    enabled,
    stale,
    at,
  )
  // Nur echte Praeferenzaenderungen protokollieren. Ein Katalog-Fetch, der
  // hundert Modelle mit Gewicht 1 anlegt, ist keine Entscheidung.
  if (weightChanged) {
    run(
      'INSERT INTO weight_history(id, provider, model, weight, source, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      newId('wh'),
      providerId,
      model,
      weight,
      source,
      at,
    )
  }
  return catalogModel(providerId, model)
}

/**
 * Nimmt ein Modell aus dem Pool, ohne den Katalog-Eintrag zu verlieren: Preis,
 * Free-Status und Kontext bleiben sichtbar, damit ein Re-Add ohne neuen Fetch
 * moeglich ist. Auch Template-Modelle laufen durch diesen Pfad; ihre Katalogzeile
 * bleibt fuer ein Re-Add erhalten.
 */
export function removeFromPool(providerId, modelId) {
  const existing = catalogModel(providerId, modelId)
  if (!existing) return { removed: false, row: null }
  run('UPDATE provider_models SET pool = 0, enabled = 0 WHERE provider = ? AND model = ?', providerId, modelId)
  return { removed: existing.pool === 1, row: catalogModel(providerId, modelId) }
}

/**
 * Persistiert einen /models-Abruf. Neue Modelle sind Kandidaten: sie landen
 * mit `pool = 0` im Katalog, nicht im Router. Vorhandene behalten Pool,
 * Gewicht und Enabled, weil ein Fetch keine Auswahl des Nutzers ueberschreiben
 * darf. Preise und Kontext werden nur ersetzt, wenn der Provider sie diesmal
 * wirklich meldet.
 *
 * `stale` trennt "Provider meldet ein Pool-Modell nicht mehr" von "Nutzer hat
 * es pausiert". Template-Modelle werden nie abgeschaltet, Kandidaten ohne
 * Pool-Auswahl beim Verschwinden geloescht statt als Leiche behalten, und bei
 * paginierten Antworten (`markStale: false`) wird nichts abgeschaltet.
 */
export function mergeFetchedModels(providerId, models, {
  now = nowIso(),
  templateModels = [],
  markStale = true,
} = {}) {
  let added = 0
  let updated = 0
  let stale = 0
  let rejected = 0
  const seen = new Set()
  const templates = new Set(templateModels)
  const agnes = providerId === 'agnes'
  tx(() => {
    for (const model of models || []) {
      const id = String(model?.model || model?.id || '').trim()
      if (!ID_RE.test(id)) continue
      // Ein /models-Fetch darf keine Pro-/Non-Flash-Zeile in den Agnes-Katalog
      // legen. Die Ablehnung ist sichtbar gezaehlt, nicht still verschluckt.
      if (agnes && !isAgnesFlashModel(id)) {
        rejected += 1
        continue
      }
      seen.add(id)
      const existing = catalogModel(providerId, id)
      if (existing) updated += 1
      else added += 1
      // Free ist nur dann eine Aussage, wenn der Provider Preise meldet oder
      // die ID ein :free-Endpunkt ist. Sonst bleibt der bekannte Wert stehen,
      // statt ein bezahlt gewordenes Modell weiter als free zu zeigen.
      const priced = model.priceIn !== null && model.priceIn !== undefined &&
        model.priceOut !== null && model.priceOut !== undefined
      const free = model.free ? 1 : priced ? 0 : existing?.free ?? 0
      run(
        `INSERT INTO provider_models(provider, model, source, context_window, max_output_tokens, price_in, price_out, free, weight, pool, enabled, stale, fetched_at)
         VALUES (?, ?, 'fetch', ?, ?, ?, ?, ?, ?, 0, 0, 0, ?)
         ON CONFLICT(provider, model) DO UPDATE SET
           context_window = COALESCE(excluded.context_window, provider_models.context_window),
           max_output_tokens = COALESCE(excluded.max_output_tokens, provider_models.max_output_tokens),
           price_in = COALESCE(excluded.price_in, provider_models.price_in),
           price_out = COALESCE(excluded.price_out, provider_models.price_out),
           free = excluded.free,
           source = CASE WHEN provider_models.source = 'manual' THEN 'manual' ELSE 'fetch' END,
           stale = 0,
           fetched_at = excluded.fetched_at`,
        providerId,
        id,
        intOrNull(model.contextWindow),
        intOrNull(model.maxOutputTokens),
        model.priceIn ?? null,
        model.priceOut ?? null,
        free,
        DEFAULT_WEIGHT,
        now,
      )
    }
    // Altbestand aus der Zeit vor der Regel: eine Non-Flash-Zeile kann auch
    // ohne neuen Fetch nicht im Pool bleiben. Sie wird entfernt, nicht nur
    // ausgeblendet.
    if (agnes) {
      for (const row of all("SELECT model FROM provider_models WHERE provider = 'agnes'")) {
        if (!isAgnesFlashModel(row.model)) {
          run('DELETE FROM provider_models WHERE provider = ? AND model = ?', providerId, row.model)
        }
      }
    }
    if (markStale) {
      // /models ist die aktuelle Wahrheit des Providers. Ein Pool-Modell, das
      // nicht mehr gemeldet wird, bleibt sichtbar, wird aber deaktiviert statt
      // als Geist weiter geroutet. Template-Modelle und manuelle Eintraege
      // bleiben unangetastet. Ein Kandidat ohne Pool-Auswahl hat keinen Grund
      // weiterzuleben und verschwindet aus dem Katalog.
      for (const row of all("SELECT model, pool FROM provider_models WHERE provider = ? AND source = 'fetch'", providerId)) {
        if (seen.has(row.model) || templates.has(row.model)) continue
        if (row.pool === 1) {
          run('UPDATE provider_models SET stale = 1, enabled = 0 WHERE provider = ? AND model = ?', providerId, row.model)
          stale += 1
        } else {
          run('DELETE FROM provider_models WHERE provider = ? AND model = ?', providerId, row.model)
        }
      }
    }
    // enabled ist eine abgeleitete Sicht; so kann sie nie von pool/weight/stale
    // auseinanderlaufen, egal welcher Pfad zuletzt geschrieben hat.
    run(
      'UPDATE provider_models SET enabled = CASE WHEN pool = 1 AND stale = 0 AND weight > 0 THEN 1 ELSE 0 END WHERE provider = ?',
      providerId,
    )
  })
  return { total: (models || []).length - rejected, added, updated, stale, rejected, markStale, at: now }
}
