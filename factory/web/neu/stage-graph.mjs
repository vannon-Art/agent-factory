// 2,5D-Graph der Bühne: reine Daten und Physik, kein DOM, kein React.
// Knoten sind Figuren, Aufträge und Gilden. Kanten sind Abhängigkeiten
// (Auftrag -> Figur) und Delegation (Auftrag -> Kindauftrag). Positionen sind
// deterministisch: derselbe Zustand ergibt dasselbe Bild, neue Knoten treten an
// ihrer Zielposition auf, statt bei jedem Poll zu springen.
import { jobGroup } from './api.js'
import { nameFor } from '/ui/cast.js'

const DEPTH_MIN = -0.55
const DEPTH_MAX = 0.55
const hash = (text) => {
  let value = 0
  for (const char of String(text)) value = (value * 31 + char.charCodeAt(0)) >>> 0
  return value
}

// Ringe: innen die laufende Arbeit, außen die Ruhe. Die Tiefe folgt dem Ring.
const RING = { laeuft: 0.34, wartet: 0.5, blockiert: 0.44, fehler: 0.58, fertig: 0.66, idle: 0.78 }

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
  const pushFigure = (role, state, task) => {
    const name = nameFor(role)
    if (seenFigure.has(name)) return
    seenFigure.add(name)
    figures.push({ role, name, state, task })
  }
  for (const job of jobs) pushFigure(job.role || 'unbekannt', jobGroup(job.state), String(job.task || ''))
  for (const agent of agents) pushFigure(agent.role, 'idle', '')
  // Wer arbeitet, steht vorn auf der Bühne; fertige Figuren weichen zurück.
  const PRIORITY = { laeuft: 0, blockiert: 1, wartet: 2, fehler: 3, fertig: 4, sonstig: 5, idle: 5 }
  figures.sort((a, b) => (PRIORITY[a.state] ?? 5) - (PRIORITY[b.state] ?? 5))
  // Zwei Reihen: hinten die ruhigen, vorne die arbeitenden. Auf Handy-Breite
  // wuerden sieben Gesichter in einer Reihe ihre Namen ueberdecken.
  const shown = figures.slice(0, 6)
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
      task: figure.task,
      depth: row ? 0.35 : -0.35,
      x: width * ((col + 0.75) / (cols + 0.5)),
      y: height * (row ? 0.56 : 0.3),
      radius: row ? 22 : 20,
    })
  })

  // 2. Auftraege: kleine Knoten eine Ebene tiefer, je Figur eine Kante.
  //    Verteilung ueber die Breite statt fester 0,16-Schritte: bei fuenf
  //    Auftraegen lief der letzte sonst aus dem Bild (Beleg 03).
  const shownJobs = jobs.slice(-5)
  shownJobs.forEach((job, position) => {
    const group = jobGroup(job.state)
    const name = nameFor(job.role || 'unbekannt')
    const x = width * ((position + 1) / (shownJobs.length + 1))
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
    edges.push({ from: id, to: 'fig-' + name, flow: group === 'laeuft' ? 1 : 0 })
    if (job.parentId) edges.push({ from: 'job-' + job.parentId, to: id, flow: group === 'laeuft' ? 0.8 : 0 })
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
    const dx = (node.tx ?? node.x) - node.x
    const dy = (node.ty ?? node.y) - node.y
    node.vx = (node.vx || 0) + dx * 0.16
    node.vy = (node.vy || 0) + dy * 0.16
    node.vx *= 0.78
    node.vy *= 0.78
    node.x += node.vx * dt * 60 * 0.016
    node.y += node.vy * dt * 60 * 0.016
  }
}

// Zielpositionen setzen: stabil, nur bei echter Zustandsaenderung neu.
// Gepinnte Knoten behalten ihre Position ueber Polls hinweg.
export function syncTargets(nodes, previous) {
  const before = new Map((previous || []).map((node) => [node.id, node]))
  for (const node of nodes) {
    const old = before.get(node.id)
    if (old?.pinned) {
      node.pinned = true
      node.tx = old.x
      node.ty = old.y
      node.x = old.x
      node.y = old.y
    } else {
      node.tx = old ? old.x : node.x
      node.ty = old ? old.y : node.y
    }
    if (!old) { node.x = node.tx; node.y = node.ty }
  }
  return nodes
}

// Tiefensortierung: hinten zuerst zeichnen.
export const byDepth = (a, b) => a.depth - b.depth
export const depthScale = (depth) => 0.82 + ((Math.max(DEPTH_MIN, Math.min(DEPTH_MAX, depth)) - DEPTH_MIN) / (DEPTH_MAX - DEPTH_MIN)) * 0.36
