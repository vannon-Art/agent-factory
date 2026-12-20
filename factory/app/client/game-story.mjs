// Ereignis-Erzaehlung fuer die Spielschicht: macht aus echten Runtime-Events
// kurze Spielmomente (Chronik) und aus echten Missionen/Jobs den Hauptquest-
// Fokus. Jede Zeile stammt aus Snapshot oder Event-Payload; technische Rohdaten
// bleiben getrennt in raw und werden nur auf Wunsch ("Arbeit zeigen") gezeigt.
import { roleName } from '../cast.mjs'
import { eventDetail, eventLabel } from './leitstand.mjs'

const clean = (value) => (typeof value === 'string' ? value.trim() : '')
const isRecord = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const clip = (value, max = 120) => {
  const text = clean(value)
  return text.length > max ? `${text.slice(0, max - 1)}…` : text
}

export const STAGE_NAMES = Object.freeze({
  plan: 'Plan',
  'plan-review': 'Planpruefung',
  implement: 'Umsetzung',
  'adversarial-review': 'Gegenprobe',
  harden: 'Haertung',
  'final-gate': 'Abnahme',
  push: 'Auslieferung',
})

const STATE_NAMES = Object.freeze({
  queued: 'wartet auf seinen Einsatz',
  running: 'ist am Werk',
  waiting: 'braucht Eingang',
  blocked: 'kommt nicht weiter',
  failed: 'ist gescheitert',
  review: 'prueft',
  partial: 'ist teilweise fertig',
  complete: 'hat abgeschlossen',
  complete_with_warnings: 'hat mit Hinweis abgeschlossen',
  idle: 'ist bereit',
  active: 'ist unterwegs',
  done: 'ist vollbracht',
})

export function storyStateLabel(state) {
  const key = clean(state)
  return STATE_NAMES[key] || 'unbekannt'
}

export function storyStageLabel(stage, index = null) {
  const name = STAGE_NAMES[clean(stage)] || null
  if (Number.isInteger(index) && index >= 0 && index < 7) {
    return `Etappe ${index + 1}/7${name ? ` · ${name}` : ''}`
  }
  return name || 'Etappe unbekannt'
}

function listOf(value) {
  if (Array.isArray(value)) return value.filter(isRecord)
  if (isRecord(value)) return Object.values(value).filter(isRecord)
  return []
}

function findJob(jobs, event, payload) {
  const id = clean(event?.jobId) || clean(payload?.jobId)
  if (!id) return null
  return listOf(jobs).find((job) => clean(job.id) === id) || null
}

export function storyBeatFor(event, context = {}) {
  if (!isRecord(event)) return null
  const seq = Number.isInteger(event.seq) && event.seq >= 0 ? event.seq : null
  const type = clean(event.type)
  if (seq === null || !type) return null
  if (type.startsWith('evolution.') || type === 'provider.resolved' || type === 'skill.activated') return null
  const payload = isRecord(event.payload) ? event.payload : {}
  const job = findJob(context.jobs, event, payload)
  const role = clean(payload.role) || clean(job?.role)
  const actor = role ? roleName(role) : 'Die Werkstatt'
  const goal = clip(clean(payload.goal) || clean(job?.goal), 120)
  const message = clip(clean(payload.text), 140)
  const title = clip(clean(payload.title), 90)
  const skillId = clip(clean(payload.skillId), 60)
  const level = Number.isInteger(payload.level) && payload.level > 0 ? payload.level : null
  const base = {
    seq,
    type,
    role: role || null,
    actor,
    tone: 'scene',
    raw: { label: eventLabel(type), detail: eventDetail(event) },
  }
  if (event.at !== undefined && Number.isInteger(event.at)) base.at = event.at
  switch (type) {
    case 'job.assigned':
      return { ...base, tone: 'quest', title: 'Neuer Auftrag', text: goal || 'Ein Auftrag liegt auf dem Tisch.' }
    case 'job.started':
      return { ...base, tone: 'active', title: 'Macht sich ans Werk', text: goal || 'Die Arbeit beginnt.' }
    case 'job.waiting':
      return { ...base, tone: 'warn', title: 'Braucht Eingang', text: goal || 'Ein Schritt braucht noch eine Antwort.' }
    case 'job.blocked':
      return { ...base, tone: 'warn', title: 'Kommt nicht weiter', text: goal || 'Hier steht eine verschlossene Tuer.' }
    case 'job.completed':
      return { ...base, tone: 'good', title: 'Hat abgeschlossen', text: goal || 'Der Auftrag ist vollbracht.' }
    case 'job.failed':
      return { ...base, tone: 'bad', title: 'Ist gescheitert', text: goal || 'Der Auftrag ist gescheitert.' }
    case 'delivery.created':
      return { ...base, tone: 'loot', title: 'Beute eingegangen', text: goal || 'Eine neue Lieferung liegt bereit.' }
    case 'delivery.applied':
      return { ...base, tone: 'loot', title: 'Beute wird eingearbeitet', text: goal || 'Die Lieferung ist angewendet.' }
    case 'thread.created':
      return { ...base, tone: 'scene', title: 'Neues Gespraech', text: title || 'Ein neues Gespraech ist offen.' }
    case 'thread.message':
      return { ...base, tone: 'scene', title: 'Sagt etwas', text: message || 'Eine Nachricht ist eingegangen.' }
    case 'skill.learned':
      return { ...base, tone: 'skill', title: 'Neue Spur gelernt', text: skillId || 'Eine neue Spur ist da.' }
    case 'skill.upgraded':
      return {
        ...base, tone: 'skill', title: 'Spur waechst',
        text: [skillId, level ? `Stufe ${level}` : ''].filter(Boolean).join(' · ') || 'Eine Spur ist aufgestiegen.',
      }
    case 'progression.level_up':
      return { ...base, tone: 'level', title: 'Stufe erreicht', text: level ? `Stufe ${level}` : 'Eine Figur ist aufgestiegen.' }
    case 'role.rejected':
      return { ...base, tone: 'bad', title: 'Rolle abgelehnt', text: `${clean(payload.actualRole)} nicht erlaubt (erwartet ${clean(payload.expectedRole)}).` }
    default:
      return null
  }
}

