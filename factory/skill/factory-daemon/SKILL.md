---
name: factory-daemon
description: Startet und benutzt den lokalen Factory-Daemon (HTTP, SSE und gebaute Web-Oberflaeche) fuer Jobs, Missionen, Deliverables und Live-Ereignisse. Immer verwenden, wenn Rollen Jobs einreihen, Lieferungen pruefen, Ereignisse verfolgen oder die UI gegen die echte Runtime laufen soll.
---

# Factory-Daemon

Der Daemon ist ein einzelner Node-Prozess (`factory/api/main.mjs`). Er fuehrt
Jobs, Missionen, Threads, Contracts, Evolution und Hub ueber die Runtime
(`factory/runtime/`, `factory/evolution/`), speichert im lokalen Zuhause aus
`factory/core/factory-home.mjs`: standardmaessig `.factory/data/registry.db`,
`.factory/data/stores/<id>/runtime.db` und `.factory/data/stores/<id>/events.jsonl`
(Ereignisse mit monotoner Sequenz je Workspace); `FACTORY_HOME` verschiebt den
Ort. Die alte `factory/data/factory.db` hat ein anderes Schema und wird nicht
gelesen; Altbestaende unter `factory/data/` werden einmalig als Kopie fehlender
Dateien uebernommen und nicht geloescht. Es gibt keinen separaten Tool-Server
und keine Session-/Board-Endpunkte mehr.

## Start

```bash
npm run build:ui     # baut factory/app nach factory/ui-dist (gitignored)
npm start            # node factory/api/main.mjs, Adresse aus factory/config.json
```

`factory/config.json` liefert `host` (`127.0.0.1`) und `port` (7717), dazu
`maxSteps`, `autonomy: 2` und Budgets. Geloggt wird nur die Adresse, nie ein
Schluessel. Laufzeitdaten liegen in `.factory/` (oder `FACTORY_HOME`),
verwaltete Workspaces unter `.factory/workspaces/<id>`, Apply-Ziele unter
`<FACTORY_HOME>/targets/` (ohne `FACTORY_HOME`: `.factory/targets/`),
optionale Keys unter `<FACTORY_HOME>/keys.env`.

Browser- und E2E-Tests werden manuell in eigenen Umgebungsmoeglichkeiten ausgefuehrt; dafuer gibt es keine vordefinierten Skripte, und der Scope richtet sich auf die aktuelle Arbeit.

## Zugriff und Auth-Wand

- Ohne gesetztes `FACTORY_AUTH_TOKEN` ist die API auf Loopback
  (`127.x`, `localhost`, `::1`) frei.
- Ist `FACTORY_AUTH_TOKEN` gesetzt oder bindet `host` nicht auf Loopback,
  gilt die Wand fuer jede `/api`-Route ausser `GET /api/health`.
- Ein exponierter Host ohne Token startet gar nicht erst.
- Token nur als Header senden: `Authorization: Bearer <token>` oder
  `x-factory-token`; ein Query-Token wird abgelehnt. Die UI uebernimmt
  `?token=` einmalig in `localStorage`, schickt den Token danach als Header
  und tilgt ihn per `history.replaceState` aus der Adresszeile.
- D10-Guards laufen vor jeder `/api`-Route ausser `GET /api/health`:
  `Host` muss Loopback, Bind-Adresse mit gebundenem Port oder in
  `FACTORY_ALLOWED_HOSTS` stehen; `Origin` darf fehlen, muss aber sonst ein
  erlaubtes http(s)-Paar zum gebundenen Port oder in `FACTORY_ALLOWED_ORIGINS`
  sein (`Origin: null` wird abgelehnt); Body-Anfragen und mutierende Methoden
  mit Nicht-JSON-Header brauchen `Content-Type: application/json`, body-lose
  POSTs und DELETEs bleiben ohne Header gueltig.
- Aufruferrollen: Der Operator-Token ergibt `operator`; ohne Operator-Token
  zaehlt Loopback als `local-owner`; ein fremder Token-Header geht nur als
  `approver-token` auf der Approval-Route durch, sonst 401.
- Statische Dateien der UI (`/`, `/assets/...`) sind ohne Token ladbar, damit
  die Oberflaeche starten kann; sie enthalten keine Geheimnisse.

## Routen (Stand der Runtime)

