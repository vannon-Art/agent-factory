// Die Bühne als Szene: Raum mit Tiefe, Figuren mit Pose, Sprechblase.
//
// Warum Canvas: Der DOM-Aufbau brachte 1407 Knoten, 52 CSS-Filter und 15
// Backdrop-Filter auf den Compositor — gemessen 10,1 fps bei p50 100 ms.
// Ein Filter je Figur ist eine eigene Compositing-Ebene. Diese Datei malt
// stattdessen Bild für Bild aus dem Laufzustand; sie erfindet nichts.
import { drawBanner, drawGacha, drawHud, drawSeatChip, drawEscalationConflict, roundRect } from '/ui/leitstand-hud.js'
import { drawBackdrop, drawDesk, drawDoor, drawFloorClutter, drawForeground, parallax, toPx, windowRects } from '/ui/leitstand-room.js'
import { moodOf, poseOf } from '/ui/leitstand-actors.js'

export { RARITY, rarityForLevel } from '/ui/leitstand-hud.js'

const TAU = Math.PI * 2
const FONT_UI = '"Inter", "Segoe UI", system-ui, sans-serif'
const FONT_VN = '"Spectral", "Iowan Old Style", Georgia, serif'

const MOOD_TINT = Object.freeze({
  focus: 'rgba(126, 214, 255, 0.26)',
  hot: 'rgba(255, 120, 70, 0.26)',
  alarm: 'rgba(255, 70, 60, 0.24)',
  warm: 'rgba(255, 196, 120, 0.24)',
  cool: 'rgba(150, 170, 255, 0.20)',
  calm: 'rgba(255, 200, 150, 0.14)',
})

function wrap(ctx, text, maxWidth, maxLines = 4) {
  const words = String(text || '').split(/\s+/).filter(Boolean)
  const lines = []
  let line = ''
  for (const word of words) {
    const next = line ? `${line} ${word}` : word
    if (ctx.measureText(next).width <= maxWidth || !line) line = next
    else {
      lines.push(line)
      line = word
      if (lines.length === maxLines) break
    }
  }
  if (line && lines.length < maxLines) lines.push(line)
  // Ein abgeschnittener Satz endet sichtbar, nicht mitten im Wort.
  const total = lines.join(' ')
  if (total !== String(text || '').trim() && lines.length) {
    const last = lines[lines.length - 1]
    lines[lines.length - 1] = `${last.replace(/[\s,;:]+$/, '')}…`
  }
  return lines
}

