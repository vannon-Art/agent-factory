// Gegner-Pool: echte Fehlersignale aus Jobs werden zu einem passenden Mob.
// Die Zuordnung ist deterministisch und bleibt ehrlich: Name und Glyph sind
// Spielsprache, der Grund (Code/Fehlertext/Job-ID) wird immer mitgeliefert.
import { normalizeGraph } from './graph.mjs'

const clean = (value) => (typeof value === 'string' ? value.trim() : '')
const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const clip = (value, max = 140) => {
  const text = clean(value)
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

export const MOB_ARCHETYPES = Object.freeze([
  Object.freeze({ id: 'import', name: 'Importschlund', glyph: '⌁', tone: 'bad', signal: /cannot find module|module_not_found|module not found|failed to resolve import|does not provide an export|is not exported/i }),
  Object.freeze({ id: 'null', name: 'Nullschatten', glyph: '∅', tone: 'bad', signal: /cannot read propert|null is not an object|undefined is not a function|\bis null\b|\bis undefined\b|nullpointer/i }),
  Object.freeze({ id: 'syntax', name: 'Stottergolem', glyph: '⧉', tone: 'warn', signal: /syntaxerror|unexpected token|unexpected end of input|parse error/i }),
  Object.freeze({ id: 'type', name: 'Formwandler', glyph: '⇄', tone: 'warn', signal: /typeerror|type mismatch|is not assignable|invalid type/i }),
  Object.freeze({ id: 'timeout', name: 'Zeitfresser', glyph: '⏳', tone: 'warn', signal: /timeout|timed out|etimedout|deadline exceeded/i }),
  Object.freeze({ id: 'permission', name: 'Tuerwaechter', glyph: '⛒', tone: 'bad', signal: /eacces|permission denied|forbidden|\b401\b|\b403\b/i }),
  Object.freeze({ id: 'network', name: 'Nebelreiter', glyph: '☁', tone: 'warn', signal: /econn|enotfound|network|fetch failed|socket hang up/i }),
  Object.freeze({ id: 'contract', name: 'Vertragsdrache', glyph: '⚖', tone: 'bad', signal: /contract_invalid|invalid_output|invalid_input|kein gueltiger ergebnisvertrag|vertrag|missinginput|blocked_reason_required/i }),
  Object.freeze({ id: 'loop', name: 'Kreisgeist', glyph: '➰', tone: 'warn', signal: /loop_guard|loop guard|schleife gestoppt/i }),
  Object.freeze({ id: 'test', name: 'Pruefstein', glyph: '✷', tone: 'warn', signal: /assertion|expected .* received|test.*failed|tests? fehlgeschlagen|abbruchkriterium/i }),
  Object.freeze({ id: 'key', name: 'Schlossgeist', glyph: '⚿', tone: 'bad', signal: /no_key|key_rejected|unauthorized/i }),
  Object.freeze({ id: 'role', name: 'Namenloser', glyph: '◌', tone: 'warn', signal: /unknown_role|unbekannte rolle/i }),
  Object.freeze({ id: 'delivery', name: 'Lieferschein-Gespenst', glyph: '✉', tone: 'warn', signal: /delivery_failed|lieferung konnte nicht|apply_target_invalid|patch.*fehlgeschlagen/i }),
  Object.freeze({ id: 'budget', name: 'Sanduhr-Koloss', glyph: '⏱', tone: 'warn', signal: /budget|step_budget|repair_budget|erschoepft|limit erreicht/i }),
  Object.freeze({ id: 'tool', name: 'Werkzeugschmied', glyph: '⚒', tone: 'warn', signal: /dispatch_job|werkzeug.*fehlt|tool_forbidden|tool.*nicht verfuegbar|tool.*nicht verf\u00fcgbar|kein tool/i }),
])

// Fallback, wenn ein Lauf gescheitert ist, aber kein bekanntes Signal traegt.
export const UNKNOWN_MOB = Object.freeze({ id: 'unknown', name: 'Raetselhafter Schatten', glyph: '?', tone: 'warn' })

// Sammelt den echten Fehlertext eines Jobs aus den vorhandenen Feldern.
export function errorTextOf(job) {
  if (!isRecord(job)) return ''
  const result = isRecord(job.result) ? job.result : {}
  const contract = isRecord(result.contract) ? result.contract : {}
  const parts = [
    clean(result.code),
    clean(result.error),
    clean(contract.blockedReason),
    clean(contract.missingInput),
    clean(contract.reason),
  ].filter(Boolean)
  if (parts.length) return parts.join(' · ')
  const errors = Array.isArray(result.errors) ? result.errors : []
  const flat = errors.map((entry) => (typeof entry === 'string' ? entry : clean(entry?.message))).filter(Boolean)
  return flat.join(' · ')
}

// Alle passenden Archetypen in fester Reihenfolge (mehrere Signale -> Kombi).
export function classifyError(text) {
  const source = String(text ?? '')
  if (!source) return []
  const found = []
  for (const archetype of MOB_ARCHETYPES) {
    if (archetype.signal.test(source)) found.push(archetype.id)
  }
  return found
}

const ARCHETYPE_BY_ID = new Map(MOB_ARCHETYPES.map((entry) => [entry.id, entry]))

export function mobForError({ code = '', message = '', state = 'failed' } = {}) {
  const reason = clip([clean(code), clean(message)].filter(Boolean).join(' · '))
  if (!reason) return null
  const matches = classifyError(reason)
  const primary = ARCHETYPE_BY_ID.get(matches[0]) || UNKNOWN_MOB
  const extra = matches.slice(1).map((id) => ARCHETYPE_BY_ID.get(id)).filter(Boolean)
  const name = extra.length ? `${primary.name} × ${extra[0].name}` : primary.name
  return {
    id: primary.id,
    name,
    glyph: primary.glyph,
    tone: primary.tone,
    signals: matches,
    reason,
    state: clean(state) || 'failed',
  }
}

// Nur gescheiterte oder blockierte Jobs werden zu Gegnern; alles andere bleibt null.
export function mobForJob(job) {
  if (!isRecord(job)) return null
  const state = clean(job.state)
  if (state !== 'failed' && state !== 'blocked') return null
  const jobId = clean(job.id)
  if (!jobId) return null
  const reason = errorTextOf(job) || state
  const mob = mobForError({ message: reason, state })
  if (!mob) return null
  return {
    ...mob,
    id: `mob:${jobId}`,
    archetype: mob.id,
    jobId,
    jobState: state,
    role: clean(job.role) || null,
    goal: clip(job.goal, 120),
    updatedAt: Number.isFinite(job.updatedAt) ? job.updatedAt : 0,
  }
}

// Aktive Gegner aus dem echten Snapshot: neueste zuerst, je Job genau einer.
export function activeMobs({ jobs = [], limit = 4 } = {}) {
  const list = Array.isArray(jobs) ? jobs : []
  const seen = new Set()
  const mobs = []
  for (const job of list) {
    const mob = mobForJob(job)
    if (!mob || seen.has(mob.jobId)) continue
    seen.add(mob.jobId)
    mobs.push(mob)
  }
  mobs.sort((a, b) => (b.updatedAt - a.updatedAt) || (a.jobId < b.jobId ? -1 : a.jobId > b.jobId ? 1 : 0))
  const max = Number.isInteger(limit) && limit > 0 ? limit : 4
  return mobs.slice(0, max)
}

// Gleiche Archetypen zu einer Gruppe mit Zaehler buendeln (weniger Karten).
export function groupMobs(mobs) {
  const groups = []
  for (const mob of Array.isArray(mobs) ? mobs : []) {
    if (!mob || typeof mob !== 'object') continue
    const existing = groups.find((group) => group.archetype === mob.archetype)
    if (existing) { existing.count += 1; continue }
    groups.push({ ...mob, count: 1 })
  }
  return groups
}

export function mobArchetypeName(id) {
  return ARCHETYPE_BY_ID.get(clean(id))?.name || UNKNOWN_MOB.name
}

// Mobs als eigene Graph-Knoten mit Kante job -> mob (job_mob). Nur echte
// Job-Knoten werden verbunden; fehlt der Job im Graph, bleibt der Mob draussen
// (der Graph erfindet keinen Job).
export function withMobNodes(graph, jobs = []) {
  const view = normalizeGraph(graph)
  if (view.nodes.length === 0) return view
  const jobNodeFor = (jobId) => view.nodes.find((node) => node.type === 'job'
    && (node.id === jobId || node.id === `job:${jobId}` || clean(node.jobId) === jobId)) || null
  const nodes = view.nodes.slice()
  const edges = view.edges.slice()
  const knownNodes = new Set(nodes.map((node) => node.id))
  const knownEdges = new Set(edges.map((edge) => edge.id))
  for (const job of Array.isArray(jobs) ? jobs : []) {
    const mob = mobForJob(job)
    if (!mob) continue
    const jobNode = jobNodeFor(mob.jobId)
    if (!jobNode) continue
    const mobNodeId = `mob:${mob.jobId}`
    if (!knownNodes.has(mobNodeId)) {
      nodes.push({
        id: mobNodeId, type: 'mob', label: mob.name, state: mob.jobState,
        role: mob.role, jobId: mob.jobId, archetype: mob.archetype, reason: mob.reason, glyph: mob.glyph,
      })
      knownNodes.add(mobNodeId)
    }
    const edgeId = `job_mob:${jobNode.id}->${mobNodeId}`
    if (!knownEdges.has(edgeId)) {
      edges.push({ id: edgeId, from: jobNode.id, to: mobNodeId, type: 'job_mob', label: 'Gegner' })
      knownEdges.add(edgeId)
    }
  }
  return { nodes, edges }
}
