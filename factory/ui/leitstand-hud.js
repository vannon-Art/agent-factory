// Kopf und Karte der Bühne: Rang, Stufe, Erfahrung, Ziehung.
// Diese Datei kennt nur Zahlen, die ihr die Laufzeit gibt (/api/progression,
// /api/guild, /api/agents). Sie erfindet keine Stufe und keine Seltenheit.
const FONT_UI = '"Inter", "Segoe UI", system-ui, sans-serif'

export const RARITY = Object.freeze({
  common: Object.freeze({ id: 'common', label: 'gewöhnlich', color: '#b9b2a4', glow: 'rgba(185,178,164,0.35)' }),
  rare: Object.freeze({ id: 'rare', label: 'selten', color: '#63c7ff', glow: 'rgba(99,199,255,0.4)' }),
  epic: Object.freeze({ id: 'epic', label: 'episch', color: '#c08bff', glow: 'rgba(192,139,255,0.45)' }),
  legend: Object.freeze({ id: 'legend', label: 'legendär', color: '#ffcf5c', glow: 'rgba(255,207,92,0.5)' }),
})

// Seltenheit ist keine Deko-Zahl: sie kommt aus dem echten Level der Rolle.
// Ohne Level gibt es kein Upgrade, also `common`.
export function rarityForLevel(level) {
  const value = Number(level) || 1
  if (value >= 7) return RARITY.legend
  if (value >= 5) return RARITY.epic
  if (value >= 3) return RARITY.rare
  return RARITY.common
}

export function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + w, y, x + w, y + h, radius)
  ctx.arcTo(x + w, y + h, x, y + h, radius)
  ctx.arcTo(x, y + h, x, y, radius)
  ctx.arcTo(x, y, x + w, y, radius)
  ctx.closePath()
}

export function shorten(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text
  let cut = text
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > maxWidth) cut = cut.slice(0, -1)
  return `${cut.trim()}…`
}

// Idle-RPG-Kopf: Rang der Gilde, Level, Erfahrung, Team. Der Balken läuft weich
// auf den echten Wert; er zeigt nie mehr, als /api/progression hergibt.
export function drawHud(ctx, { width, height, hud }) {
  if (!hud) return
  const pad = Math.round(width * 0.018)
  // Der Umschalter der Bühne liegt oben; der Kopf beginnt darunter.
  const top = Math.round(Math.min(46, height * 0.1)) + pad
  const w = Math.min(Math.round(width * 0.46), 420)
  const h = Math.round(Math.min(112, height * 0.17))
  ctx.save()
  roundRect(ctx, pad, top, w, h, 10)
  ctx.fillStyle = 'rgba(10, 7, 5, 0.72)'
  ctx.fill()
  ctx.strokeStyle = 'rgba(255, 226, 190, 0.12)'
  ctx.lineWidth = 1
  ctx.stroke()

  const rank = hud.rank || '—'
  const level = hud.level || 1
  ctx.textBaseline = 'top'
  ctx.font = `600 ${Math.round(h * 0.15)}px ${FONT_UI}`
  ctx.fillStyle = 'rgba(255, 226, 190, 0.6)'
  ctx.fillText('GILDE', pad + 12, top + 10)
  ctx.font = `700 ${Math.round(h * 0.22)}px ${FONT_UI}`
  ctx.fillStyle = '#f6ead6'
  ctx.fillText(`Rang ${rank}`, pad + 12, top + 10 + h * 0.17)

  ctx.font = `600 ${Math.round(h * 0.15)}px ${FONT_UI}`
  ctx.fillStyle = 'rgba(255, 226, 190, 0.6)'
  ctx.textAlign = 'right'
  ctx.fillText(`Stufe ${level}`, pad + w - 12, top + 10)
  ctx.textAlign = 'left'

  const barX = pad + 12
  const barY = top + h * 0.62
  const barW = w - 24
  const barH = Math.max(8, Math.round(h * 0.11))
  roundRect(ctx, barX, barY, barW, barH, barH / 2)
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)'
  ctx.fill()
  const pct = Math.max(0, Math.min(1, hud.xpShown ?? 0))
  if (pct > 0.001) {
    const grad = ctx.createLinearGradient(barX, 0, barX + barW, 0)
    grad.addColorStop(0, '#ff9d3d')
    grad.addColorStop(1, '#ffd75e')
    roundRect(ctx, barX, barY, Math.max(barH, barW * pct), barH, barH / 2)
    ctx.fillStyle = grad
    ctx.fill()
    // Glanz läuft langsam über den Balken; kein Flackern.
    const shine = ((Date.now() / 2600) % 1) * (barW + 80) - 40
    ctx.save()
    ctx.beginPath()
    roundRect(ctx, barX, barY, barW, barH, barH / 2)
    ctx.clip()
    const sg = ctx.createLinearGradient(barX + shine, 0, barX + shine + 40, 0)
    sg.addColorStop(0, 'rgba(255,255,255,0)')
    sg.addColorStop(0.5, 'rgba(255,255,255,0.28)')
    sg.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = sg
    ctx.fillRect(barX, barY, barW, barH)
    ctx.restore()
  }
  ctx.font = `500 ${Math.round(h * 0.14)}px ${FONT_UI}`
  ctx.fillStyle = 'rgba(248, 240, 228, 0.78)'
  const xpLabel = `${hud.xp ?? 0} / ${hud.xpMax ?? 0} EP`
  const teamLabel = `Team ${hud.teamSize ?? 0}/${hud.teamTarget ?? 0}`
  ctx.fillText(xpLabel, barX, barY + barH + 6)
  // Auf schmalen Bühnen kollidieren die zwei Zahlen. Dann bleibt die
  // Erfahrung stehen; die Teamgröße steht ohnehin im Kopf der Bühne.
  if (ctx.measureText(xpLabel).width + ctx.measureText(teamLabel).width + 16 < barW) {
    ctx.textAlign = 'right'
    ctx.fillText(teamLabel, barX + barW, barY + barH + 6)
    ctx.textAlign = 'left'
  }
  ctx.restore()
}

