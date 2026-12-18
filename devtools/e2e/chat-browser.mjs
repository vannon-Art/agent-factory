// Browser-Live-Beweis F2: Chat/Threads ueber echte Runtime-Events, echte
// Registry/Stores auf Platte, gebautes UI-Bundle, echter Chromium und ein
// geskriptetes Fake-LLM (kein Netz, keine echten Keys). Die Assets werden aus
// dem gebauten UI geladen und muessen im Browser sichtbar sein.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { createWorkspaceRegistry } from '../../factory/runtime/workspaces.mjs'
import { createStoreRouter } from '../../factory/runtime/store-router.mjs'
import { createRuntime } from '../../factory/runtime/service.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { createAuthWall } from '../../factory/api/auth.mjs'
import { createApiServer } from '../../factory/api/server.mjs'
import { configureChromiumRuntime } from './chromium-env.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const OUT_DIR = path.join(ROOT, '.freebuff', 'context')
const STATIC_DIR = path.join(ROOT, 'factory', 'ui-dist')
const SHOT = path.join(OUT_DIR, 'browser-chat.png')
const TOKEN = 'e2e-browser-chat-token'
const TITLE = 'Browser-Chat Thread'
const QUESTION = 'Bitte antworte im Browser.'
const SUMMARY = 'Die Browser-Antwort ist da und der Thread bleibt erhalten.'

const PROVIDER = {
  id: 'fake-chat', name: 'Fake Chat', baseUrl: 'http://127.0.0.1:9/v1',
  defaultModel: 'fake-model', models: [{ id: 'fake-model' }], keyEnv: [],
  supportsTools: true, maxTokens: 256,
}

const CONTRACT = {
  role: 'orchestrator', status: 'complete', summary: SUMMARY,
  evidence: ['chat: browser'], scope: 'Browser-Chat beantworten', acceptance: 'Antwort im Thread sichtbar',
  tests: [], changeReasons: {},
  board: { state: 'done', summary: 'Browser-Chat beantwortet.', openTasks: [], knownIssues: [], checked: ['chat'], handoff: '' },
}

const checks = []
function check(condition, label, detail = '') {
  if (!condition) throw new Error(`${label}${detail ? `: ${detail}` : ''}`)
  checks.push(label)
  console.log(`PASS ${label}`)
}
function unexpected(errors, pattern) {
  return errors.filter((text) => !pattern.test(String(text)))
}

async function callJson(url, route, { method = 'GET', body, token = TOKEN } = {}) {
  const headers = { accept: 'application/json' }
  if (token) headers.authorization = `Bearer ${token}`
  const init = { method, headers }
  if (body !== undefined) {
    init.headers['content-type'] = 'application/json'
    init.body = JSON.stringify(body)
  }
  const res = await fetch(`${url}${route}`, init)
  const text = await res.text()
  let json = null
  try { json = JSON.parse(text) } catch { json = null }
  return { status: res.status, json, text }
}

async function waitImages(page, selector) {
  await page.waitForFunction((sel) => {
    const nodes = [...document.querySelectorAll(sel)]
    return nodes.length > 0 && nodes.every((img) => img.complete && img.naturalWidth > 0)
  }, selector, { timeout: 15000 })
  return page.locator(selector).count()
}

