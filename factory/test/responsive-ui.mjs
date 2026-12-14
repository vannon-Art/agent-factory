// Layout im echten Chromium: eine Shell, vier Breiten und die Bürobühne.
//
// Der Test prüft nicht nur, dass die Seite rendert. Er wählt eine Figur,
// wechselt mobil den Raum und schließt den Kompakt-Kontext. Die Bürobühne
// bekommt zusätzlich eine echte Bewegungsprobe: ein queued Job schickt eine
// Figur in den Gang; danach wird der Job abgebrochen und dieselbe Figur muss
// wieder an ihrem Platz stehen. Tiefe und Schatten werden dabei im Browser
// gemessen, nicht aus einer Unit-Funktion gefolgert.
//
// Ziel und Browser kommen aus `browser.mjs`: erst Health, Token und L4-Einstieg
// beweisen, dann Chromium starten. `--headed` zeigt dasselbe Ziel sichtbar.
import path from 'node:path'
import { mkdir, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { browserStats, headedRequested, openBrowser, resolveTarget } from './browser.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.responsive-ui')
let failed = 0
let target = null
let browser = null
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

const clearTmp = async () => {
  for (let i = 0; i < 10; i += 1) {
    try { await rm(TMP, { recursive: true, force: true }); return true } catch { await new Promise((resolve) => setTimeout(resolve, 200)) }
  }
  return false
}
if (!(await clearTmp())) {
  console.log(`FAIL  responsive.tmp_clean — ${TMP} ist gesperrt (EBUSY), fremder Daemon?`)
  process.exit(1)
}
await mkdir(TMP, { recursive: true })
await mkdir(path.join(ROOT, 'artifacts', 'responsive'), { recursive: true })

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const pageErrors = (page) => {
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
  return errors
}
const realErrors = (errors) => errors.filter((entry) => !/favicon|WebSocket|HMR|Failed to load resource/i.test(entry))
const box = async (page, selector) => page.locator(selector).first().boundingBox().catch(() => null)
const clickVisibleAgent = async (page, agent) => {
  await page.mouse.click(agent.click.x, agent.click.y)
}

const visibleAgent = async (page) => page.evaluate(() => {
  const stage = document.querySelector('.bureau-stage')?.getBoundingClientRect()
  const header = document.querySelector('.bureau-top')?.getBoundingClientRect()
  if (!stage) return null
  const nodes = [...document.querySelectorAll('.bureau-agent')]
  for (const node of nodes) {
    const r = node.getBoundingClientRect()
    const style = getComputedStyle(node)
    if (!(r.width > 12 && r.height > 12 && r.bottom > stage.top && r.top < stage.bottom &&
      r.right > stage.left && r.left < stage.right && Number(style.opacity) > 0.5)) continue
    // Nicht auf eine Fläche klicken, die eine andere Figur oder das HUD
    // abdeckt. Der Test wählt einen Punkt, der wirklich diese Figur trifft.
    const safeTop = Math.max(r.top + 18, (header?.bottom ?? stage.top) + 10)
    const points = [
      [r.left + r.width / 2, safeTop],
      [r.left + r.width / 2, r.top + r.height * 0.28],
      [r.left + r.width / 2, r.top + r.height * 0.4],
    ]
    for (const [x, y] of points) {
      if (y < r.top + 8 || y > r.bottom - 8) continue
      const hit = document.elementFromPoint(x, y)?.closest?.('.bureau-agent')
      if (hit === node) {
        return { id: node.getAttribute('data-agent'), name: node.getAttribute('aria-label') || '', rect: { x: r.x, y: r.y, width: r.width, height: r.height }, click: { x, y } }
      }
    }
  }
  return null
})

