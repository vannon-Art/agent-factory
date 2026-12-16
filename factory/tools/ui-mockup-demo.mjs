#!/usr/bin/env node
// Mockup-Demo der Desktop-UI: lauffaehig, wiederverwendbar, mit Messung.
// Startet den Daemon bei Bedarf, oeffnet die UI in Chromium, misst Startzeit,
// Tap-Antwort, Bildrate, Layout-Spruenge (CLS) und Kontraste der Tokens und
// schreibt Screenshots + Bericht nach artifacts/mockup-demo/.
// Aufruf: node factory/tools/ui-mockup-demo.mjs [--headed] [--url http://127.0.0.1:7717]
// Zwei Modi: ohne --seed das feste Drehbuch (Smoke-Test, reproduzierbar);
// mit --seed <n> ein variabler Szenario-Lauf (gleicher Seed = gleiche
// Folge): gemischte Ansichten-Reihenfolge, wechselnde Viewports, zufaellige
// Verweildauern und ein Schnellwechsel-Burst. Der feste Lauf bleibt
// Smoke-Beleg; der Seed-Lauf ist der eigentliche Belastungstest, den
// ein Optimierer nicht auswendig lernen kann (Holdout-Szenarien sind
// andere Seeds).
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { applyBrowserLibs } from './browser-libs.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const args = process.argv.slice(2)
const option = (name, fallback) => {
  const index = args.indexOf(name)
  return index > -1 && args[index + 1] ? args[index + 1] : fallback
}
const URL_BASE = option('--url', 'http://127.0.0.1:7717').replace(/\/+$/, '')
const OUT = path.resolve(ROOT, option('--out', path.join('artifacts', 'mockup-demo')))
const HEADED = args.includes('--headed') || process.env.FACTORY_TEST_HEADED === '1'
const SEED_RAW = option('--seed', '')
const scenario = SEED_RAW !== ''

