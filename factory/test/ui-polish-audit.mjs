// UI-Politur-Messung: belegt, was die Optik-Audits behaupten.
//
// Der Lauf startet gegen ein echtes Ziel (Testdaemon oder FACTORY_URL), misst
// bei 390, 900, 1280 und 1440 px und schreibt Rohwerte plus Screenshots.
// Gemessen wird, was ein Nutzer sieht:
//   - abgeschnittener Text (`scrollWidth > clientWidth` bei `overflow: hidden`)
//   - sichtbare Textknoten unter 11 px samt Selektor und Groesse
//   - Namensplaketten der Buehne ohne Zeiger (display/opacity)
//   - `object-fit: cover`: sichtbarer Anteil des Raum-Bildes je Achse
//   - Requisiten ausserhalb der Buehne (0-100 %)
//   - Topbar: Ueberlauf, abgeschnittene Kennzahlen
//   - echte Touch-Flaechen unter 24 und unter 44 px
//   - Fokusring je per Tab erreichbarem Bedienelement
//   - Drawer: `aria-hidden`, Fokus, Fokusfalle, Escape
//
// Es gibt keine Schwelle in diesem Werkzeug: es liefert Zahlen. Ob die Zahlen
// ein Befund sind, entscheidet der Audit-Eintrag, nicht das Skript.
import path from 'node:path'
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { browserStats, openBrowser, requireChromium, resolveTarget } from './browser.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const argv = process.argv.slice(2)
const argValue = (flag, fallback = '') => {
  const index = argv.indexOf(flag)
  return index >= 0 && argv[index + 1] ? argv[index + 1] : fallback
}
const OUT = path.resolve(ROOT, argValue('--out', 'factory/test/.ui-polish'))
const LABEL = argValue('--label', 'lauf')
const VIEWPORTS = [
  { id: '390', width: 390, height: 844 },
  { id: '900', width: 900, height: 844 },
  { id: '1280', width: 1280, height: 900 },
  { id: '1440', width: 1440, height: 900 },
]

