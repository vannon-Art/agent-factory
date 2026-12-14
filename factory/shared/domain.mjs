// Gemeinsame, reine Domaenenlogik fuer Server, UI und Tests. Keine Node-API,
// keine Datenbank und kein HTTP: hier stehen nur benannte Regeln, die sonst
// dreimal in server.mjs, app.js und dem Orchestrator liegen.

// Ereignis -> Satz liegt in einer eigenen Datei: 172 Ereignistypen mit einer
// Regel je Familie passen nicht in diese Fassade. Der Re-Export haelt den
// bestehenden Import `/ui/domain.js` gueltig.
import { narrateTraceEvent, spokenSentence } from './ereignis-sprache.mjs'
export { narrateTraceEvent, narrateEventParts, eventLanguageFaults, hasTextDebris, spokenClause, spokenSentence, roleName, EVENT_FALLBACK } from './ereignis-sprache.mjs'

export function clampCount(value, fallback, min, max) {
  const n = Number(value ?? fallback)
  return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.trunc(n))) : fallback
}

export function jobState(job) {
  return job?.status || job?.state || 'queued'
}

export function eventKind(type) {
  const value = String(type || '')
  if (value.startsWith('tool.')) return 'tool'
  if (value.startsWith('routing.')) return 'routing'
  if (value.startsWith('board.')) return 'board'
  if (value.startsWith('orchestrator.')) return 'adjust'
  if (value.startsWith('skill.')) return 'skill'
  if (value.startsWith('progression.')) return 'progression'
  if (value.startsWith('job.') || value.startsWith('llm.')) return 'job'
  return 'system'
}


export function sessionTurnState(job) {
  return jobState(job)
}

export function wantsOrchestrator(body = {}) {
  return body.orchestrator === true || body.orchestrator === 'true' ||
    String(body.role || '').toLowerCase() === 'orchestrator' ||
    body.hierarchical === true || body.hierarchical === 'true'
}

export function swarmPolicy(input = {}, defaults = {}) {
  return {
    collectors: clampCount(input.collectors, defaults.collectors ?? 4, 1, 12),
    thinkers: clampCount(input.thinkers, defaults.thinkers ?? 1, 0, 2),
    editors: clampCount(input.editors, defaults.editors ?? 2, 0, 6),
    reviewers: clampCount(input.reviewers, defaults.reviewers ?? 3, 1, 8),
  }
}

export function buildFlatSwarmTasks(goal, policy) {
  const tasks = []
  for (let i = 1; i <= policy.collectors; i++) {
    tasks.push({ role: 'code-researcher', task: `Bereich ${i}/${policy.collectors} sammeln: ${goal}. Lies nur diesen Ausschnitt, belege Pfad:Zeile, kein Vollbaum.` })
  }
  for (let i = 1; i <= policy.thinkers; i++) {
    tasks.push({ role: 'thinker', task: `Gesamtplan ${i}/${policy.thinkers}: ${goal}. Die Sammler laufen parallel; nutze den Session-Digest und markiere fehlende Befunde als offen. Scope und Abnahme knapp halten.` })
  }
  for (let i = 1; i <= policy.editors; i++) {
    tasks.push({ role: 'editor', task: `Kleiner Edit ${i}/${policy.editors}: ${goal}. Nur den zugewiesenen Bereich aendern, keine Sammelrefactors. Fehlt ein belegter Plan, blockiere statt zu raten.` })
  }
  for (let i = 1; i <= policy.reviewers; i++) {
    tasks.push({ role: 'crosscheck', task: `Review ${i}/${policy.reviewers}: ${goal}. Pruefe den aktuellen Stand adversarial, markiere offene Edits als findings.` })
  }
  return tasks
}

// Deterministisch-variante Textgenerierung fuer Laufzeit-Events, XP-Dialoge,
// Skill-Impulse, Schmiede-Puls und Buehnenzustaende (ohne feste Einheitsphrasen).

