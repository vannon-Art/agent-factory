// Browser-Live-Beweis F1: zwei Workspaces mit getrennten SQLite-Dateien und
// getrennten Event-Logs. Echter HTTP-Server, echte Registry/Stores auf Platte,
// gebautes UI-Bundle, echter Chromium. Kein Fake-LLM: autoTick ist aus und es
// gibt keine Provider, also findet kein Modellaufruf statt.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { DatabaseSync } from 'node:sqlite'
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
const SHOT = path.join(OUT_DIR, 'browser-workspaces.png')
const TOKEN = 'e2e-browser-workspaces-token'
const GOAL_ALPHA = 'Alpha: Workspace-Isolation live pruefen'
const GOAL_BETA = 'Beta: getrennten Store live pruefen'

const checks = []
function check(condition, label, detail = '') {
  if (!condition) throw new Error(`${label}${detail ? `: ${detail}` : ''}`)
  checks.push(label)
  console.log(`PASS ${label}`)
}

async function callJson(url, route, { method = 'GET', body } = {}) {
  const headers = { accept: 'application/json', authorization: `Bearer ${TOKEN}` }
  const init = { method, headers }
  if (body !== undefined) {
    init.headers['content-type'] = 'application/json'
    init.body = JSON.stringify(body)
  }
  const response = await fetch(`${url}${route}`, init)
  const text = await response.text()
  let json = null
  try { json = JSON.parse(text) } catch { json = null }
  return { status: response.status, json, text }
}

function countRows(file, table) {
  const db = new DatabaseSync(file)
  try {
    const row = db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()
    return Number(row.n)
  } finally {
    db.close()
  }
}

function lineCount(file) {
  return fs.readFileSync(file, 'utf8').split('\n').filter((line) => line.trim()).length
}

async function waitForOptionCount(page, count) {
  await page.waitForFunction((wanted) => document.querySelectorAll('#workspace-select option').length === wanted, count, { timeout: 10000 })
}

async function switchWorkspace(page, workspaceId) {
  const snapshot = page.waitForResponse((res) => {
    const url = new URL(res.url())
    return url.pathname === '/api/snapshot'
      && url.searchParams.get('workspace') === workspaceId
      && res.request().method() === 'GET'
  }, { timeout: 10000 })
  await page.locator('#workspace-select').selectOption(workspaceId)
  const response = await snapshot
  check(response.status() === 200, `Workspace ${workspaceId} laedt eigenen Snapshot`)
  await page.locator('.live-dot.is-live').waitFor({ timeout: 10000 })
}

async function sendMission(page, goal, workspaceId) {
  await page.locator('.mission-form textarea').fill(goal)
  const created = page.waitForResponse((res) => (
    new URL(res.url()).pathname === '/api/missions' && res.request().method() === 'POST'
  ), { timeout: 10000 })
  await page.getByRole('button', { name: 'Mission starten', exact: true }).click()
  const response = await created
  const body = response.request().postDataJSON()
  const json = await response.json()
  check(response.status() === 201, `POST /api/missions (${workspaceId}) antwortet 201`)
  check(body?.goal === goal, `Missions-POST (${workspaceId}) traegt das Ziel`, JSON.stringify(body))
  check(body?.workspace === workspaceId, `Missions-POST (${workspaceId}) traegt workspace`, JSON.stringify(body))
  check(json?.mission?.workspace === workspaceId, `Mission (${workspaceId}) traegt workspace in der Antwort`, JSON.stringify(json?.mission))
  return json?.mission
}

