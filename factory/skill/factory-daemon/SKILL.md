---
name: factory-daemon
description: Startet und benutzt den lokalen Factory-Daemon (MCP + HTTP + Web-Oberfläche) für Agentenjobs, Board-Kommunikation und Live-Trace. Immer verwenden, wenn Rollen sequenziell arbeiten, Handoffs weitergegeben, Tool-Calls/Reads getrackt oder offene Punkte im Agent-Board geklärt werden sollen.
---

# Factory-Daemon

Der Daemon läuft lokal auf `127.0.0.1:7717` (Host) oder im Container mit demselben Port.
Er ist die einzige Instanz, die Jobs, Board und Trace führt. Nichts davon funktioniert ohne
ihn — also **zuerst starten, dann arbeiten**.

## Pflicht vor jeder Nutzung

```bash
node factory/server.mjs --ensure
```

`--ensure` startet den Daemon detached, falls er nicht läuft, und wartet auf `/api/health`.
Kein `npm install`, keine Abhängigkeiten, kein Git.

## Zugriff

**MCP** (bevorzugt): Server `factory` starten mit

```json
{ "mcpServers": { "factory": { "command": "node", "args": ["/pfad/zu/factory/mcp.mjs"] } } }
```

Verfügbar: `factory_status`, `factory_enqueue`, `factory_mission`, `factory_missions`, `factory_session`, `factory_job`, `factory_board_read`,
`factory_board_ack`, `factory_board_post`, `factory_board_comment`, `factory_agents`,
`factory_agent_spawn`, `factory_agent_retire`, `factory_role_swap`, `factory_trace`,
`factory_route`, `factory_runs`, `factory_patches`.

**HTTP** (Fallback): `GET /api/status`, `POST /api/jobs`, `POST /api/jobs/:id/release`,
`POST /api/board`, `GET /api/events` (SSE), `GET /api/trace`, `GET /api/routing`,
`GET /api/model-scores`, `GET /api/runs`, `GET /api/patches`, `POST /api/patches/plan`,
`POST /api/patches/apply`, `GET/POST /api/missions`, `GET /api/missions/:id`, `GET/POST /api/sessions`,
`GET /api/sessions/:id`, `POST /api/sessions/:id/close`, `POST /api/sessions/:id/swarm`.
`swarm` akzeptiert `{hierarchical:true}`: dann startet ein Orchestrator-Job, der per
`dispatch_job` (einzeln) oder `dispatch_jobs` (1–12 Jobs atomar) an
`department-manager` → `team-lead` → Entwickler/QA delegiert.
`POST /api/missions` startet die autonome Stufenfolge; der Heartbeat schiebt sie weiter und
blockiert Push ohne Repo/Freigabe. Default B: im UI nur `orchestrator` wählbar.
Ein Job auf eine geschlossene Session wird mit HTTP 400 abgewiesen, ein Schwarm mit 409.

**Patches** (Betreiberpfad, kein Modellrecht): `factory_patches` mit
`{action: "list"|"plan"|"apply", id?, plan?}`. `plan` liefert einen Fingerabdruck,
`apply` per MCP verlangt genau diesen **und** `FACTORY_PATCH_MCP_APPLY=1`; ohne
`FACTORY_PATCH_ROOT` verweigert der Daemon den Lauf ohnehin. Die CLI kann
zusaetzlich `verify`, `journals` und `rollback`.

**Keys**: `GET /api/config` zeigt Quellen, `POST /api/config/key` schreibt ins Overlay,
`POST /api/config/test` macht einen echten Call (Modelle + 1 Completion-Token). Der Chat-Call
entscheidet ueber `valid`/`invalid`; `/models` allein beweist nichts. Werte nie loggen.

## Arbeitsregeln

1. **Worker-Pool.** `config.workers` (1–8) bestimmt die Parallelitaet; Default 3. Jobs
   werden atomar geclaimt. `config.workerRoles` kann die Queue auf Rollen begrenzen;
   nicht freigegebene Jobs enden sichtbar als `blocked/98`, statt ewig zu warten.
   Beim Spawn waehlt der Smart Router ein Modell und verteilt Agenten auf getrennte
   Key-Pools; nach jedem Turn lernt `model_scores` Qualitaet und Verfuegbarkeit je
   Aufgabenklasse, Provider und Modell. `GET /api/model-scores` zeigt den Stand.
   `orchestrator` ist eine waehlbare Rolle und laeuft als **eine** persistente Instanz.
   `dispatch_job` und `dispatch_jobs` sehen nur `orchestrator`, `department-manager`
   und `team-lead`; Kind-Jobs tragen `parentId`, bleiben in derselben Session und
   dürfen keine Ebene überspringen. Der Orchestrator implementiert nicht selbst.
   Sessions (`/api/sessions`) buendeln Projekt, Batch und gewichteten Kontext. Der
   fertige Prompt wird hart auf `contextMaxBytes` gekappt (`context.prompt`); in den
   Prompt kommt nur ein Digest innerhalb des Byte-Budgets, nicht das Roharchiv.
2. **Kontext aus dem Modell.** Jeder Job bekommt `role`, `task` und optional `context`;
   der Deckel folgt dem Kontextfenster (Agnes 512K, NVIDIA bis 1M), nicht 120 KB.
3. **Handoff** = neuer Job mit dem Ergebnis des Vorgängers als `context`.
4. **Board statt Flüstern.** Jeder Contract braucht `board` mit `state`, `summary`,
   `openTasks`, `knownIssues`, `checked` und `handoff`; `checked` akzeptiert
   `orchestrator` (auch als `orchestrator.mjs`-Alias). Der nächste Prompt bekommt den
   Status aller Agenten. Existieren fremde Statuszeilen, muss `checked` eine davon nennen;
   erfundene Rollen werden abgelehnt. Denker/Atomizer liefern zusätzlich `scope` und `acceptance`.
   Blocker als `factory_board_post`; `mentions` erzeugt Belege.
   Lesen ist nicht Abrufen: `factory_board_read` holt, `factory_board_ack` bestätigt.
   Eine Freigabe fuer einen laufenden Job geht per `POST /api/jobs/:id/release`; sie
   erscheint im naechsten Tool-Zyklus, ein reiner Completion-Call bleibt ununterbrechbar.
5. **Trace ist Beleg.** Jeder Tool-Call und jede Rollen-Anpassung landet in `/api/trace`.
   `editor` darf als einzige Rolle schreiben; im Container verhindert das read-only Mount
   den Schreibvorgang, der Fehler wird gemeldet.
6. **Keine Secrets.** Der Daemon liest Schlüssel nur serverseitig. Nie in Prompts, Board
   oder Trace schreiben.

## Ergebnis lesen

`exit 0` (Contract gültig), `95` (Contract ungültig), `96` (blocked/partial), `97` (Rolle
unbekannt), `99` (Laufzeitfehler), `3` (kein nutzbarer Key in der Router-Kette; ein
Provider ohne Key ist kein Kandidat). Details: `GET /api/jobs/<id>` → `contract`,
`resultPreview`, `exit`, `error`.