const measure = async (page) => page.evaluate(() => {
  const visible = (el) => {
    if (!el || !el.getBoundingClientRect) return false
    const rect = el.getBoundingClientRect()
    if (rect.width < 1 || rect.height < 1) return false
    const style = getComputedStyle(el)
    if (style.visibility === 'hidden' || style.display === 'none') return false
    if (Number(style.opacity) < 0.05) return false
    return true
  }
  const selectorOf = (el) => {
    if (!el || el.nodeType !== 1) return ''
    if (el.id) return '#' + el.id
    const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 2) : []
    return el.tagName.toLowerCase() + (cls.length ? '.' + cls.join('.') : '')
  }
  const round = (value) => Math.round(value * 100) / 100

  // 1. abgeschnittener Text
  const clipped = []
  for (const el of document.querySelectorAll('*')) {
    if (!visible(el)) continue
    const text = (el.textContent || '').trim()
    if (!text || text.length < 3) continue
    const style = getComputedStyle(el)
    const hidesX = style.overflowX === 'hidden' || style.overflowX === 'clip'
    if (!hidesX) continue
    if (el.scrollWidth <= el.clientWidth + 1) continue
    // Nur das innerste Element zaehlt: ein Container, der ein schon gemeldetes
    // Kind umschliesst, ist kein zweiter Befund.
    if ([...el.children].some((child) => {
      const childStyle = getComputedStyle(child)
      return (childStyle.overflowX === 'hidden' || childStyle.overflowX === 'clip') && child.scrollWidth > child.clientWidth + 1
    })) continue
    const rect = el.getBoundingClientRect()
    clipped.push({
      sel: selectorOf(el),
      text: text.slice(0, 48),
      client: Math.round(el.clientWidth),
      scroll: Math.round(el.scrollWidth),
      box: [Math.round(rect.x), Math.round(rect.y), Math.round(rect.width), Math.round(rect.height)],
    })
  }

  // 2. Textknoten unter 11 px
  const small = []
  let smallCount = 0
  let minFont = 99
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  while (walker.nextNode()) {
    const node = walker.currentNode
    const text = (node.nodeValue || '').trim()
    if (text.length < 2) continue
    const el = node.parentElement
    if (!visible(el)) continue
    if (el.closest('svg')) continue
    const size = parseFloat(getComputedStyle(el).fontSize)
    if (!Number.isFinite(size)) continue
    if (size < minFont) minFont = size
    if (size >= 11) continue
    smallCount += 1
    if (small.length < 60 && !small.some((row) => row.sel === selectorOf(el) && row.size === round(size))) {
      small.push({ sel: selectorOf(el), size: round(size), text: text.slice(0, 32) })
    }
  }

  // 3. Plaketten ohne Zeiger
  const plates = [...document.querySelectorAll('.pn-plate')].map((el) => {
    const style = getComputedStyle(el)
    return { sel: selectorOf(el.parentElement || el), display: style.display, visibility: style.visibility, opacity: round(Number(style.opacity)) }
  })
  const platesHidden = plates.filter((p) => p.display === 'none' || p.visibility === 'hidden' || p.opacity < 0.05).length

  // 4. Raum-Bild: sichtbarer Anteil unter `object-fit: cover`
  const arena = document.querySelector('.pn-arena')
  const img = document.querySelector('.pn-room-img')
  let cover = null
  if (arena && img) {
    const box = img.getBoundingClientRect()
    const nw = img.naturalWidth
    const nh = img.naturalHeight
    const scale = Math.max(box.width / nw, box.height / nh)
    cover = {
      box: [Math.round(box.width), Math.round(box.height)],
      natural: [nw, nh],
      boxRatio: round(box.width / box.height),
      naturalRatio: round(nw / nh),
      fit: getComputedStyle(img).objectFit,
      position: getComputedStyle(img).objectPosition,
      visibleX: round(Math.min(1, (box.width / (nw * scale))) * 100),
      visibleY: round(Math.min(1, (box.height / (nh * scale))) * 100),
    }
  }

  // 5. Requisiten ausserhalb der Buehne
  let propOutside = []
  if (arena) {
    const box = arena.getBoundingClientRect()
    propOutside = [...document.querySelectorAll('.pn-room-props img')].map((el) => {
      const rect = el.getBoundingClientRect()
      const style = getComputedStyle(el)
      if (style.display === 'none') return null
      const left = round(((rect.left - box.left) / box.width) * 100)
      const top = round(((rect.top - box.top) / box.height) * 100)
      const right = round(((rect.right - box.left) / box.width) * 100)
      const bottom = round(((rect.bottom - box.top) / box.height) * 100)
      const outside = left < -0.5 || top < -0.5 || right > 100.5 || bottom > 100.5
      return { sel: selectorOf(el), rect: [left, top, right, bottom], outside }
    }).filter(Boolean)
  }

  // 6. Topbar
  const header = document.querySelector('header.top')
  const strip = document.querySelector('.kpistrip')
  const topbar = header ? {
    width: Math.round(header.getBoundingClientRect().width),
    height: Math.round(header.getBoundingClientRect().height),
    overflow: header.scrollWidth > header.clientWidth + 1,
    strip: strip ? {
      client: Math.round(strip.clientWidth),
      scroll: Math.round(strip.scrollWidth),
      overflowX: getComputedStyle(strip).overflowX,
      cut: strip.scrollWidth > strip.clientWidth + 1 && getComputedStyle(strip).overflowX === 'hidden',
    } : null,
    items: [...header.querySelectorAll('.brand, .metric, .clock, .rel')].map((el) => {
      const rect = el.getBoundingClientRect()
      return { sel: selectorOf(el), x: Math.round(rect.x), w: Math.round(rect.width), right: Math.round(rect.right) }
    }),
  } : null

  // 7. Touch-Flaechen
  const targets = [...document.querySelectorAll('button, a[href], [role="button"], input, select, textarea, summary')]
    .filter(visible)
    .map((el) => {
      const rect = el.getBoundingClientRect()
      return { sel: selectorOf(el), w: Math.round(rect.width), h: Math.round(rect.height), label: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 26) }
    })
  const under24 = targets.filter((t) => t.w < 24 || t.h < 24)
  const under44 = targets.filter((t) => t.w < 44 || t.h < 44)

  return {
    viewport: [window.innerWidth, window.innerHeight],
    doc: [document.documentElement.scrollWidth, document.documentElement.clientWidth],
    clipped,
    small: { count: smallCount, min: round(minFont), samples: small },
    plates: { total: plates.length, hidden: platesHidden, samples: plates.slice(0, 4) },
    cover,
    props: propOutside,
    topbar,
    targets: { total: targets.length, under24: under24.length, under44: under44.length, samples: under24.slice(0, 8) },
  }
})

try {
  requireChromium()
} catch (error) {
  console.log(`UNVERIFIED  ui-polish: ${error.message}`)
  process.exit(2)
}

const result = { label: LABEL, at: new Date().toISOString(), bundle: null, viewports: {}, drawer: null }
let target = null
let browser = null
let failed = 0

