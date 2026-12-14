// Demo: ein dunkles Buero mit zwei Fenstern. Der Effekt kommt nur durch die
// Scheiben und auf die Figuren, die im Fensterlicht stehen — der Rest des
// Raums bleibt sauber. Das ist der ganze Punkt des Layers.
import { createFxOverlay } from './overlay.js'

const W = 1280
const H = 720
const FLOOR_Y = 520

// Glasscheiben. Die Maske nimmt die vier Fassungen je Fenster, nicht das ganze
// Rechteck: sonst schneit es auf den Fensterrahmen, und der liegt bekanntlich
// vor dem Wetter.
const WINDOWS = [
  { x: 140, y: 104, w: 344, h: 348 },
  { x: 620, y: 104, w: 252, h: 348 },
]

const PANE_GAP = 8

function paneRects(win) {
  const midY = win.y + win.h * 0.44
  const midX = win.x + win.w / 2
  const gap = PANE_GAP / 2
  return [
    { type: 'rect', x: win.x + gap, y: win.y + gap, w: midX - win.x - PANE_GAP, h: midY - win.y - PANE_GAP },
    { type: 'rect', x: midX + gap, y: win.y + gap, w: win.x + win.w - midX - PANE_GAP, h: midY - win.y - PANE_GAP },
    { type: 'rect', x: win.x + gap, y: midY + gap, w: midX - win.x - PANE_GAP, h: win.y + win.h - midY - PANE_GAP },
    { type: 'rect', x: midX + gap, y: midY + gap, w: win.x + win.w - midX - PANE_GAP, h: win.y + win.h - midY - PANE_GAP },
  ]
}

// Stehende Figur als Polygon. Dieselbe Punktliste zeichnet die Silhouette und
// landet in der Maske — Bild und Maske koennen damit nicht auseinanderlaufen.
function person(cx, ground, scale = 1) {
  const s = scale
  const p = (dx, dy) => [cx + dx * s, ground - dy * s]
  return {
    polygon: [
      p(-13, 250), p(13, 250), p(19, 236), p(17, 220), p(9, 212), p(26, 196),
      p(34, 150), p(28, 96), p(18, 14), p(6, 14), p(5, 84), p(-5, 84),
      p(-6, 14), p(-18, 14), p(-28, 96), p(-34, 150), p(-26, 196), p(-9, 212),
      p(-17, 220), p(-19, 236),
    ],
    cx,
    ground,
    scale: s,
  }
}

const PEOPLE = [person(452, 486, 1), person(742, 492, 0.92)]

const MASK = [
  ...WINDOWS.flatMap(paneRects),
  ...PEOPLE.map((figure) => ({ type: 'polygon', points: figure.polygon })),
]

const sceneCanvas = document.getElementById('scene')
const fxCanvas = document.getElementById('fx')
const dpr = Math.min(2, window.devicePixelRatio || 1)
sceneCanvas.width = Math.round(W * dpr)
sceneCanvas.height = Math.round(H * dpr)
const sctx = sceneCanvas.getContext('2d')
sctx.setTransform(dpr, 0, 0, dpr, 0, 0)

function paintWindow(win) {
  const sky = sctx.createLinearGradient(0, win.y, 0, win.y + win.h)
  sky.addColorStop(0, '#0a1b2c')
  sky.addColorStop(0.5, '#14374f')
  sky.addColorStop(1, '#24506e')
  sctx.fillStyle = sky
  sctx.fillRect(win.x, win.y, win.w, win.h)

  // Ferne Stadt: Silhouetten, kein Detail. Ohne sie wirkt die Scheibe leer.
  sctx.fillStyle = 'rgba(5, 12, 19, 0.9)'
  let x = win.x
  let i = 0
  while (x < win.x + win.w) {
    const bw = 16 + ((i * 37) % 26)
    const bh = 22 + ((i * 53) % 66)
    sctx.fillRect(x, win.y + win.h - bh, bw, bh)
    x += bw + 5
    i += 1
  }

  sctx.strokeStyle = '#1b2734'
  sctx.lineWidth = 12
  sctx.strokeRect(win.x - 6, win.y - 6, win.w + 12, win.h + 12)
  sctx.strokeStyle = '#2b3b4c'
  sctx.lineWidth = 7
  sctx.beginPath()
  sctx.moveTo(win.x, win.y + win.h * 0.44)
  sctx.lineTo(win.x + win.w, win.y + win.h * 0.44)
  sctx.moveTo(win.x + win.w / 2, win.y)
  sctx.lineTo(win.x + win.w / 2, win.y + win.h)
  sctx.stroke()
}

