// Extraktion und Validierung der Routine-Antworten (Phase 1 und 2):
// JSON schaelen, Auftrag kuerzen, Entwuerfe pruefen. Aus routine.mjs
// ausgelagert, damit beide Dateien unter dem LOC-Cap bleiben.
import { normalizeIntentDraft, normalizePromptBlockDraft, normalizeSkillBlockDraft } from './blocks.mjs'
export function routineError(code, message) {
  const error = new Error(message)
  error.code = code
  return error
}

// Liest das erste vollstaendige JSON-Objekt aus einer Modellantwort. Prosa mit
// Klammern oder mehrere Codebloecke brechen die Extraktion nicht; Objekte mit
// den erwarteten Schluesseln haben Vorrang vor beliebigen Nebenobjekten.
function balancedObjectAt(text, start) {
  let depth = 0
  let inString = false
  let escape = false
  for (let index = start; index < text.length; index += 1) {
    const ch = text[index]
    if (inString) {
      if (escape) escape = false
      else if (ch === '\\') escape = true
      else if (ch === '"') inString = false
      continue
    }
    if (ch === '"') inString = true
    else if (ch === '{') depth += 1
    else if (ch === '}' && --depth === 0) {
      try {
        const parsed = JSON.parse(text.slice(start, index + 1))
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? { parsed, end: index } : null
      } catch {
        return null
      }
    }
  }
  return null
}

export function extractJson(text, keys = [], complete = null) {
  const raw = String(text ?? '').trim()
  const fences = [...raw.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)].map((match) => match[1])
  const candidates = [...fences, raw].filter((entry) => typeof entry === 'string' && entry.trim())
  let fallback = null
  let partial = null
  let best = null
  for (const candidate of candidates) {
    for (let start = candidate.indexOf('{'); start >= 0; start = candidate.indexOf('{', start + 1)) {
      const found = balancedObjectAt(candidate, start)
      if (!found) continue
      // Ein Schema-Echo vor der echten Antwort darf nicht gewinnen: bei
      // mehreren vollstaendigen Kandidaten gilt der letzte (die Antwort).
      if (complete && complete(found.parsed)) best = found.parsed
      if (!partial && keys.some((key) => Object.prototype.hasOwnProperty.call(found.parsed, key))) partial = found.parsed
      if (!fallback) fallback = found.parsed
      start = found.end
    }
  }
  return best || partial || fallback
}

function stringList(value) {
  if (!Array.isArray(value)) return []
  return value
    .filter((entry) => typeof entry === 'string' && entry.trim())
    .map((entry) => entry.trim().slice(0, 500))
}

export const MAX_TASK_CHARS = 2000

// Ueberlanger Phase-1-Auftrag wird nicht verworfen, sondern auf das Budget
// gekuerzt (Kopf + Ende bleiben lesbar); die Routine laeuft weiter.
export function clampTask(value, max = MAX_TASK_CHARS) {
  const text = typeof value === 'string' ? value.trim() : ''
  if (text.length <= max) return text
  const tail = Math.floor((max - 3) / 3)
  const head = max - 3 - tail
  return `${text.slice(0, head).trim()} … ${text.slice(-tail).trim()}`
}

export function parsePhase1(text) {
  const parsed = extractJson(text, ['task', 'summary'],
    (block) => typeof block.task === 'string' && block.task.trim().length > 0
      && typeof block.summary === 'string' && block.summary.trim().length > 0)
  if (!parsed) throw routineError('routine_invalid_phase1', 'Phase 1 lieferte kein gueltiges JSON-Objekt.')
  const summary = typeof parsed.summary === 'string' ? parsed.summary.trim() : ''
  const rawTask = typeof parsed.task === 'string' ? parsed.task.trim() : ''
  if (!summary) throw routineError('routine_invalid_phase1', 'Phase 1: summary fehlt.')
  if (!rawTask) throw routineError('routine_invalid_phase1', 'Phase 1: task fehlt.')
  const task = clampTask(rawTask)
  return {
    summary: summary.slice(0, 4000),
    patterns: stringList(parsed.patterns),
    anomalies: stringList(parsed.anomalies),
    priorities: stringList(parsed.priorities),
    task,
  }
}

// Ein Rollenfehler aus der Whitelist behaelt seinen Code; alles andere wird
// als ungueltiger Phase-2-Entwurf gemeldet.
function draftError(error) {
  return routineError(error?.code === 'role_invalid' ? 'role_invalid' : 'routine_invalid_phase2', error?.message || 'Phase 2: Entwurf ungueltig.')
}

export function parsePhase2(text, { skillEngine } = {}) {
  const parsed = extractJson(text, ['promptBlocks', 'skillBlocks', 'intents'],
    (block) => Array.isArray(block.promptBlocks) && Array.isArray(block.skillBlocks))
  if (!parsed || !Array.isArray(parsed.promptBlocks) || !Array.isArray(parsed.skillBlocks)) throw routineError('routine_invalid_phase2', 'Phase 2 lieferte kein gueltiges JSON-Objekt.')
  const rawPrompt = Array.isArray(parsed.promptBlocks) ? parsed.promptBlocks : []
  const rawSkill = Array.isArray(parsed.skillBlocks) ? parsed.skillBlocks : []
  const rawIntents = Array.isArray(parsed.intents) ? parsed.intents : []
  // Entscheidung: leere Listen sind erlaubt; ein Lauf muss nichts erfinden.
  const rejected = []
  const promptBlocks = []
  for (const draft of rawPrompt) {
    try {
      promptBlocks.push({
        ...normalizePromptBlockDraft(draft),
        rationale: typeof draft?.rationale === 'string' ? draft.rationale.trim().slice(0, 500) : '',
      })
    } catch (error) {
      // Eine unreparierbar ungueltige Rolle verwirft nur diesen Block sichtbar,
      // statt den ganzen Lernlauf zu beenden; andere Feldfehler bleiben hart.
      if (error?.message === 'role ist ungueltig') {
        rejected.push({ kind: 'prompt', reason: error.message, title: typeof draft?.title === 'string' ? draft.title.trim().slice(0, 80) : '' })
        continue
      }
      throw draftError(error)
    }
  }
  let skillBlocks
  let intents
  try {
    skillBlocks = rawSkill.map((draft) => ({
      ...normalizeSkillBlockDraft(draft),
      rationale: typeof draft?.rationale === 'string' ? draft.rationale.trim().slice(0, 500) : '',
    }))
    intents = rawIntents.map((draft) => normalizeIntentDraft(draft))
  } catch (error) {
    throw draftError(error)
  }
  const libraryIds = new Set((skillEngine?.list?.() || []).map((skill) => skill.id))
  for (const block of skillBlocks) {
    if (libraryIds.has(block.skillId)) {
      throw routineError('routine_invalid_phase2', `Phase 2: skillId ${block.skillId} ueberschreibt einen Bibliotheks-Skill.`)
    }
  }
  return { promptBlocks, skillBlocks, intents, rejected }
}