// Regie-Banner: sagt in einem Satz, was gerade passiert. Die Phase kommt aus
// echten Zeitstempeln, nicht aus einem Skript.
export function drawBanner(ctx, { width, height, direction }) {
  if (!direction || direction.phase === 'idle') return
  const tone = {
    focus: '#7ed6ff', alarm: '#ff7a5c', warm: '#ffcf5c', cool: '#9fb4ff', calm: '#c9c2b4',
  }[direction.tone] || '#c9c2b4'
  const w = Math.min(width * 0.62, 620)
  const h = Math.max(38, Math.min(58, height * 0.075))
  const x = (width - w) / 2
  const y = Math.max(56, height * 0.055)
  ctx.save()
  roundRect(ctx, x, y, w, h, h * 0.35)
  ctx.fillStyle = 'rgba(10, 7, 5, 0.78)'
  ctx.fill()
  ctx.strokeStyle = tone
  ctx.globalAlpha = 0.5
  ctx.lineWidth = 1
  ctx.stroke()
  ctx.globalAlpha = 1
  // Ein Punkt in der Farbe der Phase; kein Blinken, nur ruhiges Atmen.
  ctx.fillStyle = tone
  ctx.beginPath()
  ctx.arc(x + h * 0.5, y + h / 2, h * 0.1, 0, Math.PI * 2)
  ctx.fill()
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#f8efe0'
  ctx.font = `600 ${Math.max(11, Math.round(h * 0.3))}px ${FONT_UI}`
  ctx.fillText(String(direction.label || ''), x + h * 0.85, y + h * 0.38)
  ctx.fillStyle = 'rgba(248, 240, 228, 0.62)'
  ctx.font = `400 ${Math.max(9, Math.round(h * 0.24))}px ${FONT_UI}`
  ctx.fillText(String(direction.detail || ''), x + h * 0.85, y + h * 0.68)
  ctx.restore()
}

