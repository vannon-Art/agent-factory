// Responsive-Beweis der neuen Oberfläche. Kein Wunschdenken: der Test prüft
// genau die Elemente, die die UI wirklich rendert (`.n-app`, `.n-tab`,
// `#n-task`, `#n-forum`) und wird rot, wenn eines fehlt, überlappt oder aus
// dem Bild läuft. `--break` baut den Fehler absichtlich ein: dann muss der
// Test rot werden, sonst prüft er nichts.
import path from 'node:path'
import { mkdir, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { browserStats, headedRequested, openBrowser, resolveTarget } from './browser.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.responsive-neu')
const SHOTS = path.join(ROOT, 'artifacts', 'responsive')
const BREAK = process.argv.includes('--break')
const WIDTHS = [[390, 844], [768, 1024], [1440, 900]]
let failed = 0
let target = null
let browser = null

const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}
const realErrors = (errors) => errors.filter((entry) => !/favicon|WebSocket|HMR|Failed to load resource/i.test(entry))

const clearTmp = async () => {
  for (let i = 0; i < 10; i += 1) {
    try { await rm(TMP, { recursive: true, force: true }); return true } catch { await new Promise((r) => setTimeout(r, 200)) }
  }
  return false
}

// Ein Seitenlauf: rendert, misst, klickt Forum, tippt. Alles, was der Test
// behauptet, wird hier im Browser gemessen.
async function probe(width, height) {
  const page = await browser.newPage({ width, height })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
  const tag = `${width}x${height}`
  try {
    await page.goto(`${target.uiUrl}/`, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.n-app', { timeout: 15000 })
    await page.waitForTimeout(400)
    // Einführung beim ersten Start überspringen, wie ein Nutzer es täte.
    // Sie ist ein Overlay über der App; ohne diesen Schritt misst der Test
    // das Overlay statt der Oberfläche. Sie erscheint erst nach dem Boot
    // (ready), also kurz warten statt sofort zu suchen.
    const skip = page.getByRole('button', { name: 'Überspringen' })
    try {
      await skip.waitFor({ state: 'visible', timeout: 3000 })
      await skip.click()
      await page.waitForTimeout(300)
    } catch {
      // Kein Onboarding in diesem Kontext (bereits erledigt) — weiter messen.
    }
    if (BREAK) {
      // Der absichtliche Defekt: Forum weg, Seite zu breit.
      await page.addStyleTag({ content: '#n-forum{display:none!important} .n-app{width:2000px!important}' })
      await page.waitForTimeout(150)
    }

    const base = await page.evaluate(() => {
      const rect = (node) => {
        const r = node.getBoundingClientRect()
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }
      }
      const visible = (node) => {
        const r = node.getBoundingClientRect()
        const style = getComputedStyle(node)
        return r.width > 0 && r.height > 0 && style.visibility !== 'hidden' && Number(style.opacity) > 0.05
      }
      const controls = [...document.querySelectorAll('.n-app button, .n-app textarea, .n-app select, .n-app input')]
        .filter(visible)
        .map((node) => ({ tag: node.tagName.toLowerCase(), id: node.id || '', ...rect(node) }))
      const cards = [...document.querySelectorAll('.n-card')].filter(visible).map(rect)
      const overlaps = []
      for (let i = 0; i < cards.length; i += 1) {
        for (let j = i + 1; j < cards.length; j += 1) {
          const a = cards[i]
          const b = cards[j]
          const w = Math.min(a.right, b.right) - Math.max(a.left, b.left)
          const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
          if (w > 4 && h > 4) overlaps.push(`${i}/${j} ${Math.round(w)}x${Math.round(h)}`)
        }
      }
      const tabs = [...document.querySelectorAll('.n-tab')].filter(visible).map((node) => ({ text: node.textContent.trim(), ...rect(node) }))
      const task = document.querySelector('#n-task')
      return {
        app: Boolean(document.querySelector('.n-app')),
        tabs,
        task: task ? rect(task) : null,
        controls,
        overlaps,
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }
    })

    ok(`responsive.${tag}.app`, base.app, base.app ? '.n-app gerendert' : '.n-app fehlt')
    // Sechs Ziele der Buehne: Chat, Quests, Missionen, Figuren, Fusion, Forum.
    // Jedes ist mobil in einem Tipp erreichbar; fehlt eins, ist die Navigation kaputt.
    const wanted = ['Chat', 'Quests', 'Missionen', 'Figuren', 'Fusion', 'Forum']
    const labels = base.tabs.map((tab) => tab.text.replace(/\d+/g, '').trim())
    ok(`responsive.${tag}.tabs`, wanted.every((label) => labels.includes(label)), `${base.tabs.length} Ziele: ${labels.join(', ')}`)
    ok(`responsive.${tag}.tap_targets`, base.tabs.every((tab) => tab.height >= 43),
      base.tabs.map((tab) => `${tab.text.replace(/\d+/g, '')} ${Math.round(tab.height)}px`).join(' | '))
    ok(`responsive.${tag}.task`, Boolean(base.task && base.task.width > 40), base.task ? `${Math.round(base.task.width)}px breit` : '#n-task fehlt')
    ok(`responsive.${tag}.no_overflow`, base.scrollWidth <= base.clientWidth + 1, `${base.scrollWidth}/${base.clientWidth}`)
    const outside = base.controls.filter((c) => c.left < -1 || c.right > base.clientWidth + 1)
    ok(`responsive.${tag}.controls_in_view`, outside.length === 0,
      outside.length ? outside.slice(0, 3).map((c) => `${c.tag}${c.id ? '#' + c.id : ''} ${Math.round(c.left)}..${Math.round(c.right)}`).join(' | ') : `${base.controls.length} Bedienelemente im Bild`)
    ok(`responsive.${tag}.no_overlap`, base.overlaps.length === 0, base.overlaps.slice(0, 3).join(' | ') || 'keine Kartenüberlappung')

    // Forum: erreichbar, sichtbar, beschreibbar. Genau das Feld, das vorher
    // auf dem Handy unerreichbar war.
    await page.locator('.n-tab', { hasText: 'Forum' }).click()
    await page.waitForTimeout(300)
    const forum = await page.evaluate(() => {
      const node = document.querySelector('#n-forum')
      if (!node) return { exists: false }
      node.scrollIntoView({ block: 'center' })
      const r = node.getBoundingClientRect()
      return {
        exists: true,
        width: r.width,
        height: r.height,
        top: r.top,
        bottom: r.bottom,
        inView: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth,
      }
    })
    ok(`responsive.${tag}.forum_exists`, forum.exists, forum.exists ? '#n-forum im DOM' : '#n-forum fehlt')
    ok(`responsive.${tag}.forum_reachable`, Boolean(forum.exists && forum.inView && forum.width > 40),
      forum.exists ? `${Math.round(forum.width)}x${Math.round(forum.height)} @ ${Math.round(forum.top)}..${Math.round(forum.bottom)}` : 'nicht messbar')
    if (forum.exists) {
      await page.locator('#n-forum').fill('Responsive-Probe')
      const typed = await page.locator('#n-forum').inputValue()
      ok(`responsive.${tag}.forum_typing`, typed === 'Responsive-Probe', `Wert: ${typed}`)
    } else {
      ok(`responsive.${tag}.forum_typing`, false, 'ohne Feld kein Tippen')
    }

    await page.screenshot({ path: path.join(SHOTS, `neu-${tag}${BREAK ? '-break' : ''}.png`) })
    ok(`responsive.${tag}.no_console`, realErrors(errors).length === 0, realErrors(errors).slice(0, 2).join(' | ') || '0 Fehler')
    return { tag, base, forum }
  } finally {
    await page.close()
  }
}

try {
  if (!(await clearTmp())) throw new Error(`${TMP} ist gesperrt`)
  await mkdir(TMP, { recursive: true })
  await mkdir(SHOTS, { recursive: true })
  target = await resolveTarget({ suite: 'responsive', dataDir: TMP })
  ok('responsive.target', true, `${target.detail} · ${headedRequested() ? 'sichtbar' : 'headless'}`)
  browser = await openBrowser({ uiUrl: target.uiUrl, apiUrl: target.apiUrl, token: target.token, suite: 'responsive', proven: true })
  for (const [width, height] of WIDTHS) await probe(width, height)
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
  if (!(await clearTmp())) {
    console.log(`FAIL  responsive.tmp_clean — ${TMP} bleibt gesperrt`)
    failed += 1
  }
}

if (failed) {
  console.log(`Responsive-Prüfungen rot (${failed})${BREAK ? ' · erwartet im --break-Lauf' : ''}`)
  process.exit(1)
}
console.log(`Responsive-Prüfungen grün · Browser-Waisen=${browserStats().forced} Daemon-Waisen=${browserStats().daemonsForced}`)
