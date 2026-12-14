// Mechanismen sind Eingriffe, keine Etiketten. `effect` sagt, wo der Eingriff
// wirkt; `executable` sagt, ob der Benchmark ihn tatsaechlich ausfuehren kann.
// Ein Mechanismus ohne ausfuehrbare Wirkung wird als wirkungslos ausgewiesen.
export const MECHANISMS = Object.freeze([
  { id: 'contract', label: 'Contract-Gate', effect: 'gate', executable: true, description: 'Prueft Rolle, Status, summary, scope, acceptance, evidence-Array und board.' },
  { id: 'evidence', label: 'Evidenz-Gate', effect: 'gate', executable: true, description: 'Prueft Datei, Zeile und ob die Zeile die Aussage traegt.' },
  { id: 'retry', label: 'Reparatur-Retry', effect: 'execution', executable: true, description: 'Wiederholt einen Call bei reparierbarer Klasse, hoechstens einmal.' },
  { id: 'dedupe', label: 'Dedupe/Cache', effect: 'execution', executable: true, description: 'Identischer Prompt im selben Lauf wird einmal bezahlt.' },
  { id: 'context', label: 'Kontext-Kompression', effect: 'prompt', executable: true, description: 'Irrelevanter Kontext wird vor dem Call entfernt; der relevante Satz bleibt.' },
  { id: 'relation', label: 'Relation-Hinweis', effect: 'prompt', executable: true, description: 'Bestaetigte Fehler aus frueheren Laeufen gehen als Hinweis in den Prompt.' },
  { id: 'weights', label: 'Router-Gewichte', effect: 'none', executable: false, description: 'Aendert in diesem Ein-Modell-Lauf keine Routing-Entscheidung, kein Gate und keine Skript-Wahl.' },
])

export const ARM_DEFINITIONS = Object.freeze([
  ...MECHANISMS.map((mechanism) => ({ id: `solo:${mechanism.id}`, label: `nur ${mechanism.label}`, mechanisms: [mechanism.id] })),
  { id: 'baseline', label: 'ohne Mechanismus', mechanisms: [] },
  { id: 'gate', label: 'Contract + Evidenz + Retry', mechanisms: ['contract', 'evidence', 'retry'] },
  { id: 'all', label: 'alle ausfuehrbaren Mechanismen', mechanisms: ['contract', 'evidence', 'retry', 'dedupe', 'context', 'relation'] },
])

export const ARM_IDS = Object.freeze(ARM_DEFINITIONS.map((arm) => arm.id))

export function armById(id) {
  return ARM_DEFINITIONS.find((arm) => arm.id === id) || null
}

export function mechanismById(id) {
  return MECHANISMS.find((mechanism) => mechanism.id === id) || null
}

export function armUses(arm, mechanismId) {
  return Array.isArray(arm?.mechanisms) && arm.mechanisms.includes(mechanismId)
}

// Die Position eines Arms wechselt je Aufgabe und Wiederholung. Sonst liegt
// derselbe Arm immer am Anfang und Tageszeit oder Provider-Last beguenstigen ihn.
export function rotatedOrder(arms, taskIndex, repetition) {
  const offset = (taskIndex + repetition) % arms.length
  return [...arms.slice(offset), ...arms.slice(0, offset)]
}