function paintFigure(figure) {
  sctx.beginPath()
  figure.polygon.forEach(([x, y], index) => (index ? sctx.lineTo(x, y) : sctx.moveTo(x, y)))
  sctx.closePath()
  sctx.fillStyle = '#04070c'
  sctx.fill()
  // Gegenlicht: die Kante, an der das Fenster hinter der Figur steht.
  sctx.strokeStyle = 'rgba(150, 195, 240, 0.45)'
  sctx.lineWidth = 2
  sctx.stroke()
}

function paintFloorLight() {
  for (const win of WINDOWS) {
    const spread = 130
    const gradient = sctx.createLinearGradient(0, win.y + win.h, 0, FLOOR_Y + 190)
    gradient.addColorStop(0, 'rgba(150, 198, 245, 0.13)')
    gradient.addColorStop(1, 'rgba(120, 168, 220, 0)')
    sctx.fillStyle = gradient
    sctx.beginPath()
    sctx.moveTo(win.x + 10, win.y + win.h)
    sctx.lineTo(win.x + win.w - 10, win.y + win.h)
    sctx.lineTo(win.x + win.w - 10 + spread, FLOOR_Y + 190)
    sctx.lineTo(win.x + 10 - spread * 0.6, FLOOR_Y + 190)
    sctx.closePath()
    sctx.fill()
  }
}

function paintDesk() {
  sctx.fillStyle = '#0b1219'
  sctx.fillRect(930, 452, 300, 16)
  sctx.fillRect(946, 468, 12, 130)
  sctx.fillRect(1200, 468, 12, 130)
  sctx.fillStyle = '#101a24'
  sctx.fillRect(1052, 372, 132, 80)
  const glow = sctx.createRadialGradient(1118, 412, 4, 1118, 412, 150)
  glow.addColorStop(0, 'rgba(126, 196, 255, 0.22)')
  glow.addColorStop(1, 'rgba(126, 196, 255, 0)')
  sctx.fillStyle = glow
  sctx.fillRect(968, 262, 300, 300)
}

function paintMaskOutline() {
  sctx.save()
  sctx.strokeStyle = 'rgba(255, 107, 107, 0.75)'
  sctx.fillStyle = 'rgba(255, 107, 107, 0.07)'
  sctx.lineWidth = 1.5
  sctx.setLineDash([6, 5])
  for (const shape of MASK) {
    sctx.beginPath()
    if (shape.type === 'rect') {
      sctx.rect(shape.x, shape.y, shape.w, shape.h)
    } else {
      shape.points.forEach(([x, y], index) => (index ? sctx.lineTo(x, y) : sctx.moveTo(x, y)))
      sctx.closePath()
    }
    sctx.fill()
    sctx.stroke()
  }
  sctx.restore()
}

function paintScene(showOutline) {
  sctx.clearRect(0, 0, W, H)
  const wall = sctx.createLinearGradient(0, 0, 0, FLOOR_Y)
  wall.addColorStop(0, '#070a10')
  wall.addColorStop(0.6, '#0c1219')
  wall.addColorStop(1, '#06090d')
  sctx.fillStyle = wall
  sctx.fillRect(0, 0, W, FLOOR_Y)

  const floor = sctx.createLinearGradient(0, FLOOR_Y, 0, H)
  floor.addColorStop(0, '#121a22')
  floor.addColorStop(1, '#04070a')
  sctx.fillStyle = floor
  sctx.fillRect(0, FLOOR_Y, W, H - FLOOR_Y)
  sctx.fillStyle = 'rgba(130, 172, 214, 0.09)'
  sctx.fillRect(0, FLOOR_Y - 1, W, 2)

  WINDOWS.forEach(paintWindow)
  paintFloorLight()
  PEOPLE.forEach(paintFigure)
  paintDesk()
  if (showOutline) paintMaskOutline()
}

