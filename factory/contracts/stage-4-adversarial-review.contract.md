# Contract-Entwurf: Mission Stufe 4 — Adversarial Review

## scope
Diese Stufe deckt den adversarialen Review der Implementierung und Tests ab. Die Prüfung wird an einen Abteilungsmanager delegiert; es erfolgt kein eigener Edit.

## acceptance
Der adversarial Review ist abgeschlossen, wenn der komplette delegierte Job-Baum terminal und fehlerfrei ist und ein gültiger Contract mit belegter Evidence vorliegt.

## evidence
- factory/lib/mission/stages.mjs:31–35 — Stage-Definition `adversarial-review` mit Instruction für adversarialen Prüfung ohne eigenen Edit
- factory/lib/domain/contract.mjs:1 — Contract-Domaene für Validierung von scope, acceptance und evidence
- factory/lib/mission/gate.mjs:178 — `stageGate` verlangt für `adversarial-review` auflösbare Evidenz (`datei:zeile`, Datei muss im Arbeitsbaum liegen)
- factory/lib/mission/stages.mjs:46–52 — Release-Gate: die Push-Stufe traegt `gate: true` und keinen Modellprompt
- factory/lib/mission/advance.mjs:354 — bei der Gate-Stufe gibt der Heartbeat einen Release-Intent ab, statt einen Stufenjob einzuordnen

## board
{
  "state": "working",
  "summary": "Adversarial-Review-Entwurf erstellt, keine Code-Änderung, kein Push.",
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
  "summary": "Contract-Entwurf für Mission Stufe 4 (Adversarial Review) erstellt mit scope, acceptance, evidence und board.",
  "evidence": [
    { "path": "factory/lib/mission.mjs", "line": 48, "note": "Stage-Definition adversarial-review" },
    { "path": "factory/lib/domain/contract.mjs", "line": 1, "note": "Contract-Domaene" },
    { "path": "factory/lib/mission.mjs", "line": 492, "note": "stageGate verlangt Evidence für adversarial-review" },
    { "path": "README.md", "line": 79, "note": "Release-Gate Kontext" },
    { "path": "factory/lib/mission/advance.mjs", "line": 370, "note": "Release-Gate: Push-Stufe ist kein Modelljob, persistentes Release-Gate" }
  ],
  "board": {
    "state": "working",
    "summary": "Adversarial-Review-Entwurf erstellt, keine Code-Änderung, kein Push.",
    "openTasks": [],
    "knownIssues": [],
    "checked": ["crosscheck"],
    "handoff": "crosscheck prüft syntaktische und inhaltliche Korrektur nach factory/lib/domain/contract.mjs"
  }
}
```
## Bühne

Der Abschluss schreibt die Identitätszeile: `stageText` (optional, höchstens 280 Zeichen) wird im Contract normalisiert, vom Orchestrator über `recordTurnIdentity` gespeichert und als live generierter Bühnen-Text im Leitstand angezeigt. Status-Dialog und Idle-Satz liegen in derselben SQLite-Wahrheit (`agent_identities`), der getrackte Seed steht in `factory/identities.csv`, der Laufzeit-Export in `factory/data/agent-identities.csv`. Der Pool ist pro Rolle auf 100 Bausteine begrenzt; die Kompression läuft als ein Outjob, der Redundanz senkt und Variation erhöht.
