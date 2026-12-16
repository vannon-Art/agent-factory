// Zeichen-Schicht der Bühne: Kanten, Knoten, Pakete, Partikel, Vignette.
// Aus StageCanvas ausgelagert (eine Verantwortung, LOC-Grenze). Reine
// Canvas-Operationen auf dem übergebenen Kontext — kein React, kein DOM
// außer den Bild-Caches aus portraits.js. Bewegung nur aus Ereignissen:
// Tick-Ring nach Poll, Fluss nur bei echtem Datenfluss, Schleifen nur mit
// echtem Zustand (laeuft/wartet/blockiert). Figuren sind runde Porträts
// (keine Ganzkörper im Graph); Ganzkörper bleiben Charakterblättern vorbehalten.
import { byDepth, depthScale, elapsedOf } from './stage-graph.mjs'
import { emotionCache } from './portraits.js'
import { imageReady, stateAsset } from './assets.js'
import { accentFor } from '../../ui/cast.js'
import { IDLE_MOTION, STATE_POSE } from '../../ui/scheduler.js'

export const NODE_COLORS = Object.freeze({
  laeuft: '#dcff4a', wartet: '#b4a593', blockiert: '#ffbe55', fehler: '#ff6961', fertig: '#6ef7c8', idle: '#968776',
})

// Posen kommen aus STATE_POSE (scheduler.js). Rollen ohne Zustandsbild fallen
// in drawPortraitNode auf ihre Bueste zurueck.
function poseFor(node, visual) {
  if (visual && visual.pose && visual.motion !== 'static') {
    if (visual.repeat === 'while-state') return visual.pose
    if (visual.progress !== null && visual.progress < 1) return visual.pose
  }
  return STATE_POSE[node.state] || null
}

