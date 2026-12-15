// Ereignis-Katalog der Oberfläche. Er leitet ausschließlich aus echten
// Runtime-Daten ab, was sich seit dem letzten Poll geändert hat: Job-Zustände,
// Skill-Impulse, Skill-Aktivierungen, echte Nachrichteninhalte, Level und
// Fusion. Kein Event ohne Runtime-Beleg. Jedes Event trägt eine stabile ID,
// damit der Scheduler dasselbe Ereignis nie zweimal abspielt. Der erste
// Snapshot je Quelle ist die Baseline und löst keine Animation aus (kein
// Abspielen beim erneuten Laden). Die alten Kind-Funktionen (jobEvents,
// battleEvents, levelEvent) bleiben für bestehende Aufrufer erhalten; die
// Oberfläche nutzt deriveEvents/messageEvents/fusionEvent.
import { jobGroup } from './api.js'
import { nameFor } from '../../ui/cast.js'
import { UNDELIVERED_EVENTS } from '../../ui/scheduler.js'

export const EVENT_KINDS = Object.freeze([
  'start', 'done', 'blocked', 'failed', 'level',
  'vote', 'approve', 'veto', 'fusion', 'ping',
])

// Sichtbare Entsprechung je Ereignis: Symbol + Wort. Farbe traegt nie allein.
export const EVENT_WORD = Object.freeze({
  start: { symbol: '▶', word: 'Arbeit gestartet' },
  done: { symbol: '✓', word: 'Fertig mit Beleg' },
  blocked: { symbol: '!', word: 'Blockiert' },
  failed: { symbol: '✕', word: 'Gescheitert' },
  level: { symbol: '★', word: 'Level-Aufstieg' },
  vote: { symbol: '◆', word: 'Stimme abgegeben' },
  approve: { symbol: '✓', word: 'Freigegeben' },
  veto: { symbol: '✕', word: 'Veto' },
  fusion: { symbol: '✦', word: 'Fusion' },
  ping: { symbol: '●', word: 'Ping' },
})

// Spezifikation 10.4: Welcher Runtime-Jobzustand löst welche Klasse aus?
// `cancelled`, `complete_with_errors` und `retired` stehen hier bewusst
// nicht: sie sind weder ein sauberer Abschluss noch ein Fehlschlag.
const JOB_EVENT = Object.freeze({
  queued: 'job.assigned',
  claimed: 'job.started',
  running: 'job.started',
  waiting: 'job.waiting',
  blocked: 'job.blocked',
  complete: 'job.completed',
  done: 'job.completed',
  failed: 'job.failed',
})

const IMPULSE_EVENT = Object.freeze({
  learned: 'skill.learned',
  upgraded: 'skill.upgraded',
  fused: 'skill.fused',
})

// Chat-Zeilen, deren Inhalt direkt aus Runtime-Feldern stammt (Ergebnis,
// Fehlergrund, Skill-Impuls). Reine Prozesszeilen (`accept-`, `start-`) und
// die Wartestatus-Zeile (`ask-`) sind keine Nachricht und werden nicht
// gesprochen; sie bleiben nur im Chat-Feed.
const MESSAGE_PREFIXES = Object.freeze(['done-', 'bad-', 'imp-'])

// Platzhalter, solange die Job-Akte (Ergebnis) noch nicht geladen ist. Er ist
// keine echte Nachricht und loest deshalb keine Sprechblase aus.
const FALLBACK_FINISHED = 'Fertig. Zusammenfassung liegt nicht vor.'

const MAX_IDS = 600

const trim = (set) => {
  while (set.size > MAX_IDS) set.delete(set.values().next().value)
}

// Ein leerer Cursor für die Ereignis-Ableitung. Er lebt in einem Ref der
// Oberfläche und wird bei jedem Poll fortgeschrieben.
export function createFeed() {
  return { jobs: null, progression: null, messages: null, level: null }
}

