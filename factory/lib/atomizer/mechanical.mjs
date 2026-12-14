// Mechanische Schicht des Atomizers: reine Regeln ueber Text.
//
// Kein Modell, keine DB, keine Zeit, keinen Zufall. Gleiches Ziel -> gleiche
// Schritte. Sie erkennt explizite Listen, Dateien, Saetze und Klauseln; was
// daraus kein gueltiger Plan wird, meldet sie als Grund zurueck, statt zu raten.
import { planProblem } from '../domain/contract.mjs'
import { ATOMIZER_MAX_GOAL_CHARS, ATOMIZER_MAX_STEPS, ATOMIZER_STAGE_IDS } from './config.mjs'

const ACTION = /\b(fix|fixe|reparier\w*|ändere|aendere|change|rename|umbenenn\w*|update|aktualisier\w*|anpass\w*|bearbeit\w*|optimier\w*|verbesser\w*|erweiter\w*|ergänz\w*|ergaenz\w*|add|hinzufüg\w*|hinzufueg\w*|entfern\w*|lösch\w*|loesch\w*|schreib\w*|bau\w*|implementier\w*|installier\w*|start\w*|stopp\w*|prüf\w*|pruef\w*|test\w*|commit\w*|push\w*|benenn\w*|verschieb\w*|korrigier\w*|mach\w*|beheb\w*|erstell\w*|füg\w*|fueg\w*|öffn\w*|oeffn\w*|schließ\w*|schliess\w*|speicher\w*|lad\w*|send\w*|schick\w*|lies\w*|refactor\w*|migrier\w*|deploy\w*|release\w*|audit\w*|review\w*|analysier\w*|recherchier\w*|plan\w*|entwirf\w*|konzipier\w*)\b/i
const FILE = /\b[\w./-]+\.(?:mjs|js|ts|tsx|jsx|json|md|css|html|txt|yml|yaml|sh|py|go|rs|java|sql)\b/g
const VAGUE_ACTION = /^(mach|mache|tu|erledige|fixe|repariere|optimiere|verbessere|prüfe|pruefe|check)\s+(das|es|dies|alles|mal)\b/i

export function cleanText(value) {
  return String(value || '').replace(/\s+/g, ' ').trim()
}

export function cutText(value, max) {
  const text = String(value || '')
  if (text.length <= max) return text
  return `${text.slice(0, max)}\n[... ${text.length - max} Zeichen gekuerzt]`
}

function shorten(value, max = 80) {
  const text = cleanText(value)
  if (text.length <= max) return text
  const cut = text.slice(0, max)
  const at = cut.lastIndexOf(' ')
  return `${(at > max * 0.6 ? cut.slice(0, at) : cut).trim()}...`
}

function slug(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '')
}

function filesIn(text) {
  return [...new Set(String(text || '').match(FILE) || [])]
}

function listItems(text) {
  const raw = String(text || '')
  const lines = raw.split(/\r?\n/)
  const items = []
  for (const line of lines) {
    const match = line.trim().match(/^(?:\d{1,2}[.)]|[-*•])\s+(.+)$/)
    if (match) items.push(cleanText(match[1]))
  }
  if (items.length >= 2) return items
  // Eine Zeile mit "1. ... 2. ..." ist auch eine Liste. Nur am Anfang, damit
  // "Wir haben 2. Tests" nicht als Nummerierung gilt.
  if (!/^\s*\d{1,2}[.)]\s+/.test(raw)) return []
  return cleanText(raw)
    .split(/\s+(?=\d{1,2}[.)]\s+)/)
    .map((part) => cleanText(part.replace(/^\d{1,2}[.)]\s+/, '')))
    .filter(Boolean)
}

function sentenceItems(text) {
  return String(text || '')
    .split(/(?<=[.!?])\s+|\n+/)
    .map(cleanText)
    .filter((sentence) => sentence.length >= 8)
    .filter((sentence) => ACTION.test(sentence) || filesIn(sentence).length > 0)
}

function clauseItems(text) {
  const parts = String(text || '')
    .split(/;|\bund dann\b|\banschließend\b|\banschliessend\b|\bdanach\b/i)
    .map(cleanText)
    .filter((part) => part.length >= 12 && (ACTION.test(part) || filesIn(part).length > 0))
  return parts.length >= 2 ? parts : []
}

