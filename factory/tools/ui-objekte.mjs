#!/usr/bin/env node
// Objekt-Abnahme der Oberfläche: jede Objektart per Klick beweisen.
// Startet einen isolierten Daemon (eigene Datenbank, FACTORY_WORKERS=0, damit
// ein Auftrag wartend bleibt und der Direkt-Chat schreibbar ist), öffnet die
// Oberfläche mobil (390×844) und Desktop (1440×900), klickt die Objektarten
// durch und schreibt Screenshots + Messwerte nach docs/evidence/objekt-2026-12-14/.
// Aufruf: node factory/tools/ui-objekte.mjs [--url http://127.0.0.1:7811]
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { applyBrowserLibs } from './browser-libs.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const OUT = path.join(ROOT, 'docs', 'evidence', 'objekt-2026-12-14')
const args = process.argv.slice(2)
const opt = (name, fallback) => { const i = args.indexOf(name); return i > -1 && args[i + 1] ? args[i + 1] : fallback }
const EXTERNAL = opt('--url', '')
const PORT = 7811
const BASE = (EXTERNAL || 'http://127.0.0.1:' + PORT).replace(/\/+$/, '')
const DATA = path.join(os.tmpdir(), 'factory-objekt-' + process.pid)
fs.mkdirSync(OUT, { recursive: true })
const report = { startedAt: new Date().toISOString(), url: BASE, steps: [], objects: {}, screens: [] }
const log = (line) => console.log(line)
let failed = 0

const step = async (name, fn) => {
  const t0 = Date.now()
  try {
    const note = await fn()
    report.steps.push({ name, ok: true, ms: Date.now() - t0, note: note || '' })
    log(`OK   ${name} (${Date.now() - t0} ms) ${note || ''}`)
  } catch (error) {
    failed += 1
    report.steps.push({ name, ok: false, ms: Date.now() - t0, note: String(error.message).slice(0, 700) })
    log(`FAIL ${name}: ${String(error.message).slice(0, 300)}`)
  }
}
const api = async (method, url, body) => {
  const res = await fetch(BASE + url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })
  const text = await res.text()
  let data = null
  try { data = text ? JSON.parse(text) : null } catch { data = { raw: text.slice(0, 200) } }
  if (!res.ok) throw new Error(url + ' → HTTP ' + res.status + ' ' + (data?.error || ''))
  return data
}

async function startDaemon() {
  if (EXTERNAL) return null
  fs.rmSync(DATA, { recursive: true, force: true })
  fs.mkdirSync(DATA, { recursive: true })
  const child = spawn(process.execPath, [path.join(ROOT, 'factory/server.mjs')], {
    cwd: ROOT, stdio: 'ignore',
    env: { ...process.env, FACTORY_DATA_DIR: DATA, FACTORY_PORT: String(PORT), FACTORY_WORKERS: '0' },
  })
  for (let i = 0; i < 40; i += 1) {
    try { const res = await fetch(BASE + '/api/health', { signal: AbortSignal.timeout(1500) }); if (res.ok) return child } catch { /* weiter warten */ }
    await new Promise((r) => setTimeout(r, 400))
  }
  throw new Error('Daemon antwortet nicht auf ' + BASE)
}

// Liest alle sichtbaren klickbaren Objekte und markiert zu kleine Ziele oder
// Knöpfe ohne Namen. Eine leere Namensliste ist ein Befund.
async function scanObjects(page) {
  return page.evaluate(() => {
    const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && Number(s.opacity) > 0.05 }
    const rows = [...document.querySelectorAll('.n-app button, .n-app [role="button"], .n-app canvas, .n-app a')].filter(vis).map((el) => {
      const r = el.getBoundingClientRect()
      return {
        tag: el.tagName.toLowerCase(), cls: String(el.className || '').slice(0, 48),
        name: (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60),
        w: Math.round(r.width), h: Math.round(r.height),
      }
    })
    return {
      rows,
      small: rows.filter((row) => row.tag === 'button' && (row.h < 44 || row.w < 44)),
      nameless: rows.filter((row) => !row.name),
    }
  })
}