async function main() {
  if (!fs.existsSync(path.join(STATIC_DIR, 'index.html'))) {
    throw new Error('factory/ui-dist/index.html fehlt; zuerst npm run build:ui ausfuehren')
  }
  fs.mkdirSync(OUT_DIR, { recursive: true })
  configureChromiumRuntime()

  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-browser-chat-'))
  const dataDir = path.join(base, 'data')
  const defaultRoot = path.join(base, 'workspace-default')
  const applyDir = path.join(base, 'targets', 'e2e')
  for (const dir of [dataDir, defaultRoot, applyDir]) fs.mkdirSync(dir, { recursive: true })
  let registry = null
  let router = null
  let server = null
  let browser = null
  const llmCalls = []
  let replies = 0
  try {
    registry = createWorkspaceRegistry({
      file: path.join(dataDir, 'registry.db'), rootDir: ROOT, dataDir, applyDir,
      workspaceRoot: defaultRoot, env: {},
    })
    router = createStoreRouter({ dataDir, registry })
    let tick = 1_700_000_000_000
    const now = () => { tick += 1; return tick }
    const runtime = createRuntime({
      router, applyDir,
      config: { maxSteps: 4, budgets: { requestTimeoutMs: 5000 } },
      skillEngine: createSkillEngine({
        libraryDir: path.join(ROOT, 'factory', 'skill'),
        rolesDir: path.join(ROOT, 'factory', 'roles'),
      }),
      llm: {
        async chat(request) {
          llmCalls.push(request)
          replies += 1
          return { content: JSON.stringify(CONTRACT), toolCalls: [] }
        },
      },
      providers: [PROVIDER], provider: PROVIDER.id,
      env: {}, getValues: () => [], root: ROOT,
      rolesDir: path.join(ROOT, 'factory', 'roles'), now,
    })
    server = createApiServer({
      runtime, auth: createAuthWall({ host: '127.0.0.1', token: TOKEN }),
      staticDir: STATIC_DIR, autoTick: false, now,
    })
    const started = await server.start({ port: 0, host: '127.0.0.1' })

    const noAuth = await fetch(`${started.url}/api/threads`)
    check(noAuth.status === 401, '401: Auth-Wand schuetzt /api/threads')
    const unauthPost = await callJson(started.url, '/api/threads', { method: 'POST', token: '', body: { role: 'editor', title: 'x' } })
    check(unauthPost.status === 401 && unauthPost.json?.code === 'unauthorized', '401: POST /api/threads ohne Token abgelehnt')

    browser = await chromium.launch({ headless: true })
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } })
    const consoleErrors = []
    const pageErrors = []
    page.on('pageerror', (error) => pageErrors.push(String(error?.message || error)))
    page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()) })

    const firstSnapshot = page.waitForResponse((res) => new URL(res.url()).pathname === '/api/snapshot' && res.request().method() === 'GET', { timeout: 10000 })
    await page.goto(`${started.url}/?token=${encodeURIComponent(TOKEN)}`, { waitUntil: 'domcontentloaded' })
    check((await firstSnapshot).status() === 200, 'App laedt Snapshot mit Token')
    await page.locator('.live-dot.is-live').waitFor({ timeout: 10000 })
    check(await page.getByRole('tab', { name: 'Chat', exact: true }).isVisible(), 'Default-Tab Chat sichtbar')
    check(await page.locator('.chat-view').isVisible(), 'Chat-Ansicht gerendert')
    check(await page.locator('.game-stage').isVisible(), 'Spielbuehne gerendert')
    await waitImages(page, 'img.stage-room')
    check(await page.locator('img.stage-room').count() === 1, 'Raum-Asset geladen')
    const figureImages = await waitImages(page, '.stage-figure img')
    check(figureImages >= 5, 'Figuren-Assets (State/Portraet) geladen', `count=${figureImages}`)
    check(await page.getByText('Noch kein Thread. Eroeffne einen Thread und sprich mit einer Figur.').isVisible(), 'Leerer Default ehrlich sichtbar')
    check(await page.getByText('Noch kein Ereignis empfangen. Der Strom startet mit der naechsten echten Aktion.').isVisible(), 'Ereignisstrom-Leerzustand ehrlich sichtbar')

    check(await page.locator('.thread-form select').count() === 0, 'Keine Figurenauswahl im Thread-Formular')
    check(await page.locator('.thread-form input[type="text"]').count() === 1 && await page.locator('.thread-form button[type="submit"]').count() === 1, 'Neuer Thread nur Titel plus Knopf')
    check(await page.locator('[data-testid="effort-panel"]').isVisible(), 'Laufdauer kompakt im Chat sichtbar')
    check(await page.locator('[data-testid="effort-panel"] .effort-mode').count() === 4, 'Alle vier Laufdauer-Modi im Chat')
    const layout = await page.evaluate(() => {
      const stage = document.querySelector('.stage-column')?.getBoundingClientRect()
      const chat = document.querySelector('.chat-rail')?.getBoundingClientRect()
      return { stage: stage?.width || 0, chat: chat?.width || 0 }
    })
    check(layout.stage > 0 && layout.chat > 0 && layout.stage / layout.chat > 2.4 && layout.stage / layout.chat < 3.8, 'Arbeitsflaeche: Graph 3/4 links, Chat 1/4 rechts', JSON.stringify(layout))
    const sideRes = await callJson(started.url, '/api/threads', { method: 'POST', body: { role: 'art-director', title: 'Regie-Notiz' } })
    const sideBody = sideRes.json
    check(sideRes.status === 201 && sideBody?.thread?.role === 'art-director', 'Nicht-Kernrolle art-director legt Thread per API an')
    await page.locator(`.thread-card[data-thread-id="${sideBody?.thread?.id}"]`).waitFor({ timeout: 10000 })

    await page.locator('.thread-form input[type="text"]').fill(TITLE)
    const [threadRes] = await Promise.all([
      page.waitForResponse((res) => new URL(res.url()).pathname === '/api/threads' && res.request().method() === 'POST', { timeout: 10000 }),
      page.getByRole('button', { name: 'Thread eroeffnen', exact: true }).click(),
    ])
    const threadBody = await threadRes.json()
    const threadId = threadBody?.thread?.id
    check(threadRes.status() === 201 && typeof threadId === 'string', 'POST /api/threads antwortet 201 mit ID')
    check(threadBody?.thread?.role === 'orchestrator' && threadBody?.thread?.title === TITLE, 'Thread-Antwort traegt Rolle orchestrator und Titel')
    const card = page.locator(`.thread-card[data-thread-id="${threadId}"]`)
    await card.waitFor({ timeout: 10000 })
    check((await card.textContent()).includes(TITLE), 'Thread-Karte zeigt Titel')
    await page.locator('.event-stream [data-event-type="thread.created"]').first().waitFor({ timeout: 10000 })
    check(await page.locator('.event-stream [data-event-type="thread.created"]').count() >= 1, 'thread.created im Ereignisstrom sichtbar')
    const threadsApi = await callJson(started.url, '/api/threads')
    check(threadsApi.status === 200 && threadsApi.json?.threads?.some((t) => t.id === threadId), 'Thread ist ueber API persistiert')

    await page.locator('.chat-composer textarea').fill(QUESTION)
    const [msgRes] = await Promise.all([
      page.waitForResponse((res) => new URL(res.url()).pathname === `/api/threads/${threadId}/messages` && res.request().method() === 'POST', { timeout: 15000 }),
      page.getByRole('button', { name: 'Senden', exact: true }).click(),
    ])
    const msgBody = await msgRes.json()
    check(msgRes.status() === 201, 'POST /api/threads/:id/messages antwortet 201')
    check(msgBody?.userMessage?.text === QUESTION && msgBody?.userMessage?.author === 'user', 'Nutzernachricht in Antwort')
    check(msgBody?.assistantMessage?.text === SUMMARY && msgBody?.assistantMessage?.author === 'assistant', 'Assistentenantwort aus echtem Turn')
    check(msgBody?.assistantMessage?.role === 'orchestrator' && msgBody?.assistantMessage?.status === 'ok', 'Assistentenantwort traegt Rolle und Status')
    check(msgBody?.job?.state === 'complete', 'Chat-Job endet complete', JSON.stringify({ state: msgBody?.job?.state, result: msgBody?.job?.result }))
    check(llmCalls.length === 1, 'Genau ein Fake-LLM-Aufruf')
    const llmMessages = llmCalls[0]?.messages ?? []
    check(llmMessages.some((m) => m.role === 'user' && String(m.content).includes(QUESTION)), 'LLM-Aufruf enthaelt die Nutzernachricht')

    await page.locator('.message.is-user').waitFor({ timeout: 10000 })
    await page.locator('.message.is-assistant', { hasText: SUMMARY }).waitFor({ timeout: 10000 })
    check((await page.locator('.message').count()) === 2, 'Genau zwei Nachrichten sichtbar')
    const outcome = page.locator('[data-testid="chat-outcome"]')
    await outcome.waitFor({ timeout: 10000 })
    check(await outcome.getAttribute('data-outcome') === 'done' && (await outcome.textContent()).includes('Fertig'), 'Beendeter Job klar als fertig signalisiert', await outcome.textContent())
    const followups = page.locator('[data-followup]')
    check(await followups.count() === 3, 'Follow-up-Vorschlaege sichtbar')
    await followups.first().click()
    const prefilled = await page.locator('.chat-composer textarea').inputValue()
    check(prefilled.length > 10 && llmCalls.length === 1, 'Follow-up fuellt den Composer ohne Auto-Send')
    check((await page.locator(`.thread-card[data-thread-id="${threadId}"]`).textContent()).includes('Fertig'), 'Thread-Karte signalisiert beendeten Job')
    await page.locator('.chat-composer textarea').fill('')
    check((await page.locator('.stage-bubble').textContent()).includes(SUMMARY), 'Buehnen-Sprechblase zeigt echte Antwort')
    await page.waitForFunction(() => {
      const node = document.querySelector('.stage-figure[data-role="orchestrator"]')
      return node && node.dataset.state === 'done' && node.dataset.active === 'true'
    }, null, { timeout: 10000 })
    check(await page.locator('.stage-figure[data-role="orchestrator"]').getAttribute('data-active') === 'true', 'Aktive Figur ist die Thread-Rolle')
    check(await page.locator('.stage-figure[data-role="orchestrator"]').getAttribute('data-state') === 'done', 'Figur zeigt echten Job-Zustand done')
    await page.locator('.event-stream [data-event-type="thread.message"]').first().waitFor({ timeout: 10000 })
    const streamTypes = await page.locator('.event-stream [data-event-type]').evaluateAll((nodes) => nodes.map((n) => n.dataset.eventType))
    check(streamTypes.includes('thread.created') && streamTypes.includes('thread.message'), 'thread.created und thread.message im Strom', streamTypes.join(','))
    const eventsApi = await callJson(started.url, '/api/events?after=0')
    const eventTypes = (eventsApi.json?.events ?? []).map((e) => e.type)
    check(eventTypes[0] === 'thread.created' && eventTypes.includes('thread.message'), 'Event-Log enthaelt thread.created/thread.message', eventTypes.join(','))
    const detail = await callJson(started.url, `/api/threads/${threadId}`)
    check(detail.json?.thread?.messages?.length === 2, 'Thread-Detail liefert beide Nachrichten')
    check(detail.json.thread.messages[1].text === SUMMARY, 'Thread-Detail traegt Assistentenantwort')

    // Fehlerpfade: API 422 und sichtbare UI-Fehler 422/500 (Route-Injektion).
    const emptyMsg = await callJson(started.url, `/api/threads/${threadId}/messages`, { method: 'POST', body: { text: '   ' } })
    check(emptyMsg.status === 422 && emptyMsg.json?.code === 'message_invalid', '422: leerer Text abgelehnt')
    const longMsg = await callJson(started.url, `/api/threads/${threadId}/messages`, { method: 'POST', body: { text: 'x'.repeat(4001) } })
    check(longMsg.status === 422 && longMsg.json?.code === 'message_invalid', '422: zu langer Text abgelehnt')
    check(llmCalls.length === 1, '422 erzeugt keinen LLM-Aufruf')

    await page.route('**/api/threads/*/messages', async (route) => {
      if (route.request().method() !== 'POST') return route.continue()
      return route.fulfill({ status: 422, contentType: 'application/json', body: JSON.stringify({ error: 'Nachricht ungueltig', code: 'message_invalid' }) })
    })
    await page.locator('.chat-composer textarea').fill('Fehler 422 sichtbar machen')
    await page.getByRole('button', { name: 'Senden', exact: true }).click()
    const alert422 = page.locator('.chat-feedback.is-error[role="alert"]')
    await alert422.waitFor({ timeout: 10000 })
    check((await alert422.textContent()).includes('422 message_invalid'), 'UI zeigt 422-Fehler sichtbar', await alert422.textContent())
    check(await page.locator('.chat-feedback.is-success').count() === 0, '422: kein Erfolgstext')
    await page.unroute('**/api/threads/*/messages')

    await page.route('**/api/threads/*/messages', async (route) => {
      if (route.request().method() !== 'POST') return route.continue()
      return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'interner Fehler', code: 'internal_error' }) })
    })
    await page.locator('.chat-composer textarea').fill('Fehler 500 sichtbar machen')
    await page.getByRole('button', { name: 'Senden', exact: true }).click()
    await page.waitForFunction(() => {
      const node = document.querySelector('.chat-feedback.is-error[role="alert"]')
      return node && /500|internal_error/.test(node.textContent || '')
    }, null, { timeout: 10000 })
    const alert500 = await page.locator('.chat-feedback.is-error[role="alert"]').textContent()
    check(/500/.test(alert500) && /internal_error/.test(alert500), 'UI zeigt 500 internal_error sichtbar', alert500)
    check(await page.locator('.chat-feedback.is-success').count() === 0, '500: kein Erfolgstext')
    check(llmCalls.length === 1, 'Intercept-Fehler erzeugen keinen LLM-Aufruf')
    await page.unroute('**/api/threads/*/messages')
    await page.screenshot({ path: SHOT, fullPage: false })
    check(fs.existsSync(SHOT) && fs.statSync(SHOT).size > 10000, 'Screenshot der Chat-Szene geschrieben')

    // Reload-Persistenz: Thread und Nachrichten kommen aus Store/API zurueck.
    const reloadSnapshot = page.waitForResponse((res) => new URL(res.url()).pathname === '/api/snapshot' && res.request().method() === 'GET', { timeout: 10000 })
    await page.reload({ waitUntil: 'domcontentloaded' })
    check((await reloadSnapshot).status() === 200, 'Reload laedt Snapshot frisch')
    await page.locator('.live-dot.is-live').waitFor({ timeout: 10000 })
    await page.locator(`.thread-card[data-thread-id="${threadId}"]`).click()
    await page.locator('.message.is-assistant', { hasText: SUMMARY }).waitFor({ timeout: 10000 })
    check((await page.locator('.message').count()) === 2, 'Reload zeigt beide Nachrichten')
    check((await page.locator(`.thread-card[data-thread-id="${threadId}"]`).textContent()).includes(TITLE), 'Reload zeigt Thread-Titel')
    await waitImages(page, 'img.stage-room')
    await page.waitForFunction(() => document.querySelectorAll('.stage-figure img').length >= 5)
    await page.locator('.event-stream [data-event-type="thread.created"]').first().waitFor({ timeout: 10000 })
    const afterReloadTypes = await page.locator('.event-stream [data-event-type]').evaluateAll((nodes) => nodes.map((n) => n.dataset.eventType))
    check(afterReloadTypes.includes('thread.created') && afterReloadTypes.includes('thread.message'), 'Event-Historie nach Reload enthaelt thread.created/thread.message', afterReloadTypes.join(','))

    await page.waitForFunction(() => {
      const node = document.querySelector('.event-ticker')
      return node && node.dataset.eventType === 'thread.message' && /Sequenz \d+ ·/.test(node.textContent || '')
    }, null, { timeout: 10000 })
    const reloadTicker = (await page.locator('.event-ticker').textContent()).trim()
    check(/Sequenz \d+ ·/.test(reloadTicker) && !reloadTicker.includes('Noch kein Event empfangen'), 'Ticker zeigt nach Reload das echte neueste Event', reloadTicker)

    await page.locator('.stage-figure[data-role="editor"]').click()
    await page.locator('.stage-detail[data-role="editor"]').waitFor({ timeout: 10000 })
    const foreignDetail = await page.locator('.stage-detail').textContent()
    check(foreignDetail.includes('Keine Nachricht.') && !foreignDetail.includes(SUMMARY), 'StageDetail ohne eigenen Thread zeigt keine fremde Nachricht', foreignDetail.slice(-90))
    await page.locator('.stage-detail-close').click()

    const readMotion = () => page.evaluate(() => {
      const read = (sel) => {
        const el = document.querySelector(sel)
        if (!el) return null
        const style = getComputedStyle(el)
        return { animationName: style.animationName, transitionDuration: style.transitionDuration }
      }
      return { ticker: read('.event-ticker'), bubble: read('.stage-bubble'), halo: read('.stage-figure[data-role="orchestrator"] img') }
    })
    const motion = await readMotion()
    check(motion.ticker?.animationName === 'ticker-slide' && motion.bubble?.animationName === 'bubble-pop' && motion.halo?.animationName === 'done-halo', 'Normale Bewegung: Ticker/Bubble/Halo animieren', JSON.stringify(motion))
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const reduced = await readMotion()
    check(['ticker', 'bubble', 'halo'].every((k) => reduced[k]?.animationName === 'none') && String(reduced.ticker?.transitionDuration).split(',').every((v) => v.trim() === '0s'), 'Reduzierte Bewegung: Ticker/Bubble/Halo ohne Animation/Transition', JSON.stringify(reduced))
    await page.emulateMedia({ reducedMotion: 'no-preference' })

    const streamSeqs = await page.locator('.event-stream [data-seq]').evaluateAll((nodes) => nodes.map((n) => Number(n.dataset.seq)))
    const topSeq = Number((await page.locator('.top-status .seq').textContent()).replace(/\D/g, ''))
    const railSeq = Number((await page.locator('.stream-sequence').textContent()).replace(/\D/g, ''))
    const apiSeqs = ((await callJson(started.url, '/api/events?after=0')).json?.events ?? []).map((e) => e.seq)
    check(apiSeqs.length > 0 && apiSeqs.every((s, i) => i === 0 || s > apiSeqs[i - 1]), 'API-Event-Historie streng aufsteigend und ohne Duplikate', apiSeqs.join(','))
    check(streamSeqs.length === apiSeqs.length && streamSeqs.every((s, i) => i === 0 || streamSeqs[i - 1] > s) && topSeq === railSeq && topSeq === Math.max(...apiSeqs) && streamSeqs.every((s) => s <= topSeq), 'Event-Historie nach Reload ohne Duplikate/Ordnungsfehler, Sequenzstand konsistent', `top=${topSeq} rail=${railSeq} stream=${streamSeqs.join(',')}`)

    const oldTicker = await page.locator('.event-ticker').elementHandle()
    const oldTickerText = (await oldTicker.textContent()).trim()
    const tickerThread = await callJson(started.url, '/api/threads', { method: 'POST', body: { role: 'editor', title: 'Ticker Ereignis' } })
    check(tickerThread.status === 201, 'API-Thread fuer Ticker-Ereignis angelegt')
    await page.waitForFunction((prev) => {
      const node = document.querySelector('.event-ticker')
      return node && node.textContent.trim() !== prev
    }, oldTickerText, { timeout: 10000 })
    check(!(await oldTicker.evaluate((node) => node.isConnected)), 'Ticker wird bei neuer Sequenz neu gerendert (key)')
    check((await page.locator('.event-ticker').getAttribute('data-event-type')) === 'thread.created', 'Ticker zeigt das neue thread.created-Event')

    const expectedSeqs = ((await callJson(started.url, '/api/events?after=0')).json?.events ?? []).map((e) => e.seq)
    let injected = false
    const eventHistoryRoute = /\/api\/events\?after=/
    await page.route(eventHistoryRoute, async (route) => {
      if (route.request().method() !== 'GET') return route.continue()
      const response = await route.fetch()
      const body = await response.json()
      const events = Array.isArray(body.events) ? body.events : []
      if (injected || events.length === 0) return route.fulfill({ response })
      injected = true
      const last = events[events.length - 1]
      const future = { ...last, seq: last.seq + 50, type: 'job.failed', payload: { state: 'failed', text: 'ZUKUNFT-RACE' } }
      return route.fulfill({ response, json: { ...body, events: [...events, last, future] } })
    })
    const raceSnapshot = page.waitForResponse((res) => new URL(res.url()).pathname === '/api/snapshot' && res.request().method() === 'GET', { timeout: 10000 })
    await page.reload({ waitUntil: 'domcontentloaded' })
    check((await raceSnapshot).status() === 200, 'Race-Reload liefert Snapshot frisch')
    await page.locator('.live-dot.is-live').waitFor({ timeout: 10000 })
    await page.waitForFunction((count) => document.querySelectorAll('.event-stream [data-seq]').length === count, expectedSeqs.length, { timeout: 10000 })
    check(injected, 'Manipulierte Event-Historie wurde an die UI ausgeliefert')
    const raceSeqs = await page.locator('.event-stream [data-seq]').evaluateAll((nodes) => nodes.map((n) => Number(n.dataset.seq)))
    const raceTop = Number((await page.locator('.top-status .seq').textContent()).replace(/\D/g, ''))
    const raceText = await page.locator('.event-stream').textContent()
    check(raceSeqs.length === expectedSeqs.length && new Set(raceSeqs).size === raceSeqs.length && raceSeqs.every((s, i) => i === 0 || raceSeqs[i - 1] > s), 'Injizierte Historie erzeugt keine Duplikate/Ordnungsfehler', raceSeqs.join(','))
    check(!raceText.includes('ZUKUNFT-RACE') && raceSeqs.every((s) => s <= raceTop) && raceTop === Math.max(...expectedSeqs), 'Zukunftsevent aus Historie verworfen, lastSeq bleibt konsistent', `top=${raceTop} max=${Math.max(...raceSeqs)}`)
    await page.unroute(eventHistoryRoute)

    const expectedConsole = /status of (422|500)|422 \(Unprocessable|500 \(Internal/
    const unexpectedErrors = unexpected(consoleErrors, expectedConsole)
    check(unexpectedErrors.length === 0, 'Keine unerwarteten console.error-Meldungen', unexpectedErrors.join(' | '))
    check(pageErrors.length === 0, 'Keine pageerror-Meldungen', pageErrors.join(' | '))
    console.log(`PASS chat-browser — ${checks.length} Checks gruen, Thread ${threadId}, Antworten ${replies}, Screenshot ${path.relative(ROOT, SHOT)}`)
  } finally {
    if (browser) await browser.close().catch(() => {})
    if (server) await server.close().catch(() => {})
    try { router?.close?.() } catch { /* bereits zu */ }
    try { registry?.close?.() } catch { /* bereits zu */ }
    fs.rmSync(base, { recursive: true, force: true })
  }
}

main().catch((error) => {
  console.error(`FAIL chat-browser — ${error?.message || error}`)
  process.exit(1)
})