try {
  target = await resolveTarget({ suite: 'ui-polish' })
  console.log(`[ui-polish] ${target.detail}`)
  browser = await openBrowser({ uiUrl: target.uiUrl, apiUrl: target.apiUrl, token: target.token, suite: 'ui-polish', proven: true })
  await mkdir(OUT, { recursive: true })

  for (const viewport of VIEWPORTS) {
    const page = await browser.newPage({ width: viewport.width, height: viewport.height })
    try {
      await page.goto(`${target.uiUrl}/`, { waitUntil: 'domcontentloaded' })
      await page.waitForSelector('.pn-stage', { timeout: 15000 })
      await page.evaluate(() => document.fonts.ready).catch(() => {})
      await page.waitForTimeout(600)
      result.viewports[viewport.id] = await measure(page)
      await page.screenshot({ path: path.join(OUT, `${LABEL}-${viewport.id}.png`), fullPage: false })

      // Fokusringe: jeder Tab-Schritt einzeln, damit der Zustand echt ist.
      const rings = []
      for (let i = 0; i < 26; i += 1) {
        await page.keyboard.press('Tab')
        rings.push(await page.evaluate(() => {
          const el = document.activeElement
          if (!el || el === document.body) return { sel: 'body', ring: true }
          const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 2) : []
          const style = getComputedStyle(el)
          return {
            sel: (el.id ? '#' + el.id : el.tagName.toLowerCase() + (cls.length ? '.' + cls.join('.') : '')),
            ring: Number.parseFloat(style.outlineWidth) > 0 || (style.boxShadow && style.boxShadow !== 'none'),
          }
        }))
      }
      const withoutRing = rings.filter((row) => !row.ring && row.sel !== 'body')
      result.viewports[viewport.id].focus = { steps: rings.length, withoutRing: withoutRing.slice(0, 10) }
    } finally {
      await page.close()
    }
  }

  // Drawer: Tastaturbedienung und Fokusfalle bei 1440.
  const page = await browser.newPage({ width: 1440, height: 900 })
  try {
    await page.goto(`${target.uiUrl}/`, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.pn-stage', { timeout: 15000 })
    await page.waitForTimeout(600)
    const node = await page.$('.pn-node')
    const drawer = { opened: false, ariaHidden: null, focusInside: false, tabStaysInside: null, escapeClosed: false, error: null }
    if (!node) {
      drawer.error = 'kein .pn-node auf der Buehne'
    } else {
      await node.click()
      await page.waitForTimeout(500)
      drawer.opened = await page.evaluate(() => {
        const el = document.querySelector('#drawer')
        return Boolean(el && el.classList.contains('open'))
      })
      drawer.ariaHidden = await page.evaluate(() => document.querySelector('#drawer')?.getAttribute('aria-hidden') ?? null)
      drawer.focusInside = await page.evaluate(() => Boolean(document.querySelector('#drawer')?.contains(document.activeElement)))
      const inside = []
      for (let i = 0; i < 10; i += 1) {
        await page.keyboard.press('Tab')
        inside.push(await page.evaluate(() => Boolean(document.querySelector('#drawer')?.contains(document.activeElement))))
      }
      drawer.tabStaysInside = inside.every(Boolean)
      await page.keyboard.press('Escape')
      await page.waitForTimeout(300)
      drawer.escapeClosed = await page.evaluate(() => !document.querySelector('#drawer')?.classList.contains('open'))
      await page.screenshot({ path: path.join(OUT, `${LABEL}-drawer-1440.png`) })
    }
    result.drawer = drawer
  } finally {
    await page.close()
  }
} catch (error) {
  console.log(`FAIL  ui-polish.lauf — ${error.message}`)
  failed += 1
} finally {
  if (browser) await browser.close().catch(() => {})
  if (target?.source === 'spawned') await target.stop().catch(() => {})
}

result.browser = browserStats()
await mkdir(OUT, { recursive: true })
await writeFile(path.join(OUT, `${LABEL}.json`), JSON.stringify(result, null, 2))

// Kompakte Zusammenfassung: die Zahlen, die der Audit-Eintrag zitiert.
for (const [id, data] of Object.entries(result.viewports)) {
  const cover = data.cover ? `cover ${data.cover.visibleX}%x${data.cover.visibleY}% @${data.cover.position}` : 'cover —'
  const props = data.props.filter((p) => p.outside).map((p) => p.sel).join(',') || 'keine'
  console.log(
    `[${id}] clips=${data.clipped.length} smallText=${data.small.count} min=${data.small.min}px`
    + ` plates=${data.plates.hidden}/${data.plates.total} versteckt`
    + ` ${cover} propsOutside=${props}`
    + ` topbarCut=${data.topbar?.strip?.cut} unter24=${data.targets.under24} unter44=${data.targets.under44}`
    + ` ringFehlt=${data.focus?.withoutRing?.length ?? '—'}`,
  )
}
console.log(`[drawer] ${JSON.stringify(result.drawer)}`)
console.log(`Belege: ${path.relative(ROOT, OUT)}`)
if (failed) process.exit(1)
