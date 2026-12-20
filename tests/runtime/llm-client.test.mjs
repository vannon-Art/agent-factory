// Pflichtfaelle fuer den OpenAI-kompatiblen Chat-Client: Anfrageform, Header,
// Werkzeug-Normalisierung und die Abbildung von HTTP-/Netz-/Zeitfehlern.
import { test, eq, ok, notOk, rejects, includes } from '../helpers/harness.mjs'
import { createLlmClient } from '../../factory/runtime/llm-client.mjs'

export const required = [
  'runtime.llm.request_shape',
  'runtime.llm.no_auth_header',
  'runtime.llm.tool_calls',
  'runtime.llm.content_parts',
  'runtime.llm.http_401',
  'runtime.llm.http_403',
  'runtime.llm.http_429',
  'runtime.llm.http_500',
  'runtime.llm.network_error',
  'runtime.llm.invalid_json',
  'runtime.llm.no_choices',
  'runtime.llm.empty_message',
  'runtime.llm.timeout',
  'runtime.llm.missing_base',
  'runtime.llm.error_body_redacts_key',
  'runtime.llm.http_429_redacts_key',
  'runtime.llm.http_status_meta',
  'runtime.llm.non_http_no_status',
  'runtime.llm.usage_normalized',
]

const messages = [{ role: 'user', content: 'Hallo' }]

function fakeFetch(handler) {
  const calls = []
  const fn = async (url, options) => {
    calls.push({ url, options, body: options?.body ? JSON.parse(options.body) : null })
    return handler(url, options)
  }
  return { fn, calls }
}

const jsonResponse = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json' },
})

test('runtime.llm.request_shape', async () => {
  const { fn, calls } = fakeFetch(() => jsonResponse({ choices: [{ message: { content: 'fertig' } }] }))
  const client = createLlmClient({ fetchImpl: fn })
  const tools = [{ type: 'function', function: { name: 'list_files' } }]
  const reply = await client.chat({
    baseUrl: 'https://api.test/v1/', apiKey: 'geheim', model: 'm-1', messages, tools, maxTokens: 321, timeoutMs: 5000,
  })
  eq(reply, { content: 'fertig', toolCalls: [] })
  eq(calls.length, 1)
  eq(calls[0].url, 'https://api.test/v1/chat/completions')
  eq(calls[0].options.method, 'POST')
  eq(calls[0].options.headers.authorization, 'Bearer geheim')
  eq(calls[0].options.headers['content-type'], 'application/json')
  eq(calls[0].body.model, 'm-1')
  eq(calls[0].body.temperature, 0)
  eq(calls[0].body.max_tokens, 321)
  eq(calls[0].body.tools, tools)
  eq(calls[0].body.messages, messages)
  ok(calls[0].options.signal, 'Abbruchsignal ist gesetzt')
})

test('runtime.llm.no_auth_header', async () => {
  const { fn, calls } = fakeFetch(() => jsonResponse({ choices: [{ message: { content: 'ohne key' } }] }))
  const client = createLlmClient({ fetchImpl: fn })
  await client.chat({ baseUrl: 'http://127.0.0.1:11434/v1', apiKey: null, model: 'lokal', messages })
  notOk(Object.prototype.hasOwnProperty.call(calls[0].options.headers, 'authorization'))
  notOk(Object.prototype.hasOwnProperty.call(calls[0].body, 'tools'))
  notOk(Object.prototype.hasOwnProperty.call(calls[0].body, 'max_tokens'))
})

test('runtime.llm.tool_calls', async () => {
  const { fn } = fakeFetch(() => jsonResponse({
    choices: [{
      message: {
        content: null,
        tool_calls: [
          { id: 'c1', type: 'function', function: { name: 'write_file', arguments: '{"path":"a.txt","content":"x"}' } },
          { function: { name: 'list_files', arguments: { leer: true } } },
          { id: 'c3', function: { name: '', arguments: '{}' } },
        ],
      },
    }],
  }))
  const client = createLlmClient({ fetchImpl: fn })
  const reply = await client.chat({ baseUrl: 'https://api.test/v1', apiKey: 'k', model: 'm', messages })
  eq(reply.content, '')
  eq(reply.toolCalls.length, 2)
  eq(reply.toolCalls[0], { id: 'c1', name: 'write_file', arguments: '{"path":"a.txt","content":"x"}' })
  eq(reply.toolCalls[1].id, 'call_1')
  eq(reply.toolCalls[1].name, 'list_files')
  includes(reply.toolCalls[1].arguments, 'leer')
})

test('runtime.llm.content_parts', async () => {
  const { fn } = fakeFetch(() => jsonResponse({
    choices: [{ message: { content: [{ type: 'text', text: 'teil ' }, { type: 'text', text: 'zwei' }] } }],
  }))
  const client = createLlmClient({ fetchImpl: fn })
  const reply = await client.chat({ baseUrl: 'https://api.test/v1', apiKey: 'k', model: 'm', messages })
  eq(reply.content, 'teil zwei')
})

