// Echte Browser-Abnahme der ehrlichen Fehlerpfade der Missions-UI:
// ungueltige Eingabe, 401 und 409 gegen einen echten Server auf 127.0.0.1.
// Testdaten: Fake-LLM (es ist kein Modellaufruf noetig); 409 wird per
// Runtime-Fehlerinjektion im E2E-Setup ausgeloest, weil der normale Submit
// wegen eindeutiger IDs nie 409 liefert. Keine DOM-Simulation, kein Skip.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { createStore } from '../../factory/runtime/store.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { createWorkspace } from '../../factory/runtime/workspace.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { createRuntime } from '../../factory/runtime/service.mjs'
import { createAuthWall } from '../../factory/api/auth.mjs'
import { createApiServer } from '../../factory/api/server.mjs'
import { configureChromiumRuntime } from './chromium-env.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const STATIC_DIR = path.join(ROOT, 'factory/ui-dist')
const CONTEXT_DIR = path.join(ROOT, '.freebuff/context')
const TOKEN = 'e2e-errors-token-nicht-geheim'
const CONFLICT_GOAL = 'Kollision Mission E2E'
const FAKE_PROVIDER = {
  id: 'e2e-fake', name: 'E2E Fake', baseUrl: 'http://127.0.0.1:9/v1',
  defaultModel: 'fake-model', models: [{ id: 'fake-model' }], keyEnv: [],
  supportsTools: true, maxTokens: 256,
}

function check(condition, message) {
  if (!condition) throw new Error(message)
}

function includesText(actual, needle, label) {
  check(String(actual).includes(needle), `${label}: erwartet ${JSON.stringify(needle)}, erhalten ${JSON.stringify(actual)}`)
}

function unexpectedConsole(errors, allowedPattern) {
  return errors.filter((entry) => !allowedPattern.test(entry))
}

async function startFixture() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-e2e-errors-'))
  const workspaceRoot = path.join(base, 'workspace')
  const targetRoot = path.join(base, 'target')
  for (const dir of [workspaceRoot, targetRoot]) {
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'app.txt'), 'alt\n')
  }
  const rolesDir = path.join(ROOT, 'factory/roles')
  const store = createStore({ file: ':memory:' })
  const eventLog = createEventLog()
  const workspace = createWorkspace({ root: workspaceRoot })
  const skillEngine = createSkillEngine({ libraryDir: path.join(ROOT, 'factory/skill'), rolesDir })
  const llm = {
    calls: 0,
    async chat() {
      this.calls += 1
      throw new Error('E2E: Modellaufruf unerwartet')
    },
  }
  const runtime = createRuntime({
    store, eventLog, workspace, applyDir: targetRoot,
    config: { maxSteps: 3, budgets: { requestTimeoutMs: 2000 } },
    skillEngine, llm, providers: [FAKE_PROVIDER], provider: 'e2e-fake',
    env: {}, getValues: () => [], root: base, rolesDir, now: Date.now,
  })
  // Einzige Testdatellen-Injektion: 409 mission_exists ist im normalen
  // Submit nicht erreichbar (eindeutige IDs), der Route-Pfad aber echt.
  const runtimeForApi = {
    ...runtime,
    submitMission(input) {
      if (input && input.goal === CONFLICT_GOAL) {
        const error = new Error('Mission existiert bereits')
        error.code = 'mission_exists'
        throw error
      }
      return runtime.submitMission(input)
    },
  }
  const auth = createAuthWall({ host: '127.0.0.1', token: TOKEN })
  const api = createApiServer({ runtime: runtimeForApi, auth, staticDir: STATIC_DIR, autoTick: false })
  const started = await api.start({ port: 0, host: '127.0.0.1' })
  return {
    url: started.url,
    cleanup: async () => {
      await api.close()
      store.close?.()
      fs.rmSync(base, { recursive: true, force: true })
    },
  }
}

