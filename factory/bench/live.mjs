// Live-Modus: echter Provider-Call. Standardmaessig aus; der Aufrufer muss
// --live und ein Budget nennen. Schluessel kommen ausschliesslich aus der
// Umgebung und werden nie in ein Ergebnis, Log oder Fehler geschrieben.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { config } from '../lib/store.mjs'
import { authHeaders, getProvider, providerKeys, providerModel } from '../lib/providers.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

export function loadPrices(file = path.join(ROOT, 'factory', 'bench', 'prices.json')) {
  try {
    const data = JSON.parse(readFileSync(file, 'utf8'))
    return { source: data.source || 'unbekannt', checkedAt: data.checkedAt || null, models: data.models || {} }
  } catch {
    return { source: 'keine Preistabelle', checkedAt: null, models: {} }
  }
}

export function priceFor(prices, model) {
  const entry = prices?.models?.[model]
  if (!entry) return null
  const input = Number(entry.inputUsdPerMillion)
  const output = Number(entry.outputUsdPerMillion)
  if (!Number.isFinite(input) || !Number.isFinite(output)) return null
  return { input, output, source: entry.source || prices.source || 'Preistabelle' }
}

export function makeLiveCaller({ providerId = config.optimization.measurement.provider, model = config.optimization.measurement.model, prices = loadPrices(), timeoutMs = config.optimization.measurement.timeoutMs, maxTokens = config.optimization.measurement.maxTokens } = {}) {
  const provider = getProvider(providerId)
  if (!provider) throw Object.assign(new Error(`Provider unbekannt: ${providerId}`), { errorClass: 'unknown' })
  const resolved = providerModel(provider, model)
  const keys = providerKeys(provider).filter(Boolean)
  if (provider.auth !== 'none' && !keys.length) {
    throw Object.assign(new Error(`kein Schluessel fuer ${providerId} in der Umgebung`), { code: 'NO_KEY', errorClass: 'unknown' })
  }
  let keyIndex = 0
  const url = `${resolved.baseUrl.replace(/\/+$/, '')}/chat/completions`
  // Erst die gepflegte Tabelle, dann der Katalogwert des Providers. Beide
  // Preise gelten pro Million Tokens; ein fehlender Wert bleibt unbekannt.
  const catalogPrice = Number.isFinite(resolved.priceIn) && Number.isFinite(resolved.priceOut)
    ? { input: Number(resolved.priceIn), output: Number(resolved.priceOut), source: 'Providertemplate' }
    : null
  const price = priceFor(prices, resolved.id) || catalogPrice

  return {
    provider: providerId,
    model: resolved.id,
    endpoint: new URL(url).host,
    price,
    async call({ prompt }) {
      const headers = authHeaders(provider.auth, keys[keyIndex++ % Math.max(1, keys.length)] || '', {
        'Content-Type': 'application/json',
      })
      let response
      try {
        response = await fetch(url, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            model: resolved.id,
            messages: [{ role: 'user', content: prompt }],
            max_tokens: maxTokens,
            temperature: 0,
          }),
          signal: AbortSignal.timeout(timeoutMs),
        })
      } catch (error) {
        const timedOut = error?.name === 'AbortError' || error?.name === 'TimeoutError'
        return { text: '', promptTokens: 0, completionTokens: 0, transport: { class: timedOut ? 'timeout' : 'provider_error', status: 0 } }
      }
      if (response.status === 429) return { text: '', promptTokens: 0, completionTokens: 0, transport: { class: 'rate_limit', status: 429 } }
      if (!response.ok) return { text: '', promptTokens: 0, completionTokens: 0, transport: { class: 'provider_error', status: response.status } }
      let body = null
      try { body = await response.json() } catch { return { text: '', promptTokens: 0, completionTokens: 0, transport: { class: 'unknown', status: response.status } } }
      const text = String(body?.choices?.[0]?.message?.content || '')
      const promptTokens = Number(body?.usage?.prompt_tokens) || 0
      const completionTokens = Number(body?.usage?.completion_tokens) || 0
      const costUsd = price ? (promptTokens * price.input + completionTokens * price.output) / 1_000_000 : null
      return { text, promptTokens, completionTokens, costUsd, priceSource: price?.source || null }
    },
  }
}
