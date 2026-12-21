// Erklaerung der Factory in einem Ort: was die Teile bedeuten und was eine
// Aktion wirklich ausloest. Reine Texte aus dem echten Ablauf, keine Zahlen.
export const HELP_SECTIONS = Object.freeze([
  Object.freeze({
    id: 'chat',
    title: 'Kommando (Chat)',
    text: 'Im Chat sprichst du mit Shinon, der Orchestratorin. Sie liest die Lage, plant und startet daraus Auftraege; deine Nachricht ist der Auftrag, kein Tagebuch.',
  }),
  Object.freeze({
    id: 'quest',
    title: 'Auftraege und Rollen',
    text: 'Ein Auftrag ist ein Job einer Rolle (Editor, Pruefung, Gate …). Jeder Job laeuft einmal, endet mit einem Ergebnisvertrag und einer Lieferung, wenn Dateien geaendert wurden.',
  }),
  Object.freeze({
    id: 'mission',
    title: 'Missionen',
    text: 'Eine Mission kettet die Stufen plan, plan-review, implement, adversarial-review, harden, final-gate und push. Jede Stufe ist ein eigener Job; die Mission rueckt nur vor, wenn die Stufe besteht.',
  }),
  Object.freeze({
    id: 'delivery',
    title: 'Lieferung und Anwenden',
    text: 'Die Runtime schreibt nie direkt in dein Ziel: jede Dateiaenderung wird als Lieferung mit Patch, Dateiliste und Bericht gesammelt. Anwenden spielt genau diese eine Lieferung in den Zielordner; halbe Laeufe bleiben gesperrt.',
  }),
  Object.freeze({
    id: 'status',
    title: 'Zustaende',
    text: 'laeuft heisst am Werk, wartet heisst wiederholt oder in der Schlange, blockiert braucht eine Entscheidung, gescheitert braucht einen neuen Anlauf. Jede Wiederholung ersetzt den alten Versuch, sie ist kein neuer Fehler.',
  }),
  Object.freeze({
    id: 'workshop',
    title: 'Werkstatt und Pool',
    text: 'Die Werkstatt ist die Evolution-Routine: sie lernt aus echten Spuren und hat ihr eigenes Modell. Der globale Projekt-Pool mit allen Keys und Modellen steht getrennt darueber und arbeitet fuer deine Auftraege.',
  }),
])