export function drawEdges(ctx, state, tick, reduced = false) {
  const byId = new Map(state.graph.nodes.map((node) => [node.id, node]))
  for (const edge of state.graph.edges) {
    const a = byId.get(edge.from)
    const b = byId.get(edge.to)
    if (!a || !b) continue
    const edgeActive = state.selectedEdge === (edge.id || edge.from + edge.to)
    // Fluss in der Identitaetsfarbe der Zielfigur (Referenz: farbcodierte
    // Verbindungspfeile je Agent) statt Einheits-Lime fuer alles.
    const flowColor = b.role ? accentFor(b.role) : 'rgba(220,255,74,0.55)'
    ctx.strokeStyle = edgeActive ? 'rgba(246,240,231,0.85)' : edge.flow ? flowColor : 'rgba(200,180,160,0.55)'
    ctx.lineWidth = edgeActive ? 3 : edge.flow ? 2 : 1.6
    // Delegationskanten sind gestrichelt; nur bei echtem Datenfluss laufen
    // die Striche langsam in Richtung des Kindauftrags. Ohne Arbeit stehen sie.
    const delegation = edge.kind === 'delegation'
    if (delegation) ctx.setLineDash(edge.flow && !reduced ? [6, 5] : [2, 5])
    ctx.beginPath()
    ctx.moveTo(a.x, a.y)
    const mx = (a.x + b.x) / 2
    const my = (a.y + b.y) / 2 - 18
    ctx.quadraticCurveTo(mx, my, b.x, b.y)
    // Echter Datenfluss traegt einen laufenden Strich in Flussrichtung
    // (Referenz: animierter Dash auf aktiven Kanten). Ruht die Kante,
    // steht sie still — kein Dekor-Strich ohne Arbeit dahinter.
    if (edge.flow && !reduced) {
      if (!delegation) ctx.setLineDash([6, 6])
      ctx.lineDashOffset = -(state.time || 0) * IDLE_MOTION.dashPxPerSec
    }
    ctx.stroke()
    ctx.setLineDash([])
    ctx.lineDashOffset = 0
    if (edge.flow) {
      for (let dot = 0; dot < 2; dot += 1) {
        const t = (tick * 1.4 + dot * 0.5) % 1
        const px = (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * mx + t * t * b.x
        const py = (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * my + t * t * b.y
        ctx.fillStyle = flowColor
        ctx.beginPath()
        ctx.arc(px, py, 2.6, 0, Math.PI * 2)
        ctx.fill()
      }
      // Pfeilspitze an der Zielseite: die Flussrichtung wird lesbar, statt
      // nur als leuchtende Linie dazustehen (Referenz: gerichtete
      // Bogenpfeile). Statisch gezeichnet — auch bei reduzierter Bewegung
      // bleibt die Richtung Information, kein Dekor.
      // Pfeilspitze vor dem Zielkreis: exakt am Mittelpunkt laege sie
      // unter dem Portraet (Knoten werden nach den Kanten gezeichnet),
      // darum endet die Spitze um den Radius versetzt an der Kreislinie.
      const angle = Math.atan2(b.y - my, b.x - mx)
      const reach = (b.radius || 16) * depthScale(b.depth) + 3
      const tipX = b.x - Math.cos(angle) * reach
      const tipY = b.y - Math.sin(angle) * reach
      ctx.strokeStyle = flowColor
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(tipX - Math.cos(angle - 0.45) * 9, tipY - Math.sin(angle - 0.45) * 9)
      ctx.lineTo(tipX, tipY)
      ctx.lineTo(tipX - Math.cos(angle + 0.45) * 9, tipY - Math.sin(angle + 0.45) * 9)
      ctx.stroke()
    }
  }
}

// Runde Porträt-Knoten (Demo-Dynamik): Aura in der Identitätsfarbe, Puls
// beim Sprechen/Arbeiten, Name als Platte darunter. Kein Ganzkörper.
function drawPortraitNode(ctx, node, radius, color, breath, selectedId, reduced, time, speaking, visual, lowPower) {
  const accent = node.role ? accentFor(node.role) : color
  const speakingPulse = speaking && !reduced ? 1 + Math.sin(time * 4) * 0.06 : 1
  // Einmalige Scheduler-Reaktion (Done 620 ms, Failed 420 ms, ...): genau
  // eine Reaktion mit Fortschritt p; danach bleibt der echte Zustand.
  const motion = visual && visual.repeat === 'once' && visual.progress !== null && visual.progress < 1 ? visual : null
  const p = motion ? motion.progress : null
  let pop = 1
  let shakeX = 0
  let glow = 0
  let glowColor = null
  if (motion) {
    if (['done', 'learn', 'upgrade', 'fused', 'level'].includes(motion.motion)) {
      pop = 1 + Math.sin(Math.PI * p) * 0.14
      glow = (1 - p) * 0.85
      glowColor = motion.fx?.color || NODE_COLORS.fertig
    } else if (motion.motion === 'failed') {
      if (!reduced) shakeX = Math.sin(p * Math.PI * 6) * 3 * (1 - p)
      glow = (1 - p) * 0.85
      glowColor = NODE_COLORS.fehler
    } else if (['blocked', 'assigned', 'skill', 'relation'].includes(motion.motion)) {
      glow = (1 - p) * 0.7
      glowColor = NODE_COLORS[motion.motion === 'blocked' ? 'blockiert' : 'laeuft']
    }
  }
  // Ankunfts-Puls: ein Paket hat diesen Knoten gerade erreicht (auf
  // IDLE_MOTION.arrivalPulse gesetzt, dann federnd auf 1 zurueck).
  const r = radius * pop * speakingPulse * (node.pulseScale || 1)
  const nx = node.x + shakeX
  // Aura: weicher Schein in der Figurenfarbe (Demo glow).
  const aura = ctx.createRadialGradient(nx, node.y, r * 0.4, nx, node.y, r * 1.5)
  aura.addColorStop(0, accent + '55')
  aura.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = aura
  ctx.beginPath()
  ctx.arc(nx, node.y, r * 1.5, 0, Math.PI * 2)
  ctx.fill()
  ctx.beginPath()
  ctx.arc(nx, node.y, r * (1 + breath * 0.5), 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(35,23,16,0.95)'
  ctx.fill()
  ctx.lineWidth = selectedId === node.id || speaking ? 3 : 2
  ctx.strokeStyle = speaking ? '#f6f0e7' : accent
  ctx.stroke()
  // Figur: Zustandsbild der Persona (nur vier mit Store-Lock), sonst Bueste.
  if (node.kind === 'figure') {
    const pose = poseFor(node, visual)
    const asset = pose ? stateAsset(node.role, pose) : null
    const fallback = emotionCache.get(node.role, node.state)
    const image = asset && imageReady(asset.image) ? asset.image : fallback
    if (image && image.complete && image.naturalWidth > 0) {
      ctx.save()
      ctx.beginPath()
      ctx.arc(nx, node.y, r - 3, 0, Math.PI * 2)
      ctx.clip()
      ctx.drawImage(image, nx - r + 3, node.y - r + 3, (r - 3) * 2, (r - 3) * 2)
      ctx.restore()
    }
  }
  // Auftrags-Knoten tragen ihr Zustands-Symbol wie die Legende (Scene.jsx).
  if (node.kind === 'quest') {
    const glyph = { laeuft: '⚙', wartet: '⏳', blockiert: '!', fehler: '✕', fertig: '✓' }[node.state] || '·'
    ctx.fillStyle = '#f6f0e7'
    ctx.font = '700 11px "JetBrains Mono", monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(glyph, nx, node.y + 1)
    ctx.textBaseline = 'alphabetic'
  }
  if ((node.state === 'laeuft' || speaking) && !reduced && !lowPower) {
    ctx.globalAlpha = 0.35 + Math.sin(time * 3) * 0.2
    ctx.beginPath()
    ctx.arc(nx, node.y, r + 4 + breath * 6, 0, Math.PI * 2)
    ctx.strokeStyle = color
    ctx.lineWidth = 2
    ctx.stroke()
    ctx.globalAlpha = 1
  }
  if (glow > 0 && glowColor) {
    ctx.save()
    ctx.globalAlpha = glow
    ctx.beginPath()
    ctx.arc(nx, node.y, r + 8, 0, Math.PI * 2)
    ctx.strokeStyle = glowColor
    ctx.lineWidth = 3
    ctx.stroke()
    ctx.restore()
  }
}

export function drawNodes(ctx, state, tick, selectedId, reduced, lowPower = false) {
  // Der juengste Auftrag traegt seine Kurzzeile auch im Ruhezustand,
  // damit der Knoten nicht wie ein namenloser Platzhalter wirkt.
  const latestQuestId = [...state.graph.nodes].reverse().find((n) => n.kind === 'quest')?.id
  for (const node of [...state.graph.nodes].sort(byDepth)) {
    const scale = depthScale(node.depth)
    const radius = (node.radius || 16) * scale
    const color = NODE_COLORS[node.state] || NODE_COLORS.idle
    const looping = node.state === 'laeuft' || node.state === 'wartet' || node.state === 'blockiert'
    const visual = state.visuals?.get(node.id) || null
    const motionOn = !reduced && !lowPower
    const breath = motionOn && looping ? Math.sin(state.time * 0.9 + (node.phase || 0)) * 0.05 + 0.05 : 0
    const speaking = state.speakingId === node.id
    if (tick < 1 && !reduced) {
      ctx.globalAlpha = 0.28 * (1 - tick)
      ctx.beginPath()
      ctx.arc(node.x, node.y, radius + tick * 26, 0, Math.PI * 2)
      ctx.strokeStyle = color
      ctx.lineWidth = 1.2
      ctx.stroke()
      ctx.globalAlpha = 1
    }
    ctx.save()
    ctx.globalAlpha = 0.22 + scale * 0.5
    ctx.fillStyle = 'rgba(13,8,5,0.55)'
    ctx.beginPath()
    ctx.ellipse(node.x, node.y + radius * 0.9, radius * 1.25, radius * 0.36, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalAlpha = 1
    // Idle-Bob der Referenz (sinusfoermiges Auf/Ab je Figur): nur mit
    // tragendem Zustand (laeuft/wartet/blockiert) und nie reduziert.
    // Der Schatten bleibt am Boden stehen, Figur samt Platte bobt.
    const bobY = motionOn && looping
      ? Math.sin(state.time * IDLE_MOTION.bobHz + (node.phase || 0)) * IDLE_MOTION.bobPx * scale
      : 0
    ctx.save()
    ctx.translate(0, bobY)
    // Alle Figuren als runde Porträts — Ganzkörper nur im Charakterblatt.
    drawPortraitNode(ctx, node, radius, color, breath, selectedId, reduced, state.time, speaking, visual, lowPower)
    ctx.font = '11px "JetBrains Mono", monospace'
    ctx.fillStyle = node.kind === 'guild' ? 'rgba(216,203,184,0.9)' : 'rgba(246,240,231,0.95)'
    ctx.textAlign = 'center'
    const labelY = node.kind === 'figure' ? node.y + radius + 15 : node.y - radius - 8
    const caption = node.kind === 'guild'
      ? node.label + ' · ' + node.count
      : node.kind === 'quest'
        ? (selectedId === node.id ? String(node.label || '').slice(0, 28) : node.state === 'laeuft' ? `${String(node.label || '').slice(0, 18)}${String(node.label || '').length > 18 ? '…' : ''}` : node.id === latestQuestId ? `${String(node.label || '').slice(0, 14)}${String(node.label || '').length > 14 ? '…' : ''}` : '')
        : String(node.label || '').slice(0, 14) + (node.state === 'laeuft' && elapsedOf(node.startedAt) ? ' · ' + elapsedOf(node.startedAt) : '')
    if (caption) {
      const half = ctx.measureText(caption).width / 2
      const cx = Math.max(half + 10, Math.min(node.x, (state.size?.width || ctx.canvas.width) - half - 10))
      const collides = state.graph.nodes.some((other) => {
        if (other === node || other.kind !== 'figure') return false
        return Math.abs(other.x - node.x) < half + 18 && Math.abs(other.y - node.y) < radius + 22
      })
      if (!collides) {
        // Namensplatte der Referenz: dunkle Pille mit Akzentrand unter
        // der Figur, damit der Name auf dem Foto lesbar bleibt. Figuren
        // tragen sie immer, laufende Auftraege mit ihrer Kurzzeile und
        // der juengste ruhende Auftrag mit seiner Zeile — aeltere
        // Auftraege und Gilden bleiben plain.
        if (node.kind === 'figure' || (node.kind === 'quest' && (node.state === 'laeuft' || node.id === latestQuestId))) {
          const plateW = half * 2 + 16
          ctx.beginPath()
          ctx.roundRect(cx - plateW / 2, labelY - 11, plateW, 18, 9)
          ctx.fillStyle = 'rgba(22,14,9,0.92)'
          ctx.fill()
          ctx.strokeStyle = node.role ? accentFor(node.role) : color
          ctx.lineWidth = 1
          ctx.stroke()
          // Schriftfarbe der Platte zurueckgeben: die Fuellung oben hat
          // fillStyle auf dunkel gestellt, sonst stünde der Name dunkel
          // auf dunkel in der Platte (Screenshot-Befund).
          ctx.fillStyle = 'rgba(246,240,231,0.95)'
        }
        ctx.fillText(caption, cx, labelY + 1)
      }
    }
    ctx.restore()
    ctx.restore()
  }
}

// Event-Pakete entlang der Kanten (Demo packets): Punkt mit Label, der vom
// Absender zum Empfänger fliegt. Nur aus echten Ereignissen (fx/Delegation),
// nie aus einem Dauer-Timer. Ankunft löst Funken am Ziel aus (in StageCanvas).
export function drawPackets(ctx, state) {
  const byId = new Map(state.graph.nodes.map((n) => [n.id, n]))
  for (const pkt of state.packets || []) {
    const a = byId.get(pkt.fromId)
    const b = byId.get(pkt.toId)
    if (!a || !b) continue
    const t = Math.max(0, Math.min(1, pkt.progress))
    const mx = (a.x + b.x) / 2
    const my = (a.y + b.y) / 2 - 18
    const x = (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * mx + t * t * b.x
    const y = (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * my + t * t * b.y
    ctx.save()
    ctx.fillStyle = pkt.color
    ctx.shadowColor = pkt.color
    ctx.shadowBlur = 12
    ctx.beginPath()
    ctx.arc(x, y, 5.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.shadowBlur = 0
    ctx.font = '600 8px "JetBrains Mono", monospace'
    const label = String(pkt.label || '').slice(0, 14)
    const w = ctx.measureText(label).width + 12
    ctx.fillStyle = 'rgba(22,14,9,0.92)'
    ctx.beginPath()
    ctx.roundRect(x - w / 2, y - 24, w, 14, 4)
    ctx.fill()
    ctx.fillStyle = '#f6f0e7'
    ctx.textAlign = 'center'
    ctx.fillText(label, x, y - 14)
    ctx.restore()
  }
}

export function drawForeground(ctx, state, width, height, dt) {
  for (const particle of state.particles) {
    particle.x += particle.vx * dt
    particle.y += particle.vy * dt
    particle.life -= dt * IDLE_MOTION.particleLifeDecayPerSec
    ctx.globalAlpha = Math.max(0, particle.life)
    ctx.fillStyle = particle.color
    ctx.beginPath()
    ctx.arc(particle.x + state.pointer.x * -0.02, particle.y, 2.5, 0, Math.PI * 2)
    ctx.fill()
  }
  state.particles = state.particles.filter((particle) => particle.life > 0)
  ctx.globalAlpha = 1
  const vignette = ctx.createRadialGradient(width / 2, height * 0.45, height * 0.2, width / 2, height * 0.5, height * 0.85)
  vignette.addColorStop(0, 'rgba(13,8,5,0)')
  vignette.addColorStop(1, 'rgba(13,8,5,0.55)')
  ctx.fillStyle = vignette
  ctx.fillRect(0, 0, width, height)
}
