// Ein abgelehnter Schluessel ist ein abgelehnter Schluessel. Vorher endete ein
// 401 nach dem Cooldown als `keys_busy (cool:<ms>)` — der Providertext ("Invalid
// token") lag nur im Trace, und ein toter Key sah aus wie ein volles RPM-Fenster.
// Live am 07.12.2026 genau so aufgetreten (Agnes-Key, 401).
//
// Drei Faelle, die ein "key_rejected" nicht kaputt machen darf:
// - Key 1 wird abgelehnt, Key 2 liefert: der Job ist erfolgreich, kein Fehler.
// - Provider A wird abgelehnt, Provider B existiert: B bekommt einen Request.
// - 429 ist ein Limit, keine Ablehnung.
import path from 'node:path'
import { rm, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.llm-auth')
await rm(TMP, { recursive: true, force: true })
await mkdir(TMP, { recursive: true })
process.env.FACTORY_DATA_DIR = TMP
process.env.FACTORY_DB = path.join(TMP, 'factory.db')
// Hermetisch: kein Deployment-Alias (`Agnes`/`Nvidia`) darf in einen Testlauf
// hineinragen, sonst haengt die Key-Anzahl an der Umgebung des Ausfuehrers.
delete process.env.Agnes
process.env.AGNES_API_KEY = 'auth-key-1'
process.env.AGNES_API_KEY_2 = 'auth-key-2'
process.env.NVIDIA_API_KEY = 'auth-nv-1'
process.env.FACTORY_RPM_LIMIT = '100'
// Ein Host, der bewusst nicht freigegeben ist, muss auch ohne Freigabe-Liste
// gesperrt bleiben — sonst haengt der Fall an der Umgebung des Ausfuehrers.
delete process.env.AGNES_ALLOWED_HOSTS

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

const realFetch = globalThis.fetch
try {
  const { closeDb } = await import('../lib/db.mjs')
  const { chat } = await import('../lib/llm.mjs')
  const { exitForCode } = await import('../lib/llm/status.mjs')
  const keystore = await import('../lib/routing/keystore.mjs')
  // Jeder Fall startet mit freien Fenstern. Sonst traegt der Cooldown aus Fall 1
  // in Fall 3 (im Tiefenlauf passiert, weil der Prozess dort keine Pause macht)
  // und 403 endet als `keys_busy`, obwohl der Key abgelehnt wurde.
  const resetKeys = (providerId) => {
    for (const entry of Object.values(keystore.memory(100, providerId).keys)) {
      entry.cooldownUntil = 0
      entry.rpm = []
      entry.inflight = 0
      // Eine 401-Sperre bleibt bis `reloadKeys()` stehen. Ohne diese Zeile
      // traegt die Ablehnung aus Fall 1 in Fall 4 und 429 endet als
      // `key_rejected`, obwohl der Key nur limitiert ist.
      entry.authRejected = null
    }
  }

  const model = (id, host = 'stub.localhost') => ({
    id, baseUrl: `http://${host}/v1`, auth: 'bearer',
    supportsTools: true, maxTokens: 64, contextWindow: 100000,
  })
  const completion = () => new Response(JSON.stringify({
    id: 'stub',
    choices: [{ index: 0, message: { role: 'assistant', content: 'fertig' } }],
    usage: { prompt_tokens: 1, completion_tokens: 1 },
  }), { status: 200, headers: { 'Content-Type': 'application/json' } })
  const failure = (status, message) => new Response(
    JSON.stringify({ error: { message, type: 'AuthError' } }),
    { status, headers: { 'Content-Type': 'application/json' } },
  )

  // Stub-Weiche ueber den Authorization-Header: ohne diese Auskunft waere "Key 2
  // hat geliefert" nicht messbar und "Route B bekam einen Request" nur geraten.
  let bodies = []
  const stub = (handler) => {
    globalThis.fetch = async (url, init) => {
      const auth = String(init?.headers?.Authorization || '')
      const body = JSON.parse(init?.body || '{}')
      const call = { model: body.model, key: auth.split(' ').at(-1), host: String(url).replace(/^https?:\/\//, '').split('/')[0] }
      bodies.push(call)
      return handler(call)
    }
  }
  const runCall = async (routes, jobId) => {
    for (const route of routes) resetKeys(route.providerId)
    bodies = []
    const started = Date.now()
    try {
      const out = await chat({
        config: { requestTimeoutMs: 8000, keyWaitMaxMs: 5000 },
        messages: [{ role: 'user', content: 'Sag OK' }],
        routes,
        maxSteps: 0, limitRpm: 100, role: 'editor', jobId,
      })
      return { out, error: null, bodies, ms: Date.now() - started }
    } catch (error) {
      return { out: null, error, bodies, ms: Date.now() - started }
    }
  }
  const agnes = (id) => ({ providerId: 'agnes', model: model(id) })

  // (0) Ein gesperrter Zielhost ist ein Client-Fehler: kein Request, kein
  // Schlaf, kein zweiter Versuch. Vorher fing der Netz-Zweig den Wächter, und
  // derselbe Fall meldete nach drei Versuchen `provider_unavailable`.
  const blocked = await runCall(
    [{ providerId: 'agnes', model: model('stub-blocked', 'blocked.invalid') }],
    'auth-untrusted',
  )
  ok('auth.untrusted_host_is_client_error',
    blocked.error?.code === 'untrusted_host' && exitForCode(blocked.error?.code) === 89,
    `${blocked.error?.code} exit=${exitForCode(blocked.error?.code)} requests=${blocked.bodies.length}`)
  ok('auth.untrusted_host_without_retry',
    blocked.bodies.length === 0 && blocked.error?.versuche === undefined && blocked.ms < 200,
    `requests=${blocked.bodies.length} versuche=${blocked.error?.versuche} ms=${blocked.ms}`)

  // Ein erlaubter Host geht weiter den normalen Weg: Header, Request, Antwort.
  stub(() => completion())
  const allowed = await runCall([agnes('stub-allowed')], 'auth-allowed')
  ok('auth.allowed_host_calls_normally',
    allowed.out?.model === 'stub-allowed' && allowed.bodies.length === 1 && allowed.bodies[0].host === 'stub.localhost' && !allowed.error,
    `model=${allowed.out?.model} requests=${allowed.bodies.length} host=${allowed.bodies[0]?.host}`)

  // Ein echter Netzfehler bleibt ein Transportfehler mit Retry. Sonst waere der
  // Wächter nicht scharf, sondern der Retry abgeschafft.
  stub(() => { throw Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }) })
  const netz = await runCall([agnes('stub-net')], 'auth-netz')
  ok('auth.network_error_stays_transport',
    netz.error?.code === 'provider_unavailable' && String(netz.error?.reason || '') === 'netz' && Number(netz.error?.versuche) > 1,
    `${netz.error?.code} reason=${netz.error?.reason} versuche=${netz.error?.versuche} ms=${netz.ms}`)

  // (1) Key 1 abgelehnt, Key 2 liefert: kein Fehler, der Job ist fertig.
  stub(({ key }) => (key === 'auth-key-1' ? failure(401, 'Invalid token') : completion()))
  const rotated = await runCall([agnes('stub-auth')], 'auth-two-keys')
  ok('auth.second_key_recovers',
    rotated.out?.model === 'stub-auth' && !rotated.error,
    `${rotated.out?.model} keys=${rotated.bodies.map((b) => b.key).join(',')} ${rotated.error?.code || ''}`)

  // (2) Ablehnung auf Provider A darf den Fallback auf B nicht verschlucken.
  stub(({ host }) => (host === 'stub.localhost' ? failure(401, 'Invalid token') : completion()))
  const fallback = await runCall([
    agnes('stub-a'),
    { providerId: 'nvidia', model: model('stub-b', 'stub-nv.localhost') },
  ], 'auth-fallback')
  ok('auth.other_provider_gets_request',
    fallback.bodies.some((b) => b.host === 'stub-nv.localhost') && fallback.out?.model === 'stub-b',
    `hosts=${fallback.bodies.map((b) => b.host).join(',')} ${fallback.error?.code || 'ok'}`)

  // (3) Alle Schluessel des Providers abgelehnt: dann ist die Ablehnung der
  // Fehler, nicht der Cooldown.
  stub(() => failure(401, 'Invalid token'))
  const single = await runCall([agnes('stub-auth')], 'auth-401')
  ok('auth.401_is_key_rejected', single.error?.code === 'key_rejected' && single.error.status === 401,
    `${single.error?.code} status=${single.error?.status}`)
  ok('auth.401_keeps_provider_text',
    /Invalid token/.test(String(single.error?.message || '')) && !/alle Schluessel gesperrt/.test(String(single.error?.message || '')),
    String(single.error?.message || '').slice(0, 80))

  stub(() => failure(403, 'Forbidden'))
  const forbidden = await runCall([agnes('stub-auth')], 'auth-403')
  ok('auth.403_is_key_rejected', forbidden.error?.code === 'key_rejected' && forbidden.error.status === 403,
    `${forbidden.error?.code} status=${forbidden.error?.status}`)

  // (4) 429 bleibt der Limitpfad. Bewusst eng: `keys_busy` heisst "Fenster voll",
  // nicht "irgendein Fehler".
  stub(() => failure(429, 'rate limited'))
  const limited = await runCall([agnes('stub-auth')], 'auth-429')
  ok('auth.429_stays_limit_path', limited.error?.code === 'keys_busy',
    `${limited.error?.code} · ${String(limited.error?.message || '').slice(0, 60)}`)

  // (5a) 5xx mit Alternative: sofortiger Wechsel, kein Sofortabbruch.
  stub(({ host }) => (host === 'stub.localhost' ? failure(500, 'upstream exploded') : completion()))
  const switched = await runCall([
    agnes('stub-a'),
    { providerId: 'nvidia', model: model('stub-b', 'stub-nv.localhost') },
  ], 'auth-5xx-switch')
  ok('auth.5xx_with_alternative_switches',
    switched.out?.model === 'stub-b' && switched.bodies.length === 2,
    `requests=${switched.bodies.length} model=${switched.out?.model || switched.error?.code}`)

  // (5b) Dauer-5xx: endet als Fehler, nicht als leeres Ergebnis und nicht als
  // "kein JSON". Der Body wird genau einmal gelesen — vorher verbrauchte ihn der
  // Fehlerpfad und der JSON-Parse meldete "kein JSON".
  stub(() => failure(500, 'upstream exploded'))
  const broken = await runCall([agnes('stub-a')], 'auth-5xx')
  ok('auth.5xx_never_fake_success',
    !broken.out && !!broken.error && !/kein ?json/i.test(String(broken.error.message || '')),
    `${broken.error?.code} · ${String(broken.error?.message || '').slice(0, 60)} · requests=${broken.bodies.length}`)

  // (6) Zwei Routen, beide dauerhaft 500: der Job stirbt an der Transportgrenze,
  // nicht am Cooldown-Text. Vorher zog der Wartepfad die Kette auf Route 0
  // zurueck, der Transportzaehler kam nie auf drei.
  stub(() => failure(500, 'upstream exploded'))
  const dead = await runCall([
    agnes('stub-a'),
    { providerId: 'nvidia', model: model('stub-b', 'stub-nv.localhost') },
  ], 'auth-dead-provider')
  ok('auth.dead_provider_is_not_a_limit',
    dead.error?.code === 'provider_unavailable' && String(dead.error.reason || '') === 'http_500',
    `${dead.error?.code} reason=${dead.error?.reason} requests=${dead.bodies.length}`)

  // (6a) Transienter 5xx: der naechste Request kommt durch. Vorher parkte der
  // Key 1500 ms, der Zaehler zaehlte Warteschleifen und der Job starb nach genau
  // einem Request an einem Schluckauf.
  let n5 = 0
  stub(() => (++n5 === 1 ? failure(503, 'temporarily unavailable') : completion()))
  const transient = await runCall([agnes('stub-flaky')], 'auth-5xx-transient')
  ok('auth.5xx_transient_recovers',
    !transient.error && transient.bodies.length === 2 && transient.out?.model === 'stub-flaky',
    `requests=${transient.bodies.length} ${transient.error?.code || 'ok'}`)

  // (6c) 503, dann 429: der zweite Request ist ein Limit. Der veraltete Status
  // darf ihn nicht als "Provider nicht erreichbar (http_503)" etikettieren.
  let n53 = 0
  stub(() => (++n53 === 1 ? failure(503, 'down') : failure(429, 'slow down')))
  const after5xx = await runCall([agnes('stub-mix')], 'auth-503-then-429')
  ok('auth.limit_after_5xx_is_not_provider_down',
    !after5xx.error || after5xx.error.code !== 'provider_unavailable',
    `${after5xx.error?.code || 'ok'} · ${String(after5xx.error?.message || '').slice(0, 60)}`)

  // (6b) Dauer-5xx: drei **echte** Requests, dann Fehler. `versuche: 3` war
  // vorher eine Buchhaltung ohne Netzanfragen dahinter.
  stub(() => failure(500, 'upstream exploded'))
  const permanent = await runCall([agnes('stub-dead')], 'auth-5xx-permanent')
  ok('auth.5xx_permanent_three_requests',
    permanent.error?.code === 'provider_unavailable' && permanent.bodies.length === 3,
    `${permanent.error?.code} requests=${permanent.bodies.length}`)

  // (7) 400/404: der Request ist falsch. Kein Retry, kein Cooldown, kein Limit.
  stub(() => failure(400, 'bad model'))
  const bad = await runCall([agnes('stub-a')], 'auth-400')
  ok('auth.400_is_bad_request',
    bad.error?.code === 'bad_request' && bad.error.status === 400 && bad.bodies.length === 1,
    `${bad.error?.code} requests=${bad.bodies.length}`)
  stub(() => failure(404, 'no such model'))
  const notFound = await runCall([agnes('stub-a')], 'auth-404')
  ok('auth.404_is_bad_request',
    notFound.error?.code === 'bad_request' && notFound.bodies.length === 1,
    `${notFound.error?.code} requests=${notFound.bodies.length}`)

  // (7b) Bereichsstatus durch den echten Aufrufpfad, nicht nur durch
  // `classifyStatus`: 418 ist ein 4xx wie 400 (Exit 89), 302 ist keiner
  // (Exit 99), und beides muss im fliessenden Code gleich klassifiziert sein
  // wie in der Tabelle.
  stub(() => failure(418, 'teapot'))
  const teapot = await runCall([agnes('stub-418')], 'auth-418')
  ok('auth.418_is_bad_request',
    teapot.error?.code === 'bad_request' && teapot.error.status === 418 && teapot.bodies.length === 1,
    `${teapot.error?.code} requests=${teapot.bodies.length}`)
  stub(() => failure(302, 'redirect'))
  const redirect = await runCall([agnes('stub-302')], 'auth-302')
  ok('auth.302_is_unexpected',
    redirect.error?.code === 'unexpected' && redirect.bodies.length === 1,
    `${redirect.error?.code} requests=${redirect.bodies.length}`)

  // (8) Die Keys in den Projekt-Settings heissen, wie der Inhaber sie getippt
  // hat: `Nvidia`, `Agnes`. Der Router liest sie nur, wenn der Name in `keyEnv`
  // steht; sonst ist ein hinterlegter Key unsichtbar und alles meldet `no_key`.
  const { providerKeys, getProvider: prov } = await import('../lib/providers.mjs')
  // Der Alias gilt nur, wenn KEIN anderer Key-Name einen Wert liefert
  // (providers.mjs). Eine Shell mit NVIDIA_NIM_API_KEY oder AGENT_KEYS kippt
  // den Beweis, ohne dass der Code falsch waere. Deshalb werden alle
  // Key-Namen des Providers fuer die Dauer der Pruefung stillgelegt und
  // danach zurueckgegeben.
  const keyNames = [...new Set([...prov('nvidia').keyEnv, 'Nvidia'])]
  const savedKeys = new Map(keyNames.map((name) => [name, process.env[name]]))
  for (const name of keyNames) delete process.env[name]
  process.env.Nvidia = 'nvapi-alias'
  const aliasKeys = providerKeys(prov('nvidia'), {})
  const withName = providerKeys(prov('nvidia'), { NVIDIA_API_KEY: 'nvapi-named' })
  process.env.Nvidia = savedKeys.get('Nvidia')
  if (process.env.Nvidia === undefined) delete process.env.Nvidia
  for (const name of keyNames) {
    if (name === 'Nvidia') continue
    if (savedKeys.get(name) === undefined) delete process.env[name]
    else process.env[name] = savedKeys.get(name)
  }
  ok('keys.settings_alias_is_read',
    aliasKeys.includes('nvapi-alias') &&
      !withName.includes('nvapi-alias') && withName.includes('nvapi-named'),
    `alias=${aliasKeys.includes('nvapi-alias')} fallback=${!withName.includes('nvapi-alias')}`)

  // (9) Gemischte Ursachen: ein Key limitiert, einer abgelehnt. Die Ablehnung ist
  // die brauchbare Auskunft; "Provider nicht erreichbar" waere falsch.
  stub(({ key }) => (key === 'auth-key-2' ? failure(401, 'Invalid token') : failure(429, 'rate limited')))
  const mixed = await runCall([agnes('stub-auth')], 'auth-mixed')
  ok('auth.mixed_limit_and_rejection_names_the_key',
    mixed.error?.code === 'key_rejected' && mixed.error.status === 401 && /agnes\//.test(String(mixed.error?.message || '')),
    `${mixed.error?.code} · ${String(mixed.error?.message || '').slice(0, 70)}`)

  closeDb()
} catch (error) {
  failed += 1
  console.log(`FAIL  unerwartet — ${error.stack || error.message}`)
}

globalThis.fetch = realFetch
await rm(TMP, { recursive: true, force: true })
if (failed) process.exit(1)
console.log('Auth-Fehlerpfad gruen')
