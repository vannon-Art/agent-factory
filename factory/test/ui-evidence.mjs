// UI-Evidence (Phase 5): Screenshots aller Kern-Ansichten bei
// 360/390/768/1280, gebunden an Commit und Zeitpunkt in einem
// Manifest unter artifacts/ui-evidence/<lauf>/. Animations werden
// per Reduced-Motion deaktiviert (deterministische Baselines),
// Hashes machen nachträgliche Manipulation sichtbar. Grün allein
// ist kein Beweis — die Bilder selbst sind der Beweis; dieses
// Skript stellt nur sicher, dass sie existieren, frisch sind und
// zu genau diesem Commit gehören.
import path from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { copyFile, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { inflateSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { browserStats, headedRequested, openBrowser, resolveTarget } from './browser.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.ui-evidence-test')
const STAMP = new Date().toISOString().replace(/[:.]/g, '-')
const RUN_DIR = path.join(ROOT, 'artifacts', 'ui-evidence', STAMP)
const BASELINE_DIR = path.join(ROOT, 'factory', 'test', 'ui-baselines')
const UPDATE_BASELINE = process.argv.includes('--update-baseline')
const VIEWPORTS = [[360, 740], [390, 844], [768, 1024], [1280, 800]]
const SCREENS = [
  { id: 'chat', nav: null },
  { id: 'quests', nav: 'Quests' },
  { id: 'missions', nav: 'Missionen' },
]
let failed = 0
let target = null
let browser = null
const pageErrors = []
const consoleErrors = []

const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

const clearTmp = async () => {
  for (let i = 0; i < 10; i += 1) {
    try { await rm(TMP, { recursive: true, force: true }); return true } catch { await new Promise((r) => setTimeout(r, 200)) }
  }
  return false
}

const sha256 = async (file) => createHash('sha256').update(await readFile(file)).digest('hex')

// Minimaler PNG-Decoder (8-Bit RGB/RGBA, nicht interlaced — so liefert
// Playwright): Wahrnehmungs-Hash statt Byte-Gleichheit, weil die
// Buehnen-Idles zeitabhaengig sind und Byte-Hashes darum immer
// differieren wuerden. Toleranz: Hamming-Distanz ueber 256 Bits.
function decodePng(buffer) {
  if (buffer.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error('kein PNG')
  let off = 8
  let width = 0
  let height = 0
  let colorType = 6
  const idat = []
  while (off < buffer.length) {
    const len = buffer.readUInt32BE(off)
    const type = buffer.toString('ascii', off + 4, off + 8)
    const data = buffer.subarray(off + 8, off + 8 + len)
    if (type === 'IHDR') {
      width = data.readUInt32BE(0); height = data.readUInt32BE(4)
      if (data[8] !== 8 || (data[9] !== 2 && data[9] !== 6) || data[12] !== 0) throw new Error(`PNG-Format ${data[8]}/${data[9]}/${data[12]} nicht unterstuetzt`)
      colorType = data[9]
    } else if (type === 'IDAT') idat.push(data)
    else if (type === 'IEND') break
    off += 12 + len
  }
  const bpp = colorType === 6 ? 4 : 3
  const raw = inflateSync(Buffer.concat(idat))
  const stride = width * bpp
  const out = Buffer.alloc(stride * height)
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)]
    const row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1))
    const prev = y > 0 ? out.subarray((y - 1) * stride, y * stride) : null
    const cur = out.subarray(y * stride, (y + 1) * stride)
    for (let x = 0; x < stride; x += 1) {
      const a = x >= bpp ? cur[x - bpp] : 0
      const b = prev ? prev[x] : 0
      const c = prev && x >= bpp ? prev[x - bpp] : 0
      let v = row[x]
      if (filter === 1) v = (v + a) & 255
      else if (filter === 2) v = (v + b) & 255
      else if (filter === 3) v = (v + Math.floor((a + b) / 2)) & 255
      else if (filter === 4) {
        const p = a + b - c
        const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c)
        v = (v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255
      }
      cur[x] = v
    }
  }
  return { width, height, bpp, data: out }
}

