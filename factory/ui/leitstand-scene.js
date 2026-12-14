// Die Bühne als Szene, nicht als Formular: Hintergrund, Figuren, Sprechblase.
//
// Warum Canvas: Der DOM-Aufbau der Bühne brachte 1407 Knoten, 52 CSS-Filter
// (23 Porträts mit drop-shadow) und 15 Backdrop-Filter auf den Compositor.
// Gemessen: 10,1 fps bei p50 = 100 ms; dieselbe Seite ohne Bühne 60 fps.
// Ein Filter je Figur ist eine eigene Compositing-Ebene — das ist der Preis,
// den wir hier nicht mehr zahlen. Gezeichnet wird Bild für Bild aus echten
// Daten; nichts in dieser Datei erfindet einen Namen, eine Zahl oder einen
// Satz. Sie bekommt einen Zustand und malt ihn.
import { BUREAU_H } from '/ui/bureau-layout.js'
import { drawGacha, drawHud, roundRect } from '/ui/leitstand-hud.js'

export { RARITY, rarityForLevel } from '/ui/leitstand-hud.js'

const TAU = Math.PI * 2
const FONT_UI = '"Inter", "Segoe UI", system-ui, sans-serif'
const FONT_VN = '"Spectral", "Iowan Old Style", Georgia, serif'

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
  if (lines.length === maxLines) {
    const last = lines[maxLines - 1]
    if (last && wordsJoin(text).length > lines.join(' ').length) {
      let cut = last
      while (cut.length > 1 && ctx.measureText(`${cut}…`).width > maxWidth) cut = cut.slice(0, -1)
      lines[maxLines - 1] = `${cut}…`
    }
  }
  return lines
}

function wordsJoin(text) {
  return String(text || '').split(/\s+/).filter(Boolean).join(' ')
}