async function gotoBureau(page) {
  await page.goto(`${target.uiUrl}/`, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#l4-root', { timeout: 15000 })
  await page.locator('#stage-view-bureau').click()
  await page.waitForSelector('.bureau-stage', { timeout: 15000 })
  await page.evaluate(() => document.fonts.ready).catch(() => {})
  // Der Wechsel auf die Bürobühne setzt Layout und Porträts in mehreren
  // Frames. Ein Klick auf halb aufgebaute Figuren prüft nichts.
  await page.waitForTimeout(700)
}

async function bureauProbe(width, height) {
  const page = await browser.newPage({ width, height })
  const errors = pageErrors(page)
  const badResponses = []
  page.on('response', (response) => {
    if (response.status() >= 400 && response.url().includes('/ui/')) badResponses.push(`${response.status()} ${response.url()}`)
  })
  try {
    await gotoBureau(page)
    const measured = await page.evaluate(() => {
      const stage = document.querySelector('.bureau-stage')
      const r = stage?.getBoundingClientRect()
      const root = document.querySelector('#l4-root')
      const agents = [...document.querySelectorAll('.bureau-agent')]
      return {
        stageRendered: Boolean(stage && r && r.width > 0 && r.height > 0),
        stage: r ? { width: Math.round(r.width), height: Math.round(r.height) } : null,
        dataStage: root?.getAttribute('data-stage') || null,
        agents: agents.length,
        visibleAgents: agents.filter((node) => {
          const b = node.getBoundingClientRect()
          const s = getComputedStyle(node)
          return b.width > 12 && b.height > 12 && b.bottom > 0 && b.top < innerHeight && Number(s.opacity) > 0.5
        }).length,
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        rooms: [...document.querySelectorAll('.bureau-rooms button')].map((button) => button.textContent.trim()),
      }
    })
    const selected = await visibleAgent(page)
    if (selected) {
      // Der Kopf liegt über der Bank. Ein Klick auf die Mitte des Knopfes wäre
      // bei einer sitzenden Figur ein Klick auf das Sofa.
      await clickVisibleAgent(page, selected)
      await page.waitForFunction((id) => {
        const node = [...document.querySelectorAll('.bureau-agent')].find((entry) => entry.getAttribute('data-agent') === id)
        return Boolean(node?.classList.contains('is-selected'))
      }, selected.id, { timeout: 10000 })
    }
    const selectedCount = await page.locator('.bureau-agent.is-selected').count()
    const context = await page.locator('.bureau-context').count()
    await page.screenshot({ path: path.join(ROOT, 'artifacts', 'responsive', `bureau-${width}x${height}.png`) })
    return { ...measured, selected, selectedCount, context, badResponses, errors: realErrors(errors) }
  } finally {
    await page.close()
  }
}

async function compactCloseProbe() {
  const page = await browser.newPage({ width: 1366, height: 768 })
  const errors = pageErrors(page)
  try {
    await gotoBureau(page)
    const agent = await visibleAgent(page)
    if (!agent) throw new Error('keine sichtbare Figur für den Kompakt-Test')
    await clickVisibleAgent(page, agent)
    await page.waitForSelector('.bureau-context', { timeout: 5000 })
    // Auswahl öffnet den Kontext. Für den Kompakt-Test muss er zuerst zu sein,
    // sonst würde der Klick auf „Kompakt“ nur einen bereits offenen Dialog sehen.
    await page.locator('.bureau-context-close').click()
    await page.waitForSelector('.bureau-context', { state: 'detached', timeout: 5000 })
    await page.locator('.bureau-views button', { hasText: 'Kompakt' }).click()
    await page.waitForSelector('.bureau-context', { timeout: 5000 })
    const openedByCompact = await page.locator('.bureau-context').count() === 1
    await page.locator('.bureau-context-close').click()
    await page.waitForSelector('.bureau-context', { state: 'detached', timeout: 5000 })
    return { selected: agent.name, openedByCompact, errors: realErrors(errors) }
  } finally {
    await page.close()
  }
}

async function mobileRoomProbe() {
  const page = await browser.newPage({ width: 390, height: 844 })
  const errors = pageErrors(page)
  try {
    await gotoBureau(page)
    await page.locator('.bureau-rooms button', { hasText: 'Workshop' }).click()
    await page.waitForFunction(() => document.querySelector('.bureau-stage')?.getAttribute('data-focus') === 'workshop', null, { timeout: 5000 })
    const state = await page.evaluate(() => ({
      focus: document.querySelector('.bureau-stage')?.getAttribute('data-focus'),
      active: document.querySelector('.bureau-rooms button.on')?.textContent.trim(),
      activeRoom: document.querySelector('.bureau-room[data-room="workshop"]')?.classList.contains('is-active') || false,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }))
    return { ...state, errors: realErrors(errors) }
  } finally {
    await page.close()
  }
}

async function apiJson(route, options = {}) {
  const response = await fetch(target.apiUrl + route, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
  })
  const body = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(`${options.method || 'GET'} ${route} -> HTTP ${response.status}: ${JSON.stringify(body).slice(0, 240)}`)
  return body
}