export function hashSeed(input) {
  const s = String(input ?? '')
  let h = 2166136261
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

export function pickVariant(variants, seed) {
  if (!Array.isArray(variants) || variants.length === 0) return ''
  const idx = hashSeed(seed) % variants.length
  return variants[idx]
}

const ROLE_FLAIR = Object.freeze({
  orchestrator: { title: 'Gildenmeister', toolNoun: 'Leitstab', roomVerb: 'koordiniert' },
  'department-manager': { title: 'Sektor-Vogt', toolNoun: 'Sektor-Tafel', roomVerb: 'steuert' },
  'team-lead': { title: 'Taktik-Hauptmann', toolNoun: 'Marschplan', roomVerb: 'taktet' },
  thinker: { title: 'Runen-Denker', toolNoun: 'Architektur-Karte', roomVerb: 'durchdenkt' },
  atomizer: { title: 'Werkstück-Teiler', toolNoun: 'Trennkeil', roomVerb: 'schneidet' },
  editor: { title: 'Code-Schmied', toolNoun: 'Amboss', roomVerb: 'schmiedet' },
  crosscheck: { title: 'Prüf-Klinge', toolNoun: 'Prüfmaß', roomVerb: 'durchleuchtet' },
  'static-analyst': { title: 'Siegel-Wächter', toolNoun: 'Prüfsiegel', roomVerb: 'prüft' },
  'test-agent': { title: 'Prüf-Gefährte', toolNoun: 'Prüfstand', roomVerb: 'verifiziert' },
  'red-team': { title: 'Schatten-Späher', toolNoun: 'Schwachstellen-Linse', roomVerb: 'sondiert' },
  harden: { title: 'Bollwerk-Schmied', toolNoun: 'Schutzwall', roomVerb: 'härtet' },
  compress: { title: 'Sieb-Meister', toolNoun: 'Feinsieb', roomVerb: 'verdichtet' },
  distill: { title: 'Alchemist', toolNoun: 'Destille', roomVerb: 'destilliert' },
})

function flairFor(role) {
  const key = String(role || '').toLowerCase()
  return ROLE_FLAIR[key] || { title: key || 'Gefährte', toolNoun: 'Werkbank', roomVerb: 'bearbeitet' }
}

export function narrateActivityPulse({
  activeJob = null,
  latestEvent = null,
  recentCompleted = null,
  actorName = '',
  phaseLabel = '',
  taskShort = '',
  nowMs = 0,
} = {}) {
  const minuteSeed = Math.floor((nowMs || 0) / 45000)
  if (activeJob) {
    const role = activeJob.role || ''
    const flair = flairFor(role)
    const name = actorName || role
    // Die Aufgabe wird gesprochen, nicht zitiert: technischer Schutt faellt
    // auf einen ruhigen Satz aus den Fakten zurueck (ereignis-sprache).
    const task = spokenSentence(taskShort || activeJob.state, '')
    const tagText = phaseLabel || pickVariant(['Im Takt', 'Am Werk', 'Wacht'], `${activeJob.id}|tag`)
    const summary = pickVariant([
      task ? `${name} ${flair.roomVerb}. ${task}` : `${name} ${flair.roomVerb}.`,
      task ? `${name} am ${flair.toolNoun}. ${task}` : `${name} am ${flair.toolNoun}.`,
      task ? `${tagText}. ${name}. ${task}` : `${tagText}. ${name} ist am Werk.`,
    ], `${activeJob.id}|${activeJob.state}|${task}`)
    return { tagText, summary }
  }
  if (latestEvent) {
    const evType = String(latestEvent.type || '')
    const rawSummary = narrateTraceEvent(latestEvent).replace(/^[a-z0-9_-]+\s{2}/i, '').trim()
    const cleanActor = String(actorName || '').trim()
    const alreadyStartsWithActor = cleanActor && rawSummary.toLowerCase().startsWith(cleanActor.toLowerCase())
    const summary = rawSummary
      ? (cleanActor && !alreadyStartsWithActor && rawSummary.toLowerCase() !== cleanActor.toLowerCase()
          ? `${cleanActor}. ${rawSummary}`
          : rawSummary)
      : `${cleanActor ? `${cleanActor}. ` : ''}Ein neuer Vorgang ist eingetroffen.`
    const tagText = evType.startsWith('llm.') ? 'Stimme'
      : evType.startsWith('tool.') ? (latestEvent.werkzeug || latestEvent.payload?.werkzeug || 'Klinge')
      : evType.startsWith('routing.') ? 'Pfad'
      : evType.startsWith('skill.') ? 'Talent'
      : evType.startsWith('progression.') ? 'Erfahrung'
      : 'Impuls'
    return { tagText, summary }
  }
  if (recentCompleted) {
    const name = actorName || recentCompleted.role || 'Gilde'
    const doneTask = spokenSentence(taskShort, '')
    return {
      tagText: recentCompleted.exit === 0 ? 'Vollendet' : 'Geprüft',
      summary: pickVariant([
        doneTask ? `${name} legte die Arbeit ab. ${doneTask}` : `${name} legte die Arbeit ab.`,
        doneTask ? `Zuletzt am Amboss. ${name}. ${doneTask}` : `Zuletzt am Amboss. ${name} hat abgelegt.`,
      ], `${recentCompleted.id}|done`),
    }
  }
  return {
    tagText: pickVariant(['Wacht', 'Ruht', 'Bereit'], `idle-tag|${minuteSeed}`),
    summary: pickVariant([
      'Die Gilde ist bereit. Wache am Feuer.',
      'Die Werkbänke sind geordnet. Sie warten auf den nächsten Funken.',
      'Ruhige Halle. Die Schmiede hält den Takt bereit.',
      'Alle Plätze sind aufmerksam. Bereit für neue Aufträge.',
    ], `idle-sum|${minuteSeed}`),
  }
}