async function openApp(browser, url, token) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 960 } })
  const page = await context.newPage()
  const consoleErrors = []
  const pageErrors = []
  const posts = []
  page.on('console', (msg) => { if (msg.type() === 'error') consoleErrors.push(msg.text()) })
  page.on('pageerror', (error) => pageErrors.push(String(error?.message || error)))
  page.on('request', (request) => {
    if (request.method() !== 'POST') return
    const pathname = new URL(request.url()).pathname
    if (pathname === '/api/missions') posts.push(request.url())
  })
  const snapshotPromise = page.waitForResponse(
    (response) => response.url().includes('/api/snapshot') && response.request().method() === 'GET',
    { timeout: 10000 },
  )
  await page.goto(`${url}/?token=${encodeURIComponent(token)}`, { waitUntil: 'domcontentloaded' })
  const snapshot = await snapshotPromise
  await page.getByRole('heading', { name: 'Factory', exact: true }).waitFor({ timeout: 5000 })
  await page.getByRole('button', { name: 'Missionen', exact: true }).click()
  await page.getByRole('heading', { name: 'Neue Mission', exact: true }).waitFor({ timeout: 5000 })
  return { context, page, consoleErrors, pageErrors, posts, snapshotStatus: snapshot.status() }
}

async function clickStart(page) {
  const button = page.getByRole('button', { name: 'Mission starten', exact: true })
  await button.waitFor({ timeout: 5000 })
  await button.click()
  await page.waitForFunction(() => {
    const element = document.querySelector('.mission-form button[type="submit"]')
    return element && !element.disabled
  }, null, { timeout: 5000 })
}

async function capture(page, name) {
  fs.mkdirSync(CONTEXT_DIR, { recursive: true })
  const file = path.join(CONTEXT_DIR, name)
  await page.screenshot({ path: file, fullPage: true })
  return file
}

async function flowValidation(browser, url, report) {
  const app = await openApp(browser, url, TOKEN)
  const { page } = app
  let screenshot = ''
  try {
    check(app.snapshotStatus === 200, `Snapshot mit gueltigem Token: erwartet 200, erhalten ${app.snapshotStatus}`)
    check(await page.locator('[role="alert"]').count() === 0, 'Anfangs darf kein Fehler-Alert sichtbar sein')
    const textarea = page.getByLabel('Missionsziel')

    // Leeres Ziel: lokale Validierung, kein POST, kein Erfolgstext.
    await clickStart(page)
    const alert = page.locator('[role="alert"]')
    await alert.waitFor({ state: 'visible', timeout: 5000 })
    includesText(await alert.textContent(), 'Ziel fehlt', 'Leeres Ziel')
    check(await textarea.inputValue() === '', 'Leeres Ziel: Textarea muss leer bleiben')
    check(await page.locator('.mission-feedback.is-success').count() === 0, 'Leeres Ziel: kein Erfolgstext')
    check(app.posts.length === 0, `Leeres Ziel: kein POST erwartet, gesehen ${app.posts.length}`)
    screenshot = await capture(page, 'browser-errors-validation.png')

    // Whitespace-Ziel: gleiche ehrliche Meldung, weiterhin kein POST.
    await textarea.fill('   ')
    await clickStart(page)
    await alert.waitFor({ state: 'visible', timeout: 5000 })
    includesText(await alert.textContent(), 'Ziel fehlt', 'Whitespace-Ziel')
    check(app.posts.length === 0, 'Whitespace-Ziel: kein POST erwartet')

    // 4001 Zeichen: UI-Zaehler zeigt Ueberlaenge, Validierung blockt vor API.
    const longGoal = 'x'.repeat(4001)
    await textarea.fill(longGoal)
    const counter = await page.locator('.char-count').textContent()
    includesText(counter, '4001/4000', 'Zeichenzaehler')
    check(await page.locator('.char-count.is-over').count() === 1, 'Zeichenzaehler muss Ueberlaenge markieren')
    await clickStart(page)
    includesText(await alert.textContent(), 'Ziel ist zu lang', 'Zu langes Ziel')
    check(await textarea.inputValue() === longGoal, 'Zu langes Ziel: Eingabe muss erhalten bleiben')
    check(await page.locator('.mission-feedback.is-success').count() === 0, 'Zu langes Ziel: kein Erfolgstext')
    check(app.posts.length === 0, `Zu langes Ziel: kein POST erwartet, gesehen ${app.posts.length}`)
    check(await page.locator('[data-mission-id]').count() === 0, 'Keine Mission darf angelegt sein')
    check(app.consoleErrors.length === 0, `Konsolenfehler: ${app.consoleErrors.join(' | ')}`)
    check(app.pageErrors.length === 0, `Page-Fehler: ${app.pageErrors.join(' | ')}`)
    report.flows.push({
      name: 'invalid_input', ok: true, screenshot, posts: app.posts.length,
      checks: ['leer', 'whitespace', '4001 Zeichen', 'kein POST', 'kein Erfolgstext', 'keine Konsolenfehler'],
    })
  } catch (error) {
    if (!screenshot) screenshot = await capture(page, 'browser-errors-validation-fail.png')
    error.screenshot = screenshot
    throw error
  } finally {
    await app.context.close()
  }
}

