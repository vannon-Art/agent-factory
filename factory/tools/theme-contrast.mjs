// Kontrastrechnung fuer die Farbvarianten. Liest die Token-Bloecke aus
// theme-base.css und theme-variants.css, setzt var()-Verweise auf, mischt
// halbtransparente Flaechen ueber ihren Grund und rechnet WCAG 2.1 relative
// Leuchtdichte. Keine Schaetzung, kein "sieht gut aus": Zahlen.
//
// Aufruf:
//   node factory/tools/theme-contrast.mjs           # Tabelle auf stdout
//   node factory/tools/theme-contrast.mjs --json    # Maschinenlesbar
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '../..')
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8')

// --- Tokens einsammeln ---------------------------------------------------
const blockVars = (text) => {
  const vars = {}
  for (const match of text.matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
    vars[match[1]] = match[2].trim()
  }
  return vars
}
const rootBlock = /:root\s*\{([\s\S]*?)\n\}/.exec(read('factory/ui/theme-base.css'))
if (!rootBlock) throw new Error('theme-base.css: :root-Block fehlt')
const baseVars = blockVars(rootBlock[1])
const variantSource = read('factory/ui/theme-variants.css')
const VARIANTS = ['warm', 'tinte', 'kante', 'flach', 'signal']
const variantVars = { warm: {} }
for (const name of VARIANTS.slice(1)) {
  const block = new RegExp(`html\\[data-variante="${name}"\\]\\s*\\{([\\s\\S]*?)\\n\\}`).exec(variantSource)
  if (!block) throw new Error(`theme-variants.css: Block fuer ${name} fehlt`)
  variantVars[name] = blockVars(block[1])
}

// --- Farbe parsen --------------------------------------------------------
const NAMED = { transparent: [0, 0, 0, 0], white: [255, 255, 255, 1], black: [0, 0, 0, 1] }
function parseColor(value) {
  const text = String(value).trim()
  if (NAMED[text]) return { r: NAMED[text][0], g: NAMED[text][1], b: NAMED[text][2], a: NAMED[text][3] }
  const hex = /^#([0-9a-f]{3,8})$/i.exec(text)
  if (hex) {
    let h = hex[1]
    if (h.length === 3) h = h.split('').map((c) => c + c).join('')
    if (h.length === 6) h += 'ff'
    if (h.length !== 8) return null
    return {
      r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16), a: parseInt(h.slice(6, 8), 16) / 255,
    }
  }
  const rgba = /^rgba?\(([^)]+)\)$/i.exec(text)
  if (rgba) {
    const parts = rgba[1].split(/[,/]/).map((part) => part.trim())
    if (parts.length < 3) return null
    const [r, g, b] = parts.slice(0, 3).map((part) => Number.parseFloat(part))
    const a = parts.length > 3 ? Number.parseFloat(parts[3]) : 1
    if ([r, g, b].some((n) => !Number.isFinite(n))) return null
    return { r, g, b, a: Number.isFinite(a) ? a : 1 }
  }
  return null
}
const mix = (value, vars, seen = new Set()) => {
  const text = String(value).trim()
  if (text.startsWith('color-mix(')) {
    const inner = /color-mix\(in srgb,\s*var\((--[a-z0-9-]+)\)\s*([\d.]+)%\s*,\s*transparent\)/i.exec(text)
    if (!inner) return null
    const color = resolve(inner[1], vars, seen)
    if (!color) return null
    return { ...color, a: color.a * (Number.parseFloat(inner[2]) / 100) }
  }
  return parseColor(text)
}
function resolve(token, vars, seen = new Set()) {
  if (seen.has(token)) return null
  seen.add(token)
  let value = vars[token]
  if (value === undefined) return null
  const varRef = /^var\((--[a-z0-9-]+)\)$/.exec(value)
  if (varRef) return resolve(varRef[1], vars, seen)
  return mix(value, vars, seen)
}
const over = (fg, bg) => ({
  r: fg.r * fg.a + bg.r * (1 - fg.a),
  g: fg.g * fg.a + bg.g * (1 - fg.a),
  b: fg.b * fg.a + bg.b * (1 - fg.a),
  a: 1,
})
const channel = (value) => {
  const c = value / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}