for (const [id, status, code, exit] of [
  ['runtime.llm.http_401', 401, 'key_rejected', 91],
  ['runtime.llm.http_403', 403, 'key_rejected', 91],
  ['runtime.llm.http_429', 429, 'provider_unavailable', 90],
  ['runtime.llm.http_500', 500, 'provider_unavailable', 90],
]) {
  test(id, async () => {
    const { fn } = fakeFetch(() => new Response('Anbietertext', { status }))
    const client = createLlmClient({ fetchImpl: fn })
    const error = await rejects(client.chat({ baseUrl: 'https://api.test/v1', apiKey: 'k', model: 'm', messages }), new RegExp(String(status)))
    eq(error.code, code)
    eq(error.exit, exit)
    if (status === 401 || status === 403) {
      ok(!String(error.message).includes('Anbietertext'), 'Auth-Fehler geben den Antworttext nicht wieder')
    }
  })
}

test('runtime.llm.error_body_redacts_key', async () => {
  const secret = 'sk-test-geheim-1234567890'
  const makeError = async (body) => {
    const { fn } = fakeFetch(() => new Response(body, { status: 500 }))
    const client = createLlmClient({ fetchImpl: fn })
    return rejects(client.chat({ baseUrl: 'https://api.test/v1', apiKey: secret, model: 'm', messages }), /500/)
  }
  const withKey = await makeError(`Upstream meldet: Authorization Bearer ${secret} ist ungueltig.`)
  eq(withKey.code, 'provider_unavailable')
  eq(withKey.exit, 90)
  includes(withKey.message, '[redigiert]')
  notOk(withKey.message.includes(secret), 'Key darf nicht im Fehlertext stehen')
  notOk(withKey.message.includes('geheim'), 'Auch kein Key-Teil im Fehlertext')
  // Der Key beginnt kurz vor der 200-Zeichen-Grenze: erst vollstaendig
  // redigieren, dann kuerzen, sonst leakt der Key-Anfang in den Tail.
  const boundary = await makeError(`${'x'.repeat(190)}${secret} Rest`)
  notOk(boundary.message.includes(secret.slice(0, 10)), 'Kein Key-Anfang durch Kuerzen')
  includes(boundary.message, '[redigiert')
  // Ohne Key im Body bleibt der Anbietertext erhalten und wird gekuerzt.
  const plain = await makeError('Anbietertext ohne Geheimnis')
  includes(plain.message, 'Anbietertext ohne Geheimnis')
  notOk(plain.message.includes('[redigiert]'))
  const long = await makeError('y'.repeat(400))
  ok(long.message.length < 280, 'Tail bleibt gekuerzt')
})

test('runtime.llm.http_429_redacts_key', async () => {
  const secret = 'fixture-geheim-429-abcdef'
  const { fn } = fakeFetch(() => new Response(`Rate limited for ${secret}`, { status: 429 }))
  const client = createLlmClient({ fetchImpl: fn })
  const error = await rejects(
    client.chat({ baseUrl: 'https://api.test/v1', apiKey: secret, model: 'm', messages }),
    /429/,
  )
  eq(error.code, 'provider_unavailable')
  eq(error.exit, 90)
  eq(error.status, 429)
  includes(error.message, '[redigiert]')
  notOk(error.message.includes(secret), '429-Body darf den Key nicht spiegeln')
  notOk(error.message.includes('geheim-429'), 'Auch kein Key-Teil im 429-Text')
  notOk(JSON.stringify(error).includes(secret), 'Fehlerobjekt enthaelt keinen Key')
})

test('runtime.llm.http_status_meta', async () => {
  for (const status of [401, 403, 429, 500, 503]) {
    const secret = `fixture-status-${status}-secret`
    const body = status === 401 || status === 403 ? 'Anbietertext' : `Hinweis mit ${secret} im Body`
    const { fn } = fakeFetch(() => new Response(body, { status }))
    const client = createLlmClient({ fetchImpl: fn })
    const error = await rejects(
      client.chat({ baseUrl: 'https://api.test/v1', apiKey: secret, model: 'm', messages }),
      new RegExp(String(status)),
    )
    eq(error.status, status)
    ok(Number.isInteger(error.status), 'HTTP-Status ist eine ganze Zahl')
    eq(error.exit, status === 401 || status === 403 ? 91 : 90)
    eq(error.code, status === 401 || status === 403 ? 'key_rejected' : 'provider_unavailable')
    notOk(Object.prototype.hasOwnProperty.call(error, 'apiKey'), 'Fehlerobjekt traegt keinen Key')
    notOk(JSON.stringify(error).includes(secret), 'Serialisierter Fehler enthaelt keinen Key')
    notOk(String(error.message).includes(secret), 'Fehlermeldung enthaelt keinen Key')
  }
})