async function pickAgent() {
  const status = await apiJson('/api/status')
  const agents = Array.isArray(status.agents) ? status.agents : []
  if (!agents.length) throw new Error('Status liefert keine Figur für die Bewegungsprobe')
  const agent = agents.find((entry) => entry.state !== 'running') || agents[0]
  return { id: String(agent.id), role: agent.role }
}

async function waitForJobTerminal(jobId) {
  const deadline = Date.now() + 10000
  while (Date.now() < deadline) {
    const payload = await apiJson(`/api/jobs/${encodeURIComponent(jobId)}`)
    const state = String(payload?.job?.state || payload?.state || '')
    if (['cancelled', 'complete', 'failed', 'blocked'].includes(state)) return state
    await sleep(100)
  }
  throw new Error(`Job ${jobId} bleibt nach dem Abbruch nicht terminal`)
}

async function startWalk(agent) {
  const session = await apiJson('/api/sessions', { method: 'POST', body: JSON.stringify({ name: 'Bewegungsprobe' }) })
  const job = await apiJson('/api/jobs', {
    method: 'POST',
    body: JSON.stringify({ role: agent.role, task: 'Bewegungsprobe: Gang und Rückweg', sessionId: session.id }),
  })
  const created = job.job || job
  if (!created?.id) throw new Error('Job für die Bewegungsprobe wurde nicht angelegt')
  return { ...agent, jobId: created.id }
}