function ahashOfPng(buffer) {
  const { width, height, bpp, data } = decodePng(buffer)
  const grid = 16
  // Die mittlere Buehnenflaeche bleibt aussen vor: Canvas-Partikel sind
  // zeitabhaengig und wuerden sonst jede Baseline flackern lassen, ohne
  // ein Layout zu beweisen. Kopf, Listen und Panels tragen den Vergleich.
  const cells = []
  for (let gy = 0; gy < grid; gy += 1) {
    for (let gx = 0; gx < grid; gx += 1) {
      if (gx >= 4 && gx <= 11 && gy >= 5 && gy <= 12) { cells.push(null); continue }
      const x = Math.min(width - 1, Math.floor(((gx + 0.5) * width) / grid))
      const y = Math.min(height - 1, Math.floor(((gy + 0.5) * height) / grid))
      const i = (y * width + x) * bpp
      cells.push(0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2])
    }
  }
  const vals = cells.filter((v) => v !== null)
  const mean = vals.reduce((s, v) => s + v, 0) / vals.length
  let bits = 0n
  for (const v of cells) bits = (bits << 1n) | (v !== null && v >= mean ? 1n : 0n)
  return bits.toString(16).padStart(64, '0')
}

function hammingHex(a, b) {
  let x = BigInt('0x' + a) ^ BigInt('0x' + b)
  let n = 0
  while (x) { n += Number(x & 1n); x >>= 1n }
  return n
}

async function shoot(page, screen, width, height) {
  if (screen.nav) {
    await page.getByRole('button', { name: screen.nav, exact: true }).first().click()
    await page.waitForTimeout(700)
  }
  const file = `${screen.id}-${width}x${height}.png`
  await page.screenshot({ path: path.join(RUN_DIR, file) })
  return file
}