// Sitzplatz-Info: Klasse und Stufe an jeder Figur, plus Erfahrungsbogen.
// Alle Zahlen kommen aus /api/progression, `progressPct` ist der echte Anteil.
export function drawSeatChip(ctx, { x, y, name, roleLabel, level, progressPct, accent, occupied }) {
  const label = [roleLabel || name, level ? `Lv ${level}` : ''].filter(Boolean).join(' · ')
  if (!label) return null
  ctx.save()
  ctx.font = `600 ${10}px ${FONT_UI}`
  const w = ctx.measureText(label).width + 16
  // Kein Schild über einem anderen: wer zuerst steht, behält seinen Platz.
  const rect = { x0: x - w / 2, x1: x + w / 2, y0: y - 2, y1: y + 22 }
  if (Array.isArray(occupied)) {
    const clash = occupied.some((r) => rect.x0 < r.x1 + 4 && rect.x1 > r.x0 - 4 && rect.y0 < r.y1 && rect.y1 > r.y0)
    if (clash) {
      ctx.restore()
      return null
    }
    occupied.push(rect)
  }
  roundRect(ctx, x - w / 2, y, w, 16, 4)
  ctx.fillStyle = 'rgba(12, 9, 7, 0.82)'
  ctx.fill()
  ctx.strokeStyle = 'rgba(255, 226, 190, 0.16)'
  ctx.lineWidth = 1
  ctx.stroke()
  ctx.fillStyle = 'rgba(248, 240, 228, 0.86)'
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  ctx.fillText(label, x, y + 8)
  ctx.textAlign = 'left'
  // Erfahrungsbogen unter dem Schild: Länge ist der echte Anteil.
  const pct = Math.max(0, Math.min(1, Number(progressPct) || 0))
  if (pct > 0.001) {
    ctx.strokeStyle = accent || '#ffcf5c'
    ctx.globalAlpha = 0.75
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(x - w / 2, y + 18)
    ctx.lineTo(x - w / 2 + w * pct, y + 18)
    ctx.stroke()
  }
  ctx.restore()
  return rect
}

// Zwei Zeilen fuer den Hinweis am gesperrten Sitz. Der Text nennt Rolle und
// fehlenden Zaehler; abgeschnitten wird erst nach dem Umbruch.
function wrapTwoLines(ctx, text, maxWidth) {
  const words = String(text || '').split(/\s+/).filter(Boolean)
  const lines = []
  let line = ''
  for (const word of words) {
    const next = line ? `${line} ${word}` : word
    if (ctx.measureText(next).width <= maxWidth || !line) {
      line = next
      continue
    }
    lines.push(line)
    line = word
  }
  if (line) lines.push(line)
  return lines.slice(0, 2)
}

// Ein gesperrter Sitz: Schloss, Rolle und der fehlende Zaehler. Kein Gesicht,
// das zu einer anderen Figur gehoeren wuerde.
function drawLockedCard(ctx, { card, cardW, cardH }) {
  const lockW = cardW * 0.2
  const lockH = lockW * 0.78
  const lockY = -cardH * 0.08
  ctx.save()
  ctx.strokeStyle = '#8d8578'
  ctx.fillStyle = 'rgba(141,133,120,0.16)'
  ctx.lineWidth = Math.max(2, lockW * 0.09)
  ctx.beginPath()
  ctx.arc(0, lockY, lockW * 0.3, Math.PI, 0)
  ctx.stroke()
  roundRect(ctx, -lockW / 2, lockY, lockW, lockH, 7)
  ctx.fill()
  ctx.stroke()
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  ctx.font = `500 ${Math.round(cardW * 0.055)}px ${FONT_UI}`
  ctx.fillStyle = 'rgba(255,226,190,0.58)'
  ctx.fillText('Sitz', 0, lockY + lockH + 18)
  ctx.font = `700 ${Math.round(cardW * 0.105)}px ${FONT_UI}`
  ctx.fillStyle = '#f8efe0'
  ctx.fillText(shorten(ctx, String(card.roleLabel || card.role || ''), cardW * 0.84), 0, lockY + lockH + 38)
  ctx.font = `600 ${Math.round(cardW * 0.088)}px ${FONT_UI}`
  ctx.fillStyle = '#8d8578'
  ctx.fillText(shorten(ctx, String(card.name || ''), cardW * 0.84), 0, lockY + lockH + 66)
  ctx.font = `500 ${Math.round(cardW * 0.05)}px ${FONT_UI}`
  ctx.fillStyle = 'rgba(248,240,228,0.52)'
  const hintLines = wrapTwoLines(ctx, card.hint || '', cardW * 0.86)
  hintLines.forEach((line, index) => {
    ctx.fillText(line, 0, lockY + lockH + 96 + index * Math.round(cardW * 0.062))
  })
  ctx.fillStyle = 'rgba(248,240,228,0.42)'
  ctx.fillText(shorten(ctx, String(card.note || ''), cardW * 0.86), 0, cardH / 2 - Math.round(cardW * 0.09))
  ctx.restore()
}