// Deterministischer Zufall je Seed (mulberry32): derselbe Seed erzeugt
// dieselbe Folge — Fehler sind reproduzierbar, unbekannte Seeds nicht.
function mulberry32(a) {
  return function next() {
    a |= 0; a = (a + 0x6D2B79F5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

fs.mkdirSync(path.join(OUT, 'screens'), { recursive: true })
const log = []
const say = (line) => { log.push(line); console.log(line) }

async function ensureDaemon() {
  try {
    const res = await fetch(URL_BASE + '/api/health', { signal: AbortSignal.timeout(3000) })
    if (res.ok) return true
  } catch { /* startet unten */ }
  say('Daemon antwortet nicht — starte ihn detached …')
  execFileSync('node', [path.join(ROOT, 'factory/server.mjs'), '--ensure'], { cwd: ROOT, stdio: 'ignore' })
  for (let i = 0; i < 30; i += 1) {
    try {
      const res = await fetch(URL_BASE + '/api/health', { signal: AbortSignal.timeout(2000) })
      if (res.ok) return true
    } catch { /* weiter warten */ }
    await new Promise((r) => setTimeout(r, 500))
  }
  return false
}

function luminance(hex) {
  const rgb = hex.replace('#', '')
  const parts = [0, 2, 4].map((i) => parseInt(rgb.slice(i, i + 2), 16) / 255)
  const lin = parts.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]
}

function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100
}

// Paare werden zur Laufzeit aus den echten CSS-Variablen der Seite
// gelesen — frueher standen hier hartcodierte Hex-Werte einer alten
// Palette, die Demo mass also Kontraste, die es nie gab.
const TOKEN_PAIRS = [
  ['--ink-primary', '--stage-void'],
  ['--ink-secondary', '--stage-void'],
  ['--ink-faint', '--stage-void'],
  ['--ink-primary', '--stage-panel'],
  ['--ink-secondary', '--stage-panel'],
  ['--state-done', '--stage-void'],
  ['--state-blocked', '--stage-void'],
  ['--state-failed', '--stage-void'],
  ['--accent-cyan', '--stage-void'],
  ['--gold-xp', '--stage-void'],
]

async function main() {
  const report = { startedAt: new Date().toISOString(), url: URL_BASE, steps: [], measurements: {} }
  if (!(await ensureDaemon())) {
    report.fatal = 'Daemon nicht erreichbar'
    fs.writeFileSync(path.join(OUT, 'bericht.json'), JSON.stringify(report, null, 2))
    console.error('[mockup-demo] Daemon nicht erreichbar')
    process.exit(1)
  }
  applyBrowserLibs()
  const browser = await chromium.launch({ headless: !HEADED })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })

  const shot = async (name) => {
    const file = path.join(OUT, 'screens', name + '.png')
    await page.screenshot({ path: file, fullPage: false })
    return 'screens/' + name + '.png'
  }
  const step = async (name, fn) => {
    const t0 = Date.now()
    try {
      const note = await fn()
      report.steps.push({ name, ok: true, ms: Date.now() - t0, note: note || '' })
      say(`OK   ${name} (${Date.now() - t0} ms) ${note || ''}`)
    } catch (error) {
      report.steps.push({ name, ok: false, ms: Date.now() - t0, note: error.message })
      say(`FAIL ${name}: ${error.message}`)
    }
  }

  // Startmessung: Zeit bis .n-app sichtbar (kein Leerbildschirm).
  const tStart = Date.now()
  await step('seite-laden', async () => {
    await page.goto(URL_BASE + '/', { waitUntil: 'domcontentloaded', timeout: 30000 })
    await page.waitForSelector('.n-app', { timeout: 20000 })
    report.measurements.startMs = Date.now() - tStart
    return `App sichtbar nach ${report.measurements.startMs} ms`
  })
  await page.waitForTimeout(900)
  await step('screenshot-boot-oder-app', async () => 'Bild: ' + (await shot('01-start')))

  if (scenario) {
    const rnd = mulberry32((parseInt(SEED_RAW, 10) >>> 0) || 1)
    const VIEWS = ['Chat', 'Quests', 'Missionen', 'Figuren', 'Fusion', 'Forum']
    const VIEWPORTS = [[1440, 900], [1024, 768], [768, 1024], [390, 844]]
    const sequence = []
    report.seed = SEED_RAW
    report.scenario = { rounds: 3, sequence }
    await step('onboarding', async () => {
      const onboard = page.locator('.n-onboard')
      if (await onboard.count()) {
        await page.getByRole('button', { name: 'Überspringen' }).click()
        await page.waitForTimeout(300)
        return 'Onboarding übersprungen'
      }
      return 'keine Tour offen'
    })
    const clickView = (name) => page.evaluate((n) => {
      const b = [...document.querySelectorAll('.n-nav button')].find((x) => x.textContent.trim().startsWith(n))
      if (b) { b.click(); return true }
      return false
    }, name)
    for (let round = 1; round <= 3; round += 1) {
      const order = [...VIEWS]
      for (let i = order.length - 1; i > 0; i -= 1) {
        const j = Math.floor(rnd() * (i + 1))
        ;[order[i], order[j]] = [order[j], order[i]]
      }
      const vp = VIEWPORTS[Math.floor(rnd() * VIEWPORTS.length)]
      await page.setViewportSize({ width: vp[0], height: vp[1] })
      for (const view of order) {
        const dwell = Math.round(300 + rnd() * 1200)
        sequence.push({ round, view, viewport: vp, dwellMs: dwell })
        await step(`seed${SEED_RAW}-r${round}-${view.toLowerCase()}`, async () => {
          if (!(await clickView(view))) throw new Error(`Ansicht ${view} nicht gefunden`)
          await page.waitForTimeout(dwell)
          await shot(`s${SEED_RAW}-r${round}-${view.toLowerCase()}`)
          const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
          if (overflow) throw new Error(`Überlauf bei ${view} @${vp[0]}px`)
          return `${view} @${vp[0]}×${vp[1]}, ${dwell} ms`
        })
      }
      if (round === 2) {
        await step(`seed${SEED_RAW}-burst`, async () => {
          for (const view of order.slice(0, 4)) {
            await clickView(view)
            await page.waitForTimeout(120)
          }
          await page.waitForTimeout(600)
          return '4 Schnellwechsel à 120 ms'
        })
      }
    }
  } else {
  // Onboarding ist beim ersten Start offen — das ist der Einstieg.
  await step('onboarding', async () => {
    const onboard = page.locator('.n-onboard')
    if (await onboard.count()) {
      await shot('02-onboarding')
      await page.getByRole('button', { name: 'Überspringen' }).click()
      await page.waitForTimeout(300)
      return 'Onboarding gezeigt und übersprungen'
    }
    return 'Onboarding bereits erledigt (localStorage)'
  })

  // Tap-Antwort: Klick auf Tab -> aktive Klasse muss < 100 ms stehen.
  await step('tap-antwort', async () => {
    const t0 = Date.now()
    await page.getByRole('button', { name: 'Quests' }).click()
    await page.waitForFunction(() => document.querySelector('.n-tab.is-on')?.textContent.includes('Quests'), null, { timeout: 5000 })
    const ms = Date.now() - t0
    report.measurements.tapMs = ms
    await shot('03-quests')
    return `Tab aktiv nach ${ms} ms (Ziel < 100 ms)`
  })

  // Missionen/Battle-Ansicht. Exakt: der Kopf-Button heißt „Netzwerk“ mit
  // aria-label „Netzwerk: Missionen und Battles …“ und enthält „Missionen“
  // nur im Hint — ohne `exact` trifft der Name beide Buttons.
  await step('missionen', async () => {
    await page.getByRole('button', { name: 'Missionen', exact: true }).click()
    await page.waitForTimeout(600)
    await shot('04-missionen')
    const text = await page.locator('.n-view').first().innerText()
    return text.slice(0, 120).replace(/\s+/g, ' ')
  })

  // Zurück zum Chat, Bühne + Charakter-Karte.
  await step('chat-und-buehne', async () => {
    await page.getByRole('button', { name: 'Chat' }).click()
    await page.waitForTimeout(800)
    await shot('05-chat-buehne')
    const legend = page.locator('.n-legend-item').first()
    if (await legend.count()) {
      await legend.click()
      await page.waitForTimeout(500)
      await shot('06-charakter-karte')
      await page.keyboard.press('Escape')
      await page.waitForTimeout(300)
      return 'Charakter-Karte geöffnet und geschlossen'
    }
    return 'Keine Legende (keine Figuren gemeldet)'
  })

  // Einstellungen öffnen (Sound/Motion/Haptik).
  await step('einstellungen', async () => {
    await page.getByRole('button', { name: 'Einstellungen' }).click()
    await page.waitForTimeout(400)
    await shot('07-einstellungen')
    await page.keyboard.press('Escape')
    return 'Einstellungen geöffnet'
  })

  }
  // Bildrate der Canvas-Bühne über 2 s messen (echte Frames).
  await step('bildrate', async () => {
    const fps = await page.evaluate(() => new Promise((resolve) => {
      let frames = 0
      const t0 = performance.now()
      const tick = () => {
        frames += 1
        if (performance.now() - t0 >= 2000) resolve(Math.round((frames / (performance.now() - t0)) * 1000))
        else requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    }))
    report.measurements.fps = fps
    return `${fps} fps über 2 s`
  })

  // Layout-Sprünge (CLS) der geladenen Seite.
  await step('layout-sprung', async () => {
    const cls = await page.evaluate(() => new Promise((resolve) => {
      let value = 0
      const observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) if (!entry.hadRecentInput) value += entry.value
      })
      observer.observe({ type: 'layout-shift', buffered: true })
      setTimeout(() => { observer.disconnect(); resolve(Math.round(value * 1000) / 1000) }, 1500)
    }))
    report.measurements.cls = cls
    return `CLS ${cls}`
  })

  // Kein horizontales Scrollen, keine Überlappung der Kopf-Aktionen.
  await step('layout-ohne-ueberlauf', async () => {
    const check = await page.evaluate(() => {
      const overflow = document.documentElement.scrollWidth > window.innerWidth + 1
      const actions = document.querySelector('.n-head-actions')?.getBoundingClientRect()
      const situation = document.querySelector('.n-situation')?.getBoundingClientRect()
      const overlap = actions && situation
        ? Math.min(actions.right, situation.right) - Math.max(actions.left, situation.left) > 2
          && Math.min(actions.bottom, situation.bottom) - Math.max(actions.top, situation.top) > 2
        : false
      return { overflow, overlap }
    })
    report.measurements.overflow = check.overflow
    report.measurements.headOverlap = check.overlap
    if (check.overflow) throw new Error('Horizontales Scrollen vorhanden')
    if (check.overlap) throw new Error('Kopf-Aktionen überlappen die Lage')
    return 'kein Überlauf, kein Overlap im Kopf'
  })

  // Mobile Ansicht 390×844.
  await step('mobil', async () => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.waitForTimeout(700)
    await shot('08-mobil')
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
    if (overflow) throw new Error('Mobil: horizontales Scrollen')
    return '390×844 ohne Überlauf'
  })

  const varNames = [...new Set(TOKEN_PAIRS.flat())]
  const varValues = await page.evaluate((names) => {
    const cs = getComputedStyle(document.documentElement)
    const out = {}
    for (const n of names) out[n] = cs.getPropertyValue(n).trim()
    return out
  }, varNames)
  const toHex = (v) => {
    if (/^#[0-9a-f]{6}$/i.test(v || '')) return v
    const m = String(v || '').match(/rgba?\((\d+)[ ,]+(\d+)[ ,]+(\d+)/)
    if (!m) return null
    return '#' + [m[1], m[2], m[3]].map((x) => Number(x).toString(16).padStart(2, '0')).join('')
  }
  report.measurements.contrasts = TOKEN_PAIRS.map(([fgName, bgName]) => {
    const fg = toHex(varValues[fgName])
    const bg = toHex(varValues[bgName])
    return {
      pair: fgName + ' auf ' + bgName,
      fg: fg || varValues[fgName] || null,
      bg: bg || varValues[bgName] || null,
      ratio: fg && bg ? contrast(fg, bg) : null,
    }
  })
  report.errors = errors.filter((e) => !/favicon|WebSocket|HMR/i.test(e))
  report.finishedAt = new Date().toISOString()
  fs.writeFileSync(path.join(OUT, 'bericht.json'), JSON.stringify(report, null, 2))
  fs.writeFileSync(path.join(OUT, 'demo.log'), log.join('\n') + '\n')
  await browser.close()
  const failed = report.steps.filter((s) => !s.ok).length
  console.log(`[mockup-demo] ${report.steps.length - failed}/${report.steps.length} Schritte OK · Bericht: ${path.join(OUT, 'bericht.json')}`)
  process.exit(failed ? 1 : 0)
}

main().catch((error) => {
  console.error('[mockup-demo] ' + error.message)
  process.exit(1)
})
