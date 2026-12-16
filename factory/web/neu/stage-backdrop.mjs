// Raumplatte der Bühne: einmal in ein Offscreen-Canvas gemalt, pro Frame nur
// kopiert. Aus StageCanvas ausgelagert (eine Verantwortung, LOC-Grenze).
// Ohne Bild bleibt der Farbverlauf: neutrale Darstellung statt erfundener Raum.
const backdrop = { image: null, ready: false }
if (typeof Image !== 'undefined' && !backdrop.image) {
  backdrop.image = new Image()
  backdrop.image.decoding = 'async'
  backdrop.image.onload = () => { backdrop.ready = true }
  backdrop.image.src = '/ui/backdrop-desk-night.jpg'
}

export function buildBackdrop(width, height) {
  const off = document.createElement('canvas')
  off.width = Math.max(1, Math.round(width))
  off.height = Math.max(1, Math.round(height))
  const c = off.getContext('2d')
  const sky = c.createLinearGradient(0, 0, 0, height)
  sky.addColorStop(0, '#2a1c12')
  sky.addColorStop(0.55, '#1c120a')
  sky.addColorStop(1, '#0d0805')
  c.fillStyle = sky
  c.fillRect(0, 0, width, height)
  if (backdrop.ready) {
    const image = backdrop.image
    const scale = Math.max(width / image.width, height / image.height) * 1.12
    const drawW = image.width * scale
    const drawH = image.height * scale
    c.save()
    c.globalAlpha = 0.66
    c.drawImage(image, (width - drawW) / 2, (height - drawH) / 2 - 10, drawW, drawH)
    c.restore()
    const warm = c.createRadialGradient(width * 0.52, height * 0.4, 10, width * 0.52, height * 0.4, height * 0.75)
    warm.addColorStop(0, 'rgba(255, 174, 130, 0.16)')
    warm.addColorStop(0.5, 'rgba(220, 255, 74, 0.04)')
    warm.addColorStop(1, 'rgba(13, 8, 5, 0.55)')
    c.fillStyle = warm
    c.fillRect(0, 0, width, height)
  }
  const floor = c.createLinearGradient(0, height * 0.58, 0, height)
  floor.addColorStop(0, 'rgba(194, 155, 255, 0.05)')
  floor.addColorStop(0.7, 'rgba(35, 23, 16, 0.7)')
  floor.addColorStop(1, 'rgba(13, 8, 5, 0.95)')
  c.fillStyle = floor
  c.fillRect(0, height * 0.58, width, height * 0.42)
  return { canvas: off, width, height, hasImage: backdrop.ready }
}

export function drawBackdrop(ctx, state, width, height, par) {
  const stale = state.backdrop && backdrop.ready && !state.backdrop.hasImage
  if (!state.backdrop || stale || state.backdrop.width !== width || state.backdrop.height !== height) {
    state.backdrop = buildBackdrop(width, height)
  }
  // Vollständig löschen, dann Platte deckungsgleich zeichnen. Ohne das
  // Löschen bleiben alte Frames als Geister stehen (kaputter TV): die
  // Platte ist deckend, aber der Parallax-Versatz ließ Ränder offen.
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  ctx.restore()
  ctx.drawImage(state.backdrop.canvas, 0, 0, width, height)
  // Sturm bei Blockade: kuehle Abdunklung + Regenstreifen mit der
  // Szenenzeit (deterministisch je Index, kein Zufallsflicker).
  if (state.storm) {
    const g = ctx.createLinearGradient(0, 0, 0, height)
    g.addColorStop(0, 'rgba(16,22,38,.5)')
    g.addColorStop(1, 'rgba(10,14,24,.35)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, width, height)
    ctx.strokeStyle = 'rgba(180,200,230,.28)'
    ctx.lineWidth = 1
    ctx.beginPath()
    const t = state.time || 0
    for (let i = 0; i < 28; i += 1) {
      const x = (i * 97) % Math.max(1, width)
      const y = ((i * 61) % Math.max(1, height) + t * 140 + i * 13) % Math.max(1, height)
      ctx.moveTo(x, y)
      ctx.lineTo(x - 3, y + 12)
    }
    ctx.stroke()
  }
}