// Sprechblase: Typewriter entsteht hier, nicht im DOM. `revealed` ist die Zahl
// der Zeichen, die dieser Frame zeigt.
function drawDialogue(ctx, { width, height, dialogue }) {
  if (!dialogue || !dialogue.text) return
  const pad = Math.round(width * 0.028)
  const boxH = Math.max(104, Math.round(height * 0.235))
  const x = pad
  const y = height - boxH - pad
  const w = width - pad * 2
  const accent = dialogue.accent || '#ffcf5c'

  ctx.save()
  // Weiche Einblendung statt harter Kante.
  const fade = Math.min(1, Math.max(0, (dialogue.ageMs || 0) / 220))
  ctx.globalAlpha = fade

  const grad = ctx.createLinearGradient(0, y, 0, y + boxH)
  grad.addColorStop(0, 'rgba(12, 9, 7, 0.82)')
  grad.addColorStop(1, 'rgba(6, 4, 3, 0.94)')
  roundRect(ctx, x, y, w, boxH, Math.round(boxH * 0.06))
  ctx.fillStyle = grad
  ctx.fill()
  ctx.lineWidth = 1
  ctx.strokeStyle = 'rgba(255, 226, 190, 0.16)'
  ctx.stroke()

  // Namensschild sitzt auf der Kante, wie in einem Visual Novel.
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

  // Text
  const size = Math.max(13, Math.round(boxH * 0.155))
  ctx.font = `400 ${size}px ${FONT_VN}`
  ctx.fillStyle = 'rgba(248, 240, 228, 0.94)'
  ctx.textBaseline = 'top'
  const shown = String(dialogue.text).slice(0, Math.max(0, Math.floor(dialogue.revealed || 0)))
  const lines = wrap(ctx, shown, w - pad * 2.2, 3)
  const lineH = Math.round(size * 1.42)
  lines.forEach((line, index) => ctx.fillText(line, x + pad * 1.1, y + pad * 0.95 + index * lineH))

  // Weiterschalten: kleiner Pfeil, der atmet.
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

// Wer steht wo: eine flache Bühnenreihe statt eines Stapels. Der Sprecher
// bleibt immer sichtbar; bei vielen Agenten treten die anderen zurück, damit
// keine Namensschilder übereinander liegen. Reine Anordnung, keine Daten.
export function layoutFigures(figures = [], width = 800, height = 450, floor = height * 0.62) {
  const list = [...figures]
  if (!list.length) return []
  const speaking = list.find((figure) => figure.speaking) || null
  const maxVisible = width < 500 ? 3 : width < 620 ? 4 : 5
  let visible = list.slice(0, maxVisible)
  if (speaking && !visible.includes(speaking)) {
    visible = [speaking, ...visible.slice(0, maxVisible - 1)]
  }
  visible.sort((left, right) => (left.x || 0) - (right.x || 0))
  const slot = (width * 0.86) / Math.max(1, visible.length)
  const baseH = Math.min(height * 0.36, slot / 0.66)
  return visible.map((figure, index) => {
    const depth = Math.max(0.55, Math.min(1, (figure.y || 300) / BUREAU_H))
    const h = baseH * (0.86 + depth * 0.18) * (figure.scale || 1)
    const natural = height * 0.44 + h * 0.44 + (depth - 0.55) * height * 0.06
    return {
      ...figure,
      x: width * 0.07 + slot * (index + 0.5),
      // Nie hinter die Sprechblase rutschen: das Namensschild muss lesbar
      // bleiben, auch wenn die Bühne kurz ist (Handy im Querformat).
      y: Math.min(natural, floor),
      height: h,
      showPlate: Boolean(figure.speaking),
    }
  })
}

// Eine Figur: Büste, Schatten, Namensschild. Der Ring ist der Akzent der Rolle.
function drawFigure(ctx, figure, width, height) {
  const x = figure.x
  const y = figure.y
  const baseH = figure.height || Math.max(96, height * 0.34) * (figure.scale || 1)
  const speaking = figure.speaking
  const dim = figure.dimmed && !speaking
  const bob = Math.sin((Date.now() / 900) + (figure.phase || 0)) * (speaking ? 2.2 : 1.1)

  ctx.save()
  ctx.globalAlpha = dim ? 0.55 : 1

  // Bodenschatten, perspektivisch.
  ctx.save()
  const shadowR = baseH * 0.24
  const sg = ctx.createRadialGradient(x, y, 0, x, y, shadowR)
  sg.addColorStop(0, 'rgba(0,0,0,0.5)')
  sg.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = sg
  ctx.beginPath()
  ctx.ellipse(x, y, shadowR, shadowR * 0.36, 0, 0, TAU)
  ctx.fill()
  ctx.restore()

  const img = figure.image
  const drawH = baseH
  const drawW = img ? Math.min(baseH * (img.width / Math.max(1, img.height)), baseH * 0.92) : baseH * 0.62
  const top = y - drawH + bob

  if (img) {
    // Kein `shadowBlur` auf dem Bild: Canvas rechnet den Weichzeichner pro
    // Frame neu, und das war der teuerste Posten der Bühne. Der Sprecher
    // bekommt stattdessen ein radiales Licht hinter der Büste — ein
    // Farbverlauf, kein Filter.
    if (speaking) {
      const glowR = drawW * 0.85
      const glow = ctx.createRadialGradient(x, top + drawH * 0.5, glowR * 0.15, x, top + drawH * 0.5, glowR)
      glow.addColorStop(0, 'rgba(255, 196, 120, 0.30)')
      glow.addColorStop(0.6, 'rgba(255, 160, 80, 0.12)')
      glow.addColorStop(1, 'rgba(255, 160, 80, 0)')
      ctx.fillStyle = glow
      ctx.fillRect(x - glowR, top - glowR * 0.2, glowR * 2, drawH + glowR * 0.4)
    }
    ctx.drawImage(img, x - drawW / 2, top, drawW, drawH)
    // Die Büste endet sonst als harte Schnittkante in der Luft. Der untere
    // Rand läuft in den Boden aus, wie ein Lichtkegel, der unten dunkel wird.
    const fadeH = drawH * 0.18
    const fade = ctx.createLinearGradient(0, top + drawH - fadeH, 0, top + drawH)
    fade.addColorStop(0, 'rgba(7,5,4,0)')
    fade.addColorStop(1, 'rgba(7,5,4,0.94)')
    ctx.fillStyle = fade
    ctx.fillRect(x - drawW * 0.62, top + drawH - fadeH, drawW * 1.24, fadeH)
  } else {
    // Ohne Porträt keine Attrappe: eine Silhouette mit dem Rollenbuchstaben.
    ctx.save()
    ctx.fillStyle = 'rgba(24, 17, 12, 0.92)'
    roundRect(ctx, x - drawW / 2, top, drawW, drawH, drawW * 0.28)
    ctx.fill()
    ctx.strokeStyle = figure.accent || 'rgba(255,226,190,0.5)'
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.fillStyle = 'rgba(255,226,190,0.7)'
    ctx.font = `700 ${Math.round(drawW * 0.42)}px ${FONT_UI}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(String(figure.initial || '?').slice(0, 1).toUpperCase(), x, top + drawH * 0.45)
    ctx.textAlign = 'left'
    ctx.restore()
  }

  // Namensschild nur für den Sprecher: fünf Schilder auf einer Reihe lesen
  // sich wie ein Formular, ein Schild wie eine Szene.
  if (!figure.showPlate) { ctx.restore(); return }
  const plateY = y + 6
  ctx.font = `600 ${Math.max(10, Math.round(baseH * 0.11))}px ${FONT_UI}`
  let label = String(figure.name || figure.role || '')
  const maxLabel = width * 0.24
  while (label.length > 2 && ctx.measureText(label + '…').width > maxLabel) label = label.slice(0, -1)
  if (label !== String(figure.name || '')) label += '…'
  const lw = ctx.measureText(label).width
  const plateW = lw + (figure.level ? 46 : 28)
  roundRect(ctx, x - plateW / 2, plateY, plateW, Math.max(16, baseH * 0.15), 4)
  ctx.fillStyle = speaking ? 'rgba(28, 18, 12, 0.95)' : 'rgba(14, 10, 8, 0.82)'
  ctx.fill()
  ctx.strokeStyle = speaking ? (figure.accent || '#ffcf5c') : 'rgba(255,226,190,0.18)'
  ctx.lineWidth = 1
  ctx.stroke()
  ctx.fillStyle = speaking ? '#f8efe0' : 'rgba(248,240,228,0.72)'
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  ctx.fillText(label, x + 2, plateY + Math.max(16, baseH * 0.15) / 2)
  if (figure.level) {
    ctx.font = `600 ${Math.max(8, Math.round(baseH * 0.085))}px ${FONT_UI}`
    ctx.fillStyle = figure.accent || '#ffcf5c'
    ctx.fillText(`Lv ${figure.level}`, x, plateY + Math.max(16, baseH * 0.15) + 8)
  }
  ctx.textAlign = 'left'
  ctx.restore()
}

// Partikel: Staub im Licht. Menge ist begrenzt, damit die Bühne nicht zum
// Effektgewitter wird.
function drawParticles(ctx, { width, height, particles, time }) {
  if (!particles?.length) return
  ctx.save()
  for (const p of particles) {
    const drift = Math.sin(time / 2400 + p.phase) * 12
    const x = p.x * width + drift
    const y = ((p.y - (time / 1000) * p.speed) % 1 + 1) % 1 * height
    ctx.globalAlpha = p.alpha * (0.35 + 0.65 * Math.abs(Math.sin(time / 1600 + p.phase)))
    ctx.fillStyle = p.color
    ctx.beginPath()
    ctx.arc(x, y, p.r, 0, TAU)
    ctx.fill()
  }
  ctx.restore()
}

// Die Szene. Ein Aufruf pro Frame, keine React-Arbeit, kein Layout.
export function drawLeitstand(ctx, state) {
  const { width, height, time = 0, images = {}, scene = null, dialogue = null, hud = null, gacha = null, particles = [], shake = 0, mood = 'warm' } = state
  if (!ctx || !width || !height) return
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, width, height)

  const shift = shake > 0 ? (Math.random() - 0.5) * shake * 14 : 0
  ctx.save()
  ctx.translate(shift, Math.random() * shake * 6 * 0.3)

  // Hintergrund: der echte Raum, beschnitten auf die Fläche.
  const room = images.room
  if (room && room.complete !== false) {
    const scale = Math.max(width / room.width, height / room.height)
    const dw = room.width * scale
    const dh = room.height * scale
    ctx.drawImage(room, (width - dw) / 2, (height - dh) / 2, dw, dh)
  } else {
    const bg = ctx.createLinearGradient(0, 0, 0, height)
    bg.addColorStop(0, mood === 'storm' ? '#141a1f' : '#221710')
    bg.addColorStop(1, '#060403')
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, width, height)
  }

  // Licht und Vignette: warm in der Mitte, dunkel an den Rändern.
  const light = ctx.createRadialGradient(width * 0.5, height * 0.34, 0, width * 0.5, height * 0.34, width * 0.72)
  light.addColorStop(0, mood === 'storm' ? 'rgba(120,160,200,0.10)' : 'rgba(255,186,110,0.14)')
  light.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = light
  ctx.fillRect(0, 0, width, height)
  const vig = ctx.createRadialGradient(width * 0.5, height * 0.5, height * 0.25, width * 0.5, height * 0.5, height * 0.95)
  vig.addColorStop(0, 'rgba(0,0,0,0)')
  vig.addColorStop(1, 'rgba(0,0,0,0.62)')
  ctx.fillStyle = vig
  ctx.fillRect(0, 0, width, height)

  drawParticles(ctx, { width, height, particles, time })

  // Figuren: erst die Zurückgetretenen, der Sprecher zuletzt und damit oben.
  const boxH = Math.max(104, Math.round(height * 0.235))
  const floor = height - boxH - Math.round(width * 0.028) - 22
  const placed = layoutFigures(scene?.figures || [], width, height, floor)
  const ordered = [...placed].sort((a, b) => Number(a.speaking) - Number(b.speaking))
  for (const figure of ordered) {
    drawFigure(ctx, { ...figure, image: images.faces?.[figure.id] || null }, width, height)
  }
  ctx.restore()

  drawHud(ctx, { width, height, hud })
  drawDialogue(ctx, { width, height, dialogue })
  drawGacha(ctx, { width, height, gacha, images })
}

// Nur für Tests: dieselbe Auswahl wie im Bild, ohne Canvas.
export function figureSlots(figures = [], width = 800, height = 450) {
  return layoutFigures(figures, width, height).map((figure) => ({
    id: figure.id,
    x: Math.round(figure.x),
    y: Math.round(figure.y),
    plate: figure.showPlate,
  }))
}