// Sichtbare Zustandsgruppe eines Jobs für Pose und Scheduler-Abgleich.
// `cancelled` ist abgebrochen, nicht gescheitert; alles Unbekannte bleibt
// `sonstig` und animiert weder Done noch Failed.
export function visualGroup(state) {
  const value = String(state || '')
  if (value === 'running' || value === 'claimed') return 'laeuft'
  if (value === 'queued' || value === 'waiting') return 'wartet'
  if (value === 'blocked') return 'blockiert'
  if (value === 'complete' || value === 'done') return 'fertig'
  if (value === 'failed') return 'fehler'
  if (value === 'cancelled') return 'abgebrochen'
  return 'sonstig'
}

// Zustand je Figur (Personenname), wie ihn die Bühne zeigt. Aktive Arbeit
// schlägt ältere terminale Jobs, damit kein alter Fehlschlag einen laufenden
// Auftrag überdeckt. Die Karte ist die Wahrheit für `reconcile`.
const RANK = Object.freeze({ laeuft: 0, blockiert: 1, wartet: 2, fehler: 3, fertig: 4, abgebrochen: 5, sonstig: 6, idle: 7 })

export function agentStates(status) {
  const map = new Map()
  const jobs = Array.isArray(status?.jobs) ? status.jobs : []
  for (const job of jobs) {
    const name = nameFor(job.role || 'unbekannt')
    const group = visualGroup(job.state)
    const previous = map.get(name)
    if (previous === undefined || (RANK[group] ?? 6) < (RANK[previous] ?? 7)) map.set(name, group)
  }
  for (const agent of status?.agents || []) {
    const name = nameFor(agent.role)
    if (!map.has(name)) map.set(name, 'idle')
  }
  return map
}

const jobAnchor = (job) => job.finishedAt || job.startedAt || job.createdAt || job.state || ''

const KIND_FOR_CLASS = Object.freeze({
  'job.assigned': 'start',
  'job.started': 'start',
  'job.completed': 'done',
  'job.blocked': 'blocked',
  'job.failed': 'failed',
  'agent.message.received': 'ping',
  'skill.learned': 'level',
  'skill.upgraded': 'level',
  'skill.fused': 'fusion',
  'progression.level_up': 'level',
})

function jobEvent(job, eventClass) {
  const role = job.role || 'unbekannt'
  return Object.freeze({
    id: `job:${job.id}:${eventClass}:${job.state}:${jobAnchor(job)}`,
    class: eventClass,
    kind: KIND_FOR_CLASS[eventClass] || null,
    target: nameFor(role),
    role,
    jobId: job.id,
    state: String(job.state || ''),
  })
}

function progressionCursor(feed, progression) {
  const impulses = new Set((progression.recentImpulses || []).map((row) => String(row.id)))
  const activations = new Set((progression.recentActivations || []).map((row) => String(row.id)))
  feed.progression = { impulses, activations }
}

// Stabile ID fuer Fusionen: direkte API-Antwort und Progression-Impuls
// beschreiben dasselbe Ereignis und muessen dieselbe ID tragen, damit der
// Scheduler es nur einmal spielt. Der Schluessel kommt aus echten Runtime-
// Feldern (skillKey/Name/Kennung), nie aus einer Uhrzeit.
export function fusedId(target, { skillKey = '', skillName = '', skillId = '' } = {}) {
  const anchor = skillKey || skillName || skillId || ''
  return `skill.fused:${target}:${anchor}`
}