| Methode und Pfad | Zweck |
|---|---|
| `GET /api/health` | Lebenszeichen, immer frei |
| `GET /api/snapshot` | `lastSeq`, Jobs, Deliverables, Fortschritt, `missions`, `threads`, `graph`, `apply` |
| `GET/POST /api/workspaces`, `DELETE /api/workspaces/:id` | Workspaces registrieren, verwalten, entfernen (readOnly/unavailable, Pfadschutz) |
| `POST /api/workspaces/:id/open` | Workspace-Ordner im Dateimanager oeffnen (Pfad nur aus der Registry; 404 `workspace_missing`, 409 `workspace_unavailable`) |
| `GET/POST /api/workspaces/:id/github` | Git-/GitHub-Zustand lesen (Branch, Remote, `gh auth status`) oder OAuth-Anmeldung ueber `gh auth login --web` starten (409 `gh_missing`) |
| `POST /api/workspaces/:id/branch-pipeline` | Preflight, Branch anlegen/wechseln, committen, pushen (`{branch, message}`; 409 `workspace_read_only`, 400 bei ungueltigem Body) |
| `GET/POST /api/threads`, `GET /api/threads/:id`, `GET/POST /api/threads/:id/messages` | Threads und Chat-Nachrichten (Titel 1–120, Text 1–4000) |
| `POST /api/threads/:id/archive` | Thread archivieren (`{archived:true}`) oder wiederherstellen (`{archived:false}`); archivierte Threads lehnen Nachrichten mit 409 `thread_archived` ab |
| `GET/PUT /api/contracts`, `GET /api/contracts/:id` | Contract-Snapshots lesen und anpassen |
| `GET /api/evolution`, `PUT /api/evolution/model` | Routine-Snapshot und Modellwahl (nur Metadaten, nie Keys; 409 `evolution_disabled` wenn aus) |
| `GET /api/hub`, `POST /api/hub/unlock` | Gildenbrett aus echten Daten und Freischalten von Upgrades (409 `hub_disabled`/`hub_upgrade_locked`, 404 `hub_upgrade_unknown`) |
| `GET /api/jobs`, `POST /api/jobs` | Jobs lesen / einreihen (`{role, goal, missionId?, stage?}`) |
| `GET /api/jobs/:id`, `GET /api/jobs/:id/deliverable` | Job-Detail / Deliverable des Jobs |
| `GET /api/missions`, `POST /api/missions` | Missionen lesen / starten (`{goal}`: String, getrimmt, 1–4000 Zeichen, nur dieses Feld; 201 `{mission}`, Tick als Mikrotask) |
| `GET /api/missions/:id` | Mission-Detail; unbekannte oder fremde ID 404 `mission_missing` |
| `GET /api/deliverables` | alle Deliverables (mit `jobId`) |
| `POST /api/deliverables/:id/apply` | Deliverable in das getrennte Ziel (`FACTORY_APPLY_DIR`) anwenden |
| `GET /api/skills`, `GET /api/agents` | Skill-Bibliothek / Rollen-Fortschritt |
| `GET /api/events?after=N` | Ereignisse als Liste |
| `GET /api/events/stream?after=N` | SSE: Replay, Live-Teil, Ping alle 15 s; `after` groesser als `lastSeq` ergibt 400 |