async function main() {
  if (!fs.existsSync(path.join(STATIC_DIR, 'index.html'))) {
    throw new Error('factory/ui-dist/index.html fehlt; zuerst npm run build:ui ausfuehren')
  }
  fs.mkdirSync(OUT_DIR, { recursive: true })
  configureChromiumRuntime()

  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-browser-workspaces-'))
  const dataDir = path.join(base, 'data')
  const defaultRoot = path.join(base, 'workspace-default')
  const applyDir = path.join(base, 'targets', 'e2e')
  const alphaDir = path.join(base, 'workspaces', 'alpha')
  const betaDir = path.join(base, 'workspaces', 'beta')
  for (const dir of [dataDir, defaultRoot, applyDir, alphaDir, betaDir]) {
    fs.mkdirSync(dir, { recursive: true })
  }

  let registry = null
  let router = null
  let server = null
  let browser = null
  try {
    registry = createWorkspaceRegistry({
      file: path.join(dataDir, 'registry.db'),
      rootDir: ROOT,
      dataDir,
      applyDir,
      workspaceRoot: defaultRoot,
      env: {},
    })
    router = createStoreRouter({ dataDir, registry })
    let tick = 1_700_000_000_000
    const now = () => { tick += 1; return tick }
    const runtime = createRuntime({
      router,
      applyDir,
      config: { maxSteps: 4, budgets: { requestTimeoutMs: 5000 } },
      skillEngine: createSkillEngine({
        libraryDir: path.join(ROOT, 'factory', 'skill'),
        rolesDir: path.join(ROOT, 'factory', 'roles'),
      }),
      providers: [],
      env: {},
      getValues: () => [],
      root: ROOT,
      rolesDir: path.join(ROOT, 'factory', 'roles'),
      now,
    })
    server = createApiServer({
      runtime,
      auth: createAuthWall({ host: '127.0.0.1', token: TOKEN }),
      staticDir: STATIC_DIR,
      autoTick: false,
      now,
    })
    const started = await server.start({ port: 0, host: '127.0.0.1' })

    const authCheck = await fetch(`${started.url}/api/workspaces`)
    check(authCheck.status === 401, 'Auth-Wand schuetzt /api/workspaces')

    for (const [name, dir] of [['alpha', alphaDir], ['beta', betaDir]]) {
      const created = await callJson(started.url, '/api/workspaces', {
        method: 'POST',
        body: { name, path: dir, readOnly: false, confirmWritable: true },
      })
      check(created.status === 201, `POST /api/workspaces registriert ${name}`, created.text)
      check(created.json?.workspace?.id === name, `Antwort nennt Workspace ${name}`)
      check(created.json?.workspace?.readOnly === false, `Workspace ${name} ist beschreibbar`)
      check(!Object.prototype.hasOwnProperty.call(created.json?.workspace ?? {}, 'root'), `Workspace ${name} leakt keinen Host-Pfad`)
    }
    const listed = await callJson(started.url, '/api/workspaces')
    check(listed.status === 200, 'GET /api/workspaces antwortet 200')
    check(listed.json?.workspaces?.map((entry) => entry.id).join(',') === 'default,alpha,beta', 'Registry listet Default, alpha, beta')
    check(listed.json.workspaces.every((entry) => entry && !Object.prototype.hasOwnProperty.call(entry, 'root')), 'Oeffentliche Liste enthaelt keine Host-Pfade')

    browser = await chromium.launch({ headless: true })
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
    const consoleErrors = []
    const pageErrors = []
    const posts = []
    page.on('pageerror', (error) => pageErrors.push(String(error?.message || error)))
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text())
    })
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

    await waitForOptionCount(page, 3)
    const optionValues = await page.locator('#workspace-select option').evaluateAll((nodes) => nodes.map((node) => node.value))
    const optionLabels = await page.locator('#workspace-select option').allTextContents()
    check(optionValues.join(',') === 'default,alpha,beta', 'Workspace-Auswahl zeigt Default, alpha, beta', optionValues.join(','))
    check(optionLabels.some((text) => text.includes('alpha')) && optionLabels.some((text) => text.includes('beta')), 'Workspace-Auswahl beschriftet alpha und beta')

    await switchWorkspace(page, 'alpha')
    await page.getByRole('tab', { name: 'Missionen', exact: true }).click()
    await page.getByRole('heading', { name: 'Neue Mission', exact: true }).waitFor({ timeout: 5000 })
    check(await page.getByText('Noch keine Mission. Gib ein Ziel ein und starte die erste.').isVisible(), 'Alpha startet mit leerer Missionsliste')
    const alphaMission = await sendMission(page, GOAL_ALPHA, 'alpha')
    check(typeof alphaMission?.id === 'string' && alphaMission.id.length > 0, 'Alpha-Mission hat echte ID')
    const alphaCard = page.locator(`.mission-card[data-mission-id="${alphaMission.id}"]`)
    await alphaCard.waitFor({ timeout: 10000 })
    check((await alphaCard.locator('.mission-goal').textContent()).trim() === GOAL_ALPHA, 'Alpha-Karte zeigt Alpha-Ziel')
    check((await page.locator('.missions .list-head .count').textContent()).trim() === '1', 'Alpha zeigt genau eine Mission')
    check(posts.length === 1 && posts[0]?.workspace === 'alpha', 'Genau ein Alpha-POST mit workspace', JSON.stringify(posts))

    await switchWorkspace(page, 'beta')
    await page.waitForFunction(() => document.querySelector('.missions .list-head .count')?.textContent.trim() === '0', { timeout: 10000 })
    check(await page.getByText('Noch keine Mission. Gib ein Ziel ein und starte die erste.').isVisible(), 'Beta zeigt keine Alpha-Mission')
    const betaMission = await sendMission(page, GOAL_BETA, 'beta')
    check(typeof betaMission?.id === 'string' && betaMission.id.length > 0, 'Beta-Mission hat echte ID')
    const betaCard = page.locator(`.mission-card[data-mission-id="${betaMission.id}"]`)
    await betaCard.waitFor({ timeout: 10000 })
    check((await betaCard.locator('.mission-goal').textContent()).trim() === GOAL_BETA, 'Beta-Karte zeigt Beta-Ziel')
    check((await page.locator('.missions .list-head .count').textContent()).trim() === '1', 'Beta zeigt genau eine Mission')
    check(posts.length === 2 && posts[1]?.workspace === 'beta', 'Genau ein Beta-POST mit workspace', JSON.stringify(posts))

    await switchWorkspace(page, 'alpha')
    await page.waitForFunction(() => document.querySelectorAll('.mission-card').length === 1, { timeout: 10000 })
    check(await page.locator(`.mission-card[data-mission-id="${alphaMission.id}"]`).isVisible(), 'Rueckwechsel zu Alpha zeigt Alpha-Mission')
    check(await page.locator(`.mission-card[data-mission-id="${betaMission.id}"]`).count() === 0, 'Alpha zeigt keine Beta-Mission')

    const snapAlpha = await callJson(started.url, '/api/snapshot?workspace=alpha')
    const snapBeta = await callJson(started.url, '/api/snapshot?workspace=beta')
    const snapDefault = await callJson(started.url, '/api/snapshot')
    check(snapAlpha.status === 200 && snapBeta.status === 200 && snapDefault.status === 200, 'Snapshots aller Workspaces antworten 200')
    check(snapAlpha.json?.workspace === 'alpha' && snapAlpha.json.missions.map((m) => m.id).join(',') === alphaMission.id, 'Alpha-Snapshot enthaelt nur Alpha-Mission')
    check(snapAlpha.json.jobs.length === 1 && snapAlpha.json.jobs.every((job) => job.workspace === 'alpha'), 'Alpha-Snapshot enthaelt nur Alpha-Jobs')
    check(snapBeta.json?.workspace === 'beta' && snapBeta.json.missions.map((m) => m.id).join(',') === betaMission.id, 'Beta-Snapshot enthaelt nur Beta-Mission')
    check(snapBeta.json.jobs.length === 1 && snapBeta.json.jobs.every((job) => job.workspace === 'beta'), 'Beta-Snapshot enthaelt nur Beta-Jobs')
    check(snapDefault.json?.missions?.length === 0 && snapDefault.json?.jobs?.length === 0, 'Default-Workspace bleibt leer')

    const alphaDb = path.join(dataDir, 'stores', 'alpha', 'runtime.db')
    const betaDb = path.join(dataDir, 'stores', 'beta', 'runtime.db')
    const defaultDb = path.join(dataDir, 'stores', 'default', 'runtime.db')
    const alphaEvents = path.join(dataDir, 'stores', 'alpha', 'events.jsonl')
    const betaEvents = path.join(dataDir, 'stores', 'beta', 'events.jsonl')
    for (const file of [alphaDb, betaDb, alphaEvents, betaEvents]) {
      check(fs.existsSync(file) && fs.statSync(file).size > 0, `Datei existiert: ${path.relative(base, file)}`)
    }
    check(alphaDb !== betaDb && path.dirname(alphaDb) !== path.dirname(betaDb), 'Alpha und Beta haben getrennte Store-Dateien')
    check(countRows(alphaDb, 'jobs') === 1 && countRows(alphaDb, 'missions') === 1, 'Alpha-SQLite enthaelt genau einen Job und eine Mission')
    check(countRows(betaDb, 'jobs') === 1 && countRows(betaDb, 'missions') === 1, 'Beta-SQLite enthaelt genau einen Job und eine Mission')
    check(!fs.existsSync(defaultDb) || (countRows(defaultDb, 'jobs') === 0 && countRows(defaultDb, 'missions') === 0), 'Default-SQLite bleibt leer')
    check(lineCount(alphaEvents) >= 1 && lineCount(betaEvents) >= 1, 'Beide Event-Logs enthalten echte Ereignisse')

    const removed = await callJson(started.url, '/api/workspaces/alpha', { method: 'DELETE' })
    check(removed.status === 409, 'DELETE alpha mit laufendem Job wird abgelehnt (409)', removed.text)
    check(removed.json?.code === 'workspace_busy', 'DELETE-Fehler nennt workspace_busy', removed.text)
    const afterDelete = await callJson(started.url, '/api/workspaces')
    check(afterDelete.json?.workspaces?.some((entry) => entry.id === 'alpha'), 'Alpha bleibt nach blockiertem DELETE registriert')

    await page.screenshot({ path: SHOT, fullPage: true })
    check(fs.existsSync(SHOT) && fs.statSync(SHOT).size > 1000, 'Screenshot geschrieben')
    check(pageErrors.length === 0, 'Keine pageerror-Meldungen', pageErrors.join(' | '))
    check(consoleErrors.length === 0, 'Keine console.error-Meldungen', consoleErrors.join(' | '))
    console.log(`PASS workspaces-browser — ${checks.length} Checks gruen, alpha=${alphaMission.id}, beta=${betaMission.id}, Screenshot ${path.relative(ROOT, SHOT)}`)
  } finally {
    if (browser) await browser.close().catch(() => {})
    if (server) await server.close().catch(() => {})
    if (router) router.close?.()
    if (registry) registry.close?.()
    fs.rmSync(base, { recursive: true, force: true })
  }
}

main().catch((error) => {
  console.error(`FAIL workspaces-browser — ${error?.message || error}`)
  process.exit(1)
})
