# Contract-Entwurf: Mission Stufe 7 — Push

## scope
Diese Stufe deckt die Veröffentlichung ab. Die Push-Stufe ist ein manueller Freigabeschritt: kein Modelljob, kein automatischer Push auf main. Stufe 1 (Planung) ist von Push ausgenommen. Die Veröffentlichung erfolgt nur nach ausdrücklicher menschlicher Freigabe und nur mit konfiguriertem Git-Remote.

## acceptance
Der Push ist abgeschlossen, wenn eine ausdrückliche menschliche Freigabe vorliegt, ein konfiguriertes Git-Remote existiert und kein automatischer Push auf main erfolgt. Ohne Repo, Remote oder bei geschützten Pfaden bleibt das Release ehrlich `blocked`.

## evidence
- factory/lib/mission/stages.mjs:46–52 — Stage-Definition `push`: `gate: true`, kein Modellprompt; Veröffentlichung nur nach ausdrücklicher Freigabe mit konfiguriertem Git-Remote
- factory/lib/domain/contract.mjs:1 — Contract-Domaene für Validierung des Modellvertrags
- factory/lib/mission/advance.mjs:354 — Release-Gate: die Push-Stufe ist kein Modelljob; der Heartbeat gibt einen Release-Intent ab (kein `enqueueStage`)

## board
{
  "state": "working",
  "summary": "Push-Entwurf als manueller Freigabeschritt erstellt, kein Modelljob, kein automatischer Push auf main, Stufe 1 ausgenommen.",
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
  "summary": "Contract-Entwurf für Mission Stufe 7 (Push) erstellt als manueller Freigabeschritt mit scope, acceptance, evidence und board.",
  "evidence": [
    { "path": "factory/lib/mission.mjs", "line": 63, "note": "Stage-Definition push" },
    { "path": "factory/lib/domain/contract.mjs", "line": 1, "note": "Contract-Domaene" },
    { "path": "README.md", "line": 79, "note": "Release-Gate: Push als manueller Freigabeschritt, kein Modelljob" },
    { "path": "factory/lib/mission/advance.mjs", "line": 370, "note": "Release-Gate: Push-Stufe ist kein Modelljob, persistentes Release-Gate" }
  ],
  "board": {
    "state": "working",
    "summary": "Push-Entwurf als manueller Freigabeschritt erstellt, kein Modelljob, kein automatischer Push auf main, Stufe 1 ausgenommen.",
    "openTasks": [],
    "knownIssues": [],
    "checked": ["crosscheck"],
    "handoff": "crosscheck prüft syntaktische und inhaltliche Korrektur nach factory/lib/domain/contract.mjs"
  }
}
```
## Bühne

Der Abschluss schreibt die Identitätszeile: `stageText` (optional, höchstens 280 Zeichen) wird im Contract normalisiert, vom Orchestrator über `recordTurnIdentity` gespeichert und als live generierter Bühnen-Text im Leitstand angezeigt. Status-Dialog und Idle-Satz liegen in derselben SQLite-Wahrheit (`agent_identities`), der getrackte Seed steht in `factory/identities.csv`, der Laufzeit-Export in `factory/data/agent-identities.csv`. Der Pool ist pro Rolle auf 100 Bausteine begrenzt; die Kompression läuft als ein Outjob, der Redundanz senkt und Variation erhöht.
