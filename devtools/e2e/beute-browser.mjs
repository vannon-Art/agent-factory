// Echte Browser-Abnahme der Beute-/Apply-Buehne (P0-3).
// Startet den echten Server mit Token, gebauter UI (factory/ui-dist), temporarem
// Workspace und getrenntem Ziel. Das Modell ist eine geskriptete Fake-LLM-
// Fixture ohne Netz; alles andere (HTTP, SSE, Store, Skill-Engine, Apply)
// laeuft echt, und der Klick auf "Anwenden" passiert in Chromium.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { createStore } from '../../factory/runtime/store.mjs'
import { createWorkspace } from '../../factory/runtime/workspace.mjs'
import { createEventLog } from '../../factory/events/log.mjs'
import { createSkillEngine } from '../../factory/skills/index.mjs'
import { createRuntime } from '../../factory/runtime/service.mjs'
import { createAuthWall } from '../../factory/api/auth.mjs'
import { createApiServer } from '../../factory/api/server.mjs'
import { configureChromiumRuntime } from './chromium-env.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const CONTEXT_DIR = path.join(ROOT, '.freebuff', 'context')
const STATIC_DIR = path.join(ROOT, 'factory', 'ui-dist')
const TOKEN = 'browser-beute-test-token'
const GOAL = 'Aktualisiere notiz.txt fuer den Browser-Test.'
const OLD_TEXT = 'Alter Inhalt.\n'
const NEW_TEXT = 'Neuer Inhalt aus dem Browser-Test.\n'

const FAKE_PROVIDER = {
  id: 'fake',
  name: 'Fake',
  baseUrl: 'http://127.0.0.1:9/v1',
  defaultModel: 'fake-model',
  models: [{ id: 'fake-model' }],
  keyEnv: [],
  supportsTools: true,
  maxTokens: 256,
}

const CONTRACT = {
  role: 'editor',
  status: 'complete',
  summary: 'Die Notiz wurde aktualisiert und kontrolliert.',
  evidence: ['notiz.txt', 'testlauf: 1/1 gruen'],
  changeReasons: { 'notiz.txt': 'Neue Notiz fuer den Browser-Test.' },
  tests: [{ name: 'notiz-test', status: 'passed', evidence: '1/1 gruen' }],
  board: {
    state: 'done', summary: 'Notiz geschrieben.', openTasks: [], knownIssues: [],
    checked: ['notiz.txt'], handoff: '',
  },
}

function makeLlm() {
  const steps = [
    {
      content: null,
      toolCalls: [{
        id: 'call-1',
        name: 'write_file',
        arguments: JSON.stringify({ path: 'notiz.txt', content: NEW_TEXT }),
      }],
    },
    { content: JSON.stringify(CONTRACT), toolCalls: [] },
  ]
  const requests = []
  return {
    requests,
    async chat(request) {
      requests.push(request)
      const next = steps.shift()
      if (!next) throw new Error('Fake-LLM: keine weitere Antwort geskriptet')
      return next
    },
  }
}

function createHarness() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-browser-beute-'))
  const workspaceRoot = path.join(base, 'workspace')
  const targetRoot = path.join(base, 'targets', 'e2e')
  for (const dir of [workspaceRoot, targetRoot]) {
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'notiz.txt'), OLD_TEXT)
  }
  let tick = 1_700_000_000_000
  const now = () => { tick += 1; return tick }
  const store = createStore({ file: ':memory:' })
  const eventLog = createEventLog({ now })
  const workspace = createWorkspace({ root: workspaceRoot })
  const skillEngine = createSkillEngine({
    libraryDir: path.join(ROOT, 'factory', 'skill'),
    rolesDir: path.join(ROOT, 'factory', 'roles'),
  })
  const llm = makeLlm()
  const runtime = createRuntime({
    store, eventLog, workspace, skillEngine, llm,
    config: { maxSteps: 4, budgets: { requestTimeoutMs: 5000 } },
    providers: [FAKE_PROVIDER], provider: FAKE_PROVIDER.id, env: {}, getValues: () => [],
    root: base, applyDir: targetRoot, rolesDir: path.join(ROOT, 'factory', 'roles'), now,
  })
  const auth = createAuthWall({ host: '127.0.0.1', token: TOKEN })
  const api = createApiServer({ runtime, auth, staticDir: STATIC_DIR, autoTick: false, now })
  return {
    base, workspaceRoot, targetRoot, store, eventLog, llm, runtime, api,
    async cleanup() {
      await api.close().catch(() => {})
      try { store.close?.() } catch { /* bereits zu */ }
      fs.rmSync(base, { recursive: true, force: true })
    },
  }
}