function drawDialogue(ctx, { width, height, dialogue }) {
  if (!dialogue || !dialogue.text) return
  const pad = Math.round(width * 0.028)
  const boxH = Math.max(104, Math.round(height * 0.235))
  const x = pad
  const y = height - boxH - pad
  const w = width - pad * 2
  const accent = dialogue.accent || '#ffcf5c'
  const fade = Math.min(1, Math.max(0, (dialogue.ageMs || 0) / 220))

  ctx.save()
  ctx.globalAlpha = fade
  const grad = ctx.createLinearGradient(0, y, 0, y + boxH)
  grad.addColorStop(0, 'rgba(12, 9, 7, 0.82)')
  grad.addColorStop(1, 'rgba(6, 4, 3, 0.94)')
  roundRect(ctx, x, y, w, boxH, Math.round(boxH * 0.06))
  ctx.fillStyle = grad
  ctx.fill()
  ctx.strokeStyle = 'rgba(255, 226, 190, 0.16)'
  ctx.lineWidth = 1
  ctx.stroke()

  const plateH = Math.round(boxH * 0.26)
  ctx.font = `600 ${Math.round(plateH * 0.5)}px ${FONT_UI}`
  const plateW = Math.min(w * 0.62, Math.max(w * 0.24, ctx.measureText(dialogue.name || '').width + 104))
  ctx.save()
  roundRect(ctx, x + pad * 0.5, y - plateH * 0.55, plateW, plateH, plateH * 0.35)
  ctx.fillStyle = 'rgba(18, 12, 9, 0.96)'
  ctx.fill()
  ctx.strokeStyle = accent
  ctx.globalAlpha = fade * 0.75
  ctx.stroke()
  ctx.globalAlpha = fade
  ctx.fillStyle = accent
  ctx.textBaseline = 'middle'
  ctx.fillText(String(dialogue.name || 'Konsole'), x + pad * 0.5 + plateH * 0.4, y - plateH * 0.55 + plateH / 2)
  if (dialogue.level) {
    ctx.font = `600 ${Math.round(plateH * 0.38)}px ${FONT_UI}`
    ctx.fillStyle = 'rgba(255, 226, 190, 0.62)'
    ctx.textAlign = 'right'
    ctx.fillText(`Lv ${dialogue.level}`, x + pad * 0.5 + plateW - plateH * 0.4, y - plateH * 0.55 + plateH / 2)
    ctx.textAlign = 'left'
  }
  ctx.restore()

  const size = Math.max(13, Math.round(boxH * 0.155))
  ctx.font = `400 ${size}px ${FONT_VN}`
  ctx.fillStyle = 'rgba(248, 240, 228, 0.94)'
  ctx.textBaseline = 'top'
  const shown = String(dialogue.text).slice(0, Math.max(0, Math.floor(dialogue.revealed || 0)))
  const lineH = Math.round(size * 1.42)
  wrap(ctx, shown, w - pad * 2.2, 3).forEach((line, index) => {
    ctx.fillText(line, x + pad * 1.1, y + pad * 0.95 + index * lineH)
  })

  if (dialogue.done) {
    const bob = Math.sin(Date.now() / 380) * 2
    ctx.fillStyle = accent
    ctx.globalAlpha = fade * 0.8
    const ax = x + w - pad * 1.4
    const ay = y + boxH - pad * 0.9 + bob
    ctx.beginPath()
    ctx.moveTo(ax - 5, ay - 3)
    ctx.lineTo(ax + 5, ay - 3)
    ctx.lineTo(ax, ay + 5)
    ctx.closePath()
    ctx.fill()
  }
  ctx.restore()
}

