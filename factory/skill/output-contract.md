# Skill: Output Contract

## Zweck
Jede Rollenausgabe endet mit genau einem maschinenlesbaren Ergebnisvertrag. Der
Vertrag ist die technische Abnahme durch die Runtime, nicht eine Meinung des
Agenten.

## Pflichtformat
Antworte am Ende mit genau einem JSON-Objekt (Ergebnisvertrag), optional in
einem einzelnen ```json-Block. Kein vorgeschalteter Textblock mit Etikett, kein
JSON in Fliesstext und keine Markdown-Ueberschriften als Pflichtformat. Halte
das JSON kompakt: eine Zeile, keine Einrueckung, keine Kommentare; doppelte
Leerzeichen und Zeilenumbrueche in Textwerten kosten nur Kontext.

```json
{
  "role": "ROLLENNAME",
  "status": "complete",
  "summary": "Ein Satz, was belegt geliefert wurde.",
  "evidence": ["relativer/pfad:12 — was der Beleg zeigt"],
  "board": {
    "state": "done",
    "summary": "Was auf dem Board jetzt anders ist.",
    "openTasks": [],
    "knownIssues": [],
    "checked": ["andere-rolle"],
    "handoff": "Was die naechste Rolle wissen muss."
  }
}
```

## Regeln
- `role` exakt der Rollenname aus dem Auftrag.
- `status` ist einer von: `complete`, `complete_with_warnings`, `partial`,
  `blocked`, `invalid_input`, `invalid_output`. `partial` braucht `missingInput`,
  `blocked` braucht `blockedReason`, `invalid_input`/`invalid_output` brauchen
  `reason`.
- `summary` ist nicht leer und behauptet nichts, was nicht belegt ist.
- `evidence` ist ein Array; nie leer, wenn ein Guard-Skill oder die Rolle Belege
  verlangt. Jeder Eintrag ist ein String wie
  `"pfad/datei:zeile — was der Beleg zeigt"` oder ein nicht-leeres Objekt
  `{ "path": "relativer/pfad", "line": 1, "note": "was der Beleg zeigt" }`.
  Leere Eintraege sind ungueltig.
- `board` ist Pflicht: `state` aus `working`, `idle`, `blocked`, `done`;
  `summary` nicht leer; `openTasks`, `knownIssues`, `checked` sind Arrays;
  `handoff` ist ein String. Die Runtime serialisiert Objekte oder Arrays in
  `handoff` und in den Listen verlustfrei als Text, damit kein `[object Object]`
  entsteht; ein fehlendes Feld bleibt ungueltig (Exit 95).
- Rollenspezifische Pflichtfelder: `orchestrator`, `department-manager`,
  `team-lead`, `thinker`, `atomizer` brauchen `scope` und `acceptance` als
  nicht-leere Strings; `crosscheck`, `evil-twin`, `red-team` brauchen `verdict`
  (`pass`, `pass_with_notes`, `block`) und `findings` als Array, wobei jedes
  Finding ein nicht-leeres `problem` hat.
- Fuer `orchestrator` ist `plan` optional: wenn vorhanden, braucht es `steps`, `tests` und `chain`; ein flaches Array ist ungueltig.
  - `steps`: Liste aus `{ id, title, purpose, expected_result, acceptance, depends_on }` mit aufloesbaren Abhaengigkeiten ohne Zyklus.
  - `plan.tests`: nicht-leere Liste pruefbarer Testfaelle als Text oder `{ name, description, expect }`.
  - `plan.chain`: Planungskette aus mindestens zwei verschiedenen Perspektiven, je `{ role, perspective, contribution }`. Der Ergebnisvertrag ist der letzte Schritt der Planung; bei neuen Projekten, kreativen Auftraegen oder Fokus-Bias laufen die Perspektiven vorher als eigene Jobs. Ohne ausgeloeste Kette fuellt der Orchestrator `plan.chain` aus eigener Sicht mit verschiedenen Perspektiven. Beispiel:
    ```json
    "plan": {"steps": [{"id": "konzept", "title": "Konzept", "purpose": "Rahmen klaeren", "expected_result": "Konzeptdatei", "acceptance": "Review bestanden", "depends_on": []}], "tests": ["Konzept nennt Kernmechanik und Progression"], "chain": [{"role": "thinker", "perspective": "Struktur", "contribution": "Kernschleife und Progression in Etappen"}, {"role": "art-director", "perspective": "Wirkung", "contribution": "klare Rueckmeldung bei jedem Fortschritt"}]}
    ```
- Der `orchestrator` darf optional `delegation` als Liste `{role, goal}`
  liefern (hoechstens bis zum Delegationslimit aus `factory/core/contract.mjs`, keine Delegation an `orchestrator`, nur
  bekannte Rollen, nicht-leere Ziele). `baseContractId` nennt einen vorhandenen
  Contract-Snapshot, der angepasst wiederverwendet wird; der Contract selbst
  bleibt die Wahrheit fuer die nachfolgenden Rollen.
- Bei Dateiaenderungen: `tests` als Liste `{name, status, evidence}` mit Status
  `passed`, `failed` oder `not_run`, und `changeReasons` als Objekt
  `{ "<pfad>": "<begruendung>" }` fuer jede geaenderte Datei. Ohne mindestens
  einen bestandenen Test setzt die Runtime den Job auf `partial` (Exit 96),
  reduziert die XP und haelt die Mission an.
- Ein ungueltiger Vertrag ist Exit 95 und beendet den Job terminal; offene
  Laeufe (Exit 96) setzt die Runtime bis zum Generations-Cap des
  Aufwandsprofils fort (Werte in `factory/runtime/effort.mjs`, Bestand im
  erzeugten Marker).
- `blocked` ist ein gueltiger Vertrag, aber kein Erfolg und haelt die Mission an.