function assert(checks, name, condition, detail = '') {
  const ok = Boolean(condition)
  checks.push({ name, ok, detail })
  if (!ok) throw new Error(`Check fehlgeschlagen: ${name}${detail ? ` — ${detail}` : ''}`)
}

async function run() {
  fs.mkdirSync(CONTEXT_DIR, { recursive: true })
  fs.rmSync(path.join(CONTEXT_DIR, 'browser-beute-failure.txt'), { force: true })
  configureChromiumRuntime()
  const checks = []
  const consoleErrors = []
  const pageErrors = []
  const apiCalls = []
  const h = createHarness()
  let browser = null
  let page = null
  try {
    const started = await h.api.start({ port: 0, host: '127.0.0.1' })
    browser = await chromium.launch({ headless: true })
    const context = await browser.newContext({ viewport: { width: 1280, height: 1000 } })
    page = await context.newPage()
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push({ text: message.text(), url: message.location()?.url || '' })
    })
    page.on('pageerror', (error) => pageErrors.push(String(error?.message || error)))
    page.on('response', (response) => {
      const target = new URL(response.url())
      if (!target.pathname.startsWith('/api/')) return
      apiCalls.push({ method: response.request().method(), path: target.pathname, status: response.status() })
    })

    await page.goto(`${started.url}/?token=${encodeURIComponent(TOKEN)}`, { waitUntil: 'domcontentloaded' })
    await page.locator('.live-dot.is-live').waitFor({ timeout: 10000 })
    await page.getByText('Strom verbunden', { exact: true }).waitFor({ timeout: 10000 })
    const tokenStored = await page.evaluate(() => window.localStorage.getItem('factory.token'))
    assert(checks, 'ui.token_aus_url_gespeichert', tokenStored === TOKEN)

    await page.getByRole('tab', { name: 'Quests', exact: true }).click()
    await page.getByPlaceholder('Was soll die Figur im Workspace tun?').fill(GOAL)
    await page.getByRole('button', { name: 'Quest ausrufen' }).click()
    // refreshSnapshot leert die Notice wieder; der echte Beleg ist die Quest-Karte.
    const questCard = page.locator('.quest-card').filter({ hasText: GOAL })
    await questCard.waitFor({ timeout: 10000 })
    assert(checks, 'ui.quest_angelegt_und_sichtbar', (await questCard.count()) === 1)
    assert(checks, 'ui.quest_warter_badge', (await questCard.locator('.badge').innerText()).trim() === 'wartet')

    const outcomes = await h.runtime.tick()
    assert(checks, 'runtime.tick_ein_lauf', outcomes.length === 1, `outcomes=${outcomes.length}`)
    assert(checks, 'runtime.job_fertig', outcomes[0]?.state === 'complete' && outcomes[0]?.exit === 0,
      `state=${outcomes[0]?.state} exit=${outcomes[0]?.exit}`)
    assert(checks, 'runtime.zwei_llm_aufrufe', h.llm.requests.length === 2, `calls=${h.llm.requests.length}`)

    await page.getByRole('tab', { name: 'Beute', exact: true }).click()
    const lootCard = page.locator('.loot-card').first()
    await lootCard.waitFor({ timeout: 10000 })
    const lootBefore = await lootCard.innerText()
    assert(checks, 'ui.beute_sichtbar', lootBefore.includes('notiz.txt') && lootBefore.includes(CONTRACT.summary))
    assert(checks, 'ui.beute_status_fertig', (await lootCard.locator('.badge').first().innerText()).trim() === 'fertig')
    const applyButton = page.getByRole('button', { name: 'Anwenden', exact: true })
    await applyButton.waitFor({ timeout: 10000 })
    assert(checks, 'ui.anwenden_aktiv', !(await applyButton.isDisabled()))
    fs.mkdirSync(CONTEXT_DIR, { recursive: true })
    await page.screenshot({ path: path.join(CONTEXT_DIR, 'browser-beute-vor-apply.png'), fullPage: true })

    await page.getByRole('tab', { name: 'Figuren', exact: true }).click()
    await page.locator('.figure-card').first().waitFor({ timeout: 10000 })
    const figureCount = await page.locator('.figure-card').count()
    const figureTexts = await page.locator('.figure-card').allInnerTexts()
    const editorFigure = figureTexts.find((text) => text.includes('Ada') || text.includes('editor')) || ''
    const xpMatch = /(\d+)\s+XP/.exec(editorFigure)
    const editorXp = xpMatch ? Number(xpMatch[1]) : -1
    assert(checks, 'ui.figuren_gamification_sichtbar', figureCount === 5 && editorXp > 0,
      `figuren=${figureCount} editorXp=${editorXp}`)

    await page.getByRole('tab', { name: 'Beute', exact: true }).click()
    await applyButton.waitFor({ timeout: 10000 })
    await applyButton.click()
    await page.getByRole('button', { name: 'Angewendet', exact: true }).waitFor({ timeout: 10000 })
    const appliedButton = page.getByRole('button', { name: 'Angewendet', exact: true })
    assert(checks, 'ui.angewendet_deaktiviert', await appliedButton.isDisabled())
    await page.locator('.applied-meta').filter({ hasText: 'Ziel: targets/e2e' }).waitFor({ timeout: 10000 })
    const feedback = await page.locator('.feedback').innerText()
    assert(checks, 'ui.apply_feedback', /Angewendet: notiz\.txt/.test(feedback), feedback)

    const targetText = fs.readFileSync(path.join(h.targetRoot, 'notiz.txt'), 'utf8')
    const workspaceText = fs.readFileSync(path.join(h.workspaceRoot, 'notiz.txt'), 'utf8')
    assert(checks, 'ziel.notiz_angewendet', targetText === NEW_TEXT, JSON.stringify(targetText))
    assert(checks, 'workspace.notiz_geschrieben', workspaceText === NEW_TEXT, JSON.stringify(workspaceText))
    assert(checks, 'apply.http_200', apiCalls.some((call) => call.method === 'POST'
      && /^\/api\/deliverables\/[^/]+\/apply$/.test(call.path) && call.status === 200))
    assert(checks, 'quest.http_201', apiCalls.some((call) => call.method === 'POST'
      && call.path === '/api/jobs' && call.status === 201))

    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.locator('.live-dot.is-live').waitFor({ timeout: 10000 })
    await page.getByRole('tab', { name: 'Beute', exact: true }).click()
    const reloaded = page.locator('.loot-card').first()
    await reloaded.waitFor({ timeout: 10000 })
    const lootAfter = await reloaded.innerText()
    assert(checks, 'reload.beute_persistiert', lootAfter.includes('notiz.txt') && lootAfter.includes(CONTRACT.summary))
    assert(checks, 'reload.angewendet_persistiert', await page.getByRole('button', { name: 'Angewendet', exact: true }).isDisabled())
    await page.locator('.applied-meta').filter({ hasText: 'Ziel: targets/e2e' }).waitFor({ timeout: 10000 })
    await page.screenshot({ path: path.join(CONTEXT_DIR, 'browser-beute.png'), fullPage: true })

    assert(checks, 'browser.pageerrors_leer', pageErrors.length === 0, pageErrors.join(' | '))
    assert(checks, 'browser.consoleerrors_leer', consoleErrors.length === 0,
      consoleErrors.map((entry) => `${entry.text} (${entry.url})`).join(' | '))
    return { checks, consoleErrors, pageErrors, apiCalls }
  } catch (error) {
    try {
      fs.writeFileSync(path.join(CONTEXT_DIR, 'browser-beute-failure.txt'), JSON.stringify({
        error: String(error?.message || error),
        body: page ? await page.locator('body').innerText() : null,
        apiCalls, consoleErrors, pageErrors, checks,
      }, null, 2))
    } catch { /* Diagnose darf den Fehler nicht ueberdecken */ }
    throw error
  } finally {
    if (browser) await browser.close().catch(() => {})
    await h.cleanup()
  }
}

run().then((result) => {
  for (const check of result.checks) console.log(`${check.ok ? 'PASS' : 'FAIL'} ${check.name}${check.detail ? ` — ${check.detail}` : ''}`)
  console.log(`BROWSER BEUTE PASS — ${result.checks.length} Checks, 0 Konsolenfehler, 0 Pageerrors`)
}).catch((error) => {
  console.error(`BROWSER BEUTE FAIL — ${error?.message || error}`)
  process.exitCode = 1
})
