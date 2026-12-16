// Bewertungsgrundlage fuer terminale Arbeit. Qualitaet ist kein Eimer aus sieben
// if-Zweigen mehr, sondern eine Summe aus nachpruefbaren Signalen, die der Job
// tatsaechlich liefert: Contract-Gueltigkeit, Contract-Struktur, Anzahl und Art
// der Evidence-Eintraege, ob ein Evidence-Eintrag zum Auftrag passt, Warnungen
// und Contract-Fehler.
//
// Jeder Anteil ist eine Konstante mit Bedeutung. Wer eine Zahl aendert, aendert
// die Messung — deshalb stehen sie hier und nicht im Rumpf von
// `recordAgentWorkTelemetry`.
//
// Monotonie: bei gleichem Job-Zustand (clean/warn/blocked/contractError/failed)
// ergibt mehr belegte Evidenz nie einen kleineren Wert. Die Zuschlaege haengen
// ausschliesslich von Evidenz und Contract ab, die Abzuege ausschliesslich von
// Warnung und Contract-Fehler — also von derselben Zustandsgruppe. Ein reicher
// Warn-Job kann ueber einem leeren Clean-Job liegen; das ist gewollt, denn der
// Zustand allein ist die schlechtere Aussage.

// Exit 95 kommt aus der einen Tabelle, nicht als Zahl in den Rumpf.
import { JOB_EXIT } from './job-exit.mjs'

/** Grundwert je Job-Zustand. Der Zustand bleibt das erste Signal. */
export const QUALITY_STATE_BASE = Object.freeze({
  clean: 0.50,
  warn: 0.34,
  blocked: 0.20,
  contractError: 0.12,
  failed: 0.06,
})

/** Ein syntaktisch gueltiger Contract (Objekt, kein Array, kein Contract-Fehler). */
export const QUALITY_CONTRACT = 0.08

/** Struktur im Contract: je vorhandenem Pflichtfeld role/status/summary 0.02, max. 0.04. */
export const QUALITY_CONTRACT_FIELD = 0.02
export const QUALITY_CONTRACT_FIELDS_MAX = 0.04

/** Ein belegter Evidence-Eintrag zaehlt 0.03, die Summe ist bei 0.12 gedeckelt. */
export const QUALITY_EVIDENCE_PER_ENTRY = 0.03
export const QUALITY_EVIDENCE_MAX = 0.12

/** Je belegter Evidence-Art (path/command/test/claim/object) 0.02, max. 0.08. */
export const QUALITY_EVIDENCE_KIND = 0.02
export const QUALITY_EVIDENCE_KIND_MAX = 0.08

/** Erlaubte Evidence-Arten. Mehr Arten gibt es nicht, keine stillen Synonyme. */
export const EVIDENCE_KINDS = Object.freeze(['path', 'command', 'test', 'claim', 'object'])

/** Ein Evidence-Eintrag, der einen Pfad oder Begriff des Auftrags nennt. */
export const QUALITY_PROOF = 0.10

/** Abzuege. Sie haengen am Zustand, nicht an der Evidenz. */
export const QUALITY_WARNING = 0.08
export const QUALITY_CONTRACT_ERROR = 0.20

export const QUALITY_MIN = 0
export const QUALITY_MAX = 1

/** Mindestlaenge eines Auftragsbegriffs, der als Nachweis zaehlen darf. */
export const QUALITY_PROOF_MIN_TOKEN = 6

// Begriffe, die in fast jedem Auftrag stehen und deshalb nichts belegen.
const PROOF_STOPWORDS = new Set([
  'auftrag', 'aufgabe', 'system', 'nichts', 'werden', 'sollen', 'bitte',
  'diese', 'dieser', 'dieses', 'damit', 'allein', 'immer', 'wieder',
])

const FILE_IN_TEXT = /\b[\w./-]+\.(?:mjs|js|ts|tsx|jsx|json|md|css|html|txt|yml|yaml|sh|py|go|rs|java|sql)\b/gi
const COMMAND_ENTRY = /^\s*(?:\$|node\s|npm\s|npx\s|git\s|bash\s|sh\s|python\s)/
const TEST_ENTRY = /\b(?:test|tests|suite|spec|npm\s+run\s+test)[\s.:/-]/i

const clamp = (value, min, max) => Math.max(min, Math.min(max, Number(value) || 0))
const round4 = (value) => Number(Number(value).toFixed(4))

function parseContract(value) {
  if (value && typeof value === 'object') return Array.isArray(value) ? null : value
  if (typeof value !== 'string' || !value.trim()) return null
  try {
    const parsed = JSON.parse(value)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null
  } catch {
    return null
  }
}

/**
 * Evidence-Art. Die Art ist die einzige Aussage, die ein Eintrag ueber sich
 * selbst macht: Pfad, Kommando, Test oder freie Behauptung. Mehr wird nicht
 * geraten.
 */
export function evidenceKind(entry) {
  if (entry && typeof entry === 'object') {
    // Ein Produzent, der seine Evidence schon klassifiziert, wird nicht
    // ueberschrieben: `kind`/`type` sind die Aussage des Eintrags selbst.
    const declared = String(entry.kind || entry.type || '').trim().toLowerCase()
    return EVIDENCE_KINDS.includes(declared) ? declared : 'object'
  }
  const text = String(entry ?? '').trim()
  if (!text) return 'empty'
  if (COMMAND_ENTRY.test(text)) return 'command'
  if (TEST_ENTRY.test(text)) return 'test'
  FILE_IN_TEXT.lastIndex = 0
  if (FILE_IN_TEXT.test(text)) {
    FILE_IN_TEXT.lastIndex = 0
    return 'path'
  }
  return 'claim'
}

