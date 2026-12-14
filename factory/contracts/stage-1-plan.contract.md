# Contract-Entwurf: Mission Stufe 1 — Planung

## scope
Diese Stufe startet die Mission. Der Orchestrator-Job (`role: orchestrator`) zerlegt das
CEO-Ziel in prüfbare Arbeitspakete und delegiert die Planung an einen Abteilungsmanager.
Es wird kein Code geschrieben und kein Edit vorgenommen. Scope und Acceptance dieser Stufe
stehen im Prompt (`mission.mjs`), nicht im Contract des Kindes.

## acceptance
Die Planung ist abgeschlossen, wenn der komplette delegierte Job-Baum terminal und
fehlerfrei ist und der Stufenjob einen gültigen Contract mit Status `complete` oder
`complete_with_warnings`, passender Rolle sowie gefülltem `scope` und `acceptance` liefert.
Evidenz ist in dieser Stufe nicht Pflicht: Stufe 1 liest und plant, sie belegt keine
Dateiänderung. Ein Beleg, der mitgeliefert wird, muss aber auflösbar sein.

## evidence
- factory/lib/mission/stages.mjs:13–17 — Stage-Definition `plan` mit Instruction für Zerlegung ohne Code
- factory/lib/mission.mjs:169 — `startMission` reiht Stufe 1 als echten Orchestrator-Job ein (`enqueueStage` mit `MISSION_STAGES[0].id`)
- factory/lib/mission/gate.mjs:178 — `stageGate` prüft Contract-Status, Rolle, Evidenzauflösung und scope/acceptance vor Weitergabe
- factory/lib/domain/contract.mjs:283 — `evidenceProblem`: Evidenz ist `datei` oder `datei:zeile`, Datei muss im Arbeitsbaum liegen
- factory/contracts/output.json:39 — Evidenz ist ein Array mit `minItems: 0`; Pflicht wird erst ab Implementierung erzwungen

## board
{
  "state": "working",
  "summary": "Contract-Entwurf für Mission Stufe 1 (Planung) ergänzt die Abdeckungslücke.",
  "openTasks": [],
  "knownIssues": [],
  "checked": ["crosscheck"],
  "handoff": "crosscheck prüft Zeilenreferenzen gegen den aktuellen Stand von factory/lib/mission.mjs"
}

CONTRACT:
```json
{
  "role": "editor",
  "status": "complete",
  "summary": "Contract-Entwurf für Mission Stufe 1 (Planung) mit scope, acceptance, evidence und board.",
  "evidence": [
    { "path": "factory/lib/mission.mjs", "line": 33, "note": "Stage-Definition plan" },
    { "path": "factory/lib/mission.mjs", "line": 420, "note": "Stufe 1 als Orchestrator-Job" },
    { "path": "factory/lib/mission.mjs", "line": 492, "note": "stageGate Vertragsvalidierung" },
    { "path": "factory/lib/domain/contract.mjs", "line": 101, "note": "evidenceProblem" },
    { "path": "factory/contracts/output.json", "line": 39, "note": "Evidenz minItems 0" }
  ],
  "board": {
    "state": "working",
    "summary": "Contract-Entwurf für Mission Stufe 1 (Planung) ergänzt die Abdeckungslücke.",
    "openTasks": [],
    "knownIssues": [],
    "checked": ["crosscheck"],
    "handoff": "crosscheck prüft Zeilenreferenzen gegen den aktuellen Stand von factory/lib/mission.mjs"
  }
}
```

## Bühne

Der Abschluss schreibt die Identitätszeile: `stageText` (optional, höchstens 280 Zeichen) wird im Contract normalisiert, vom Orchestrator über `recordTurnIdentity` gespeichert und als live generierter Bühnen-Text im Leitstand angezeigt. Status-Dialog und Idle-Satz liegen in derselben SQLite-Wahrheit (`agent_identities`), der getrackte Seed steht in `factory/identities.csv`, der Laufzeit-Export in `factory/data/agent-identities.csv`. Der Pool ist pro Rolle auf 100 Bausteine begrenzt; die Kompression läuft als ein Outjob, der Redundanz senkt und Variation erhöht.