export function chronicleBeats(events, context = {}) {
  const limit = Number.isInteger(context.limit) && context.limit > 0 ? context.limit : 12
  const source = Array.isArray(events) ? events : []
  const seen = new Set()
  const beats = []
  for (const event of [...source].sort((a, b) => (Number(b?.seq) || 0) - (Number(a?.seq) || 0))) {
    const beat = storyBeatFor(event, context)
    if (!beat || seen.has(beat.seq)) continue
    seen.add(beat.seq)
    beats.push(beat)
    if (beats.length >= limit) break
  }
  return beats
}

export function latestStoryBeat(events, context = {}) {
  return chronicleBeats(events, { ...context, limit: 1 })[0] || null
}

// Gleiche aufeinanderfolgende Momente (Typ, Figur, Titel, Text) werden zu
// einer Zeile mit Zaehler gebuendelt; die neueste Sequenz bleibt der Anker.
export function groupBeats(beats) {
  if (!Array.isArray(beats)) return []
  const out = []
  for (const beat of beats) {
    if (!beat || typeof beat !== 'object') continue
    const last = out[out.length - 1]
    if (last && last.type === beat.type && last.actor === beat.actor && last.title === beat.title && last.text === beat.text) {
      last.count += 1
      last.seqs.push(beat.seq)
      continue
    }
    out.push({ ...beat, count: 1, seqs: [beat.seq] })
  }
  return out
}

export function questFocus({ missions = [], jobs = [], threads = [] } = {}) {
  const missionList = listOf(missions)
  const jobList = listOf(jobs)
  const mission = missionList.find((entry) => clean(entry.state) === 'active') || missionList[0] || null
  if (mission) {
    const index = Number.isInteger(mission.stageIndex) && mission.stageIndex >= 0 && mission.stageIndex <= 6 ? mission.stageIndex : null
    const state = clean(mission.state) || 'unbekannt'
    const steps = Object.keys(STAGE_NAMES).map((stage, position) => {
      const done = index !== null && position < index
      const current = index !== null && position === index
      const failed = current && (state === 'failed' || state === 'blocked')
      return {
        id: stage, label: STAGE_NAMES[stage],
        state: failed ? 'failed' : done ? 'done' : current ? 'current' : 'open',
      }
    })
    return {
      kind: 'mission',
      id: clean(mission.id) || null,
      goal: clean(mission.goal) || 'Ohne Ziel',
      state,
      stateLabel: state === 'active' ? 'ist unterwegs' : storyStateLabel(state),
      stageIndex: index,
      stageLabel: storyStageLabel(mission.stage, index),
      actor: '',
      steps,
    }
  }
  const open = [...jobList].reverse().find((job) => clean(job.state)) || null
  if (open) {
    const state = clean(open.state) || 'unbekannt'
    return {
      kind: 'job',
      id: clean(open.id) || null,
      goal: clean(open.goal) || 'Ohne Auftrag',
      state,
      stateLabel: storyStateLabel(state),
      stageIndex: null,
      stageLabel: '',
      actor: clean(open.role) ? roleName(open.role) : '',
      steps: [],
    }
  }
  const threadList = listOf(threads)
  if (threadList.length > 0) {
    const thread = threadList[threadList.length - 1]
    return {
      kind: 'thread',
      id: clean(thread.id) || null,
      goal: clean(thread.title) || 'Offenes Gespraech',
      state: 'active',
      stateLabel: 'wartet auf ein Wort',
      stageIndex: null,
      stageLabel: '',
      actor: clean(thread.role) ? roleName(thread.role) : '',
      steps: [],
    }
  }
  return null
}

export function partyPresence(jobs = []) {
  const latest = new Map()
  for (const job of listOf(jobs)) {
    const role = clean(job.role)
    if (!role) continue
    const at = Number.isFinite(job.updatedAt) ? job.updatedAt : -Infinity
    const prev = latest.get(role)
    if (prev && prev.at > at) continue
    latest.set(role, { role, name: roleName(role), state: clean(job.state) || 'unbekannt', at })
  }
  return [...latest.values()]
    .map(({ at, ...entry }) => ({ ...entry, stateLabel: storyStateLabel(entry.state) }))
    .filter((entry) => ['running', 'queued', 'waiting', 'blocked', 'failed', 'review'].includes(entry.state))
    .sort((a, b) => a.name.localeCompare(b.name))
}