async function motionProbe() {
  const page = await browser.newPage({ width: 1366, height: 768 })
  const errors = pageErrors(page)
  try {
    await gotoBureau(page)
    const picked = await pickAgent()
    const locator = page.locator(`.bureau-agent[data-agent="${picked.id}"]`)
    await locator.waitFor({ state: 'visible', timeout: 10000 })
    const read = async () => locator.evaluate((node) => {
      const style = getComputedStyle(node)
      const top = parseFloat(node.style.top || '0')
      const left = parseFloat(node.style.left || '0')
      const shadow = node.querySelector('.bureau-shadow')?.getBoundingClientRect()
      const rect = node.getBoundingClientRect()
      return {
        left, top, z: Number(style.zIndex),
        shadowBottom: shadow?.bottom ?? null,
        shadowCenter: shadow ? shadow.x + shadow.width / 2 : null,
        agentCenter: rect.x + rect.width / 2,
        bottom: rect.bottom,
        state: node.getAttribute('data-state'),
      }
    })
    // Erst den echten Platz lesen, dann den Job anlegen. Sonst ist der
    // „Rückkehr“-Vergleich schon mitten in der ersten Bewegung.
    const home = await read()
    const seed = await startWalk(picked)
    await page.waitForFunction((id) => {
      const node = [...document.querySelectorAll('.bureau-agent')].find((entry) => entry.getAttribute('data-agent') === id)
      return node?.getAttribute('data-state') === 'walk'
    }, seed.id, { timeout: 12000 })
    const start = await read()
    await page.waitForTimeout(650)
    const moving = await read()
    const moved = Math.abs(moving.left - start.left) + Math.abs(moving.top - start.top) > 0.1
    const depthFollows = Math.abs(moving.z - Math.round(moving.top * 5.6)) <= 1
    const shadowFollows = moving.shadowBottom !== null && start.shadowBottom !== null &&
      Math.abs(moving.shadowBottom - moving.bottom) <= 4 &&
      Math.abs(moving.shadowCenter - moving.agentCenter) <= 4 &&
      Math.abs(moving.shadowBottom - start.shadowBottom) > 1
    await page.screenshot({ path: path.join(ROOT, 'artifacts', 'responsive', 'bureau-bewegung.png') })
    await apiJson(`/api/jobs/${encodeURIComponent(seed.jobId)}/cancel`, { method: 'POST', body: '{}' })
    const terminal = await waitForJobTerminal(seed.jobId)
    await page.waitForFunction((id) => {
      const node = [...document.querySelectorAll('.bureau-agent')].find((entry) => entry.getAttribute('data-agent') === id)
      return node && node.getAttribute('data-state') !== 'walk'
    }, seed.id, { timeout: 12000 })
    // Der Rückweg ist eine Animation, keine feste Wartezeit. Erst messen,
    // wenn die Figur ihren Platz wirklich erreicht hat.
    await page.waitForFunction(({ id, left, top }) => {
      const node = [...document.querySelectorAll('.bureau-agent')].find((entry) => entry.getAttribute('data-agent') === id)
      if (!node) return false
      return Math.abs(parseFloat(node.style.left || '0') - left) + Math.abs(parseFloat(node.style.top || '0') - top) < 0.15
    }, { id: seed.id, left: home.left, top: home.top }, { timeout: 12000 })
    // Ein einzelner Treffer kann mitten in einem zweiten Statuswechsel liegen.
    // Erst vier stabile Messungen mit Abstand gelten als „steht am Platz“.
    let returned = await read()
    const samples = []
    let stable = 0
    for (let i = 0; i < 40 && stable < 4; i += 1) {
      samples.push({ state: returned.state, top: returned.top })
      if (returned.state !== 'walk' &&
        Math.abs(returned.left - home.left) + Math.abs(returned.top - home.top) < 0.15) stable += 1
      else stable = 0
      if (stable >= 4) break
      await sleep(250)
      returned = await read()
    }
    const dHome = Math.abs(returned.left - home.left) + Math.abs(returned.top - home.top)
    return { seed, terminal, home, start, moving, moved, depthFollows, shadowFollows, returned, dHome, samples, errors: realErrors(errors) }
  } finally {
    await page.close()
  }
}

// Jenova hat keinen Store-Lock. Diese Probe legt einen echten crosscheck-Agenten
// an, waehlt ihn und prueft Etikett, Tag und Kontext. Danach blockiert sie nur
// das Portraet, damit die CSS-Silhouette wirklich im DOM sichtbar wird.
async function crosscheckProbe() {
  const created = await apiJson('/api/agents', {
    method: 'POST',
    body: JSON.stringify({ role: 'crosscheck', owner: 'main', parallel: true }),
  })
  const page = await browser.newPage({ width: 1920, height: 1080 })
  const errors = pageErrors(page)
  try {
    await gotoBureau(page)
    const actor = page.locator('.bureau-agent[data-role="crosscheck"]').first()
    await actor.waitFor({ state: 'visible', timeout: 10000 })
    await actor.click({ force: true })
    await page.waitForFunction(() => document.querySelector('.bureau-agent[data-role="crosscheck"]')?.classList.contains('is-selected'), null, { timeout: 10000 })
    const normal = await actor.evaluate((node) => {
      const lock = node.querySelector('.bureau-lock')
      const tag = node.querySelector('.bureau-tag .is-lock')
      const rect = lock?.getBoundingClientRect()
      return {
        lock: lock?.textContent.trim() || '',
        lockVisible: Boolean(rect && rect.width > 0 && rect.height > 0 && rect.top >= 0 && rect.bottom <= innerHeight),
        tag: tag?.textContent.trim() || '',
        selected: node.classList.contains('is-selected'),
      }
    })
    const context = await page.evaluate(() => {
      const dt = [...document.querySelectorAll('.bureau-context-facts dt')].find((node) => node.textContent.trim() === 'Lock')
      return { label: dt?.textContent.trim() || '', value: dt?.nextElementSibling?.textContent.trim() || '' }
    })
    await page.screenshot({ path: path.join(ROOT, 'artifacts', 'responsive', 'bureau-crosscheck.png') })

    // Nur das Portraet scheitern lassen. Der Rest der Szene bleibt echt.
    await page.route('**/ui/agent-jenova.png', (route) => route.abort())
    await gotoBureau(page)
    const fallbackActor = page.locator('.bureau-agent[data-role="crosscheck"]').first()
    await fallbackActor.waitFor({ state: 'visible', timeout: 10000 })
    const fallback = await fallbackActor.evaluate((node) => ({
      silhouette: Boolean(node.querySelector('.bureau-silhouette')),
      portrait: Boolean(node.querySelector('.bureau-sprite')),
      lock: node.querySelector('.bureau-lock')?.textContent.trim() || '',
    }))
    await page.screenshot({ path: path.join(ROOT, 'artifacts', 'responsive', 'bureau-crosscheck-silhouette.png') })
    return { created: Boolean(created?.id || created?.agent?.id), normal, context, fallback, errors: realErrors(errors) }
  } finally {
    await page.close()
  }
}

