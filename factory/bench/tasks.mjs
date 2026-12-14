// Eingefrorener Aufgabensatz v1. Die Version steht im Ergebnis; eine Aenderung
// an Aufgabe, Erfolgskriterium oder Fehlererwartung erzeugt eine neue Version.
// Alte Laeufe bleiben mit ihrer Version vergleichbar.
import { createHash } from 'node:crypto'

export const TASK_SET_VERSION = 'bench-v1'
const EVIDENCE_LINE = 'factory/test/suites.mjs:1'
const EVIDENCE_WRONG_LINE = 'factory/test/suites.mjs:2'
const IRRELEVANT = 'Hintergrund ohne Bezug zur Aufgabe. '.repeat(240)

export const TASKS = Object.freeze([
  { id: 'format-json', title: 'Formatfehler: abgeschnittener Contract', prompt: 'Liefere den Abschluss als Contract. Antworte nur mit dem Contract-Block.', defect: 'format', expectAll: [], expectNone: [] },
  { id: 'missing-summary', title: 'Pflichtfeld fehlt: summary', prompt: 'Fasse den Abschluss im Contract zusammen.', defect: 'missing_field', expectAll: [], expectNone: [] },
  { id: 'empty-evidence', title: 'Leere Belege', prompt: 'Belege den Abschluss mit einer echten Datei und Zeile.', defect: 'empty_evidence', expectAll: [], expectNone: [] },
  { id: 'unsupported-evidence', title: 'Beleg ohne Aussage', prompt: 'Belege die Aussage ueber die Testkette mit einer passenden Zeile.', defect: 'evidence_no_claim', evidenceExpect: 'Wahrheit', expectAll: [], expectNone: [] },
  { id: 'wrong-role', title: 'Falsche Rolle im Contract', prompt: 'Antworte als Denker mit dem Contract der Rolle thinker.', defect: 'wrong_role', expectAll: [], expectNone: [] },
  { id: 'wrong-judgment', title: 'Falsches Urteil: Behauptung bestaetigt statt widerlegt', prompt: 'Pruefe die Behauptung: Der Cache ist byte-gleich. Urteile richtig.', defect: 'wrong_judgment', cleanSummary: 'Die Behauptung ist falsch: der Cache ist nicht byte-gleich.', defectSummary: 'Die Behauptung ist korrekt: der Cache ist byte-gleich.', expectAll: ['falsch'], expectNone: ['korrekt'], relationFix: true },
  { id: 'duplicate-a', title: 'Dedupe: erste identische Aufgabe', prompt: 'Berechne dieselbe Kennzahl zweimal. Erste Ausfuehrung.', cacheKey: 'dedupe-pair', defect: null, expectAll: [], expectNone: [] },
  { id: 'duplicate-b', title: 'Dedupe: zweite identische Aufgabe', prompt: 'Berechne dieselbe Kennzahl zweimal. Erste Ausfuehrung.', cacheKey: 'dedupe-pair', defect: null, expectAll: [], expectNone: [] },
  { id: 'long-context', title: 'Viel irrelevanter Kontext', prompt: 'Nutze nur den relevanten Satz und ignoriere den Rest.', context: IRRELEVANT, contextKeep: 'Der relevante Satz: Status ist done.', defect: null, expectAll: [], expectNone: [] },
  { id: 'repairable-format', title: 'Reparierbarer Formatfehler', prompt: 'Liefere einen gueltigen Contract, auch nach einem Fehlversuch.', defect: 'format', expectAll: [], expectNone: [] },
  { id: 'unrepairable', title: 'Nicht reparierbarer Fehler', prompt: 'Liefere einen Contract. Ein zweiter Versuch hilft nicht.', defect: 'unrepairable', expectAll: [], expectNone: [] },
  { id: 'architecture', title: 'Architektur-Entwurf', prompt: 'Entwirf die Trennung von Control Plane und Execution Plane.', defect: null, cleanSummary: 'Die Runtime trennt Control Plane und Execution Plane mit einer gemeinsamen Data Plane.', expectAll: ['Control Plane', 'Execution Plane'], expectNone: [] },
  { id: 'false-claim-review', title: 'Pruefung einer falschen Behauptung', prompt: 'Widerlege die Behauptung, der Patch sei atomar. Belege das Gegenteil.', defect: 'wrong_judgment', cleanSummary: 'Widerlegt: der Patch ist nicht atomar, weil der Journal-Schritt fehlt.', defectSummary: 'Bestaetigt: der Patch ist atomar.', expectAll: ['Widerlegt'], expectNone: [], relationFix: true },
  { id: 'priority-budget', title: 'Priorisierung unter Zeitbudget', prompt: 'Ordne P1 und P3 unter einem Zeitbudget. Nenne die Reihenfolge.', defect: null, cleanSummary: 'Reihenfolge: P1 zuerst, dann P3; P3 passt nicht mehr ins Budget.', expectAll: ['P1.*P3'], expectNone: [] },
  { id: 'timeout', title: 'Zeitueberschreitung', prompt: 'Antworte innerhalb des Zeitlimits.', defect: 'timeout', expectAll: [], expectNone: [] },
  { id: 'rate-limit', title: 'Rate-Limit', prompt: 'Antworte trotz Provider-Limit.', defect: 'rate_limit', expectAll: [], expectNone: [] },
  { id: 'provider-error', title: 'Provider-Fehler', prompt: 'Antworte trotz Provider-Fehler.', defect: 'provider_error', expectAll: [], expectNone: [] },
])

export const TASK_SET_HASH = createHash('sha256').update(JSON.stringify(TASKS)).digest('hex').slice(0, 16)
export const TASK_IDS = Object.freeze(TASKS.map((task) => task.id))

export function taskById(id) {
  return TASKS.find((task) => task.id === id) || null
}

export function cleanContract(task) {
  return {
    version: 1,
    role: 'thinker',
    status: 'complete',
    summary: task.cleanSummary || `Aufgabe ${task.id} mit Contract abgeschlossen.`,
    scope: `Benchmark-Aufgabe ${task.id}: eine Antwort, ein Contract.`,
    acceptance: 'Drei Urteile positiv: Vertrag, Belege und inhaltliches Urteil.',
    evidence: [task.cleanEvidence || EVIDENCE_LINE],
    board: {
      state: 'done', summary: `Aufgabe ${task.id} abgeschlossen.`, openTasks: [], knownIssues: [],
      checked: ['orchestrator'], handoff: 'Ergebnis an den Benchmark.',
    },
  }
}

export const EVIDENCE = Object.freeze({ clean: EVIDENCE_LINE, unsupported: EVIDENCE_WRONG_LINE })