// Leitet Ereignisse aus dem echten Status, der echten Progression und dem
// echten Level ab. `jobs` muss ein geladener Status sein (Array); `null`
// wird ignoriert und setzt keine Baseline. Der erste echte Snapshot ist die
// Baseline und liefert keine Ereignisse.
export function deriveEvents(feed, { jobs = null, progression = null, level = undefined } = {}) {
  const events = []
  if (Array.isArray(jobs)) {
    if (!feed.jobs) {
      feed.jobs = new Map(jobs.map((job) => [job.id, String(job.state || '')]))
    } else {
      for (const job of jobs) {
        const next = String(job.state || '')
        const had = feed.jobs.get(job.id)
        feed.jobs.set(job.id, next)
        if (had === next) continue
        const eventClass = JOB_EVENT[next]
        if (!eventClass) continue
        // Der Zustand `queued` -> `running` in einem Poll ist ein Start; ein
        // neuer Job, der direkt als `running` erscheint, ebenfalls.
        events.push(jobEvent(job, eventClass))
      }
    }
  }
  if (progression && typeof progression === 'object') {
    if (!feed.progression) {
      progressionCursor(feed, progression)
    } else {
      for (const impulse of progression.recentImpulses || []) {
        const id = String(impulse.id)
        if (feed.progression.impulses.has(id)) continue
        feed.progression.impulses.add(id)
        trim(feed.progression.impulses)
        const eventClass = IMPULSE_EVENT[impulse.action]
        if (!eventClass) continue
        const role = impulse.role || 'unbekannt'
        const target = nameFor(role)
        const stableId = eventClass === 'skill.fused'
          ? fusedId(target, { skillKey: impulse.skillKey, skillName: impulse.skillName })
          : `impulse:${id}`
        events.push(Object.freeze({
          id: stableId,
          class: eventClass,
          kind: KIND_FOR_CLASS[eventClass] || null,
          target,
          role,
          text: String(impulse.summary || ''),
          skillKey: impulse.skillKey || null,
        }))
      }
      for (const activation of progression.recentActivations || []) {
        const id = String(activation.id)
        if (feed.progression.activations.has(id)) continue
        feed.progression.activations.add(id)
        trim(feed.progression.activations)
        const role = activation.role || 'unbekannt'
        events.push(Object.freeze({
          id: `activation:${id}`,
          class: 'skill.activated',
          kind: null,
          target: nameFor(role),
          role,
          text: activation.skillName ? activation.skillName + ' aktiviert' : '',
          skillKey: activation.skillKey || null,
        }))
      }
    }
  }
  if (level !== undefined && level !== null && Number.isFinite(Number(level))) {
    const next = Number(level)
    if (feed.level === null || feed.level === undefined) {
      feed.level = next
    } else {
      const previous = feed.level
      feed.level = next
      if (next > previous) {
        events.push(Object.freeze({
          id: `level:${previous}->${next}`,
          class: 'progression.level_up',
          kind: 'level',
          target: 'Bühne',
          role: null,
          text: 'Level ' + next,
        }))
      }
    }
  }
  return events
}

// Sprechblasen-Ereignisse aus der echten Chat-Sicht: nur Zeilen, deren Inhalt
// aus Runtime-Feldern stammt (Ergebnis, Fehlergrund, Impuls) und deren Autor
// eine Figur ist. Der erste Snapshot ist Baseline; ein Platzhalter ohne
// Zusammenfassung zaehlt zur Baseline, loest aber keine Blase aus. Spaetere
// Platzhalter werden nicht gemerkt, damit die echte Zusammenfassung nach
// Laden der Job-Akte genau einmal erscheint.
export function messageEvents(feed, rows = null) {
  const events = []
  if (!Array.isArray(rows)) return events
  const usable = rows.filter((row) => {
    if (!row || row.mine || !row.role || !row.text) return false
    return MESSAGE_PREFIXES.some((prefix) => String(row.key || '').startsWith(prefix))
  })
  if (!feed.messages) {
    // Baseline: echte Texte merken, Platzhalter ohne Zusammenfassung nicht.
    // So blockiert ein Platzhalter nie die spaetere echte Zusammenfassung,
    // und ein Reload spielt vorhandene echte Texte trotzdem nicht ab.
    feed.messages = new Set(usable
      .filter((row) => String(row.text) !== FALLBACK_FINISHED)
      .map((row) => String(row.key)))
    return events
  }
  for (const row of usable) {
    const key = String(row.key)
    if (feed.messages.has(key)) continue
    if (String(row.text) === FALLBACK_FINISHED) continue
    feed.messages.add(key)
    trim(feed.messages)
    const role = row.role || 'unbekannt'
    events.push(Object.freeze({
      id: `message:${key}`,
      class: 'agent.message.received',
      kind: KIND_FOR_CLASS['agent.message.received'],
      target: nameFor(role),
      role,
      text: String(row.text || ''),
    }))
  }
  return events
}