const probe = async (width, height) => {
  const page = await browser.newPage({ width, height })
  const errors = pageErrors(page)
  try {
    await page.goto(`${target.uiUrl}/`, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.pn-stage', { timeout: 15000 }).catch(() => {})
    await page.evaluate(() => document.fonts.ready).catch(() => {})
    await page.waitForTimeout(400)
    const measured = await page.evaluate(() => {
      const box = (selector) => {
        const node = document.querySelector(selector)
        if (!node) return null
        const rect = node.getBoundingClientRect()
        return { width: Math.round(rect.width), height: Math.round(rect.height), top: Math.round(rect.top) }
      }
      const shell = document.querySelector('#app-shell')
      return {
        chars: (shell?.textContent || '').trim().length,
        buttons: shell ? shell.querySelectorAll('button').length : 0,
        images: shell ? shell.querySelectorAll('img').length : 0,
        viewport: window.innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
        stage: box('.pn-stage'),
        rail: box('.workspace-rail'),
        composer: box('#jobform'),
        tabs: document.querySelectorAll('.rail-tab').length,
        roomLoaded: (() => {
          const img = document.querySelector('.pn-room-img')
          return Boolean(img && img.complete && img.naturalWidth > 0)
        })(),
        fonts: document.fonts.check('600 17px "Cinzel"'),
      }
    })
    return { ...measured, errors: realErrors(errors) }
  } finally {
    await page.close()
  }
}

try {
  target = await resolveTarget({ suite: 'responsive', dataDir: TMP })
  ok('responsive.target', true, `${target.detail} · ${headedRequested() ? 'sichtbar' : 'headless'}`)
  browser = await openBrowser({ uiUrl: target.uiUrl, apiUrl: target.apiUrl, token: target.token, suite: 'responsive', proven: true })

  const desktop = await probe(1440, 900)
  ok('responsive.desktop_rendert',
    desktop.chars > 0 && desktop.buttons > 0 && desktop.images > 0 && desktop.errors.length === 0,
    `${desktop.chars} Zeichen, ${desktop.buttons} Knoepfe, ${desktop.images} Bilder, ${desktop.errors.length} pageerror${desktop.errors.length ? ` (${desktop.errors[0]})` : ''}`)
  ok('responsive.desktop_no_overflow', desktop.scrollWidth <= desktop.clientWidth + 1,
    `${desktop.scrollWidth}/${desktop.clientWidth}`)
  ok('responsive.desktop_stage', Boolean(desktop.stage && desktop.stage.width > 500 && desktop.stage.height > 200),
    `${desktop.stage?.width}x${desktop.stage?.height}`)
  ok('responsive.desktop_composer_in_viewport',
    Boolean(desktop.composer && desktop.composer.height > 0 && desktop.composer.top + desktop.composer.height <= 902),
    `${desktop.composer?.height}px @ ${desktop.composer?.top}`)

  const narrow = await probe(900, 844)
  ok('responsive.narrow_no_overflow', narrow.scrollWidth <= narrow.clientWidth + 1,
    `${narrow.scrollWidth}/${narrow.clientWidth}`)
  ok('responsive.narrow_rails', narrow.tabs >= 3 && Boolean(narrow.rail && narrow.rail.width > 0), `${narrow.tabs} Register`)

  const mobile = await probe(390, 844)
  ok('responsive.mobile_rendert',
    mobile.chars > 0 && mobile.buttons > 0 && mobile.images > 0 && mobile.errors.length === 0,
    `${mobile.chars} Zeichen, ${mobile.buttons} Knoepfe, ${mobile.images} Bilder, ${mobile.errors.length} pageerror${mobile.errors.length ? ` (${mobile.errors[0]})` : ''}`)
  ok('responsive.mobile_no_overflow', mobile.scrollWidth <= mobile.clientWidth + 1,
    `${mobile.scrollWidth}/${mobile.clientWidth}`)
  ok('responsive.mobile_stage_png', mobile.roomLoaded && Boolean(mobile.stage && mobile.stage.width > 200),
    `Raum ${mobile.roomLoaded ? 'geladen' : 'fehlt'} · ${mobile.stage?.width}px`)
  ok('responsive.fonts_loaded', desktop.fonts, 'Cinzel')

  for (const [width, height] of [[1920, 1080], [1366, 768], [768, 1024], [390, 844]]) {
    const result = await bureauProbe(width, height)
    const tag = `${width}x${height}`
    ok(`bureau.${tag}.rendert`, result.stageRendered && result.dataStage === 'bureau' && result.agents > 0,
      `${result.stage?.width}x${result.stage?.height}, ${result.agents} Agenten, data-stage=${result.dataStage}`)
    ok(`bureau.${tag}.no_overflow`, result.scrollWidth <= result.clientWidth + 1, `${result.scrollWidth}/${result.clientWidth}`)
    ok(`bureau.${tag}.figuren_sichtbar`, result.visibleAgents > 0, `${result.visibleAgents}/${result.agents} sichtbar`)
    ok(`bureau.${tag}.auswahl`, result.selectedCount === 1 && Boolean(result.selected),
      `${result.selected?.name || 'keine Figur'} · ${result.selectedCount} gewählt`)
    ok(`bureau.${tag}.keine_pageerror`, result.errors.length === 0, result.errors.slice(0, 2).join(' | ') || '0')
    ok(`bureau.${tag}.keine_ressourcenfehler`, result.badResponses.length === 0, result.badResponses.slice(0, 2).join(' | ') || '0')
    ok(`bureau.${tag}.kontext`, result.context === 1, `${result.context} Kontextpanel`)
  }

  const compact = await compactCloseProbe()
  ok('bureau.kompakt_kontext_schliesst', Boolean(compact.selected) && compact.openedByCompact, `${compact.selected}, durch Kompakt geöffnet=${compact.openedByCompact}`)
  ok('bureau.kompakt_keine_pageerror', compact.errors.length === 0, compact.errors.slice(0, 2).join(' | ') || '0')

  const rooms = await mobileRoomProbe()
  ok('bureau.mobil_raumwechsel',
    rooms.focus === 'workshop' && rooms.active === 'Workshop' && rooms.activeRoom === true && rooms.overflow <= 1,
    `focus=${rooms.focus}, tab=${rooms.active}, aktiv=${rooms.activeRoom}, overflow=${rooms.overflow}`)
  ok('bureau.mobil_keine_pageerror', rooms.errors.length === 0, rooms.errors.slice(0, 2).join(' | ') || '0')

  const motion = await motionProbe()
  ok('bureau.bewegung_startet', motion.start.state === 'walk' && motion.moved,
    `state=${motion.start.state}, Δ=${(Math.abs(motion.moving.left - motion.start.left) + Math.abs(motion.moving.top - motion.start.top)).toFixed(2)}%`)
  ok('bureau.tiefe_folgt_position', motion.depthFollows,
    `z=${motion.moving.z} aus top=${motion.moving.top}%`)
  ok('bureau.schatten_folgt_figur', motion.shadowFollows,
    `Schatten ${motion.moving.shadowBottom?.toFixed(1)} / Figur ${motion.moving.bottom.toFixed(1)}`)
  ok('bureau.rueckweg_endet_am_platz', motion.dHome <= 0.35,
    `Abweichung ${motion.dHome.toFixed(2)}% (${motion.returned.left.toFixed(2)}/${motion.returned.top.toFixed(2)} statt ${motion.home.left.toFixed(2)}/${motion.home.top.toFixed(2)}; Folge ${motion.samples.map((s) => s.state + ':' + s.top).join(' ')})`)
  ok('bureau.bewegung_keine_pageerror', motion.errors.length === 0, motion.errors.slice(0, 2).join(' | ') || '0')

  const crosscheck = await crosscheckProbe()
  ok('bureau.crosscheck_angelegt', crosscheck.created, 'echter crosscheck-Agent im Status')
  ok('bureau.crosscheck_lock', crosscheck.normal.lock === 'Lock fehlt' && crosscheck.normal.lockVisible && crosscheck.normal.selected,
    `${crosscheck.normal.lock || 'kein Etikett'} · sichtbar=${crosscheck.normal.lockVisible} · gewaehlt=${crosscheck.normal.selected}`)
  ok('bureau.crosscheck_tag', crosscheck.normal.tag === 'Lock fehlt', crosscheck.normal.tag || 'kein Tag')
  ok('bureau.crosscheck_kontext', crosscheck.context.label === 'Lock' && crosscheck.context.value === 'fehlt', `${crosscheck.context.label || '-'}: ${crosscheck.context.value || '-'}`)
  ok('bureau.crosscheck_silhouette', crosscheck.fallback.silhouette && !crosscheck.fallback.portrait && crosscheck.fallback.lock === 'Lock fehlt',
    `Silhouette=${crosscheck.fallback.silhouette} · Portraet=${crosscheck.fallback.portrait}`)
  ok('bureau.crosscheck_keine_pageerror', crosscheck.errors.length === 0, crosscheck.errors.slice(0, 2).join(' | ') || '0')
} catch (error) {
  console.log(`FAIL  responsive.lauf — ${error.message}`)
  failed += 1
} finally {
  if (browser) {
    try {
      await browser.close()
      ok('responsive.browser_clean', true, `${browserStats().closed}/${browserStats().browsers} geschlossen, Waisen ${browserStats().forced}`)
    } catch (error) {
      ok('responsive.browser_clean', false, error.message)
    }
  } else {
    ok('responsive.browser_clean', true, 'kein Browser gestartet')
  }
  if (target?.source === 'spawned') {
    try {
      await target.stop()
      ok('responsive.daemon_clean', true, `${browserStats().daemonsStopped}/${browserStats().daemons} beendet, Waisen ${browserStats().daemonsForced}`)
    } catch (error) {
      ok('responsive.daemon_clean', false, error.message)
    }
  } else if (target) {
    ok('responsive.daemon_clean', true, `fremdes Ziel (${target.source}), nichts zu beenden`)
  } else {
    ok('responsive.daemon_clean', false, 'kein Ziel aufgeloest')
  }
  const { missingEntryAssets } = await import('../server/static.mjs')
  const phantom = missingEntryAssets('<script src="/ui-dist/gibt-es-nicht.js"></script>')
  const real = missingEntryAssets('<script src="/ui/l4-boot.js"></script><link href="/ui/theme-l4.css">')
  ok('responsive.missing_entry_asset_detected',
    phantom.length === 1 && real.length === 0,
    `fehlend=${phantom.join(',') || '-'} echt=${real.join(',') || '-'}`)
  if (!(await clearTmp())) {
    console.log(`FAIL  responsive.tmp_clean — ${TMP} bleibt nach dem Lauf gesperrt`)
    failed += 1
  }
}

if (failed) {
  console.log(`Responsive-Pruefungen rot (${failed})`)
  process.exit(1)
}
console.log(`Responsive-Pruefungen gruen · Browser-Waisen=${browserStats().forced} Daemon-Waisen=${browserStats().daemonsForced}`)
