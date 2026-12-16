// 2,5D-Graph der Bühne: reine Daten und Physik, kein DOM, kein React.
// Knoten sind Figuren, Aufträge und Gilden. Kanten sind Abhängigkeiten
// (Auftrag -> Figur) und Delegation (Auftrag -> Kindauftrag). Positionen sind
// deterministisch: derselbe Zustand ergibt dasselbe Bild, neue Knoten treten an
// ihrer Zielposition auf, statt bei jedem Poll zu springen.
import { jobGroup } from './api.js'
import { CORE, nameFor } from '../../ui/cast.js'

const DEPTH_MIN = -0.55
const DEPTH_MAX = 0.55
// Laufzeit aus dem Startzeitpunkt (Minuten:Sekunden), sonst null. Eine
// Wahrheit fuer Canvas-Label, Legende und Quest-Streifen: "arbeitet"
// ohne Dauer ist von "haengt" nicht zu unterscheiden.
export function elapsedOf(startedAt) {
  const ms = startedAt ? Date.parse(startedAt) : NaN
  if (!Number.isFinite(ms)) return null
  const sec = Math.max(0, Math.floor((Date.now() - ms) / 1000))
  return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0')
}

const hash = (text) => {
  let value = 0
  for (const char of String(text)) value = (value * 31 + char.charCodeAt(0)) >>> 0
  return value
}

// Ringe: innen die laufende Arbeit, außen die Ruhe. Die Tiefe folgt dem Ring.
const RING = { laeuft: 0.34, wartet: 0.5, blockiert: 0.44, fehler: 0.58, fertig: 0.66, idle: 0.78 }
// Verbindlicher Hauptkast: die fuenf Legacy-Figuren aus cast.js (CORE).
const CORE_RANK = new Map(CORE.map((entry, index) => [entry.name, index]))