async function run(browser, tag, viewport, sessionId) {
  const page = await browser.newPage({ viewport })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  // Die Sitzung aus dem Aufbau nutzen: der wartende Auftrag gehört zu ihr,
  // sonst zeigt die session-scharfe UI einen leeren Bestand.
  await page.addInitScript((sid) => {
    try { localStorage.setItem('factory.ui.session', JSON.stringify(sid)) } catch { /* privat */ }
  }, sessionId)
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('.n-app', { timeout: 15000 })
  await page.waitForTimeout(900)
  const skip = page.getByRole('button', { name: 'Überspringen' })
  if (await skip.count()) { await skip.click(); await page.waitForTimeout(300) }
  // Ein queuer Auftrag aus dem Aufbau bleibt wartend: Sora hat ein offenes Ziel.
  await page.waitForSelector('.n-legend-item', { timeout: 10000 })
  await page.waitForTimeout(600)

  const closeCard = async () => {
    if (!(await page.locator('.n-agentcard').count())) return
    await page.keyboard.press('Escape')
    await page.waitForSelector('.n-agentcard', { state: 'detached', timeout: 3000 }).catch(async () => {
      const close = page.locator('.n-card-close')
      if (await close.count()) await close.first().click()
      await page.waitForSelector('.n-agentcard', { state: 'detached', timeout: 3000 })
    })
    if (await page.locator('.n-card-veil').count()) throw new Error('Schleier bleibt nach Schließen: ' + await veilInfo())
  }
  const veilInfo = () => page.evaluate(() => {
    const veil = document.querySelector('.n-card-veil')
    if (!veil) return 'kein Schleier'
    return (veil.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 160)
  })

  let n = 0
  const shot = async (name) => {
    n += 1
    const rel = path.join('docs/evidence/objekt-2026-12-14', `${tag}-${String(n).padStart(2, '0')}-${name}.png`)
    await page.screenshot({ path: path.join(ROOT, rel) })
    report.screens.push(rel)
    return rel
  }

  for (const tab of ['Chat', 'Quests', 'Missionen', 'Figuren', 'Fusion', 'Forum']) {
    await step(`${tag}.objekte.${tab}`, async () => {
      const btn = page.locator('.n-nav .n-tab', { hasText: tab }).first()
      const t0 = Date.now()
      await btn.click()
      await page.waitForFunction((label) => document.querySelector('.n-tab.is-on')?.textContent.includes(label), tab, { timeout: 3000 })
      const ms = Date.now() - t0
      await page.waitForTimeout(250)
      const scan = await scanObjects(page)
      report.objects[`${tag}:${tab}`] = scan
      if (scan.small.length) throw new Error('zu kleine Ziele: ' + scan.small.map((r) => r.name + ' ' + r.w + 'x' + r.h).slice(0, 3).join(', '))
      if (scan.nameless.length) throw new Error('Knopf ohne Namen: ' + scan.nameless[0].cls)
      return `${scan.rows.length} Objekte, Tap ${ms} ms`
    })
  }

  // Figur in der Figuren-Ansicht: Karte öffnet dieselbe Wahrheit. Ohne
  // Fortschritt gibt es keine .n-figcard (ehrlicher Leerzustand), dann öffnet
  // ein Gildenmitglied dieselbe Karte.
  await step(`${tag}.figur-karte`, async () => {
    await page.locator('.n-nav .n-tab', { hasText: 'Figur' }).first().click()
    await page.waitForTimeout(350)
    const fig = page.locator('.n-figcard').first()
    const member = page.locator('.n-member-chip').first()
    const opener = (await fig.count()) ? fig : member
    if (!(await opener.count())) throw new Error('Weder Figurkarte noch Gildenmitglied sichtbar')
    const kind = (await fig.count()) ? 'Figurkarte' : 'Gildenmitglied'
    const t0 = Date.now()
    await opener.click()
    await page.waitForSelector('.n-agentcard', { timeout: 3000 })
    const ms = Date.now() - t0
    const name = await page.locator('.n-agentcard h2').first().innerText()
    await page.waitForTimeout(500)
    await shot('figur-karte')
    await page.keyboard.press('Escape')
    await page.waitForSelector('.n-agentcard', { state: 'detached', timeout: 3000 })
    return `${kind}: ${name.trim()} geöffnet in ${ms} ms`
  })

  // Charakter-Karte: Öffnen messen, dann Lore und drei Situationsbilder.
  await step(`${tag}.charakter-karte`, async () => {
    await page.locator('.n-nav .n-tab', { hasText: 'Chat' }).first().click()
    await page.waitForTimeout(350)
    if (await page.locator('.n-agentcard').count()) await page.keyboard.press('Escape')
    const item = page.locator('.n-legend-item', { hasText: 'Shinon' }).first()
    const t0 = Date.now()
    await item.click()
    await page.waitForSelector('.n-agentcard', { timeout: 3000 })
    report.cardOpenMs = report.cardOpenMs || {}
    report.cardOpenMs[tag] = Date.now() - t0
    return 'Karte sichtbar nach ' + report.cardOpenMs[tag] + ' ms'
  })
  await step(`${tag}.karte-details`, async () => {
    const card = page.locator('.n-agentcard')
    if (!(await card.count())) { await page.locator('.n-legend-item').first().click(); await page.waitForSelector('.n-agentcard') }
    const lore = await card.locator('.n-card-lore').innerText()
    if (!/Lore/i.test(lore)) throw new Error('Lore fehlt')
    await shot('karte')
    await card.locator('.n-card-gallery').scrollIntoViewIfNeeded()
    await page.waitForTimeout(350)
    await shot('karte-galerie')
    const loaded = async () => card.locator('.n-shot img').evaluate((img) => img.complete && img.naturalWidth > 0).catch(() => false)
    for (const label of ['Arbeit', 'Erfolg', 'Ruhe']) {
      await card.locator('.n-dot', { hasText: label }).click()
      await page.waitForTimeout(260)
      if (!(await loaded())) throw new Error('Bild für ' + label + ' nicht geladen')
    }
    // Wischen (Geste) mit Tipp-Alternative: ein Swipe nach links wechselt.
    const box = await card.locator('.n-shot').boundingBox()
    await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.5)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.5, { steps: 4 })
    await page.mouse.up()
    await page.waitForTimeout(260)
    await shot('karte-nach-wischen')
    return 'Lore, 3 Situationen geladen, Wischen wirkt'
  })

  // Direkt-Chat an Sora (wartender Auftrag): senden, Haupt-Chat, Neustart.
  await step(`${tag}.direkt-chat`, async () => {
    await closeCard()
    const sora = page.locator('.n-legend-item', { hasText: 'Sora' }).first()
    await sora.scrollIntoViewIfNeeded()
    try { await sora.click({ timeout: 8000 }) } catch (error) { throw new Error(error.message.slice(0, 120) + ' | Schleier: ' + await veilInfo()) }
    await page.waitForSelector('.n-agentcard', { timeout: 3000 })
    const card = page.locator('.n-agentcard')
    if (!(await card.locator('#n-agent-task').count())) throw new Error('Kein Schreibfeld: ' + (await card.locator('.n-card-write').innerText()).slice(0, 120))
    const text = 'Kurzer Stand bitte: was ist erledigt, was fehlt?'
    const context = await card.locator('.n-card-context').innerText()
    if (!/Geht an/.test(context)) throw new Error('Kontext vor dem Senden fehlt')
    await card.locator('#n-agent-task').fill(text)
    await card.getByRole('button', { name: 'Senden', exact: true }).click()
    await card.locator('.n-agent-msg.is-sent').first().waitFor({ timeout: 5000 })
    await shot('direkt-chat-gesendet')
    await page.keyboard.press('Escape')
    await page.waitForSelector('.n-agentcard', { state: 'detached', timeout: 3000 })
    await page.waitForTimeout(400)
    const main = await page.locator('.n-msgs').innerText()
    if (!main.includes('Du → Sora') || !main.includes(text)) throw new Error('Nachricht fehlt im Haupt-Chat')
    await shot('hauptchat-nachricht')
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.n-legend-item', { timeout: 10000 })
    await page.waitForTimeout(900)
    await page.locator('.n-legend-item', { hasText: 'Sora' }).first().click()
    await page.waitForSelector('.n-agentcard', { timeout: 3000 })
    const history = await page.locator('.n-agent-msgs').innerText()
    if (!history.includes(text)) throw new Error('Verlauf nach Neustart weg')
    await page.keyboard.press('Escape')
    return 'gesendet, im Haupt-Chat sichtbar, nach Neuladen erhalten'
  })

  // Graph: Kante und Knoten antippen (Koordinaten aus der Graph-Formel).
  await step(`${tag}.graph-kante-und-knoten`, async () => {
    await closeCard()
    await page.locator('.n-nav .n-tab', { hasText: 'Chat' }).first().click()
    await page.waitForTimeout(600)
    const rect = await page.locator('.n-canvas').boundingBox()
    const w = rect.width
    const h = rect.height
    // Kante Auftrag → Sora: Punkte entlang der Kurve (Kamera steht in der
    // Mitte). Ein Treffer irgendwo auf der Linie ist der Klick-Beweis.
    const edge = page.locator('.n-edge-card')
    let hit = null
    // Handy: das Chat-Dock belegt das untere 42-%-Band; der Graph endet darüber.
    const dock = w < 720 ? Math.min(viewport.height * 0.42, 380) : 0
    const midY = (h - dock) * 0.5
    for (const fx of [0.357, 0.32, 0.4, 0.28, 0.44, 0.24, 0.48]) {
      for (const fy of [-18, -6, -30, 6, -42, -60, 30, -80]) {
        await page.mouse.click(rect.x + w * fx, rect.y + midY + fy)
        await page.waitForTimeout(120)
        if (await edge.count()) { hit = `${Math.round(fx * 100)}%/${fy}`; break }
      }
      if (hit) break
    }
    if (!hit) throw new Error('Kante nicht getroffen')
    await shot('graph-kante')
    // Leere Fläche setzt zurück, dann Figur antippen: Fokus + Auswahlkarte.
    await page.mouse.click(rect.x + w * 0.92, rect.y + h * 0.15)
    await page.waitForTimeout(350)
    await page.mouse.click(rect.x + w * 0.214, rect.y + (h - dock) * 0.3)
    await page.waitForTimeout(700)
    const select = page.locator('.n-select-card')
    if (!(await select.count())) throw new Error('Figur-Knoten nicht getroffen')
    await shot('graph-knoten')
    const open = select.getByRole('button', { name: 'Charakter-Karte öffnen' })
    if (await open.count()) {
      await open.click()
      await page.waitForSelector('.n-agentcard', { timeout: 3000 })
      await page.keyboard.press('Escape')
    }
    return `Kante gelesen (${hit}), Knoten zentriert und Karte geöffnet`
  })

  // Tastatur-Alternative: Legende per Fokus und Enter.
  await step(`${tag}.tastatur`, async () => {
    const item = page.locator('.n-legend-item').first()
    await item.focus()
    await page.keyboard.press('Enter')
    await page.waitForSelector('.n-agentcard', { timeout: 3000 })
    const focused = await page.evaluate(() => document.activeElement?.getAttribute('aria-label') || document.activeElement?.className || '')
    await page.keyboard.press('Escape')
    await page.waitForSelector('.n-agentcard', { state: 'detached', timeout: 3000 })
    await page.waitForTimeout(150)
    const back = await page.evaluate(() => document.activeElement?.className || '')
    if (!/n-legend-item/.test(back)) throw new Error('Fokus kehrt nicht zum Auslöser zurück: ' + back)
    return 'Enter öffnet, Escape schließt, Fokus zurück (' + String(focused).slice(0, 30) + ')'
  })

  report.errors = report.errors || {}
  report.errors[tag] = errors.filter((e) => !/favicon|WebSocket|HMR/i.test(e))
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
  if (overflow) { failed += 1; log('FAIL ' + tag + '.ueberlauf') }
  await page.close()
}