function fileItems(text) {
  const files = filesIn(text)
  if (files.length < 2) return []
  return files.map((file) => ({
    title: `Ändere ${file}`,
    purpose: `Bearbeite ${file} gemäß Ziel: ${shorten(text, 240)}`,
  }))
}

function vagueReason(text, raw = text) {
  const clean = cleanText(text)
  if (!clean) return 'Ziel fehlt'
  if (clean.length > ATOMIZER_MAX_GOAL_CHARS) {
    return `Ziel ist groesser als ${ATOMIZER_MAX_GOAL_CHARS} Zeichen`
  }
  if (clean.length < 4) return 'Ziel ist zu kurz'
  const files = filesIn(clean)
  if (!ACTION.test(clean) && !files.length && listItems(raw).length < 2) {
    return 'kein erkennbares Arbeitsverb und keine Datei'
  }
  if (!files.length && VAGUE_ACTION.test(clean)) return 'Ziel ist zu vage'
  return null
}

function buildMechanical(items, confidence, reason, limit) {
  const selected = items.slice(0, limit)
  const normalized = selected.map((item) => {
    if (typeof item === 'string') {
      return { title: shorten(item, 80), purpose: cleanText(item).slice(0, 500) }
    }
    return {
      title: shorten(item.title, 80),
      purpose: cleanText(item.purpose || item.title).slice(0, 500),
    }
  }).filter((item) => item.title)
  if (!normalized.length) {
    return {
      ok: false, mode: 'none', steps: [], source: 'mechanical',
      confidence: 'none', reason: reason || 'keine Schritte', budgetUsed: 0,
    }
  }
  const ids = normalized.map((item, index) => (
    `implement:${index + 1}-${slug(item.title) || `schritt-${index + 1}`}`
  ))
  const steps = normalized.map((item, index) => ({
    id: ids[index],
    title: item.title,
    purpose: item.purpose || item.title,
    depends_on: index > 0 ? [ids[index - 1]] : [],
    expected_result: `${item.title} ist umgesetzt.`,
    acceptance: `Ergebnis von "${item.title}" liegt vor und ist geprüft.`,
    source: 'mechanical',
  }))
  const issue = planProblem({ steps }, ATOMIZER_STAGE_IDS)
  if (issue) {
    return {
      ok: false, mode: 'none', steps, source: 'mechanical',
      confidence: 'none', reason: issue, budgetUsed: 0,
    }
  }
  return {
    ok: true,
    mode: 'mechanical',
    steps,
    source: 'mechanical',
    confidence,
    reason,
    truncated: items.length > limit,
    budgetUsed: 0,
  }
}

/**
 * Mechanischer Split. Kein Modell, kein Budget, keine Seiteneffekte.
 * Reihenfolge: explizite Liste, mehrere Dateien, Klauseln, Saetze, Einzelschritt.
 * Ein Einzelschritt ist ein gueltiges Ergebnis, wenn das Ziel klar ist; dann
 * braucht auch die semantische Schicht keinen Aufruf.
 */
export function splitMechanical(goal, { context = '', maxSteps = ATOMIZER_MAX_STEPS } = {}) {
  void context // Der Kontext gehoert zum semantischen Rest, nicht in die mechanische Regel.
  const raw = String(goal || '')
  const text = cleanText(raw)
  const reason = vagueReason(text, raw)
  if (reason) {
    return {
      ok: false, mode: 'none', steps: [], source: 'mechanical',
      confidence: 'none', reason, budgetUsed: 0,
    }
  }
  const limit = Math.max(1, Math.min(ATOMIZER_MAX_STEPS, Number(maxSteps) || ATOMIZER_MAX_STEPS))
  const list = listItems(raw)
  if (list.length >= 2) return buildMechanical(list, 'list', `${list.length} Listenpunkte`, limit)
  const files = fileItems(text)
  if (files.length >= 2) return buildMechanical(files, 'files', `${files.length} Dateien`, limit)
  const clauses = clauseItems(text)
  if (clauses.length >= 2) return buildMechanical(clauses, 'clauses', `${clauses.length} Klauseln`, limit)
  const sentences = sentenceItems(raw)
  if (sentences.length >= 2) return buildMechanical(sentences, 'sentences', `${sentences.length} Saetze`, limit)
  return buildMechanical([text], 'single', 'ein klarer Einzelschritt', limit)
}
