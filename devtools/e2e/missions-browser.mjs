// Echte Browser-Abnahme der Missions-UI (P0-3): startet den echten API-Server
// mit gebautem UI-Bundle, oeffnet Chromium per Playwright und klickt die
// Mission durch. Testdaten: lokaler In-Memory-Store und Fake-LLM mit einer
// Orchestrator-Antwort; kein Produktpfad wird ersetzt oder simuliert.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { createStore } from '../../factory/runtime/store.mjs'
import { createWorkspace } from '../../factory/runtime/workspace.mjs'
import { createRuntime } from '../../factory/runtime/service.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { createAuthWall } from '../../factory/api/auth.mjs'
import { createApiServer } from '../../factory/api/server.mjs'
import { configureChromiumRuntime } from './chromium-env.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const OUT_DIR = path.join(ROOT, '.freebuff', 'context')
const STATIC_DIR = path.join(ROOT, 'factory', 'ui-dist')
const TOKEN = 'e2e-browser-missions-token'
const GOAL = 'Browser-Abnahme: Missionsliste live aktualisieren'
const SHOT_MAIN = path.join(OUT_DIR, 'browser-missions.png')
const SHOT_RELOAD = path.join(OUT_DIR, 'browser-missions-reload.png')

const PROVIDER = {
  id: 'fake-browser', name: 'Fake Browser', baseUrl: 'http://127.0.0.1:9/v1',
  defaultModel: 'fake-model', models: [{ id: 'fake-model' }], keyEnv: [],
  supportsTools: true, maxTokens: 256,
}

const PLAN_CONTRACT = {
  role: 'orchestrator',
  status: 'complete',
  summary: 'Der Missionsplan steht und ist pruefbar.',
  evidence: ['plan: 1 Schritt'],
  scope: 'Browser-Abnahme der Missions-UI',
  acceptance: 'Mission sichtbar, Startknopf und Live-Update belegt',
  board: {
    state: 'done', summary: 'Plan abgeschlossen.', openTasks: [],
    knownIssues: [], checked: ['plan'], handoff: '',
  },
}

const checks = []
function check(condition, label, detail = '') {
  if (!condition) throw new Error(`${label}${detail ? `: ${detail}` : ''}`)
  checks.push(label)
  console.log(`PASS ${label}`)
}