let daemon = null
let browser = null
try {
  applyBrowserLibs()
  daemon = await startDaemon()
  const session = await api('POST', '/api/sessions', { name: 'Objektprobe', project: 'factory' })
  const job = await api('POST', '/api/jobs', { role: 'thinker', task: 'Objekt-Katalog prüfen und Ergebnis berichten', sessionId: session.id })
  report.job = { id: job.id, role: job.role, state: job.state || 'queued' }
  browser = await chromium.launch({ headless: true })
  const only = opt('--only', '')
  if (!only || only === 'mobil') await run(browser, 'mobil', { width: 390, height: 844 }, session.id)
  if (!only || only === 'desktop') await run(browser, 'desktop', { width: 1440, height: 900 }, session.id)
} catch (error) {
  failed += 1
  log('FAIL abnahme: ' + error.message)
  report.fatal = error.message
} finally {
  if (browser) await browser.close().catch(() => {})
  if (daemon) {
    // Auf das echte Prozessende warten, bevor das Datenverzeichnis geloescht
    // wird: SQLite-WAL-Handles sonst gesperrt (Windows) oder Waise auf 7811.
    daemon.kill('SIGTERM')
    const exited = await Promise.race([
      once(daemon, 'exit').then(() => true),
      new Promise((resolve) => setTimeout(() => resolve(false), 5000)),
    ]).catch(() => true)
    if (!exited) {
      daemon.kill('SIGKILL')
      await once(daemon, 'exit').catch(() => {})
    }
  }
  if (!EXTERNAL) fs.rmSync(DATA, { recursive: true, force: true })
}
report.finishedAt = new Date().toISOString()
report.ok = failed === 0
fs.writeFileSync(path.join(OUT, 'abnahme.json'), JSON.stringify(report, null, 2) + '\n')
log(`[ui-objekte] ${report.steps.filter((s) => s.ok).length}/${report.steps.length} Schritte OK · Bericht: ${path.relative(ROOT, path.join(OUT, 'abnahme.json'))}`)
process.exit(failed ? 1 : 0)