// Fusionseffekt ausschließlich nach erfolgreicher Runtime-Antwort. Die ID
// kommt aus echten Ergebnisfeldern und ist identisch mit der des
// Progression-Impulses; eine abgelehnte Fusion erzeugt kein Ereignis.
export function fusionEvent(result, { role = null, text = '' } = {}) {
  if (!result || result.ok === false) return null
  const skill = result.skill || null
  if (!skill) return null
  const actor = role || result.role || 'unbekannt'
  const target = nameFor(actor)
  const summary = String(text || result.summary || (skill.name ? skill.name + ' fusioniert' : ''))
  if (!skill.key && !skill.name && !skill.id) return null
  const id = fusedId(target, { skillKey: skill.key, skillName: skill.name, skillId: skill.id })
  return Object.freeze({
    id,
    class: 'skill.fused',
    kind: 'fusion',
    target,
    role: actor,
    text: summary,
    skillKey: skill.key || null,
  })
}

// `relation.confirmed` bleibt ohne Animation; die bewusste Entscheidung und
// die Liste stehen an einer Stelle in scheduler.js (UNDELIVERED_EVENTS).
// Hier wird sie nur fuer Aufrufer weitergereicht, es gibt keinen Ersatz.
export { UNDELIVERED_EVENTS }

// --- Kompatibilitaetsfunktionen fuer bestehende Aufrufer -------------------
// Kind-basierte Ableitung (Sammelstand). Die Oberflaeche nutzt deriveEvents;
// diese Funktionen bleiben fuer alte Aufrufer und Tests erhalten.
export function jobEvents(previousJobs = [], nextJobs = []) {
  const before = new Map((previousJobs || []).map((job) => [job.id, String(job.state)]))
  const events = []
  for (const job of nextJobs || []) {
    const was = before.get(job.id)
    const now = String(job.state)
    if (was === now) continue
    const group = jobGroup(now)
    if (group === 'laeuft' && was !== 'running' && was !== 'claimed') {
      events.push({ kind: 'start', jobId: job.id, role: job.role })
    } else if (group === 'fertig') {
      events.push({ kind: 'done', jobId: job.id, role: job.role })
    } else if (group === 'blockiert') {
      events.push({ kind: 'blocked', jobId: job.id, role: job.role })
    } else if (group === 'fehler') {
      events.push({ kind: 'failed', jobId: job.id, role: job.role })
    }
  }
  return events
}

const ballotCount = (battle) => {
  if (Array.isArray(battle?.vote?.ballots)) return battle.vote.ballots.length
  if (Array.isArray(battle?.votes)) return battle.votes.length
  return null
}

export function battleEvents(previous = null, next = null) {
  if (!next) return []
  const events = []
  const beforeVotes = ballotCount(previous)
  const nowVotes = ballotCount(next)
  if (beforeVotes !== null && nowVotes !== null && nowVotes > beforeVotes) {
    events.push({ kind: 'vote', battleId: next.id, count: nowVotes })
  }
  const was = previous?.status || null
  if (was && was !== next.status) {
    if (next.status === 'approved') events.push({ kind: 'approve', battleId: next.id })
    if (next.status === 'vetoed') events.push({ kind: 'veto', battleId: next.id })
  }
  return events
}

export function levelEvent(previousLevel, nextLevel) {
  if (previousLevel === null || previousLevel === undefined) return null
  if (nextLevel === null || nextLevel === undefined) return null
  return Number(nextLevel) > Number(previousLevel) ? { kind: 'level', level: Number(nextLevel) } : null
}
