# Skill: Output Contract

## Zweck
Jede Rollenausgabe endet mit genau einem maschinenlesbaren Abschlussblock. Der
Block ist die technische Abnahme durch die Runtime, nicht eine Meinung des
Agenten.

## Pflichtformat
Nach dem fachlichen Ergebnis, auf einer eigenen Zeile:

CONTRACT:
```json
{
  "role": "ROLLENNAME",
  "status": "complete",
  "summary": "Ein Satz, was belegt geliefert wurde.",
  "evidence": [
    { "path": "relativer/pfad", "line": 1, "note": "was der Beleg zeigt" }
  ],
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

Regeln:
- `role` exakt der Rollenname aus dem Auftrag.
- `status` ist einer von: `complete`, `complete_with_warnings`, `partial`,
  `blocked`, `invalid_input`, `invalid_output`.
- `summary` ist nicht leer und behauptet nichts, was nicht belegt ist.
- `evidence` ist eine Liste; jeder Eintrag nennt `path` und, sobald eine Zeile existiert, `line` und `note`. Fuer Missionsstufen muss mindestens ein Eintrag als `datei:zeile` im Arbeitsbaum aufloesbar sein; bei reinen Denkrollen ohne Evidenzpflicht darf die Liste leer bleiben, dann bleibt `summary` entsprechend vorsichtig.
- `evidence`-Eintraege sind immer Objekte der Form `{ "path": "relativer/pfad", "line": 1, "note": "..." }`, niemals Strings. Ein Eintrag wie `"src/index.ts:78"` oder ein Satz als Eintrag wird von der Runtime als `evidence_entry` abgelehnt — auch wenn der Pfad stimmt.
- Nur ein solcher Block, als letzter JSON-Block. Kein JSON in Fliesstext.
- `board` ist Pflicht, nicht Dekoration: `state`, `summary`, die drei Arrays
  `openTasks`, `knownIssues`, `checked` und `handoff`. Die Runtime prueft das
  gegen `factory/contracts/output.json`; ein fehlendes Board ist Exit 95.
- `checked` nennt mindestens eine andere Rolle, sobald Board-Status existieren.
- `blocked` ist ein gueltiger Vertrag, aber kein Erfolg: die Runtime wertet ihn
  als Fehler und startet keine Folgejobs.
- Bei einem Formatfehler korrigiert die Runtime nur das Format, bis zu
  `contractRetries` Mal (Default 2, also drei Versuche); die Analyse wird nicht
  wiederholt.

