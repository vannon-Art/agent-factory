// Der Raum reagiert. Diese Datei zeichnet, was der Laufzustand bedeutet:
// ein Monitor leuchtet dort, wo gearbeitet wird, Papier liegt herum, wenn
// Jobs gescheitert sind, und die Tür wirft Licht, wenn jemand neu ins Team
// kommt. Alles nur Anzeige — keine eigene Wahrheit.
import { roundRect } from '/ui/leitstand-hud.js'
import { BUREAU_H, BUREAU_STATIONS, BUREAU_W } from '/ui/bureau-layout.js'

const TAU = Math.PI * 2

export function toPx(x, y, width, height) {
  return { px: (x / BUREAU_W) * width, py: (y / BUREAU_H) * height }
}

// Tiefenstaffelung: hinten bewegt sich weniger als vorn. `cam` ist -1..1.
export function parallax(cam, depth) {
  return { x: (cam?.x || 0) * 10 * depth, y: (cam?.y || 0) * 6 * depth }
}

export function drawBackdrop(ctx, { width, height, image, cam, mood }) {
  const off = parallax(cam, 0.35)
  ctx.save()
  ctx.translate(off.x, off.y)
  if (image && image.complete !== false && image.width) {
    const scale = Math.max(width / image.width, height / image.height) * 1.03
    const dw = image.width * scale
    const dh = image.height * scale
    ctx.drawImage(image, (width - dw) / 2, (height - dh) / 2, dw, dh)
  } else {
    const bg = ctx.createLinearGradient(0, 0, 0, height)
    bg.addColorStop(0, mood === 'storm' ? '#151b21' : '#221710')
    bg.addColorStop(1, '#060403')
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, width, height)
  }
  ctx.restore()

  const light = ctx.createRadialGradient(width * 0.5, height * 0.32, 0, width * 0.5, height * 0.32, width * 0.7)
  light.addColorStop(0, mood === 'storm' ? 'rgba(130,165,205,0.10)' : 'rgba(255,186,110,0.13)')
  light.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = light
  ctx.fillRect(0, 0, width, height)
}

// Ein Arbeitsplatz: Tisch, Monitor, Licht. `active` heißt: an diesem Platz
// läuft gerade ein Job. `hot` heißt: mehr als einer.
export function drawDesk(ctx, { width, height, station, cam, active, hot, broken, time = 0 }) {
  const off = parallax(cam, 0.95)
  const { px, py } = toPx(station.x, station.y, width, height)
  const x = px + off.x
  const y = py + off.y
  const w = Math.max(40, width * 0.062) * (station.scale || 0.9)
  const deskH = Math.max(5, height * 0.008)

  ctx.save()
  // Die Möbel stehen im Raumfoto. Eine gezeichnete Platte wäre ein schwarzer
  // Balken mitten im Bild — deshalb nur Monitor und Licht.
  if (station.layer === 'front') {
    // Vordere Plätze bekommen kein Gerät vor die Figur, nur den Lichtfleck.
    if (active) {
      const glow = ctx.createRadialGradient(x, y - deskH, 0, x, y - deskH, w * 0.8)
      glow.addColorStop(0, hot ? 'rgba(255, 138, 88, 0.22)' : 'rgba(126, 214, 255, 0.16)')
      glow.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = glow
      ctx.fillRect(x - w, y - w * 0.8, w * 2, w * 0.9)
    }
    ctx.restore()
    return
  }

  // Monitor: steht auf dem Tisch, Rücken zum Betrachter.
  const mw = w * 0.34
  const mh = mw * 0.6
  const mx = x - mw / 2
  const my = y - deskH - mh - 6
  ctx.fillStyle = 'rgba(8, 7, 6, 0.96)'
  roundRect(ctx, mx, my, mw, mh, 2)
  ctx.fill()
  const screen = ctx.createLinearGradient(mx, my, mx + mw, my + mh)
  if (broken) {
    screen.addColorStop(0, 'rgba(120, 34, 22, 0.9)')
    screen.addColorStop(1, 'rgba(60, 16, 10, 0.9)')
  } else if (active) {
    screen.addColorStop(0, 'rgba(126, 214, 255, 0.92)')
    screen.addColorStop(1, 'rgba(56, 132, 190, 0.9)')
  } else {
    screen.addColorStop(0, 'rgba(38, 46, 52, 0.85)')
    screen.addColorStop(1, 'rgba(22, 26, 30, 0.85)')
  }
  ctx.fillStyle = screen
  roundRect(ctx, mx + 2, my + 2, mw - 4, mh - 4, 1)
  ctx.fill()

  if (active) {
    // Die Lampe über dem Platz: von der Kamera aus sichtbar, auch wenn eine
    // Figur den Monitor verdeckt. Das ist die Reaktion des Raums.
    const lampY = y - height * 0.34
    const lamp = ctx.createRadialGradient(x, lampY, 0, x, lampY, w * 1.5)
    lamp.addColorStop(0, hot ? 'rgba(255, 160, 110, 0.22)' : 'rgba(255, 226, 180, 0.16)')
    lamp.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = lamp
    ctx.fillRect(x - w * 1.5, lampY - w * 0.8, w * 3, w * 1.6)
    ctx.fillStyle = hot ? 'rgba(255, 176, 120, 0.85)' : 'rgba(255, 236, 200, 0.7)'
    ctx.beginPath()
    ctx.ellipse(x, lampY, Math.max(6, w * 0.16), Math.max(3, w * 0.06), 0, 0, TAU)
    ctx.fill()

    // Licht im Raum: der Monitor wirft einen Kegel auf den Tisch.
    const glow = ctx.createRadialGradient(mx + mw / 2, my + mh / 2, 0, mx + mw / 2, my + mh / 2, w * 0.9)
    glow.addColorStop(0, hot ? 'rgba(255, 138, 88, 0.28)' : 'rgba(126, 214, 255, 0.22)')
    glow.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = glow
    ctx.fillRect(x - w, my - h0(height), w * 2, y - my + h0(height))
    // Zeilen laufen über den Schirm; die Menge ist fest, nicht zufällig pro Frame.
    ctx.save()
    ctx.beginPath()
    roundRect(ctx, mx + 2, my + 2, mw - 4, mh - 4, 1)
    ctx.clip()
    ctx.fillStyle = 'rgba(255,255,255,0.22)'
    for (let i = 0; i < 3; i += 1) {
      const lw = (mw - 8) * (0.3 + 0.2 * Math.abs(Math.sin(time / 900 + i)))
      ctx.fillRect(mx + 4, my + 5 + i * (mh * 0.22), lw, 1.4)
    }
    ctx.restore()
  }
  ctx.restore()
}

