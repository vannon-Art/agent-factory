# Contract-Entwurf: Mission Stufe 3 — Implementation

## scope
Diese Stufe deckt die Implementierung der Arbeitspakete ab. Die Umsetzung wird an einen Abteilungsmanager delegiert; Teamleads führen Entwickler und QA. Die Editor-Rolle editiert nicht selbst.

## acceptance
Die Implementierung ist abgeschlossen, wenn der komplette delegierte Job-Baum terminal und fehlerfrei ist und ein gültiger Contract mit belegter Evidence vorliegt.

## evidence
- factory/lib/mission/stages.mjs:26–30 — Stage-Definition `implement` mit Instruction für delegierte Implementierung ohne eigenen Edit
- factory/lib/domain/contract.mjs:1 — Contract-Domaene für Validierung von scope, acceptance und evidence
- factory/lib/mission/gate.mjs:178 — `stageGate` verlangt für `implement` auflösbare Evidenz (`datei:zeile`, Datei muss im Arbeitsbaum liegen)
- factory/lib/mission/stages.mjs:46–52 — Release-Gate: die Push-Stufe traegt `gate: true` und keinen Modellprompt
- factory/lib/mission/advance.mjs:354 — bei der Gate-Stufe gibt der Heartbeat einen Release-Intent ab, statt einen Stufenjob einzuordnen

## board
{
  "state": "working",
  "summary": "Implementation-Entwurf erstellt, keine Code-Änderung, kein Push.",
  "openTasks": [],
  "knownIssues": [],
  "checked": ["crosscheck"],
  "handoff": "crosscheck prüft syntaktische und inhaltliche Korrektur nach factory/lib/domain/contract.mjs"
}

CONTRACT:
```json
{
  "role": "editor",
  "status": "complete",
  "summary": "Contract-Entwurf für Mission Stufe 3 (Implementation) erstellt mit scope, acceptance, evidence und board.",
  "evidence": [
    { "path": "factory/lib/mission.mjs", "line": 43, "note": "Stage-Definition implement" },
    { "path": "factory/lib/domain/contract.mjs", "line": 1, "note": "Contract-Domaene" },
    { "path": "factory/lib/mission.mjs", "line": 492, "note": "stageGate verlangt Evidence für implement" },
    { "path": "README.md", "line": 79, "note": "Release-Gate Kontext" },
    { "path": "factory/lib/mission/advance.mjs", "line": 370, "note": "Release-Gate: Push-Stufe ist kein Modelljob, persistentes Release-Gate" }
  ],
  "board": {
    "state": "working",
    "summary": "Implementation-Entwurf erstellt, keine Code-Änderung, kein Push.",
    "openTasks": [],
    "knownIssues": [],
    "checked": ["crosscheck"],
    "handoff": "crosscheck prüft syntaktische und inhaltliche Korrektur nach factory/lib/domain/contract.mjs"
  }
}
```
## Bühne

Der Abschluss schreibt die Identitätszeile: `stageText` (optional, höchstens 280 Zeichen) wird im Contract normalisiert, vom Orchestrator über `recordTurnIdentity` gespeichert und als live generierter Bühnen-Text im Leitstand angezeigt. Status-Dialog und Idle-Satz liegen in derselben SQLite-Wahrheit (`agent_identities`), der getrackte Seed steht in `factory/identities.csv`, der Laufzeit-Export in `factory/data/agent-identities.csv`. Der Pool ist pro Rolle auf 100 Bausteine begrenzt; die Kompression läuft als ein Outjob, der Redundanz senkt und Variation erhöht.