const luminance = (color) => 0.2126 * channel(color.r) + 0.7152 * channel(color.g) + 0.0722 * channel(color.b)
const ratio = (fg, bg) => {
  const solid = fg.a < 1 ? over(fg, bg) : fg
  const l1 = luminance(solid)
  const l2 = luminance(bg)
  const [hi, lo] = l1 >= l2 ? [l1, l2] : [l2, l1]
  return Math.round(((hi + 0.05) / (lo + 0.05)) * 100) / 100
}

// --- Messen --------------------------------------------------------------
const TEXT = ['paper', 'muted', 'dim', 'faint', 'signal', 'warn', 'bad']
const IDENTITY = [
  ['Shinon (mint)', '#6ef7c8'], ['Vannon (peach)', '#ffae82'], ['Lhytaria (lavender)', '#c29bff'],
  ['Lillith (sakura)', '#ff5cae'], ['Jenova (sky)', '#78c8ff'],
]
const THRESHOLD = 4.5
const results = {}
for (const name of VARIANTS) {
  const vars = { ...baseVars, ...variantVars[name] }
  const backdrop = resolve('--measure-backdrop', vars)
  const panelTop = over(resolve('--panel-top', vars), backdrop)
  const panelBottom = over(resolve('--panel-bottom', vars), backdrop)
  const surfaces = {
    'Panel oben': panelTop,
    'Panel unten': panelBottom,
    'Karte': over(resolve('--bg-card', vars), panelBottom),
    'Rail': over(resolve('--bg-rail', vars), panelBottom),
    'Eingabe': over(resolve('--bg-input', vars), panelBottom),
  }
  const rows = []
  for (const token of TEXT) {
    const color = resolve(`--${token}`, vars)
    for (const [surfaceName, surface] of Object.entries(surfaces)) {
      rows.push({ role: token, surface: surfaceName, ratio: ratio(color, surface) })
    }
  }
  const onSignal = ratio(resolve('--on-signal', vars), resolve('--signal', vars))
  const identity = IDENTITY.map(([label, hex]) => ({ label, ratio: ratio(parseColor(hex), panelBottom) }))
  const failed = rows.filter((row) => row.ratio < THRESHOLD)
  results[name] = {
    threshold: THRESHOLD,
    rows,
    onSignal,
    identity,
    failed,
    minText: Math.min(...rows.map((row) => row.ratio)),
  }
}

// --- Ausgabe -------------------------------------------------------------
if (process.argv.includes('--json')) {
  console.log(JSON.stringify(results, null, 2))
  process.exit(results && Object.values(results).some((entry) => entry.failed.length) ? 1 : 0)
}
for (const name of VARIANTS) {
  const entry = results[name]
  console.log(`\n## ${name}`)
  console.log(`Text auf Flaeche, Minimum ${entry.minText.toFixed(2)}:1, Schwelle ${THRESHOLD}:1`)
  console.log('| Rolle | Panel oben | Panel unten | Karte | Rail | Eingabe |')
  console.log('|---|---|---|---|---|---|')
  for (const role of TEXT) {
    const cells = ['Panel oben', 'Panel unten', 'Karte', 'Rail', 'Eingabe'].map((surface) => {
      const row = entry.rows.find((item) => item.role === role && item.surface === surface)
      return `${row.ratio.toFixed(2)}${row.ratio < THRESHOLD ? ' !' : ''}`
    })
    console.log(`| ${role} | ${cells.join(' | ')} |`)
  }
  console.log(`on-signal auf signal: ${entry.onSignal.toFixed(2)}:1`)
  console.log(`Identitaetsfarben auf Panel unten: ${entry.identity.map((item) => `${item.label} ${item.ratio.toFixed(2)}`).join(', ')}`)
  console.log(entry.failed.length ? `ROT: ${entry.failed.length} Paar(e) unter ${THRESHOLD}:1` : `GRUEN: alle ${entry.rows.length} Textpaare ab ${THRESHOLD}:1`)
}
const red = VARIANTS.filter((name) => results[name].failed.length)
console.log(red.length ? `\nAusschluss: ${red.join(', ')}` : '\nAlle Varianten halten 4.5:1 fuer Fliesstext.')
process.exit(red.length ? 1 : 0)