// Eine Ziehung: Karte mit Seltenheit, Porträt und Klappe. Rolle, Name und
// Stufe stehen vorher fest und werden nur aufgedeckt.
export function drawGacha(ctx, { width, height, gacha, images = {} }) {
  const card = gacha?.card
  if (!card) return
  const rarity = card.rarity || RARITY.common
  const t = Math.min(1, Math.max(0, (gacha.ageMs || 0) / (gacha.durationMs || 900)))
  const ease = 1 - Math.pow(1 - t, 3)
  const flip = gacha.phase === 'reveal' ? Math.min(1, t * 1.6) : 0
  const cardW = Math.min(width * 0.42, 260)
  const cardH = cardW * 1.42
  const cx = width / 2
  const cy = height * 0.44
  const scaleX = Math.abs(Math.cos(Math.PI * (1 - flip)))

  ctx.save()
  ctx.globalAlpha = 0.86 * Math.min(1, (gacha.ageMs || 0) / 160)
  ctx.fillStyle = 'rgba(4, 3, 2, 0.72)'
  ctx.fillRect(0, 0, width, height)
  ctx.globalAlpha = 1

  ctx.translate(cx, cy - (1 - ease) * 40)
  ctx.scale(Math.max(0.02, scaleX), 1)
  roundRect(ctx, -cardW / 2, -cardH / 2, cardW, cardH, 14)
  const bg = ctx.createLinearGradient(0, -cardH / 2, 0, cardH / 2)
  bg.addColorStop(0, 'rgba(26, 18, 13, 0.98)')
  bg.addColorStop(1, 'rgba(10, 7, 5, 0.99)')
  ctx.fillStyle = bg
  ctx.fill()
  const locked = !!card.locked
  ctx.lineWidth = 2
  ctx.strokeStyle = locked ? 'rgba(141,133,120,0.55)' : rarity.color
  ctx.shadowColor = locked ? 'rgba(0,0,0,0)' : rarity.glow
  ctx.shadowBlur = locked ? 0 : 28
  ctx.stroke()
  ctx.shadowBlur = 0

  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  ctx.font = `700 ${Math.round(cardW * 0.075)}px ${FONT_UI}`
  ctx.fillStyle = locked ? '#8d8578' : rarity.color
  ctx.fillText(locked ? 'GESPERRT' : rarity.label.toUpperCase(), 0, -cardH / 2 + 13)

  // Gesperrter Sitz: kein Portraet, kein Name einer fremden Figur. Das Schloss
  // und der genannte Zaehler sagen, was fehlt.
  if (locked) {
    drawLockedCard(ctx, { card, cardW, cardH })
    ctx.restore()
    return
  }

  // Porträt: das Gesicht der Rolle, kein Platzhalter. Fehlt es, bleibt die
  // Fläche leer statt ein fremdes Gesicht zu zeigen.
  const face = images.gachaFace
  const faceW = cardW * 0.62
  const faceH = cardH * 0.44
  const faceY = -cardH / 2 + cardH * 0.13
  ctx.save()
  roundRect(ctx, -faceW / 2, faceY, faceW, faceH, 10)
  ctx.clip()
  ctx.fillStyle = 'rgba(255,226,190,0.05)'
  ctx.fillRect(-faceW / 2, faceY, faceW, faceH)
  if (face && face.complete !== false && face.width) {
    const scale = Math.max(faceW / face.width, faceH / face.height)
    const dw = face.width * scale
    const dh = face.height * scale
    ctx.drawImage(face, -dw / 2, faceY + (faceH - dh) / 2, dw, dh)
    const fade = ctx.createLinearGradient(0, faceY + faceH * 0.7, 0, faceY + faceH)
    fade.addColorStop(0, 'rgba(12,8,6,0)')
    fade.addColorStop(1, 'rgba(12,8,6,0.96)')
    ctx.fillStyle = fade
    ctx.fillRect(-faceW / 2, faceY + faceH * 0.7, faceW, faceH * 0.3)
  }
  ctx.restore()
  ctx.strokeStyle = 'rgba(255,226,190,0.16)'
  ctx.lineWidth = 1
  roundRect(ctx, -faceW / 2, faceY, faceW, faceH, 10)
  ctx.stroke()

  ctx.font = `500 ${Math.round(cardW * 0.055)}px ${FONT_UI}`
  ctx.fillStyle = 'rgba(255,226,190,0.58)'
  ctx.fillText('Rolle', 0, faceY + faceH + 14)
  ctx.font = `700 ${Math.round(cardW * 0.105)}px ${FONT_UI}`
  ctx.fillStyle = '#f8efe0'
  ctx.fillText(shorten(ctx, String(card.roleLabel || card.role || ''), cardW * 0.84), 0, faceY + faceH + 34)
  ctx.font = `600 ${Math.round(cardW * 0.088)}px ${FONT_UI}`
  ctx.fillStyle = rarity.color
  ctx.fillText(shorten(ctx, String(card.name || ''), cardW * 0.84), 0, faceY + faceH + 62)
  ctx.font = `500 ${Math.round(cardW * 0.062)}px ${FONT_UI}`
  ctx.fillStyle = 'rgba(248,240,228,0.72)'
  ctx.fillText(`Stufe ${card.level || 1}`, 0, faceY + faceH + 92)
  ctx.fillStyle = 'rgba(248,240,228,0.5)'
  ctx.font = `500 ${Math.round(cardW * 0.05)}px ${FONT_UI}`
  ctx.fillText(shorten(ctx, String(card.note || ''), cardW * 0.86), 0, cardH / 2 - Math.round(cardW * 0.09))
  ctx.textAlign = 'left'
  ctx.restore()
}