test('runtime.llm.non_http_no_status', async () => {
  const make = (fetchImpl, extra = {}) => rejects(
    createLlmClient({ fetchImpl }).chat({ baseUrl: 'https://api.test/v1', apiKey: 'fixture-key', model: 'm', messages, ...extra }),
    /./,
  )
  const cases = [
    make(async () => { throw new TypeError('verbindung tot') }),
    make((url, options) => new Promise((resolve, reject) => {
      options.signal.addEventListener('abort', () => {
        const abort = new Error('abgebrochen')
        abort.name = 'AbortError'
        reject(abort)
      })
    }), { timeoutMs: 10 }),
    make(async () => new Response('<html>kein json</html>', { status: 200 })),
    make(async () => jsonResponse({ id: 'x', choices: [] })),
    make(async () => jsonResponse({ choices: [{ message: { content: '   ' } }] })),
  ]
  for (const error of await Promise.all(cases)) {
    eq(error.code, 'provider_unavailable')
    eq(error.exit, 90)
    ok(!Object.prototype.hasOwnProperty.call(error, 'status'), 'Nicht-HTTP-Fehler tragen keinen HTTP-Status')
  }
  const noBase = await rejects(
    createLlmClient({ fetchImpl: async () => jsonResponse({}) }).chat({ baseUrl: '', apiKey: 'fixture-key', model: 'm', messages }),
    /baseUrl/,
  )
  ok(!Object.prototype.hasOwnProperty.call(noBase, 'status'), 'Fehlende baseUrl traegt keinen HTTP-Status')
})

test('runtime.llm.network_error', async () => {
  const { fn } = fakeFetch(() => { throw new TypeError('verbindung tot') })
  const client = createLlmClient({ fetchImpl: fn })
  const error = await rejects(client.chat({ baseUrl: 'https://api.test/v1', apiKey: 'k', model: 'm', messages }), /nicht erreichbar/)
  eq(error.code, 'provider_unavailable')
  eq(error.exit, 90)
})

test('runtime.llm.invalid_json', async () => {
  const { fn } = fakeFetch(() => new Response('<html>kein json</html>', { status: 200 }))
  const client = createLlmClient({ fetchImpl: fn })
  const error = await rejects(client.chat({ baseUrl: 'https://api.test/v1', apiKey: 'k', model: 'm', messages }), /kein gueltiges JSON/)
  eq(error.code, 'provider_unavailable')
})

test('runtime.llm.no_choices', async () => {
  const { fn } = fakeFetch(() => jsonResponse({ id: 'x', choices: [] }))
  const client = createLlmClient({ fetchImpl: fn })
  const error = await rejects(client.chat({ baseUrl: 'https://api.test/v1', apiKey: 'k', model: 'm', messages }), /keine Nachricht/)
  eq(error.code, 'provider_unavailable')
})

test('runtime.llm.empty_message', async () => {
  const { fn } = fakeFetch(() => jsonResponse({ choices: [{ message: { content: '   ' } }] }))
  const client = createLlmClient({ fetchImpl: fn })
  const error = await rejects(client.chat({ baseUrl: 'https://api.test/v1', apiKey: 'k', model: 'm', messages }), /leer/)
  eq(error.code, 'provider_unavailable')
})

test('runtime.llm.timeout', async () => {
  const { fn } = fakeFetch((url, options) => new Promise((resolve, reject) => {
    options.signal.addEventListener('abort', () => {
      const abort = new Error('abgebrochen')
      abort.name = 'AbortError'
      reject(abort)
    })
  }))
  const client = createLlmClient({ fetchImpl: fn })
  const error = await rejects(
    client.chat({ baseUrl: 'https://api.test/v1', apiKey: 'k', model: 'm', messages, timeoutMs: 10 }),
    /Zeitlimit/,
  )
  eq(error.code, 'provider_unavailable')
  eq(error.exit, 90)
})

test('runtime.llm.missing_base', async () => {
  const client = createLlmClient({ fetchImpl: async () => jsonResponse({}) })
  const error = await rejects(client.chat({ baseUrl: '', apiKey: 'k', model: 'm', messages }), /baseUrl/)
  eq(error.code, 'provider_unavailable')
})

test('runtime.llm.usage_normalized', async () => {
  const full = fakeFetch(() => jsonResponse({ choices: [{ message: { content: 'ok' } }], usage: { prompt_tokens: 120, completion_tokens: 45 } }))
  const reply = await createLlmClient({ fetchImpl: full.fn }).chat({ baseUrl: 'https://api.test/v1', apiKey: 'k', model: 'm', messages })
  eq(reply.usage, { promptTokens: 120, completionTokens: 45, totalTokens: 165 })
  const plain = fakeFetch(() => jsonResponse({ choices: [{ message: { content: 'ok' } }] }))
  const without = await createLlmClient({ fetchImpl: plain.fn }).chat({ baseUrl: 'https://api.test/v1', model: 'm', messages })
  eq(without.usage, undefined, 'ohne usage bleibt das Feld weg')
  const partial = fakeFetch(() => jsonResponse({ choices: [{ message: { content: 'ok' } }], usage: { total_tokens: 9 } }))
  const only = await createLlmClient({ fetchImpl: partial.fn }).chat({ baseUrl: 'https://api.test/v1', model: 'm', messages })
  eq(only.usage, { promptTokens: null, completionTokens: null, totalTokens: 9 })
})
