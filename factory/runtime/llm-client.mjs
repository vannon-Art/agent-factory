// Ein duenner, OpenAI-kompatibler Chat-Client. Kein SDK, kein Retry-Zauber:
// eine Anfrage, klare Fehlercodes, ein injizierbares fetch fuer Tests.
import { RuntimeError } from './errors.mjs'

function normalizeToolCalls(message) {
  const calls = Array.isArray(message?.tool_calls) ? message.tool_calls : []
  const out = []
  calls.forEach((call, index) => {
    const name = call?.function?.name ?? call?.name ?? ''
    if (typeof name !== 'string' || !name) return
    const rawArgs = call?.function?.arguments ?? call?.arguments ?? ''
    const args = typeof rawArgs === 'string' ? rawArgs : JSON.stringify(rawArgs ?? {})
    const id = typeof call?.id === 'string' && call.id ? call.id : `call_${index}`
    out.push({ id, name, arguments: args })
  })
  return out
}

function normalizeContent(raw) {
  if (typeof raw === 'string') return raw
  if (Array.isArray(raw)) {
    return raw.map((part) => (typeof part === 'string' ? part : part?.text ?? '')).join('')
  }
  return ''
}

// Ein Provider darf den Key in seiner Fehlermeldung spiegeln. Vor dem Kuerzen
// wird der volle Text redigiert, damit kein Key-Anfang im Tail stehen bleibt.
function redactKey(text, apiKey) {
  const raw = String(text ?? '')
  const key = typeof apiKey === 'string' ? apiKey : ''
  if (!key) return raw
  return raw.split(key).join('[redigiert]')
}

function statusError(status, text, apiKey) {
  if (status === 401 || status === 403) {
    return new RuntimeError('key_rejected', `Anbieter lehnte den Key ab (HTTP ${status})`, { exit: 91, status })
  }
  const safe = redactKey(text, apiKey)
  const tail = safe ? `: ${safe.slice(0, 200)}` : ''
  return new RuntimeError('provider_unavailable', `Anbieter nicht verfuegbar (HTTP ${status})${tail}`, { exit: 90, status })
}

function unavailable(message, responseKind = null) {
  return new RuntimeError('provider_unavailable', message, { exit: 90, responseKind })
}

function tokenCount(value) {
  return Number.isInteger(value) && value >= 0 ? value : null
}

export function normalizeUsage(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const promptTokens = tokenCount(raw.prompt_tokens)
  const completionTokens = tokenCount(raw.completion_tokens)
  const totalTokens = tokenCount(raw.total_tokens) ?? (promptTokens !== null && completionTokens !== null ? promptTokens + completionTokens : null)
  if (promptTokens === null && completionTokens === null && totalTokens === null) return null
  return { promptTokens, completionTokens, totalTokens }
}

export function createLlmClient({ fetchImpl = globalThis.fetch } = {}) {
  if (typeof fetchImpl !== 'function') throw unavailable('fetch ist nicht verfuegbar')
  return {
    async chat({ baseUrl, apiKey, model, messages, tools, maxTokens, timeoutMs = 120000 } = {}) {
      const base = typeof baseUrl === 'string' ? baseUrl.trim().replace(/\/+$/, '') : ''
      if (!base) throw unavailable('Anbieter ohne baseUrl')
      const body = { model, messages, temperature: 0 }
      if (Array.isArray(tools) && tools.length > 0) body.tools = tools
      if (Number.isInteger(maxTokens) && maxTokens > 0) body.max_tokens = maxTokens
      const headers = { 'content-type': 'application/json' }
      if (apiKey) headers.authorization = `Bearer ${apiKey}`
      const controller = new AbortController()
      const limit = Number(timeoutMs) > 0 ? Number(timeoutMs) : 120000
      // Kein unref: waehrend der Anfrage muss der Timer den Prozess tragen,
      // sonst endet ein kurzer Lauf still, bevor das Zeitlimit greift.
      const timer = setTimeout(() => controller.abort(), limit)
      let response
      let text = ''
      try {
        response = await fetchImpl(`${base}/chat/completions`, {
          method: 'POST', headers, body: JSON.stringify(body), signal: controller.signal,
        })
        text = await response.text()
      } catch (error) {
        const reason = error?.name === 'AbortError' ? 'Zeitlimit ueberschritten' : (error?.message || 'Netzwerkfehler')
        throw unavailable(`Anbieter nicht erreichbar: ${reason}`)
      } finally {
        clearTimeout(timer)
      }
      if (!response.ok) throw statusError(response.status, text, apiKey)
      let data
      try {
        data = JSON.parse(text)
      } catch (error) {
        throw unavailable('Antwort ist kein gueltiges JSON', 'invalid_json')
      }
      const message = data?.choices?.[0]?.message
      if (!message || typeof message !== 'object') throw unavailable('Antwort enthaelt keine Nachricht', 'empty')
      const toolCalls = normalizeToolCalls(message)
      const content = normalizeContent(message.content)
      if (!content.trim() && toolCalls.length === 0) throw unavailable('Antwort ist leer', 'empty')
      // Nur echte Zahlen des Anbieters weitergeben; fehlt usage, bleibt es weg.
      const usage = normalizeUsage(data?.usage)
      return usage ? { content, toolCalls, usage } : { content, toolCalls }
    },
  }
}