// Eine Figur mit Pose. `seated` kürzt die Büste und senkt sie hinter die
// Tischkante; `walk` nimmt den Körper in Bewegung; `failed` lässt ihn hängen.
function drawActor(ctx, actor, { width, height, cam, image, speaking, time, chips }) {
  const depth = actor.layer === 'front' ? 1.15 : 0.9
  const off = parallax(cam, depth)
  const computed = toPx(actor.x, actor.y, width, height)
  const px = Number.isFinite(actor.px) ? actor.px : computed.px
  const py = Number.isFinite(actor.py) ? actor.py : computed.py
  const { pose, seated } = poseOf(actor)
  const mood = moodOf(actor)
  // Die hintere Reihe ist kleiner: das ist die Tiefe, die der flache Aufbau
  // vorher nicht hatte. Der Faktor kommt aus der Platzordnung, nicht aus Zufall.
  const depthScale = actor.layer === 'front' ? 1.05 : 0.72
  const baseH = Number.isFinite(actor.hPx)
    ? actor.hPx
    : Math.max(80, height * 0.30) * (actor.scale || 0.8) * depthScale
  const h = seated ? baseH * 0.82 : baseH
  const bobAmp = pose === 'cheer' ? 5 : pose === 'walk' ? 2.4 : 1.1
  const bobSpeed = pose === 'walk' ? 220 : pose === 'work' ? 700 : 1200
  const bob = Math.sin(time / bobSpeed + actor.phase) * bobAmp
  const tilt = pose === 'work' ? -0.02 : pose === 'failed' ? 0.05 : pose === 'talk' ? 0.01 : 0
  const jitter = pose === 'overload' ? (Math.random() - 0.5) * 2.4 : 0
  const x = px + off.x + jitter
  // Die Sprechblase ist die Unterkante der Bühne. Wer davor steht, wird an
  // ihr gestoppt, statt hinter ihr zu verschwinden.
  const boxH = Math.max(104, Math.round(height * 0.235))
  const floor = height - boxH - Math.round(width * 0.028) - 18
  const y = Math.min(py + off.y, floor)
  // Freisteller sind hoch und schmal, Porträts fast quadratisch. Beide auf
  // dieselbe Höhe zu ziehen macht aus einer Büste einen Riesen.
  const isCut = Boolean(image) && image.height > image.width * 1.15
  const heightFactor = isCut ? 1 : 0.82
  const drawH = h * heightFactor
  const drawW = image ? Math.min(drawH * (image.width / Math.max(1, image.height)), drawH * 0.9) : drawH * 0.6
  const top = y - drawH + bob

  ctx.save()
  ctx.globalAlpha = pose === 'idle' && !speaking ? 0.9 : 1

  // Bodenschatten
  const shadowR = h * 0.22
  const sg = ctx.createRadialGradient(x, y, 0, x, y, shadowR)
  sg.addColorStop(0, 'rgba(0,0,0,0.5)')
  sg.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = sg
  ctx.beginPath()
  ctx.ellipse(x, y, shadowR, shadowR * 0.34, 0, 0, TAU)
  ctx.fill()

  // Stimmung als Licht hinter der Figur, nicht als Farbfilter auf dem Bild.
  if (image && mood !== 'calm') {
    const glowR = drawW * 0.9
    const glow = ctx.createRadialGradient(x, top + h * 0.45, glowR * 0.1, x, top + h * 0.45, glowR)
    glow.addColorStop(0, MOOD_TINT[mood] || MOOD_TINT.calm)
    glow.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = glow
    ctx.fillRect(x - glowR, top - glowR * 0.2, glowR * 2, h + glowR * 0.4)
  }

  if (image) {
    ctx.save()
    ctx.translate(x, top + h)
    ctx.rotate(tilt)
    if (actor.facing < 0) ctx.scale(-1, 1)
    ctx.drawImage(image, -drawW / 2, -drawH, drawW, drawH)
    ctx.restore()
    // Nur Porträts brauchen den Auslauf. Ein Freisteller hat seinen eigenen
    // Abschluss; ein zweiter Verlauf würde ihn in den Boden drücken.
    if (!isCut) {
      const fadeH = drawH * 0.16
      const fade = ctx.createLinearGradient(0, top + drawH - fadeH, 0, top + drawH)
      fade.addColorStop(0, 'rgba(7,5,4,0)')
      fade.addColorStop(1, 'rgba(7,5,4,0.94)')
      ctx.fillStyle = fade
      ctx.fillRect(x - drawW * 0.62, top + drawH - fadeH, drawW * 1.24, fadeH)
    }
  } else {
    ctx.fillStyle = 'rgba(24, 17, 12, 0.92)'
    roundRect(ctx, x - drawW / 2, top, drawW, h, drawW * 0.26)
    ctx.fill()
    ctx.strokeStyle = actor.accent || 'rgba(255,226,190,0.45)'
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.fillStyle = 'rgba(255,226,190,0.7)'
    ctx.font = `700 ${Math.round(drawW * 0.4)}px ${FONT_UI}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(String(actor.name || '?').slice(0, 1).toUpperCase(), x, top + h * 0.42)
    ctx.textAlign = 'left'
  }

  if (!speaking) {
    // Auf schmalen Bühnen stehen die Plätze enger: dort tragen nur die
    // Figuren ein Schild, die gerade etwas tun oder neu sind. Sonst
    // überdecken sich die Schilder und verstecken die Namen.
    const narrow = width < 560
    if (!narrow || actor.activity !== 'idle' || actor.isNew) {
      drawSeatChip(ctx, {
        x, y: y + 4, name: actor.name, roleLabel: actor.roleLabel,
        level: actor.level, progressPct: actor.progressPct, accent: actor.accent,
        occupied: chips,
      })
    }
    if (actor.isNew) {
      ctx.fillStyle = 'rgba(255, 207, 92, 0.9)'
      ctx.font = `700 ${Math.max(9, Math.round(h * 0.07))}px ${FONT_UI}`
      ctx.textAlign = 'center'
      ctx.fillText('NEU', x, top - 8)
      ctx.textAlign = 'left'
    }
    ctx.restore()
    return
  }

  // Namensschild nur für den Sprecher.
  const plateY = y + 4
  ctx.font = `600 ${Math.max(10, Math.round(h * 0.1))}px ${FONT_UI}`
  let label = String(actor.name || actor.role || '')
  const maxLabel = width * (width < 560 ? 0.4 : 0.24)
  while (label.length > 2 && ctx.measureText(label + '…').width > maxLabel) label = label.slice(0, -1)
  const lw = ctx.measureText(label).width
  const plateH = Math.max(16, h * 0.13)
  const plateW = lw + (actor.level ? 44 : 26)
  // Auch das Sprecher-Schild weicht, wenn dort schon ein anderes steht.
  const plate = { x0: x - plateW / 2, x1: x + plateW / 2, y0: plateY, y1: plateY + plateH + 14 }
  if (Array.isArray(chips)) {
    if (chips.some((r) => plate.x0 < r.x1 + 4 && plate.x1 > r.x0 - 4 && plate.y0 < r.y1 && plate.y1 > r.y0)) {
      ctx.restore()
      return
    }
    chips.push(plate)
  }
  roundRect(ctx, x - plateW / 2, plateY, plateW, plateH, 4)
  ctx.fillStyle = 'rgba(28, 18, 12, 0.95)'
  ctx.fill()
  ctx.strokeStyle = actor.accent || '#ffcf5c'
  ctx.lineWidth = 1
  ctx.stroke()
  ctx.fillStyle = '#f8efe0'
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  ctx.fillText(label, x + 2, plateY + plateH / 2)
  if (actor.level) {
    ctx.font = `600 ${Math.max(8, Math.round(h * 0.075))}px ${FONT_UI}`
    ctx.fillStyle = actor.accent || '#ffcf5c'
    ctx.fillText(`Lv ${actor.level}`, x, plateY + plateH + 8)
  }
  ctx.textAlign = 'left'
  ctx.restore()
}

// Staub nur in den Fensterflächen: FX-Layer bleibt maskiert.
function drawWindowDust(ctx, { width, height, particles, time }) {
  if (!particles?.length) return
  const windows = windowRects(width, height)
  ctx.save()
  for (const rect of windows) {
    ctx.save()
    ctx.beginPath()
    ctx.rect(rect.x, rect.y, rect.w, rect.h)
    ctx.clip()
    for (const p of particles) {
      const x = rect.x + ((p.x + Math.sin(time / 2600 + p.phase) * 0.02) % 1) * rect.w
      const y = rect.y + (((p.y - (time / 1000) * p.speed) % 1) + 1) % 1 * rect.h
      ctx.globalAlpha = p.alpha * (0.35 + 0.65 * Math.abs(Math.sin(time / 1600 + p.phase)))
      ctx.fillStyle = p.color
      ctx.beginPath()
      ctx.arc(x, y, p.r, 0, TAU)
      ctx.fill()
    }
    ctx.restore()
  }
  ctx.restore()
}

// Funken am arbeitenden Monitor, ebenfalls maskiert.
function drawMonitorSparks(ctx, { width, height, desks, time }) {
  for (const desk of desks) {
    if (!desk.active) continue
    const { px, py } = toPx(desk.station.x, desk.station.y, width, height)
    const mw = Math.max(40, width * 0.062) * (desk.station.scale || 0.9) * 0.46
    const mh = mw * 0.6
    const mx = px - mw / 2
    const my = py - Math.max(14, height * 0.03) - mh
    ctx.save()
    ctx.beginPath()
    ctx.rect(mx, my, mw, mh)
    ctx.clip()
    for (let i = 0; i < 3; i += 1) {
      const t = (time / 900 + i * 0.37) % 1
      ctx.globalAlpha = (1 - t) * 0.7
      ctx.fillStyle = desk.hot ? 'rgba(255,150,90,0.9)' : 'rgba(150,230,255,0.9)'
      ctx.fillRect(mx + 4 + t * (mw - 10), my + 4 + i * (mh / 4), 6, 1.4)
    }
    ctx.restore()
  }
}

export function drawLeitstand(ctx, state) {
  const {
    width, height, time = 0, cam = { x: 0, y: 0 }, images = {}, actors = [], desks = [],
    dialogue = null, hud = null, gacha = null, particles = [], shake = 0, mood = 'warm',
    speakingRole = '', failures = 0, doorOpen = false, direction = null,
  } = state
  if (!ctx || !width || !height) return
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, width, height)

  const shift = shake > 0 ? (Math.random() - 0.5) * shake * 14 : 0
  ctx.save()
  ctx.translate(shift, Math.random() * shake * 6 * 0.3)

  drawBackdrop(ctx, { width, height, image: images.room, cam, mood })
  drawDoor(ctx, { width, height, cam, open: doorOpen, time })
  drawWindowDust(ctx, { width, height, particles, time })
  drawFloorClutter(ctx, { width, height, failures, cam })

  // Tische hinten zuerst; Figuren danach nach Tiefe sortiert.
  for (const desk of [...desks].sort((a, b) => a.station.y - b.station.y)) {
    drawDesk(ctx, { width, height, station: desk.station, cam, active: desk.active, hot: desk.hot, broken: desk.broken, time })
  }

  const ordered = [...actors].sort((a, b) => a.y - b.y)
  // Keine Figur deckt eine andere. Von hinten nach vorn: jeder Platz prueft
  // seine Box gegen die schon gesetzten Figuren und rueckt zur Seite, bis er
  // frei steht. Zwei Durchgaenge reichen bei sieben Figuren.
  for (const actor of ordered) {
    const { px, py } = toPx(actor.x, actor.y, width, height)
    const depthScale = actor.layer === 'front' ? 1.05 : 0.72
    const h = Math.max(80, height * 0.30) * (actor.scale || 0.8) * depthScale
    actor.px = px
    actor.py = py
    actor.hPx = h
    actor.wPx = h * 0.82
  }
  for (let pass = 0; pass < 2; pass += 1) {
    for (const actor of ordered) {
      for (const other of ordered) {
        if (other === actor || other.y > actor.y) continue
        const need = (actor.wPx + other.wPx) / 2
        const vertical = Math.abs(actor.py - other.py) < (actor.hPx + other.hPx) * 0.62
        if (!vertical) continue
        const dx = actor.px - other.px
        if (Math.abs(dx) < need) actor.px = other.px + (dx >= 0 ? need : -need)
      }
      actor.px = Math.max(actor.wPx / 2, Math.min(width - actor.wPx / 2, actor.px))
    }
  }
  const chips = []
  for (const actor of ordered) {
    const speaking = Boolean(speakingRole) && actor.role === speakingRole
    drawActor(ctx, actor, { width, height, cam, image: images.faces?.[actor.id] || null, speaking, time, chips })
  }

  drawEscalationConflict(ctx, { actors, direction })

  drawMonitorSparks(ctx, { width, height, desks, time })
  drawForeground(ctx, { width, height, cam, time })
  ctx.restore()

  drawHud(ctx, { width, height, hud })
  drawBanner(ctx, { width, height, direction })
  drawDialogue(ctx, { width, height, dialogue })
  drawGacha(ctx, { width, height, gacha, images })
}