function h0(height) {
  return height * 0.12
}

// Der Boden: Papier und Kabel, wenn Jobs scheitern. Kein Zufall pro Frame —
// die Zahl kommt aus dem Lauf, die Lage aus dem Index.
export function drawFloorClutter(ctx, { width, height, failures = 0, cam }) {
  if (!failures) return
  const off = parallax(cam, 1.15)
  const count = Math.min(9, failures)
  ctx.save()
  ctx.translate(off.x, off.y)
  for (let i = 0; i < count; i += 1) {
    const x = width * (0.18 + ((i * 0.11) % 0.66)) + ((i * 37) % 23)
    const y = height * (0.66 + ((i * 0.07) % 0.2))
    const w = Math.max(8, width * 0.014)
    const h = w * 0.66
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(((i % 5) - 2) * 0.13)
    ctx.fillStyle = 'rgba(226, 214, 190, 0.55)'
    roundRect(ctx, -w / 2, -h / 2, w, h, 1)
    ctx.fill()
    ctx.fillStyle = 'rgba(120, 108, 92, 0.5)'
    ctx.fillRect(-w * 0.3, -h * 0.1, w * 0.6, 1)
    ctx.restore()
  }
  ctx.restore()
}

// Vordergrund: Tischkante und Kabel ziehen schneller als der Raum. Das ist
// die Tiefe, die der flache Aufbau vorher nicht hatte.
export function drawForeground(ctx, { width, height, cam, time = 0 }) {
  const off = parallax(cam, 1.5)
  ctx.save()
  ctx.translate(off.x, off.y)
  const edgeY = height * 0.9
  const grad = ctx.createLinearGradient(0, edgeY - height * 0.06, 0, height)
  grad.addColorStop(0, 'rgba(6, 5, 4, 0)')
  grad.addColorStop(1, 'rgba(4, 3, 2, 0.95)')
  ctx.fillStyle = grad
  ctx.fillRect(0, edgeY - height * 0.06, width, height * 0.16)

  // Zwei Kabel, die sich langsam bewegen: Masse im Vordergrund.
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.55)'
  ctx.lineWidth = Math.max(2, width * 0.0025)
  for (let i = 0; i < 2; i += 1) {
    const y0 = edgeY + height * (0.03 + i * 0.04)
    ctx.beginPath()
    ctx.moveTo(-10, y0)
    for (let s = 0; s <= 6; s += 1) {
      const x = (width / 6) * s
      const wob = Math.sin(time / 2600 + s + i * 1.7) * height * 0.008
      ctx.lineTo(x, y0 + wob)
    }
    ctx.stroke()
  }
  ctx.restore()
}

// Tür: Licht, wenn in der letzten Minute ein Agent dazukam. Echte
// `createdAt`-Zeit aus /api/status, kein Dauerlicht.
export function drawDoor(ctx, { width, height, cam, open, time = 0 }) {
  const off = parallax(cam, 0.8)
  const x = width * 0.045 + off.x
  const y = height * 0.2 + off.y
  const w = width * 0.035
  const h = height * 0.24
  ctx.save()
  ctx.fillStyle = 'rgba(10, 8, 6, 0.85)'
  roundRect(ctx, x, y, w, h, 2)
  ctx.fill()
  if (!open) { ctx.restore(); return }
  const glow = ctx.createLinearGradient(x + w, y, x + w + width * 0.1, y + h)
  glow.addColorStop(0, 'rgba(255, 198, 120, 0.30)')
  glow.addColorStop(1, 'rgba(255, 198, 120, 0)')
  ctx.fillStyle = glow
  ctx.beginPath()
  ctx.moveTo(x + w, y)
  ctx.lineTo(x + w + width * 0.1, y - h * 0.05)
  ctx.lineTo(x + w + width * 0.1, y + h * 1.1)
  ctx.lineTo(x + w, y + h)
  ctx.closePath()
  ctx.fill()
  ctx.globalAlpha = 0.35 + 0.15 * Math.sin(time / 700)
  ctx.fillStyle = 'rgba(255, 220, 160, 0.5)'
  ctx.fillRect(x + w - 2, y + 2, 2, h - 4)
  ctx.restore()
}

// Fensterflächen: hier darf FX liegen, ohne den Raum zu fluten.
export function windowRects(width, height) {
  return [
    { x: width * 0.3, y: height * 0.12, w: width * 0.3, h: height * 0.3 },
    { x: width * 0.62, y: height * 0.14, w: width * 0.24, h: height * 0.26 },
  ]
}

export function stationColor(station) {
  return station?.layer === 'front' ? 'front' : 'back'
}

export const ROOM_STATIONS = BUREAU_STATIONS
export { TAU }
