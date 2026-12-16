// Programmatische Builtin-Skills: Anleitung + deklarative Pruefer in einer
// Quelle. Sie leben neben der Markdown-Bibliothek in derselben Registry und
// werden ueber dieselbe ID aufgeloest — kein zweiter Resolver, keine zweite
// Skill-Liste.

export const BUILTIN_SKILLS = Object.freeze([
  {
    id: 'output-guard',
    name: 'Output Guard',
    source: 'builtin',
    description: 'Erzwingt den Mindestvertrag eines Turn-Ergebnisses.',
    guidance: 'Liefere role, status, summary, evidence und board.state. Der Status kommt nur aus der erlaubten Menge; die Belegliste ist nie leer.',
    triggers: {
      roles: ['orchestrator', 'runner', 'editor'],
      keywords: ['contract', 'output', 'vertrag'],
      stages: ['implement', 'final-gate'],
    },
    validators: [
      { type: 'requires_fields', fields: ['role', 'status', 'summary', 'evidence', 'board.state'] },
      {
        type: 'one_of',
        field: 'status',
        values: ['complete', 'complete_with_warnings', 'partial', 'blocked', 'invalid_input', 'invalid_output'],
      },
      { type: 'non_empty_array', field: 'evidence' },
    ],
  },
  {
    id: 'evidence-guard',
    name: 'Evidence Guard',
    source: 'builtin',
    description: 'Jede Behauptung braucht mindestens einen Beleg.',
    guidance: 'Belege jede Behauptung mit Pfad, Befehl oder Testergebnis. Eine leere Belegliste ist ein Befund, kein Freibrief.',
    triggers: {
      keywords: ['evidence', 'beleg', 'belege', 'report', 'bericht'],
      stages: ['adversarial-review', 'final-gate'],
    },
    validators: [
      { type: 'requires_fields', fields: ['evidence'] },
      { type: 'non_empty_array', field: 'evidence' },
    ],
  },
  {
    id: 'diff-guard',
    name: 'Diff Guard',
    source: 'builtin',
    description: 'Aenderungen kommen als anwendbarer Patch mit Begruendung.',
    guidance: 'Liefere einen anwendbaren Unified Diff und begruende jede geaenderte Datei.',
    triggers: {
      keywords: ['diff', 'patch', 'aenderung', 'änderung'],
      stages: ['implement'],
    },
    validators: [{ type: 'requires_fields', fields: ['patch'] }],
  },
])