Fehler kommen als `{ error, code }`: 400 `bad_request` fuer fehlende oder
ungueltige Felder (z. B. Missionseingaben); Jobs melden unbekannte Rolle als
400 `unknown_role` und unbekannte Stufe als 400 `unknown_stage`; 401
`unauthorized` ohne Token, 404 `not_found` fuer Unbekanntes (Mission:
`mission_missing`), 405 `method_not_allowed` mit `allow`, 409 bei
fehlgeschlagener Anwendung oder `mission_exists`, 413 `payload_too_large` bei
Body ueber 1 MB.
`POST /api/jobs` und `POST /api/missions` starten den Tick als Mikrotask;
die Runtime arbeitet eingereihte Jobs ueber den Tick ab (parallele Worker teilen sich Keys ueber den Key-Pool); ein automatischer Start-Tick beim Daemon-Start fehlt noch. `POST /api/missions` startet
eine Mission nicht blockierend: Der Body ist `{ goal }` (getrimmter String,
1–4000 Zeichen, nur Feld `goal`; sonst 400 `bad_request`), die Antwort 201
`{ mission }` enthaelt `id`, `goal`, `stageIndex`, `stage`, `state`,
`jobIds`, `createdAt` und `updatedAt` und kommt vor dem Hintergrund-Tick.
`GET /api/missions` und `GET /api/missions/:id` lesen Missionen;
`GET /api/snapshot` liefert sie als `missions`. Die bestehende Auth-Wand
schuetzt alle `/api/missions*`-Routen automatisch (ohne Token 401); es gibt
keine Owner- oder Mandantentrennung. Missionen erzeugen keine eigenen
`mission.*`-Events: `createRuntime().submitMission({goal})` legt die Mission
an, der erste Stufen-Job loggt `job.assigned`, und die Runtime fuehrt sie
ueber die Stufen (`plan` → `plan-review` → `implement` →
`adversarial-review` → `harden` → `final-gate` → `push`). Die UI zeigt
Missionen im Tab **Missionen** (`factory/app/MissionsView.jsx` +
`client/missions.mjs`): Liste aus `snapshot.missions` mit Zustand, Stufe
und echten Job-Referenzen, Start ueber `POST /api/missions` (`{ goal }`,
1–4000 Zeichen), ehrliche Fehler-/Auth-Meldungen (400/401/409/413/500/
Netzwerk, kein Erfolgstext bei Fehler). `job.assigned` loest ueber die
separate Konstante `MISSION_REFRESH_EVENTS` in `needsSnapshotRefresh`
einen Snapshot-Abgleich aus; nach erfolgreichem POST laedt die App einmal
den Snapshot. Kein Polling, keine `mission.*`-Events. Der Ereigniskatalog
(`factory/core/events.mjs`) hat 23 echte Typen (inklusive `job.tick`,
`thread.created`, `thread.message`, `thread.deleted` und sechs `evolution.*`-Typen); tote Typen sind entfernt.
Browser- und E2E-Tests werden manuell in eigenen Umgebungsmoeglichkeiten ausgefuehrt; dafuer gibt es keine vordefinierten Skripte, und der Scope richtet sich auf die aktuelle Arbeit. Kein echter Provider-Lauf, keine
Owner-/Mandantentrennung; Request-Guards (Origin/Host/Content-Type) stehen noch aus.

## Keys und Anbieter

- Eine Lookup-Logik (`factory/core/keys.mjs`): `FACTORY_KEYS_FILE` →
  `<FACTORY_HOME>/keys.env` → `<FACTORY_HOME>/.env` (ohne `FACTORY_HOME` also
  `.factory/keys.env` und `.factory/.env`; bei gesetztem `FACTORY_HOME` wird
  `<root>/.factory/*` nicht gelesen) → `factory/keys.env` → `factory/.env` →
  Root-`.env` → Default `factory/keys.env`. Prozess-Umgebungsvariablen schlagen die Datei, jede
  Abfrage liest frisch.
