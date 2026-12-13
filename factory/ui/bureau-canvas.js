// Boden und Licht als Canvas-2D. Reine Zeichenfunktion: keine React-Hooks,
// keine Runtime. Der DOM behält Figuren und Bedienelemente; Canvas übernimmt
// nur, was als Fläche und Perspektive wirklich davon profitiert.
import { BUREAU_H, BUREAU_W } from '/ui/bureau-layout.js'

export const FLOOR_TOP = 0.59

function ellipse(ctx, x, y, rx, ry, fill) {
  ctx.beginPath()
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
  ctx.fillStyle = fill
  ctx.fill()
}

export function drawBureauFloor(ctx, { width, height, scene, positions = {}, time = 0 }) {
  if (!ctx || !width || !height) return
  ctx.clearRect(0, 0, width, height)
  const top = height * FLOOR_TOP
  const floorH = height - top
  const worldW = scene?.width || BUREAU_W
  const worldH = scene?.height || BUREAU_H

  const base = ctx.createLinearGradient(0, top, 0, height)
  base.addColorStop(0, '#1d130d')
  base.addColorStop(0.45, '#130c08')
  base.addColorStop(1, '#070402')
  ctx.fillStyle = base
  ctx.fillRect(0, top, width, floorH)

  // Perspektivlinien auf einen Fluchtpunkt. Das ist der Unterschied zwischen
  // einem Farbverlauf und einem Boden.
  const vx = width * 0.5
  const vy = height * 0.56
  ctx.save()
  ctx.strokeStyle = 'rgba(255, 226, 190, 0.055)'
  ctx.lineWidth = Math.max(1, width / 1400)
  for (let i = -8; i <= 8; i += 1) {
    const x = vx + i * width * 0.11
    ctx.beginPath()
    ctx.moveTo(vx, vy)
    ctx.lineTo(x, height)
    ctx.stroke()
  }
  for (let i = 1; i <= 7; i += 1) {
    const t = i / 7
    const y = top + floorH * (t * t)
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(width, y)
    ctx.stroke()
  }
  ctx.restore()

  // Lichtinseln der Räume. Kein zweiter Grundriss, nur Licht auf dem Boden.
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  for (const room of scene?.zones || []) {
    const cx = ((room.x + room.w / 2) / worldW) * width
    const cy = ((room.y + room.h * 0.82) / worldH) * height
    const rx = (room.w / worldW) * width * 0.52
    const ry = Math.max(18, (room.h / worldH) * height * 0.22)
    const warm = room.kind === 'wall' ? 'rgba(90, 190, 255, 0.10)' : room.kind === 'lounge' ? 'rgba(255, 120, 120, 0.09)' : 'rgba(255, 172, 96, 0.10)'
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(rx, ry))
    grad.addColorStop(0, warm)
    grad.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = grad
    ctx.beginPath()
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()

  // Teppich in der Lounge.
  const social = (scene?.zones || []).find((room) => room.id === 'social')
  if (social) {
    const cx = ((social.x + social.w / 2) / worldW) * width
    const cy = ((social.y + social.h * 0.78) / worldH) * height
    ellipse(ctx, cx, cy, (social.w / worldW) * width * 0.46, (social.h / worldH) * height * 0.3, 'rgba(92, 32, 30, 0.28)')
    ctx.strokeStyle = 'rgba(255, 170, 120, 0.08)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.ellipse(cx, cy, (social.w / worldW) * width * 0.46, (social.h / worldH) * height * 0.3, 0, 0, Math.PI * 2)
    ctx.stroke()
  }

  // Schatten unter den Figuren. Die Tiefe kommt aus der Platzposition, nicht
  // aus einem festen CSS-Schatten an jeder Figur.
  for (const agent of scene?.agents || []) {
    const pos = positions?.[agent.id] || agent
    const x = (pos.x / worldW) * width
    const y = (pos.y / worldH) * height
    const rx = Math.max(10, (agent.desk ? agent.desk.w : 70) / worldW * width * 0.34)
    ellipse(ctx, x, y, rx, Math.max(3, rx * 0.22), 'rgba(0, 0, 0, 0.38)')
  }

  // Ganz leichte Bewegung im Licht, kein Flackern.
  const pulse = 0.5 + 0.5 * Math.sin(time / 4200)
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  const glow = ctx.createRadialGradient(width * 0.5, top, 0, width * 0.5, top, width * 0.55)
  glow.addColorStop(0, `rgba(255, 170, 90, ${0.035 + pulse * 0.02})`)
  glow.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, top, width, floorH)
  ctx.restore()
}