export function buildGraph(status, size = { width: 720, height: 300 }) {
  const jobs = Array.isArray(status?.jobs) ? status.jobs : []
  const agents = Array.isArray(status?.agents) ? status.agents : []
  const width = size.width
  const height = size.height
  const nodes = []
  const edges = []
  const seenFigure = new Set()
  const figures = []
  const quests = []

  // 1. Figuren: eine je Person, verteilt auf einem Bogen. Keine doppelte Figur,
  //    auch wenn Rolle und Alias dieselbe Person meinen.
  const pushFigure = (role, state, task, startedAt) => {
    const name = nameFor(role)
    if (seenFigure.has(name)) return
    seenFigure.add(name)
    figures.push({ role, name, state, task, startedAt: startedAt || null })
  }
  for (const job of jobs) pushFigure(job.role || 'unbekannt', jobGroup(job.state), String(job.task || ''), job.startedAt)
  for (const agent of agents) pushFigure(agent.role, 'idle', '')
  // Hauptkast ist immer vollstaendig, auch ohne laufende Agenten-Zeile.
  for (const entry of CORE) pushFigure(entry.role, 'idle', '')
  // Verbindlicher Hauptkast: CORE-Figuren stehen immer vorne in
  // Cast-Reihenfolge (Shinon zuerst); uebrige Figuren folgen nach
  // Arbeitszustand — generierte Agenten fuellen nur Restplaetze.
  const PRIORITY = { laeuft: 0, blockiert: 1, wartet: 2, fehler: 3, fertig: 4, sonstig: 5, idle: 5 }
  figures.sort((a, b) => {
    const rankA = CORE_RANK.get(a.name), rankB = CORE_RANK.get(b.name)
    if (rankA !== undefined || rankB !== undefined) return (rankA ?? 99) - (rankB ?? 99)
    return (PRIORITY[a.state] ?? 5) - (PRIORITY[b.state] ?? 5)
  })
  // Zwei Reihen: hinten die ruhigen, vorne die arbeitenden. Auf Handy-Breite
  // wuerden acht Gesichter in einer Reihe ihre Namen ueberdecken. Die Kappe
  // folgt der Legende (Scene.jsx zeigt bis zu acht) — vorher fehlten zwei
  // Figuren auf der Buehne, die die Legende nannte.
  const shown = figures.slice(0, 8)
  // Grosse Portraets wie in der Referenz, responsiv: auf schmaler Buehne
  // bleibt es beim alten Mass, sonst wachsen die Koepfe mit der Flaeche
  // statt wie Stecknadeln auf dem Foto zu stehen.
  const figureRadius = Math.max(20, Math.min(34, Math.round(width * 0.032)))
  shown.forEach((figure, index) => {
    const row = index % 2
    const col = Math.floor(index / 2)
    const cols = Math.ceil(shown.length / 2)
    nodes.push({
      id: 'fig-' + figure.name,
      kind: 'figure',
      label: figure.name,
      role: figure.role,
      state: figure.state,
      stateWord: STATE_WORD[figure.state] || 'ruht',
      startedAt: figure.startedAt || null,
      task: figure.task,
      depth: row ? 0.35 : -0.35,
      x: width * ((col + 0.75) / (cols + 0.5)),
      y: height * (row ? 0.56 : 0.3),
      radius: row ? figureRadius : Math.round(figureRadius * 0.9),
    })
  })

  // 2. Auftraege: kleine Knoten eine Ebene tiefer, je Figur eine Kante.
  //    Verteilung ueber die Breite statt fester 0,16-Schritte: bei fuenf
  //    Auftraegen lief der letzte sonst aus dem Bild (Beleg 03).
  const shownJobs = jobs.slice(-5)
  const figureXByName = new Map(nodes.filter((n) => n.kind === 'figure').map((n) => [n.label, n.x]))
  const jobCountByFigure = new Map()
  shownJobs.forEach((job, position) => {
    const group = jobGroup(job.state)
    const name = nameFor(job.role || 'unbekannt')
    // Auftrag steht versetzt unter SEINER Figur (Referenz: Arbeit bei
    // der Figur), nicht auf der Breite verteilt und nicht exakt in der
    // Spalte: die Diagonale kreuzte sonst fremde Portraets der
    // Vorderreihe und las sich als Verbindung zu ihnen. Der Versatz
    // nach rechts fuehrt die Kante an der Figur darunter vorbei.
    // Bei mehreren Auftraegen derselben Figur rueckt jeder weiter.
    const seen = jobCountByFigure.get(name) || 0
    jobCountByFigure.set(name, seen + 1)
    const figureX = figureXByName.get(name)
    const x = figureX !== undefined
      ? Math.min(width - 30, figureX + 96 + seen * 26)
      : width * ((position + 1) / (shownJobs.length + 1))
    const id = 'job-' + job.id
    quests.push(id)
    nodes.push({
      id,
      kind: 'quest',
      label: String(job.task || 'Auftrag ohne Text'),
      role: job.role,
      state: group,
      stateWord: STATE_WORD[group] || group,
      depth: 0.1,
      x, y: height * 0.7,
      radius: 13,
    })
    // Jede Kante hat eine benennbare Bedeutung: Zugehörigkeit oder Delegation.
    // Energie fliesst nur, wenn der Auftrag wirklich arbeitet.
    edges.push({
      id: id + '->fig-' + name, from: id, to: 'fig-' + name, kind: 'assignment', flow: group === 'laeuft' ? 1 : 0,
      meaning: 'Auftrag gehört zur Figur', fromLabel: String(job.task || job.id).slice(0, 40), toLabel: name,
    })
    if (job.parentId) {
      edges.push({
        id: 'job-' + job.parentId + '->' + id, from: 'job-' + job.parentId, to: id, kind: 'delegation',
        flow: group === 'laeuft' ? 0.8 : 0, meaning: 'Delegation: Elternauftrag an Kindauftrag',
        fromLabel: 'Auftrag ' + job.parentId, toLabel: 'Auftrag ' + job.id,
      })
    }
  })

  // 3. Gilden: eine ruhige Reihe am unteren Rand, nur Zahl und Name.
  //    y mit Radius-Abstand: vorher sass der Knoten halb ausserhalb (Beleg 01).
  const teams = new Map()
  for (const agent of agents) {
    const team = agent.team || 'ohne Team'
    teams.set(team, (teams.get(team) || 0) + 1)
  }
  let index = 0
  for (const [team, count] of teams) {
    nodes.push({
      id: 'guild-' + team,
      kind: 'guild',
      label: team,
      count,
      state: 'idle',
      stateWord: count + ' Rollen',
      depth: 0.55,
      x: width * ((index + 1) / (teams.size + 1)),
      // Abstand zur Legende: der Gildenring sass sonst halb darunter.
      y: height - 72,
      radius: 11,
    })
    index += 1
  }
  // Phase je Knoten: die ruhige Atembewegung ist deterministisch und nicht
  // fuer alle Knoten gleich (sonst sieht die Buehne wie ein Blinklicht aus).
  for (const node of nodes) node.phase = (hash(node.id) % 628) / 100
  return { nodes, edges }
}