async function flowUnauthorized(browser, url, report) {
  const app = await openApp(browser, url, 'falsches-token-e2e')
  const { page } = app
  try {
    check(app.snapshotStatus === 401, `Snapshot mit falschem Token: erwartet 401, erhalten ${app.snapshotStatus}`)
    const notice = page.locator('.notice[role="status"]')
    await notice.waitFor({ state: 'visible', timeout: 5000 })
    const noticeText = await notice.textContent()
    includesText(noticeText, 'Snapshot nicht ladbar', 'Auth-Hinweis')
    includesText(noticeText, 'nicht autorisiert', 'Auth-Hinweis')
    const textarea = page.getByLabel('Missionsziel')
    const goal = 'Auth Test Mission'
    await textarea.fill(goal)
    const postPromise = page.waitForResponse(
      (response) => new URL(response.url()).pathname === '/api/missions' && response.request().method() === 'POST',
      { timeout: 10000 },
    )
    await clickStart(page)
    const response = await postPromise
    check(response.status() === 401, `POST mit falschem Token: erwartet 401, erhalten ${response.status()}`)
    const body = await response.json()
    check(body.code === 'unauthorized', `401-Body: erwartet unauthorized, erhalten ${JSON.stringify(body.code)}`)
    const alert = page.locator('[role="alert"]')
    await alert.waitFor({ state: 'visible', timeout: 5000 })
    const alertText = await alert.textContent()
    includesText(alertText, '401', '401-Alert')
    includesText(alertText, 'unauthorized', '401-Alert')
    includesText(alertText, 'Nicht autorisiert', '401-Alert')
    check(!alertText.includes('gestartet'), `401-Alert darf keinen Erfolg behaupten: ${alertText}`)
    check(await textarea.inputValue() === goal, '401: Eingabe muss erhalten bleiben')
    check(await page.locator('.mission-feedback.is-success').count() === 0, '401: kein Erfolgstext')
    check(await page.locator('[data-mission-id]').count() === 0, '401: keine Mission in der Liste')
    const screenshot = await capture(page, 'browser-errors-auth.png')
    const expected = /status of 401|401 \(Unauthorized\)/
    const unexpected = unexpectedConsole(app.consoleErrors, expected)
    check(unexpected.length === 0, `401: unerwartete Konsolenfehler: ${unexpected.join(' | ')}`)
    check(app.pageErrors.length === 0, `401: Page-Fehler: ${app.pageErrors.join(' | ')}`)
    report.flows.push({
      name: 'unauthorized_401', ok: true, screenshot, postStatus: 401, postCode: body.code,
      snapshotStatus: app.snapshotStatus, consoleErrors: app.consoleErrors,
      checks: ['Snapshot-Hinweis', 'POST 401', 'Alert 401 unauthorized', 'kein Erfolgstext', 'Eingabe bleibt'],
    })
  } finally {
    await app.context.close()
  }
}