- Format: Kommentare (#), Leerzeilen, schlichte `NAME=wert`-Zeilen, `export
  NAME=wert`, Quotes, Komma-Listen, BOM/CRLF, Zeilenfortsetzung mit `\` und
  Inline-Kommentare (nur mit Leerzeichen vor #) werden gelesen; explizite
  Zeilen sind streng und haben Vorrang. Freitext-Notizen werden tolerant auf
  bekannte Schluessel-Praefixe durchsucht (`DUMP_PREFIXES`, mind. 12 Zeichen,
  max. 10 pro Pool).
- Vorlage: `factory/keys.example` ist eine einfache `.env` (`cp factory/keys.example .env`);
  ein Key-Feld je Anbieter, Endpunkt-Overrides `<ID>_BASE_URL` (nur http/https)
  und optionale Websuche-Felder (`TAVILY_API_KEY`, `BRAVE_SEARCH_API_KEY`,
  `SERPER_API_KEY`, `EXA_API_KEY`, derzeit nur Env-Metadaten). Die Vorlage
  selbst wird nie gelesen. Keys- und `.env`-Dateien nie lesen, ausgeben,
  loggen oder committen; nach aussen gehen nur Metadaten (Name, Quelle,
  Anzahl) ueber die Keys-Logik, nicht ueber die API.
- Anbieterwahl: `factory/providers/index.json`, Overrides `FACTORY_PROVIDER`
  und `FACTORY_MODEL`. Der erste Anbieter mit Key gewinnt; Anbieter ohne
  `keyEnv` sind lokal. Alle nicht-leeren Keys aller `keyEnv`-Slots werden in
  Reihenfolge als Kandidaten genutzt; bei HTTP 401/403/429/5xx und statuslosen
  Provider-Fehlern (Netz, Timeout, leere/ungueltige Antwort) rotiert der Turn
  erst zum naechsten Key-Slot, dann zur naechsten Pool-Route, sichtbar ueber
  `provider.resolved` und `result.provider`/`result.attempts` (nur Slot-Namen,
  nie Key-Werte). Details: `docs/ROUTING.md`.
  Anbieter mit `retired: true` sind nicht waehlbar: Default ueberspringt sie,
  eine explizite Anfrage endet als `no_pool_model` (kein stiller Ersatz).

## Arbeitsregeln

1. **Werkzeuge.** Der Turn kennt `list_files`, `read_file`, `write_file`
   (`factory/runtime/tools.mjs`); geschrieben wird nur im Agenten-Workspace.
   `factory/core/paths.mjs` sperrt `.git`, `.githooks`, `.env*`, `keys.env`
   und `factory/secrets` gegen Schreiben; Pfadfehler gehen als Fehlertext an
   das Modell.
2. **Ergebnisvertrag.** Am Ende jedes Turns steht genau ein JSON-Objekt mit
   `role`, `status`, `summary`, `evidence` und `board {state, summary,
   openTasks, knownIssues, checked, handoff}`. Status: `complete`,
   `complete_with_warnings`, `partial` (mit `missingInput`), `blocked` (mit
   `blockedReason`), `invalid_input`/`invalid_output` (mit `reason`). Rollen
   `orchestrator` braucht `scope` und `acceptance`, `crosscheck`/`evil-twin`
   brauchen `verdict` und `findings`, `editor` `tests` und `changeReasons`.
3. **Autonomie ohne Freigabeschleuse.** Kein Job wartet auf eine
   menschliche Freigabe. Offene oder vertragsgescheiterte Laeufe werden
   bis zum Generations-Cap des Aufwandsprofils fortgesetzt (Werte in
   `factory/runtime/effort.mjs`, Bestand im erzeugten Marker; `exit 95/96`). Der Loop-Guard
   (`factory/runtime/loop-guard.mjs`) stoppt frueher, wenn aufeinanderfolgende Generationen
   dieselbe normalisierte `result.errors`-Signatur oder dieselbe sortierte
   `board.openTasks`-Liste tragen: keine weitere Generation, Markierung
   `result.loopGuard` im bestehenden Ergebnis-JSON, kein neues Event/Schema.
   Eine auf `failed` gesetzte Mission hinterlaesst keine queued
   Waisen-Fortsetzung; `partial` folgt demselben Generations-Cap.
4. **Eine Skill-Engine.** Rollen und `factory/skill/**/*.md` speisen dieselbe
   Engine (`factory/skills/`); der Matcher waehlt nur eine begrenzte Auswahl
   an Skills (Cap im Code), XP/Level haengen an derselben Skill-ID.
5. **Ereignisse sind Beleg.** Event-Typen mit monotoner `seq`: `provider.resolved`,
   `job.assigned/started/waiting/blocked/completed/failed`, `job.tick`, `skill.learned/upgraded/activated`,
   `progression.level_up`, `delivery.created/applied`, `thread.created`, `thread.message`, `thread.deleted`,
   und `evolution.*`-Typen (`routine.queued/completed/failed`, `block.generated`,
   `intent.updated`, `model.changed`). Tote Typen (`message.delivered`,
   `message.answered`, `skill.fused`) sind entfernt. Details stehen im Job oder
   Deliverable, nicht im Ereignis.
6. **Keine Secrets.** Schluessel nur serverseitig im Authorization-Header
   des Anbieter-Calls; Fehlermeldungen redigieren den Key. Werte nie in
   Prompts, Events, Deliverables oder Logs schreiben.

## Ausgabe lesen

Exit-Codes (`factory/core/status.mjs`): `0` ok, `3` kein nutzbarer Key,
`88` kein Ergebnis, `89` ungueltige Anfrage, `90` Anbieter nicht verfuegbar,
`91` Key abgelehnt, `92` vor Start blockiert, `93` Kontextueberlauf,
`94` Route erschoepft, `95` Vertrag ungueltig, `96` offen (`partial`/
`blocked`), `97` Rolle unbekannt, `98` abgebrochen, `99` Laufzeitfehler.
Details: `GET /api/jobs/<id>` liefert Job mit `state`, `exit`, `result`,
`deliverable`.