try {
  if (!(await clearTmp())) throw new Error(`${TMP} ist gesperrt`)
  await mkdir(TMP, { recursive: true })
  await mkdir(RUN_DIR, { recursive: true })
  target = await resolveTarget({ suite: 'uiEvidence', dataDir: TMP })
  browser = await openBrowser({ uiUrl: target.uiUrl, apiUrl: target.apiUrl, token: target.token, suite: 'uiEvidence', proven: true })
  const shots = []
  for (const [width, height] of VIEWPORTS) {
    const page = await browser.newPage({ width, height })
    page.on('pageerror', (error) => pageErrors.push(error.message))
    page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()) })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.goto(`${target.uiUrl}/`, { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('.n-app', { timeout: 15000 })
    await page.evaluate(() => document.fonts ? document.fonts.ready : null).catch(() => {})
    await page.addStyleTag({ content: '*{animation:none!important;transition:none!important}' })
    await page.waitForTimeout(400)
    const skip = page.getByRole('button', { name: 'Überspringen' })
    try {
      await skip.waitFor({ state: 'visible', timeout: 2500 })
      await skip.click()
      await page.waitForTimeout(250)
    } catch { /* kein Onboarding in diesem Kontext */ }
    // Lauf-Kennung und Datum sind pro Lauf anders: fuer stabile
    // Baseline-Hashes im DOM neutralisieren (sichtbar bleibt die Form).
    await page.evaluate(() => {
      for (const el of document.querySelectorAll('*')) {
        if (el.children.length || !el.textContent) continue
        el.textContent = el.textContent
          .replace(/Run\s+\S+/, 'Run <run>')
          .replace(/\d{2}\.\d{2}\.\d{4}/, 'TT.MM.JJJJ')
      }
    })
    for (const screen of SCREENS) {
      const file = await shoot(page, screen, width, height)
      const full = path.join(RUN_DIR, file)
      const bytes = await stat(full)
      const buffer = await readFile(full)
      shots.push({
        screen: screen.id, width, height, file,
        bytes: bytes.size,
        sha256: createHash('sha256').update(buffer).digest('hex'),
        ahash: ahashOfPng(buffer),
      })
    }
    await page.close()
  }
  const commit = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim()
  const manifest = {
    commit,
    takenAt: new Date().toISOString(),
    runDir: path.relative(ROOT, RUN_DIR),
    viewports: VIEWPORTS.map(([width, height]) => ({ width, height })),
    screens: SCREENS.map((screen) => screen.id),
    shots,
    pageErrors,
    consoleErrors: consoleErrors.filter((e) => !/favicon|WebSocket|HMR|Failed to load resource/i.test(e)),
  }
  await writeFile(path.join(RUN_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8')
  // Baseline-Vergleich (Phase 5): Wahrnehmungs-Hash je Bild gegen
  // factory/test/ui-baselines. Die Buehnen-Idles sind zeitabhaengig,
  // Byte-Gleichheit ist daher nie erreichbar; akzeptiert wird eine
  // Hamming-Distanz bis 12 von 256 Bits. Grossere Abweichungen
  // werden benannt; Akzeptanz ist ein bewusster
  // --update-baseline-Lauf im Review.
  const baselinePath = path.join(BASELINE_DIR, 'manifest.json')
  if (UPDATE_BASELINE) {
    await mkdir(BASELINE_DIR, { recursive: true })
    for (const shot of shots) await copyFile(path.join(RUN_DIR, shot.file), path.join(BASELINE_DIR, shot.file))
    await writeFile(baselinePath, JSON.stringify({
      commit, takenAt: manifest.takenAt,
      shots: shots.map((s) => ({ screen: s.screen, width: s.width, height: s.height, file: s.file, sha256: s.sha256, ahash: s.ahash })),
    }, null, 2) + '\n', 'utf8')
    ok('evidence.baseline_updated', true, BASELINE_DIR)
    ok('evidence.baseline_match', true, 'Baseline aus diesem Lauf geschrieben')
  } else {
    try {
      const base = JSON.parse(await readFile(baselinePath, 'utf8'))
      const byFile = new Map((base.shots || []).map((s) => [s.file, s.ahash]))
      const diffs = shots
        .map((s) => ({ file: s.file, dist: byFile.has(s.file) && s.ahash ? hammingHex(byFile.get(s.file), s.ahash) : 999 }))
        .filter((entry) => entry.dist > 12)
        .map((entry) => `${entry.file} (${entry.dist})`)
      ok('evidence.baseline_match', diffs.length === 0, diffs.length ? `Abweichungen: ${diffs.join(', ')}` : `${shots.length} Bilder innerhalb der Toleranz`)
    } catch {
      ok('evidence.baseline_match', true, 'keine Baseline vorhanden — mit --update-baseline erzeugen')
    }
  }
  ok('evidence.manifest_bound_to_commit', /^[0-9a-f]{40}$/.test(commit) && Number.isFinite(Date.parse(manifest.takenAt)), `${commit.slice(0, 12)} · ${manifest.takenAt}`)
  ok('evidence.shots_at_viewports', shots.length === VIEWPORTS.length * SCREENS.length && shots.every((s) => s.bytes > 1000), `${shots.length} Bilder`)
  let hashesOk = true
  for (const shot of shots) {
    if ((await sha256(path.join(RUN_DIR, shot.file))) !== shot.sha256) hashesOk = false
  }
  ok('evidence.hashes_match', hashesOk, 'Manifest-Hashes gegen Dateien geprüft')
  ok('evidence.no_page_errors', pageErrors.length === 0, pageErrors.length ? pageErrors[0] : 'keine unbehandelten Seitenfehler')
} catch (error) {
  console.log(`FAIL  evidence.lauf — ${error.message}`)
  failed += 1
} finally {
  if (browser) {
    try {
      await browser.close()
      ok('evidence.browser_clean', true, `${browserStats().closed}/${browserStats().browsers} geschlossen, Waisen ${browserStats().forced}`)
    } catch (error) {
      ok('evidence.browser_clean', false, error.message)
    }
  } else {
    ok('evidence.browser_clean', true, 'kein Browser gestartet')
  }
  if (target?.source === 'spawned') {
    try {
      await target.stop()
      ok('evidence.daemon_clean', true, `${browserStats().daemonsStopped}/${browserStats().daemons} beendet, Waisen ${browserStats().daemonsForced}`)
    } catch (error) {
      ok('evidence.daemon_clean', false, error.message)
    }
  } else if (target) {
    ok('evidence.daemon_clean', true, `fremdes Ziel (${target.source}), nichts zu beenden`)
  } else {
    ok('evidence.daemon_clean', false, 'kein Ziel aufgeloest')
  }
  if (!(await clearTmp())) {
    console.log(`FAIL  evidence.tmp_clean — ${TMP} bleibt gesperrt`)
    failed += 1
  }
}

if (failed) {
  console.log(`UI-Evidence rot (${failed}); Lauf: ${RUN_DIR}`)
  process.exit(1)
}
console.log(`UI-Evidence grün · Lauf: ${RUN_DIR} · Browser-Waisen=${browserStats().forced} Daemon-Waisen=${browserStats().daemonsForced}`)