/**
 * Passt mindestens ein Evidence-Eintrag zum Auftrag? Geprueft werden nur zwei
 * nachpruefbare Bruecken: ein Dateipfad aus dem Auftrag steht im Nachweis, oder
 * ein Begriff mit mindestens `QUALITY_PROOF_MIN_TOKEN` Zeichen steht in beiden.
 * Kein Treffer ist kein Nachweis; geraten wird nichts.
 */
export function evidenceMatchesTask(evidence, taskText) {
  if (!Array.isArray(evidence) || !evidence.length) return false
  const task = String(taskText || '')
  if (!task.trim()) return false
  const files = new Set((task.match(FILE_IN_TEXT) || []).map((file) => file.toLowerCase()))
  FILE_IN_TEXT.lastIndex = 0
  const tokens = new Set(
    (task.toLowerCase().match(/[a-zäöüß0-9_./-]+/g) || [])
      .filter((token) => token.length >= QUALITY_PROOF_MIN_TOKEN && !PROOF_STOPWORDS.has(token)),
  )
  for (const entry of evidence) {
    const text = String(typeof entry === 'string' ? entry : JSON.stringify(entry ?? '')).toLowerCase()
    if (!text.trim()) continue
    for (const file of files) {
      if (file && text.includes(file)) return true
    }
    for (const token of tokens) {
      if (text.includes(token)) return true
    }
  }
  return false
}

/**
 * Zustandsgruppe. Die Reihenfolge ist dieselbe wie in der alten Bewertung:
 * erst clean, dann warn, dann blocked, dann Contract-Fehler, sonst failed.
 */
export function classifyQualityState({ state = '', status = '', exit = null, contractError = false } = {}) {
  const jobState = String(state || '').toLowerCase()
  const jobStatus = String(status || '').toLowerCase()
  const exitCode = exit === null || exit === undefined ? null : Number(exit)
  // Exit 95 ist seit jeher der Contract-Fehler. Er zaehlt hier als eigenes
  // Signal, damit ein `complete`-Job mit 95 nicht als clean durchgeht.
  const breakage = Boolean(contractError) || exitCode === JOB_EXIT.contractInvalid
  if (jobState === 'complete' && exitCode === 0 && !breakage && jobStatus !== 'complete_with_errors') return 'clean'
  if (jobStatus === 'complete_with_errors' || jobState === 'complete_with_errors') return 'warn'
  if (jobState === 'blocked' || exitCode === 96) return 'blocked'
  if (breakage) return 'contractError'
  return 'failed'
}

/** Signale aus einer Job-Zeile. Reine Ableitung, keine Seiteneffekte. */
export function qualitySignals(job = {}) {
  const state = classifyQualityState(job)
  const contractError = Boolean(job.contract_error || job.contractError || Number(job.exit) === JOB_EXIT.contractInvalid)
  const contract = contractError ? null : parseContract(job.contract)
  const evidence = Array.isArray(contract?.evidence) ? contract.evidence.filter((entry) => {
    if (entry === null || entry === undefined) return false
    return typeof entry === 'object' || String(entry).trim().length > 0
  }) : []
  const fields = contract
    ? ['role', 'status', 'summary'].filter((field) => String(contract[field] ?? '').trim().length > 0).length
    : 0
  const kinds = [...new Set(evidence.map((entry) => evidenceKind(entry)).filter((kind) => kind !== 'empty'))]
  const taskText = String(job.task || job.text || job.goal || '')
  const warning = state === 'warn'
  return {
    state,
    contractValid: Boolean(contract),
    contractFields: fields,
    evidenceCount: evidence.length,
    evidenceKinds: kinds,
    proof: evidenceMatchesTask(evidence, taskText),
    warning,
    contractError,
  }
}

/** Die eine Bewertungsformel. Jeder Summand ist oben als Konstante benannt. */
export function qualityScoreFromSignals(signals = {}) {
  const state = QUALITY_STATE_BASE[signals.state] === undefined ? 'failed' : signals.state
  let score = QUALITY_STATE_BASE[state]
  if (signals.contractValid) {
    score += QUALITY_CONTRACT
    score += Math.min(QUALITY_CONTRACT_FIELDS_MAX, QUALITY_CONTRACT_FIELD * Math.max(0, Number(signals.contractFields) || 0))
  }
  const evidenceCount = Math.max(0, Number(signals.evidenceCount) || 0)
  score += Math.min(QUALITY_EVIDENCE_MAX, QUALITY_EVIDENCE_PER_ENTRY * evidenceCount)
  const kinds = Array.isArray(signals.evidenceKinds) ? signals.evidenceKinds.length : 0
  score += Math.min(QUALITY_EVIDENCE_KIND_MAX, QUALITY_EVIDENCE_KIND * kinds)
  if (signals.proof) score += QUALITY_PROOF
  if (signals.warning) score -= QUALITY_WARNING
  if (signals.contractError) score -= QUALITY_CONTRACT_ERROR
  return round4(clamp(score, QUALITY_MIN, QUALITY_MAX))
}

/** Signale und Wert in einem Schritt: das ist die Zeile, die die Telemetrie bucht. */
export function qualityForJob(job = {}) {
  const signals = qualitySignals(job)
  return { score: qualityScoreFromSignals(signals), signals }
}