async function main() {
  if (!fs.existsSync(path.join(STATIC_DIR, 'index.html'))) {
    throw new Error('factory/ui-dist/index.html fehlt; zuerst npm run build:ui ausfuehren')
  }
  fs.mkdirSync(OUT_DIR, { recursive: true })
  configureChromiumRuntime()
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-browser-missions-'))
  const workspaceRoot = path.join(base, 'workspace')
  const applyDir = path.join(base, 'targets', 'e2e')
  fs.mkdirSync(workspaceRoot, { recursive: true })
  fs.mkdirSync(applyDir, { recursive: true })
  const store = createStore({ file: ':memory:' })
  const llmCalls = []
  const llm = {
    async chat(request) {
      llmCalls.push(request)
      return { content: JSON.stringify(PLAN_CONTRACT), toolCalls: [] }
    },
  }
  const eventLog = createEventLog()
  const skillEngine = createSkillEngine({
    libraryDir: path.join(ROOT, 'factory', 'skill'),
    rolesDir: path.join(ROOT, 'factory', 'roles'),
  })
  const workspace = createWorkspace({ root: workspaceRoot })
  let tick = 1_700_000_000_000
  const now = () => { tick += 1; return tick }
  const runtime = createRuntime({
    store, eventLog, workspace, applyDir,
    config: { maxSteps: 4, budgets: { requestTimeoutMs: 5000 } },
    skillEngine, llm, providers: [PROVIDER], provider: PROVIDER.id,
    env: {}, getValues: () => [], root: base,
    rolesDir: path.join(ROOT, 'factory', 'roles'), now,
  })
  const api = createApiServer({
    runtime, auth: createAuthWall({ host: '127.0.0.1', token: TOKEN }),
    staticDir: STATIC_DIR, autoTick: false, now,
  })
  const started = await api.start({ port: 0, host: '127.0.0.1' })
  let browser = null
  const consoleErrors = []
  const pageErrors = []
  try {
    browser = await chromium.launch({ headless: true })
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    page.on('pageerror', (error) => pageErrors.push(String(error?.message || error)))
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text())
    })
    const posts = []
    page.on('request', (request) => {
      if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/missions') {
        posts.push(request.postDataJSON())
      }
    })

    const firstSnapshot = page.waitForResponse((res) => (
      new URL(res.url()).pathname === '/api/snapshot' && res.request().method() === 'GET'
    ), { timeout: 10000 })
    await page.goto(`${started.url}/?token=${encodeURIComponent(TOKEN)}`, { waitUntil: 'domcontentloaded' })
    check((await firstSnapshot).status() === 200, 'App laedt Snapshot mit Token')
    await page.locator('.live-dot.is-live').waitFor({ timeout: 10000 })
    check(await page.getByText('Strom verbunden', { exact: true }).isVisible(), 'SSE-Strom ist verbunden')

    for (const name of ['Chat', 'Quests', 'Missionen', 'Figuren', 'Beute']) {
      check(await page.getByRole('tab', { name, exact: true }).isVisible(), `Tab ${name} sichtbar`)
    }
    await page.getByRole('tab', { name: 'Missionen', exact: true }).click()
    await page.getByRole('heading', { name: 'Neue Mission', exact: true }).waitFor({ timeout: 5000 })
    check(await page.getByText('Noch keine Mission. Gib ein Ziel ein und starte die erste.').isVisible(), 'Leere Missionsliste ehrlich sichtbar')
    check(await page.locator('.mission-form textarea').isVisible(), 'Missionsziel-Eingabe sichtbar')
    check(await page.getByRole('button', { name: 'Mission starten', exact: true }).isVisible(), 'Startknopf sichtbar')
    check((await page.locator('.missions .list-head .count').textContent()).trim() === '0', 'Missionszaehler startet bei 0')

    await page.evaluate(() => { window.__e2eNoReloadMarker = 'marker-vor-start' })
    await page.locator('.mission-form textarea').fill(GOAL)
    const [postResponse] = await Promise.all([
      page.waitForResponse((res) => (
        new URL(res.url()).pathname === '/api/missions' && res.request().method() === 'POST'
      ), { timeout: 10000 }),
      page.getByRole('button', { name: 'Mission starten', exact: true }).click(),
    ])
    const created = await postResponse.json()
    check(postResponse.status() === 201, 'POST /api/missions antwortet 201')
    const missionId = created?.mission?.id
    check(typeof missionId === 'string' && missionId.length > 0, 'Antwort enthaelt echte Mission-ID')
    check(posts.length === 1 && posts[0]?.goal === GOAL, 'Genau ein POST mit getrimmtem goal')
    const card = page.locator(`.mission-card[data-mission-id="${missionId}"]`)
    await card.waitFor({ timeout: 10000 })
    await page.locator('.mission-feedback.is-success').waitFor({ timeout: 10000 })
    check(await page.locator('.mission-feedback.is-success').isVisible(), 'Erfolgsmeldung sichtbar')
    check((await page.locator('.mission-feedback.is-success').textContent()).trim() === `Mission ${missionId} gestartet.`, 'Erfolgstext nennt echte Mission-ID')
    check((await page.evaluate(() => window.__e2eNoReloadMarker)) === 'marker-vor-start', 'Mission erscheint ohne Seitenreload')
    check((await card.locator('.mission-goal').textContent()).trim() === GOAL, 'Missionskarte zeigt Ziel')
    check((await card.locator('.mission-state').textContent()).trim() === 'aktiv', 'Missionskarte zeigt Zustand aktiv')
    check((await card.locator('.mission-progress-text').textContent()).trim() === 'Stufe 1/7 · plan', 'Missionskarte zeigt Stufe 1/7 plan')
    check(await card.locator('[role="progressbar"]').getAttribute('aria-valuenow') === '1', 'Fortschrittsbalken steht auf 1')
    const stage1Chips = await card.locator('.job-chip').allTextContents()
    check(stage1Chips.length === 1, 'Erster Stufen-Job als Chip sichtbar')
    check(stage1Chips[0].includes('orchestrator') && stage1Chips[0].includes('queued'), 'Job-Chip nennt Rolle und Zustand', stage1Chips[0])
    check((await page.locator('.missions .list-head .count').textContent()).trim() === '1', 'Missionszaehler steht auf 1')

    // Eine echte Runtime-Stufe laufen lassen: job.assigned der Folge-Stufe muss
    // die Anzeige ueber den bestehenden SSE-Pfad ohne Reload aktualisieren.
    const outcome = await runtime.runNext()
    check(outcome && outcome.exit === 0, 'Erste Missionsstufe laeuft echt durch', JSON.stringify(outcome))
    check(outcome.state === 'complete', 'Erste Stufe endet complete', String(outcome.state))
    await page.waitForFunction((id) => {
      const node = [...document.querySelectorAll('.mission-card')]
        .find((entry) => entry.dataset.missionId === id)
      const chips = node ? [...node.querySelectorAll('.job-chip')].map((entry) => entry.textContent) : []
      return node?.querySelector('.mission-progress-text')?.textContent.includes('Stufe 2/7 · plan-review')
        && chips.length === 2
    }, missionId, { timeout: 10000 })
    check((await page.evaluate(() => window.__e2eNoReloadMarker)) === 'marker-vor-start', 'job.assigned aktualisiert Anzeige ohne Reload')
    check((await card.locator('.mission-progress-text').textContent()).trim() === 'Stufe 2/7 · plan-review', 'Missionskarte zeigt Stufe 2/7 plan-review')
    check(await card.locator('[role="progressbar"]').getAttribute('aria-valuenow') === '2', 'Fortschrittsbalken steht auf 2')
    const stage2Chips = await card.locator('.job-chip').allTextContents()
    check(stage2Chips.some((text) => text.includes('orchestrator') && text.includes('complete')), 'Erster Job-Chip ist abgeschlossen', stage2Chips.join(' | '))
    check(stage2Chips.some((text) => text.includes('crosscheck') && text.includes('queued')), 'Zweiter Job-Chip ist queued', stage2Chips.join(' | '))
    check(posts.length === 1, 'Kein weiterer Missions-POST durch SSE-Refresh')
    check(llmCalls.length === 1, 'Genau ein Fake-LLM-Aufruf fuer Stufe 1')
    const stored = store.getMission(missionId)
    check(stored?.stageIndex === 1 && stored?.state === 'active', 'Store traegt Stufe 2 als aktiv', JSON.stringify(stored))
    await page.screenshot({ path: SHOT_MAIN, fullPage: true })
    check(fs.existsSync(SHOT_MAIN) && fs.statSync(SHOT_MAIN).size > 1000, 'Screenshot der Missionsliste geschrieben')

    const reloadSnapshot = page.waitForResponse((res) => (
      new URL(res.url()).pathname === '/api/snapshot' && res.request().method() === 'GET'
    ), { timeout: 10000 })
    await page.reload({ waitUntil: 'domcontentloaded' })
    check((await reloadSnapshot).status() === 200, 'Reload laedt Snapshot frisch')
    await page.getByRole('tab', { name: 'Missionen', exact: true }).click()
    const reloadedCard = page.locator(`.mission-card[data-mission-id="${missionId}"]`)
    await reloadedCard.waitFor({ timeout: 10000 })
    check((await reloadedCard.locator('.mission-goal').textContent()).trim() === GOAL, 'Mission bleibt nach Reload sichtbar')
    check((await reloadedCard.locator('.mission-progress-text').textContent()).trim() === 'Stufe 2/7 · plan-review', 'Reload zeigt Stufe 2/7 plan-review')
    check((await reloadedCard.locator('.job-chip').count()) === 2, 'Reload zeigt beide Job-Chips')
    check((await page.evaluate(() => window.__e2eNoReloadMarker)) === undefined, 'Reload hat die Seite wirklich neu geladen')
    await page.screenshot({ path: SHOT_RELOAD, fullPage: true })

    check(pageErrors.length === 0, 'Keine pageerror-Meldungen', pageErrors.join(' | '))
    check(consoleErrors.length === 0, 'Keine console.error-Meldungen', consoleErrors.join(' | '))
    console.log(`PASS missions-browser — ${checks.length} Checks gruen, Mission ${missionId}, Screenshot ${path.relative(ROOT, SHOT_MAIN)}`)
  } finally {
    if (browser) await browser.close().catch(() => {})
    await api.close().catch(() => {})
    store.close?.()
    fs.rmSync(base, { recursive: true, force: true })
  }
}

main().catch((error) => {
  console.error(`FAIL missions-browser — ${error?.message || error}`)
  process.exit(1)
})