const STATE_WORD = { laeuft: 'arbeitet', wartet: 'wartet', blockiert: 'blockiert', fehler: 'Fehler', fertig: 'fertig', sonstig: 'ruht', idle: 'ruht' }

// Feder: gedaempfte Naherung an das Ziel, damit Knoten nicht springen.
// Gepinnte Knoten (gezogen und losgelassen) bleiben stehen, bis ein
// Doppelklick sie loest.
export function stepPhysics(nodes, dt) {
  for (const node of nodes) {
    if (node.dragging || node.pinned) continue
    // Keine Dauer-Drift: Positionen folgen dem Ziel und dem Ereignis, nicht
    // einem Dekor-Timer. Ein neuer Zustand setzt ein neues Ziel.
    // Frame-unabhängig: Feder mit dt skalieren, sonst ruckelt es bei
    // schwankender Bildrate (Flackern bei 30/60 fps Wechsel).
    const dx = (node.tx ?? node.x) - node.x
    const dy = (node.ty ?? node.y) - node.y
    const k = Math.min(1, dt * 10)
    node.vx = (node.vx || 0) + dx * 0.16 * k * 6
    node.vy = (node.vy || 0) + dy * 0.16 * k * 6
    const damp = Math.pow(0.78, dt * 60)
    node.vx *= damp
    node.vy *= damp
    node.x += node.vx * dt
    node.y += node.vy * dt
    // Stillstand erkennen: winzige Restbewegung auf null setzen, sonst
    // zittern Knoten am Ziel sichtbar (Mikro-Flackern).
    if (Math.abs(dx) < 0.05 && Math.abs(dy) < 0.05) { node.vx = 0; node.vy = 0 }
  }
}

// Zielpositionen setzen: stabil, nur bei echter Zustandsaenderung neu.
// Gepinnte Knoten behalten ihre Position ueber Polls hinweg.
// WICHTIG (Flackern): Ein Knoten, der schon existiert, behält seine
// aktuelle Position als Ziel — NICHT die frisch berechnete Layout-Position.
// Sonst springt jede Figur bei jedem Poll (2,5 s) an ihre Layout-Stelle
// zurück und die Feder zieht sie wieder los: sichtbares Flackern.
export function syncTargets(nodes, previous, { snap = false } = {}) {
  const before = new Map((previous || []).map((node) => [node.id, node]))
  for (const node of nodes) {
    const old = before.get(node.id)
    if (old?.pinned) {
      node.pinned = true
      node.tx = old.x
      node.ty = old.y
      node.x = old.x
      node.y = old.y
    } else if (old) {
      // Bestehende Figur behaelt ihre aktuelle Position als Start und bekommt
      // die neue Layoutposition als Ziel. Aendert sich das Layout nicht (gleicher
      // Zustand), sind Start und Ziel gleich: kein Zittern. Bei echtem Wechsel
      // (z. B. Figur rueckt nach vorn) interpoliert die Feder gedämpft; bei
      // reduzierter Bewegung wird sofort gesetzt.
      const targetX = node.x
      const targetY = node.y
      node.x = old.x
      node.y = old.y
      node.vx = snap ? 0 : (old.vx || 0)
      node.vy = snap ? 0 : (old.vy || 0)
      if (snap) { node.x = targetX; node.y = targetY }
      node.tx = targetX
      node.ty = targetY
    } else {
      node.tx = node.x
      node.ty = node.y
    }
  }
  return nodes
}

// Tiefensortierung: hinten zuerst zeichnen.
export const byDepth = (a, b) => a.depth - b.depth
export const depthScale = (depth) => 0.82 + ((Math.max(DEPTH_MIN, Math.min(DEPTH_MAX, depth)) - DEPTH_MIN) / (DEPTH_MAX - DEPTH_MIN)) * 0.36