// Eskalation: Konfliktlinie zwischen den beteiligten Figuren. Nur aus der
// echten Phase, keine erfundene Dramaturgie.
export function drawEscalationConflict(ctx, { actors = [], direction = null } = {}) {
  if (!direction || direction.phase !== 'escalation') return
  const roles = Array.isArray(direction.conflictRoles) ? direction.conflictRoles : []
  const involved = actors.filter((actor) => roles.includes(actor.role))
  if (involved.length < 2) return
  ctx.save()
  ctx.strokeStyle = '#ff7a5c'
  ctx.lineWidth = 2
  ctx.setLineDash([6, 4])
  ctx.beginPath()
  ctx.moveTo(involved[0].px, involved[0].py - involved[0].hPx * 0.5)
  ctx.lineTo(involved[1].px, involved[1].py - involved[1].hPx * 0.5)
  ctx.stroke()
  ctx.setLineDash([])
  const mx = (involved[0].px + involved[1].px) / 2
  const my = (involved[0].py + involved[1].py) / 2 - (involved[0].hPx + involved[1].hPx) * 0.3
  ctx.fillStyle = 'rgba(10, 7, 5, 0.82)'
  roundRect(ctx, mx - 46, my - 14, 92, 24, 6)
  ctx.fill()
  ctx.strokeStyle = '#ff7a5c'
  ctx.lineWidth = 1
  ctx.stroke()
  ctx.fillStyle = '#ff7a5c'
  ctx.font = `700 11px ${FONT_UI}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('Konflikt', mx, my - 1)
  ctx.restore()
}