async function flowConflict(browser, url, report) {
  const app = await openApp(browser, url, TOKEN)
  const { page } = app
  try {
    check(app.snapshotStatus === 200, `Snapshot mit gueltigem Token: erwartet 200, erhalten ${app.snapshotStatus}`)
    const textarea = page.getByLabel('Missionsziel')
    await textarea.fill(CONFLICT_GOAL)
    const postPromise = page.waitForResponse(
      (response) => new URL(response.url()).pathname === '/api/missions' && response.request().method() === 'POST',
      { timeout: 10000 },
    )
    await clickStart(page)
    const response = await postPromise
    check(response.status() === 409, `Konflikt-POST: erwartet 409, erhalten ${response.status()}`)
    const body = await response.json()
    check(body.code === 'mission_exists', `409-Body: erwartet mission_exists, erhalten ${JSON.stringify(body.code)}`)
    const alert = page.locator('[role="alert"]')
    await alert.waitFor({ state: 'visible', timeout: 5000 })
    const alertText = await alert.textContent()
    includesText(alertText, '409', '409-Alert')
    includesText(alertText, 'mission_exists', '409-Alert')
    includesText(alertText, 'Mission existiert bereits', '409-Alert')
    check(!alertText.includes('gestartet'), `409-Alert darf keinen Erfolg behaupten: ${alertText}`)
    check(await textarea.inputValue() === CONFLICT_GOAL, '409: Eingabe muss erhalten bleiben')
    check(await page.locator('.mission-feedback.is-success').count() === 0, '409: kein Erfolgstext')
    check(await page.locator('[data-mission-id]').count() === 0, '409: keine Mission in der Liste')
    const screenshot = await capture(page, 'browser-errors-conflict.png')
    const expected = /status of 409|409 \(Conflict\)/
    const unexpected = unexpectedConsole(app.consoleErrors, expected)
    check(unexpected.length === 0, `409: unerwartete Konsolenfehler: ${unexpected.join(' | ')}`)
    check(app.pageErrors.length === 0, `409: Page-Fehler: ${app.pageErrors.join(' | ')}`)

    // Nach Reload darf keine Mission aus dem Konflikt entstanden sein.
    const reloadSnapshot = page.waitForResponse(
      (res) => res.url().includes('/api/snapshot') && res.request().method() === 'GET',
      { timeout: 10000 },
    )
    await page.reload({ waitUntil: 'domcontentloaded' })
    await reloadSnapshot
    await page.getByRole('button', { name: 'Missionen', exact: true }).click()
    await page.getByRole('heading', { name: 'Neue Mission', exact: true }).waitFor({ timeout: 5000 })
    check(await page.locator('[data-mission-id]').count() === 0, 'Reload: Konflikt-Mission darf nicht existieren')
    includesText(await page.locator('.missions .empty').textContent(), 'Noch keine Mission', 'Reload: Leerhinweis')
    report.flows.push({
      name: 'conflict_409', ok: true, screenshot, postStatus: 409, postCode: body.code,
      consoleErrors: app.consoleErrors,
      checks: ['POST 409', 'Alert 409 mission_exists', 'kein Erfolgstext', 'Eingabe bleibt', 'Reload ohne Phantom-Mission'],
    })
  } finally {
    await app.context.close()
  }
}

async function main() {
  check(fs.existsSync(path.join(STATIC_DIR, 'index.html')), 'factory/ui-dist fehlt: erst npm run build:ui ausfuehren')
  fs.mkdirSync(CONTEXT_DIR, { recursive: true })
  const depsRoot = configureChromiumRuntime()
  const report = {
    ok: false, startedAt: new Date().toISOString(), browser: null, localLibDirs: depsRoot ? [depsRoot] : [],
    testData: 'Fake-LLM ohne Modellaufruf; 409 per Runtime-Fehlerinjektion im E2E-Setup (normaler Submit erzeugt eindeutige IDs)',
    flows: [], error: null,
  }
  let fixture = null
  let browser = null
  try {
    fixture = await startFixture()
    browser = await chromium.launch({ headless: true })
    report.browser = browser.version()
    report.url = fixture.url
    await flowValidation(browser, fixture.url, report)
    await flowUnauthorized(browser, fixture.url, report)
    await flowConflict(browser, fixture.url, report)
    report.ok = true
  } catch (error) {
    report.error = String(error?.message || error)
    if (error?.screenshot) report.failureScreenshot = error.screenshot
    process.exitCode = 1
  } finally {
    if (browser) await browser.close()
    if (fixture) await fixture.cleanup()
    report.finishedAt = new Date().toISOString()
    fs.writeFileSync(path.join(CONTEXT_DIR, 'browser-errors.json'), `${JSON.stringify(report, null, 2)}\n`)
  }
  for (const flow of report.flows) {
    console.log(`PASS  ${flow.name} — ${flow.screenshot || 'ohne Screenshot'}`)
  }
  if (!report.ok) {
    console.error(`E2E FAIL — ${report.error}`)
    process.exit(1)
  }
  console.log(`BROWSER-ERRORS pass — ${report.flows.length}/3 Fluesse, Chromium ${report.browser}`)
}

await main()
