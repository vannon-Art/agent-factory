// Layout im echten Chromium: ein Einstieg, drei Breiten.
//
// Der frueher hier gepruefte Klassiker (Fokuslagen, `data-focus`, zweite Shell)
// ist entfernt. Geprueft wird jetzt die eine Shell: kein horizontaler Overflow,
// Buehne und Register sichtbar, Dock innerhalb des Viewports, und die
// PNG-Buehne liefert wirklich ein Bild statt einer leeren Flaeche.
//
// Ziel und Browser kommen aus `browser.mjs`: der Lauf nimmt die Adresse aus
// einer Quelle, beweist Health, Token und L4-Einstieg und startet erst dann.
// `--headed` zeigt das Fenster — mit demselben Ziel und demselben Token.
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

const probe = async (width, height) => {
  const page = await browser.newPage({ width, height })
  // Ein Fehler im Modulgraph ist kein Seitenfehler: der Browser meldet nichts,
  // die Huelle bleibt leer. Deshalb wird gezaehlt, was wirklich gerendert ist.
  const pageErrors = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  try {
    await page.goto(`${target.uiUrl}/`, { waitUntil: 'domcontentloaded' })
    // Kein harter Abbruch: fehlt die Buehne, sollen die Zahlen unten den Grund
    // nennen (0 Zeichen, 0 Knoepfe) statt nur eine Zeitueberschreitung.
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
        dock: box('.dock'),
        tabs: document.querySelectorAll('.rail-tab').length,
        roomLoaded: (() => {
          const img = document.querySelector('.pn-room-img')
          return Boolean(img && img.complete && img.naturalWidth > 0)
        })(),
        fonts: document.fonts.check('600 17px "Cinzel"'),
      }
    })
    // Seitefehler entstehen im Browser, nicht in der Messung: separat anhaengen.
    return { ...measured, pageErrors }
  } finally {
    await page.close()
  }
}

try {
  target = await resolveTarget({ suite: 'responsive', dataDir: TMP })
  ok('responsive.target', true, `${target.detail} · ${headedRequested() ? 'sichtbar' : 'headless'}`)
  browser = await openBrowser({ uiUrl: target.uiUrl, apiUrl: target.apiUrl, token: target.token, suite: 'responsive', proven: true })

  const desktop = await probe(1440, 900)
  // Der Daemon muss die Oberflaeche wirklich rendern. Ein Statuscode 200 mit
  // leerer Huelle war wochenlang gruen: 0 Knoepfe, 0 Zeichen, kein pageerror.
  ok('responsive.desktop_rendert',
    desktop.chars > 0 && desktop.buttons > 0 && desktop.images > 0 && desktop.pageErrors.length === 0,
    `${desktop.chars} Zeichen, ${desktop.buttons} Knoepfe, ${desktop.images} Bilder, ${desktop.pageErrors.length} pageerror${desktop.pageErrors.length ? ` (${desktop.pageErrors[0]})` : ''}`)
  ok('responsive.desktop_no_overflow', desktop.scrollWidth <= desktop.clientWidth + 1,
    `${desktop.scrollWidth}/${desktop.clientWidth}`)
  ok('responsive.desktop_stage', Boolean(desktop.stage && desktop.stage.width > 500 && desktop.stage.height > 200),
    `${desktop.stage?.width}x${desktop.stage?.height}`)
  ok('responsive.desktop_dock_in_viewport',
    Boolean(desktop.dock && desktop.dock.height > 0 && desktop.dock.top + desktop.dock.height <= 902),
    `${desktop.dock?.height}px @ ${desktop.dock?.top}`)

  const narrow = await probe(900, 844)
  ok('responsive.narrow_no_overflow', narrow.scrollWidth <= narrow.clientWidth + 1,
    `${narrow.scrollWidth}/${narrow.clientWidth}`)
  ok('responsive.narrow_rails', narrow.tabs >= 3 && Boolean(narrow.rail && narrow.rail.width > 0), `${narrow.tabs} Register`)

  const mobile = await probe(390, 844)
  ok('responsive.mobile_rendert',
    mobile.chars > 0 && mobile.buttons > 0 && mobile.images > 0 && mobile.pageErrors.length === 0,
    `${mobile.chars} Zeichen, ${mobile.buttons} Knoepfe, ${mobile.images} Bilder, ${mobile.pageErrors.length} pageerror${mobile.pageErrors.length ? ` (${mobile.pageErrors[0]})` : ''}`)
  ok('responsive.mobile_no_overflow', mobile.scrollWidth <= mobile.clientWidth + 1,
    `${mobile.scrollWidth}/${mobile.clientWidth}`)
  ok('responsive.mobile_stage_png', mobile.roomLoaded && Boolean(mobile.stage && mobile.stage.width > 200),
    `Raum ${mobile.roomLoaded ? 'geladen' : 'fehlt'} · ${mobile.stage?.width}px`)
  ok('responsive.fonts_loaded', desktop.fonts, 'Cinzel')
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
  // Eine Seite, deren Einstiegsdatei fehlt, ist keine Seite. Die Regel steht
  // in `static.mjs` und wird hier ohne Dateisystem geprueft.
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