paintScene(false)

const overlay = createFxOverlay(fxCanvas, {
  scene: { width: W, height: H },
  mask: MASK,
  params: { density: 1, wind: 1, intensity: 1, effects: { snow: true, dust: true, rain: false } },
})

// --- Bedienung ------------------------------------------------------------

const hud = {
  fps: document.getElementById('hud-fps'),
  ms: document.getElementById('hud-ms'),
  count: document.getElementById('hud-count'),
  mode: document.getElementById('hud-mode'),
}
const sliders = {
  density: { input: document.getElementById('p-density'), label: document.getElementById('v-density') },
  wind: { input: document.getElementById('p-wind'), label: document.getElementById('v-wind') },
  intensity: { input: document.getElementById('p-intensity'), label: document.getElementById('v-intensity') },
}

let maskOn = true
let outlineOn = false

function syncHud() {
  const stats = overlay.getStats()
  hud.fps.textContent = String(stats.fps)
  hud.ms.textContent = stats.frameMs.toFixed(2)
  hud.count.textContent = String(stats.particles)
  hud.mode.textContent = stats.masked ? 'Maske an' : 'ohne Maske'
}
setInterval(syncHud, 250)
syncHud()

for (const [key, entry] of Object.entries(sliders)) {
  const apply = () => {
    const value = Number(entry.input.value)
    entry.label.textContent = value.toFixed(2)
    overlay.setParams({ [key]: value })
    document.querySelectorAll('[data-preset]').forEach((button) => button.classList.remove('on'))
  }
  entry.input.addEventListener('input', apply)
  entry.label.textContent = Number(entry.input.value).toFixed(2)
}

document.querySelectorAll('[data-preset]').forEach((button) => {
  button.addEventListener('click', () => {
    overlay.setPreset(button.dataset.preset)
    const params = overlay.getParams()
    for (const [key, entry] of Object.entries(sliders)) {
      entry.input.value = String(params[key])
      entry.label.textContent = Number(params[key]).toFixed(2)
    }
    document.querySelectorAll('[data-preset]').forEach((other) => other.classList.toggle('on', other === button))
  })
})

const effectBoxes = {
  snow: document.getElementById('e-snow'),
  dust: document.getElementById('e-dust'),
  rain: document.getElementById('e-rain'),
  glints: document.getElementById('e-glints'),
  sparks: document.getElementById('e-sparks'),
}
for (const [key, box] of Object.entries(effectBoxes)) {
  box.addEventListener('change', () => overlay.setParams({ effects: { [key]: box.checked } }))
}

document.getElementById('b-gust').addEventListener('click', () => overlay.impulse(1.4))
document.getElementById('b-sparks').addEventListener('click', () => {
  overlay.burst({ x: 1080, y: 400, count: 26, color: '#ffd489', speed: 240 })
})

const maskButton = document.getElementById('b-mask')
maskButton.addEventListener('click', () => {
  maskOn = !maskOn
  overlay.setMask(maskOn ? MASK : [])
  maskButton.textContent = maskOn ? 'Maske aus' : 'Maske an'
  maskButton.classList.toggle('on', !maskOn)
})

const outlineButton = document.getElementById('b-outline')
outlineButton.addEventListener('click', () => {
  outlineOn = !outlineOn
  paintScene(outlineOn)
  outlineButton.classList.toggle('on', outlineOn)
})

window.fxDemo = { overlay, mask: MASK, paintScene }
