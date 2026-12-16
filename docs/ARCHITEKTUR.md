# Architektur — logische Funktionslandkarte und Ist-Stand

Stand: 16.12.2026, Branch `mobile-rebuild-clean`, Basis `c2eab42`, nach Batch 2. Diese Datei beschreibt zuerst die logischen Funktionen und ihr Zusammenspiel, dann die konkreten Module, den Datenfluss und die Grenzen des Neubaus. Es gibt keine Legacy-Schicht mehr.

## 1. Logische Funktionslandkarte

```
                    ┌─────────────────────────── Fundament (factory/core) ───────────────────────────┐
                    │ status + contract + events   paths   keys + config                             │
                    └───────┬───────────────────────┬──────────────────────┬────────────────────────┘
                            │                       │                      │
        ┌───────────────────▼──────────┐   ┌────────▼───────────┐  ┌───────▼───────────────────┐
        │ Werkbank (factory/runtime)   │   │ Eine Skill-Engine  │  │ Lieferung (factory/delivery)│
        │ Eingang -> Queue -> Turn     │◄──┤ loader/select/run  │  │ udiff/apply/report/        │
        │ -> Tools -> Vertrag          │   │ progression/XP     │  │ deliverable/fs-apply       │
        │ -> Missionen (7 Stufen)      │   └────────────────────┘  └───────┬────────────────────┘
        └───────┬─────────────────┬────┘                                   │
                │                 │                                        │
     ┌──────────▼───────┐  ┌──────▼──────────────┐              ┌──────────▼──────────────┐
     │ Event-Log        │  │ Store (node:sqlite) │              │ Patch + Bericht + Paket │
     │ seq 1..n, JSONL  │  │ jobs/missions/      │              │ {status, patch, report} │
     └──────────┬───────┘  │ skill_progress      │              └──────────┬──────────────┘
                │          └─────────────────────┘                         │
     ┌──────────▼───────────────────────────────────────────────┐         │
     │ API (factory/api): Auth-Wand, HTTP-Routen, SSE, Statik    │         │
     └──────────┬───────────────────────────────────────────────┘         │
                │  /api/events/stream (SSE), /api/snapshot, /api/jobs ... │
     ┌──────────▼───────────────────────────────────────────────┐         │
     │ UI (factory/app -> factory/ui-dist): Quests, Figuren,     │◄────────┘
     │ Beute; Reducer + SSE-Parser + API-Client (fetch-Stream)   │
     └───────────────────────────────────────────────────────────┘

  Querschnitt, physisch getrennt:
  devtools/  gates (message, commit, loc-cap, mutation), flow, install-hooks, .githooks, CI
  tests/     Runner, Harness, Pflichtfaelle, Mutationen (11 Manifeste)
```

## 2. Schichten und Module

### Fundament — `factory/core/` (Batch 1, `keys.mjs` in Batch 2 erweitert)
- `status.mjs`: Exit-Codes (`0` ok, `3` keine Keys, `90` Anbieter nicht verfügbar, `91` Key abgelehnt, `95` Vertrag ungültig, `96` offen, `97` Rolle unbekannt, `98` abgebrochen, `99` Laufzeitfehler) und Statusmenge (`complete`, `complete_with_warnings`, `partial`, `blocked`, `invalid_input`, `invalid_output`).
- `contract.mjs`: validiert den Ergebnisvertrag als Liste `{code, field, message}`; Pflichtfelder je Status, Rollenpflichten (`orchestrator`: `scope`, `acceptance`; `crosscheck`/`evil-twin`: `verdict`, `findings`) und Pläne inklusive doppelter IDs und Zyklen.
- `events.mjs`: Ereigniskatalog mit 15 Typen (`job.*`, `message.*`, `skill.*`, `progression.level_up`, `delivery.created`, `delivery.applied`) und Pflichtfeldern je Typ. Erzeugt werden derzeit `job.assigned/started/waiting/blocked/completed/failed`, `delivery.created/applied`, `skill.activated/learned/upgraded`, `progression.level_up`; `message.*` und `skill.fused` stehen im Katalog, haben aber noch keinen Erzeuger.
- `paths.mjs`: Pfadwächter (relative Pfade, kein `..`, keine Nullbytes; Schreibschutz für `.git`, `.githooks`, `.env*`, `keys.env`, `factory/secrets`).
- `keys.mjs`: eine Key-Logik. Lookup-Reihenfolge: `FACTORY_KEYS_FILE` (Override) → `factory/keys.env` → `factory/.env` → `.env` im Root → Default `factory/keys.env` (fehlt sie, keine Keys). Prozess-Env schlägt die Datei, frische Abfrage je Zugriff, nach außen nur Metadaten (`keyMeta()`). `parseKeys(text)` parst standardmäßig streng (`NAME=wert` in jeder Zeile, kaputte Zeilen werfen); `readKeysFile` liest tolerant (`loose: true`): Zeilen mit `=` bleiben streng, Zeilen ohne `=` gelten als Freitext und werden über bekannte Präfixe in `DUMP_PREFIXES` erkannt und zu einem Pool je Anbieter gebündelt (mind. 12 Zeichen, max. 10 pro Pool, Dedupe; explizite Zeilen haben Vorrang, Freitext ohne bekannten Präfix bleibt folgenlos). Präfixe: `sk-or-`/`sk-pro-` → `OPENROUTER_API_KEY`, `nvapi-` → `NVIDIA_API_KEY`, `sk-lnv` → `AGNES_API_KEY`, `sk-ccr-` → `CCR_KEY_LOCAL_GATEWAY`, `ccr-profile-` → `CCR_KEY_PROFILE_CLAUDE_CODE_2`, `sk-6b` → `NINEROUTER_GATEWAY_KEY`, `zlai-` → `ZEROLIMIT_API_KEY`, `sk_` → `ELEVENLABS_API_KEY`.
- `config.mjs`: `loadConfig()` liest `factory/config.json` (Override `FACTORY_CONFIG_FILE`) und validiert `port` (7717), `host` (`127.0.0.1`), `workers` (3), `maxSteps` (6), `heartbeatMs` (30000), `autonomy` (2) und `budgets` (`turnTokens`, `requestTimeoutMs`; Top-Level `requestTimeoutMs` wird als Fallback gelesen). Weitere Felder in der bestehenden `factory/config.json` werden vom Neubau nicht gelesen. Fehlende Datei ergibt Defaults, kaputtes JSON einen benannten `ConfigError`.

### Runtime-Kern — `factory/runtime/`
- `providers.mjs`: `loadProviders()` liest `factory/providers/index.json` (14 Anbieter). `resolveProvider()` prüft in Reihenfolge; Anbieter ohne `defaultModel`/`baseUrl` werden übersprungen, der erste mit Key über `keyEnv` (oder mit leerer `keyEnv` als lokaler Anbieter) gewinnt. Leere oder reine Whitespace-Werte gelten nicht als Key; gültige Werte werden getrimmt. `FACTORY_PROVIDER` erzwingt einen Anbieter, `FACTORY_MODEL` überschreibt das Modell; kein Kandidat ergibt `RuntimeError('no_key', exit 3)`. Fallback-Slots in `index.json`: `nvidia` führt zusätzlich `NVIDIA_API_KEY_2` und `CCR_NVIDIA_API_KEY`, `openrouter` `OPENROUTER_API_KEY_2`, `agnes` `AGNES_API_KEY_2`. Genutzt wird der erste nicht-leere Wert des ersten passenden Namens; eine Rotation über weitere Keys bei 401/403/429 gibt es nicht.
- `llm-client.mjs`: OpenAI-kompatibler Client mit injizierbarem `fetch`; `POST {baseUrl}/chat/completions` mit `Authorization: Bearer <key>`, falls Key vorhanden; normalisiert `tool_calls`; `401`/`403` → `key_rejected` (91), `429`/`5xx`/Netz/Timeout → `provider_unavailable` (90); Timeout über `AbortController`. Bei HTTP-Fehlern außer 401/403 wird der Antworttext vor dem Kürzen auf 200 Zeichen um den gesendeten Key redigiert (`[redigiert]`), damit kein Key-Echo in Fehlermeldung, Job-Ergebnis oder Log landet.
- `workspace.mjs`: Textbaum-Schnappschuss eines Workspace-Roots (`readTree`, `read`, `write`, `list`); ignoriert `.git`, `node_modules`, `factory/data|state|secrets`, Binärdateien (NUL), Dateien über 256 KB und begrenzt auf 500 Dateien; Schreiben nutzt `core/paths`.
- `tools.mjs`: Werkzeuge `list_files`, `read_file`, `write_file` im OpenAI-Format; Pfad- und Dateifehler gehen als JSON-Fehlertext an das Modell zurück; unbekanntes Werkzeug ist `tool_unknown`.
- `store.mjs`: SQLite über `node:sqlite` (WAL aus) mit Tabellen `jobs`, `missions`, `skill_progress`; Jobs tragen `state`, `role`, `goal`, `mission_id`, `stage`, `exit`, `result`, `deliverable`, `replaces_job_id`, `generation`; `claimNextJob()` nimmt atomar den ältesten wartenden Job.
- `missions.mjs`: sieben Stufen `plan → plan-review → implement → adversarial-review → harden → final-gate → push` mit festen Rollen (`orchestrator`, `crosscheck`, `editor`, `evil-twin`, `test-agent`, `gate`, `publish`); `initialMission`, `stageRole`, `advanceMission` (rein).
- `turn.mjs`: der Turn als Pipeline: `job.started` → Rolle aus `factory/roles/<role>.txt` → Skill-Auswahl (max. 3) + `skill.activated` → Provider/Key → Baseline-Snapshot → Werkzeugschleife bis `maxSteps` → Vertrag aus der Antwort extrahieren → `validateContract` → Skill-Validatoren (`complete` mit Befunden wird `complete_with_warnings`; eine leere `evidence`-Liste meldet der Builtin `output-guard` als Befund) → Deliverable bei Dateiänderung → `applySkillProgress` + Fortschritt/Events → `finishJob` + Abschluss-Event (`job.completed`, `job.blocked`, `job.waiting`, `job.failed` mit `payload.state`). Erwartete Fehler werfen nicht, sondern enden in `{ jobId, state, exit, deliverableId }`. Exportiert `CONTRACT_RULES`, `buildMessages` und `listRoles`/`loadRolePrompt`: die Regeln nennen die drei echten Werkzeuge, rollenspezifische Pflichtfelder, Status-Werte und die Evidence-Warnung; `buildMessages` ersetzt `{{auftrag}}` und `{{"Skillinhalt"}}` und entfernt danach übrig gebliebene `{{...}}`-Platzhalter. Die sieben Stufen-Rollen in `factory/roles/` sind auf diesen JSON-Vertrag gezogen, ohne Legacy-Werkzeuge oder Klartext-Urteil; ihre `SKILLS:`-Zeilen sind erhalten.
- `service.mjs`: `createRuntime()` mit `submitJob`, `createMission`, `submitMission`, `runNext`, `tick`, `applyDeliverable`. `runNext` reiht bei Exit `95`/`96` und `generation < 3` einen Folgejob ein (`replacesJobId`, gleiche Rolle/Ziel/Stufe/Mission) und ruft danach `advanceForMission`: bei `complete`/`complete_with_warnings` wird die nächste Missionsstufe als Job mit ihrer Rolle eingereiht, nach `push` steht die Mission auf `done`; `partial`/`blocked` → `blocked`, `failed` → `failed`. `applyDeliverable(id)` wendet das Paket über `fs-apply` auf `workspace.root` an und emittiert `delivery.applied`.
- `errors.mjs`, `index.mjs`: `RuntimeError` (mit optionalem Exit) und Fassade für alle Runtime-Exporte.

### Genau eine Skill-Engine — `factory/skills/` und `factory/skill/`
- `model.mjs`: Skill-Modell (id, name, description, source, guidance, triggers, validators, steps, progression), ID-Normalisierung, Validierung.
- `loader.mjs`: liest `factory/skill/**/*.md` (22 Dateien) und Rollen-Trigger aus `SKILLS:`-Zeilen in `factory/roles/*.txt` (35 Rollen), nimmt Builtins auf; doppelte IDs, unbekannte Rollen und kaputte Dateien sind benannte Fehler.
- `builtins.mjs`: `output-guard`, `evidence-guard`, `diff-guard`. Zusammen mit den 22 Bibliotheks-Skills listet die Engine **25 Einträge**.
- `select.mjs`: deterministisch, Rollentreffer 3, Stufentreffer 2, Stichworttreffer 1, Gleichstand nach ID, harte Grenze 3 Skills. Die Bibliotheks-Skills haben keine eigenen Stichwort- oder Stufen-Trigger; die Auswahl ist rollengebunden, vier der 22 Markdown-Skills (`docs-consistency`, `factory-daemon`, `factory-ui`, `game-projection`) sind an keine Rolle gebunden und damit nicht automatisch wählbar.
- `run.mjs`: Validator-Runner (`requires_fields`, `non_empty_array`, `one_of`, `custom`), Befunde `{skill, validator, code, detail}`.
- `progression.mjs`: XP an derselben Skill-ID (`complete` 10, `complete_with_warnings` 6, `partial` 2, sonst 0), Skill-Schwellen `[0, 30, 80, 150, 250, 400]`, Rollen-Level `1 + floor(Gesamt-XP / 100)`; `applySkillProgress` dedupliziert Skill-IDs und liefert `{progress, gains, roleLevel}`.
- `index.mjs`: Fassade `createSkillEngine` (`list`, `resolve`, `reload`, `select`, `run`) plus Re-Exporte der Progressionsfunktionen. `tests/skills/one-engine.test.mjs` prüft, dass `createSkillEngine` im Produktbaum nur hier definiert ist und keine alten Skill-Pfade existieren.
- Entstaubt in Batch 2: `factory/skill/factory-ui.md`, `factory/skill/game-projection.md`, `factory/skill/factory-daemon/SKILL.md` beschreiben jetzt die neue UI, echte XP-/Level-Quellen und den echten Daemon statt Legacy-Pfade, MCP oder `server.mjs`. `factory/roles/post-commit.txt` verweist auf `/api/events`, `/api/snapshot`, `/api/agents`, `/api/skills`, `factory/skill/**/*.md` und `factory/keys.example`.

### Lieferung — `factory/delivery/`
- `udiff.mjs`: reiner Unified Diff (Myers) für neue, geänderte, gelöschte Dateien; lehnt Binärinhalt und unsichere Pfade ab.
- `apply.mjs`: strikte Patch-Anwendung in-memory; Kontext und Löschzeilen müssen exakt passen, Hunk-Zähler und Startzeilen werden geprüft.
- `report.mjs`: `normalizeReport`, `validateReport` und `buildReport(contract, files)` → `{summary, changes:[{file, reason}], tests, risks: [], nextActions: []}`. Tests kommen ausschließlich aus dem Vertrag; der Grund je Datei aus `changeReasons` oder der Standardtext.
- `deliverable.mjs`: `createDeliverable({baseline, result, report, status})` erzeugt `{id, createdAt, status, patch, report, files}`; `validateDeliverable` erkennt getamperte Pakete. Lieferstatus im Turn: `complete` nur bei effektivem Status `complete` und mindestens einem bestandenen Test; `blocked` bleibt `blocked`; sonst `partial`.
- `fs-apply.mjs`: `applyDeliverableToDirectory(deliverable, rootDir)` prüft das Paket, löst jeden Pfad sicher innerhalb `rootDir` auf (kein `..`, kein absoluter Pfad, kein Symlink-Ausbruch), liest die betroffenen Dateien, rechnet alle Änderungen vor dem ersten Schreibzugriff durch und rollt bei einem Schreibfehler zurück. Rückgabe `{applied, removed}`.

### Ereignisse, API und Auth — `factory/events/`, `factory/api/`
- `events/log.mjs`: `createEventLog({file, now})` mit `append`, `list({after, limit})`, `lastSeq()`, `subscribe(fn)`. Jedes Ereignis wird gegen `core/events.mjs` validiert; ungültige Ereignisse verbrauchen keine Sequenznummer. Eine bestehende JSONL-Datei mit kaputter, doppelter oder nicht-monotoner Zeile wirft beim Laden.
- `api/auth.mjs`: `createAuthWall({token, host})`. Loopback-Hosts (`127.x`, `localhost`, `::1`) sind ohne Token frei; mit gesetztem Token oder exponiertem Host gilt die Wand für alle `/api`-Routen außer `/api/health`. Exponierter Host ohne Token wirft beim Start. Akzeptiert `Authorization: Bearer` oder `x-factory-token`, verglichen mit `timingSafeEqual`; Query-Token werden nicht akzeptiert. Die Wand läuft vor den Routen, also auch vor 400-Fällen und dem SSE-Strom.
- `api/http.mjs`, `api/routes.mjs`, `api/static.mjs`, `api/sse.mjs`, `api/server.mjs`: JSON-Antworten und Fehlerform `{error, code}`, Body-Limit 1 MB, Routen für Health, Snapshot, Jobs, Deliverables, Apply, Skills, Agents, Events und Events-Stream, statische Auslieferung aus `factory/ui-dist` mit Pfadschutz. `POST /api/jobs` plant bei `autoTick` einen Hintergrund-Tick ein und antwortet vorher mit 201; eine unbekannte Rolle ergibt 400 `unknown_role`, eine unbekannte Mission-Stufe 400 `unknown_stage` (nicht 500). `GET /api/events?after=N` über `lastSeq` liefert die leere Liste samt `lastSeq` (verlustfrei); `GET /api/events/stream?after=N` mit `N > lastSeq` wird vor dem Öffnen mit 400 `bad_request` abgelehnt, statt einen tauben Strom zu öffnen. SSE registriert das Abo vor dem Replay, dedupliziert über `seq` und sendet `id: <seq>`, `event: <type>`, `data: <json>` sowie alle 15 s einen Ping; Ping-Takt und Schreibfehler nach Trennung sind ungetestet.
- `api/main.mjs`: `startDaemon({root, env})` lädt Konfiguration, öffnet `factory/data/runtime.db` und `factory/data/runtime-events.jsonl` (bewusst andere Namen als die alte `factory/data/factory.db` mit anderem Schema), baut Skill-Engine, Workspace (`FACTORY_WORKSPACE`, Default `factory/workspaces/default`), Runtime, Auth-Wand und Server. `npm start` loggt nur die Adresse und schließt bei `SIGINT`/`SIGTERM` sauber.
- **Nicht per HTTP erreichbar:** Missionsstart (`submitMission`) und Missionsliste. Die HTTP-API kennt Missionen nur als optionale Felder `missionId`/`stage` an `POST /api/jobs` und im Job-Objekt; `GET /api/snapshot` enthält keine Missionen.

### Live-RPG-UI — `factory/app/` und `factory/ui-dist/`
- `cast.mjs`: fünf Kernfiguren (Shinon/`orchestrator`, Vannon/`main`, Lhytaria/`editor`, Lillith/`evil-twin`, Jenova/`crosscheck`) mit Akzentfarben; `figureForRole`.
- `client/store.mjs`: reiner Reducer (`createUiState`, `applySnapshot`, `applyEvent`, `setConnected`, `listJobs`, `listLoot`, `needsSnapshotRefresh`). Duplikate (`seq <= lastSeq`) werden ignoriert, Lücken (`seq > lastSeq + 1`) setzen `needsResync` statt anzuwenden, unbekannte Ereignisse erhöhen `skipped`. Job-Zustände kommen aus `payload.state` (getrimmt, nicht leer); Rückfall: `job.completed → 'complete'`, `job.waiting → 'partial'`, `job.blocked → 'blocked'`. `needsSnapshotRefresh(event)` ist wahr für `delivery.created`, `job.completed`, `job.waiting`, `job.blocked`, `job.failed`. `applySnapshot` übernimmt Deliverables samt Bericht: `summary`, `tests` (`{name, status, evidence}` bereinigt), `risks`, `nextActions`, dazu `files`, `patch`, `applied` (flüchtig).
- `client/api.mjs`: `createApiClient({fetchImpl, baseUrl, token})` mit `getSnapshot`, `createJob`, `applyDeliverable`, `getEvents`; sendet `Authorization: Bearer <token>` und wirft Fehler mit `.code`.
- `client/sse.mjs`: `createSseParser` puffert Teilframes, ignoriert `: ping`, verarbeitet mehrzeilige `data`-Felder und wandelt numerische `id` in `seq`.
- `App.jsx`, `views.jsx`, `main.jsx`, `style.css`, `index.html`: Tabs Quests/Figuren/Beute. Quests legen Jobs über die API an und listen Zustand/Exit; Figuren zeigen Level, XP und Skills aus Snapshot plus Events; Beute zeigt Deliverables mit Patch-Vorschau, Bericht (Kurzfassung, Belege/Tests, Risiken, nächste Schritte) und „Anwenden“-Knopf gegen `POST /api/deliverables/:id/apply` mit echtem Feedback. Der Ereignisstrom läuft über `fetch` statt `EventSource`, damit der Token-Header mitgeht; bei `needsResync` wird der Strom neu aufgebaut und ein Snapshot geladen; bei Ereignissen mit `needsSnapshotRefresh` stößt `App.jsx` einen einmaligen Snapshot-Abgleich an (kein Polling, kein Timer). Token aus `?token=` oder `localStorage`; die URL wird nicht bereinigt. Die JSX-Komponenten werden in keinem Test gerendert.
- `vite.config.js`: Root `factory/app`, React-Plugin, Build nach `factory/ui-dist` (`emptyOutDir`), Dev-Proxy `/api` auf `FACTORY_DEV_API` (Default `http://127.0.0.1:7717`), keine Legacy-Aliase.

### Entwicklerwerkzeuge und Tests — physisch getrennt
- `devtools/gates/message-gate.mjs`: Nachrichten-Gate (Satz-Kopf, Leerzeile, mindestens 100 Wörter, Zeilen unter 100 Zeichen, vollständige Sätze, Bildsprache, keine Trailer, Merge-Tagebuch).
- `devtools/gates/commit-gate.mjs`: Geheimnis-Gate ohne Legacy-Import; blockt `.env`, `.env.*` (außer `.env.example`), `keys.env` und `factory/secrets/**` im Index — über den Basisnamen `.env` auch `factory/.env`; `--normalize` wird akzeptiert; `--self-test` mit 8 Fällen.
- `devtools/gates/loc-cap.mjs` + `devtools/legacy-loc.json` (`{}`): 300 Zeilen für Produktdateien, 400 für `devtools/` und `tests/` (`.mjs`, `.js`, `.jsx`, `.css`); `--write`, `--self-test` (8 Fälle). Funktionslänge ≤ 60 Zeilen ist Konvention, kein Gate.
- `devtools/gates/mutation-gate.mjs`: Mutations-Gate über `tests/mutation/*.json` (11 Manifeste, 141 Mutanten); arbeitet auf einer Temp-Kopie, prüft vorher die unmutierte Baseline jedes Scopes (`--json`, Exit 0, `ok: true`, Dateien > 0, Fälle > 0; sonst `fatal`) und wertet einen Mutanten nur dann als getötet, wenn der Lauf Exit ≠ 0, lesbares JSON und mindestens einen gescheiterten Testfall liefert. Import-/Syntaxfehler ohne Testfälle, Timeout, fehlendes JSON und falsche Scopes sind rot. `--only` filtert Mutanten-IDs (Teilstring), `--self-test` prüft 7 Fälle.
- `devtools/flow/git-flow.mjs` (sammel-Fluss aus Batch 1), `devtools/install-hooks.mjs` (setzt `core.hooksPath=.githooks`; Kommentar korrigiert: Aktivierung manuell über `npm run hooks:install`, kein `prepare` in `package.json`), `.githooks/{pre-commit,commit-msg,pre-push}`.
- `.github/workflows/ci.yml`: Push auf `main`, `sammel`, `mobile-rebuild-clean`, Pull Requests und manueller Start; `npm ci`, `npm test`, `npm run gate:loc`, `npm run gate:mutation`, `npm run build:ui`.
- `tests/run.mjs`, `tests/helpers/{harness,run-file}.mjs`, `tests/**/*.test.mjs`, `tests/mutation/*.json`: Runner mit Pflicht-IDs, Scope-Einzelprüfung, dateiübergreifender ID-Eindeutigkeit und gesperrter Registry; Details in [`TESTGATE.md`](TESTGATE.md).

## 3. Datenfluss eines Auftrags

1. **Eingang:** `POST /api/jobs` (oder `runtime.submitJob`) validiert Rolle und Ziel und legt den Job `queued` an; Event `job.assigned` mit nächster `seq`.
2. **Claim:** `tick()` → `runNext()` → `store.claimNextJob()` setzt den ältesten Job atomar auf `running`; Event `job.started`.
3. **Kontext und Auswahl:** Rolle laden, `buildMessages` baut den Systemprompt ohne rohe `{{...}}`-Platzhalter, Skill-Engine wählt höchstens drei Skills (Rolle/Stufe/Stichwort), Provider und Key auflösen; Event `skill.activated` je Skill.
4. **Werkzeugschleife:** LLM-Chat mit Werkzeugdefinitionen; Werkzeugaufrufe werden im Workspace ausgeführt und als Tool-Nachrichten angehängt, bis der Vertrag als Antwort kommt oder `maxSteps` erreicht ist.
5. **Vertrag und Prüfung:** JSON-Vertrag extrahieren, `validateContract`, Skill-Validatoren; Befunde stufen `complete` auf `complete_with_warnings`. Vertragsfehler ergeben `failed`/Exit 95, fehlende Keys Exit 3, Anbieterfehler 90/91.
6. **Lieferung:** Vergleich Baseline/Ergebnisbaum; bei Änderungen `buildReport` + `createDeliverable` und Event `delivery.created`. Ohne Änderung entsteht kein Deliverable.
7. **Fortschritt:** `applySkillProgress` schreibt XP/Level in `skill_progress` und emittiert `skill.learned`, `skill.upgraded` und ggf. `progression.level_up`.
8. **Abschluss:** `finishJob` mit Zustand, Exit, Ergebnis und Deliverable; Event `job.completed`, `job.blocked`, `job.waiting` oder `job.failed` mit `payload.state`.
9. **Folgearbeit:** `runNext` reiht bei Exit 95/96 bis Generation 3 eine Fortsetzung ein; `advanceForMission` schaltet die Missionsstufe weiter und reiht den nächsten Rollen-Job ein.
10. **Bühne:** Der SSE-Strom spielt Ereignisse ab `after` und liefert live weiter; der UI-Reducer setzt daraus Quests, Figuren und Beute zusammen und bevorzugt `payload.state`. Ein Snapshot gleicht bei Verbindung, Lücke oder `needsSnapshotRefresh` ab (z. B. nach `delivery.created`, `job.completed`). „Anwenden“ ruft `POST /api/deliverables/:id/apply` → `fs-apply` schreibt in den Workspace und emittiert `delivery.applied`.

## 4. Physische Trennung und Grenzen

- `factory/` importiert niemals aus `devtools/` oder `tests/`; `devtools/` und `tests/` dürfen Produktmodule importieren.
- Delivery (`udiff`, `apply`, `report`, `deliverable`) bleibt rein und hängt nicht von Runtime, Store oder UI ab; nur `fs-apply.mjs` berührt das Dateisystem.
- Die Skill-Engine liest ausschließlich `factory/skill/**/*.md` und `factory/roles/*.txt`.
- Laufzeitdaten (`factory/data/`, `factory/state/`, `factory/workspaces/`) und Build-Ausgabe (`factory/ui-dist/`) sind gitignored und nicht im Index; ebenso `.env`, `factory/.env`, `factory/.env.*` und `factory/keys.env`. Die drei früher getrackten Legacy-Marker `factory/workspaces/W/README.md`, `factory/workspaces/W/WORKSPACE_MARKER.txt` und `factory/workspaces/edit/.gitkeep` sind in Batch 2 entfernt; der Ordner enthält nur noch Laufzeitdaten.
- Jede neue Regel braucht Pflichtfall und Mutant; ein Wachstum über den LOC-Cap ist rot. Funktionslänge ≤ 60 Zeilen ist Konvention.

## 5. Was gelöscht wurde, was bleibt, was neu ist

- **In Batch 2 geändert:** `factory/core/keys.mjs` (Lookup um `factory/.env` erweitert, tolerante Notiz-Erkennung `loose`, `DUMP_PREFIXES`), `factory/runtime/providers.mjs` (Whitespace-Keys, Fallback-Slots), `factory/runtime/llm-client.mjs` (Key-Redaktion im Fehlertext), `factory/runtime/turn.mjs` (exportierte `CONTRACT_RULES`/`buildMessages`, Platzhalter-Bereinigung, Rollenfelder, Evidence-Hinweis), `factory/providers/index.json` (`_2`/`CCR`-Fallback-Slots), `factory/api/{routes,sse}.mjs` (`unknown_stage` → 400, SSE-`after`-Grenze), `factory/app/**` (Zustand aus Payload, Snapshot-Refresh, Berichtsevidenz), sieben Stufen-Rollen, drei Skill-Dateien, `factory/roles/post-commit.txt`, `factory/keys.example`, `.gitignore`, `devtools/gates/mutation-gate.mjs`, `devtools/install-hooks.mjs` (Kommentar), `tests/run.mjs`, `tests/helpers/{harness,run-file}.mjs`, `tests/meta/runner.test.mjs`.
- **In Batch 2 gelöscht (662 getrackte Dateien):** 658 Dateien aus dem Abriss — `factory/lib/`, `factory/server/`, `factory/server.mjs`, `factory/mcp.mjs`, `factory/patch.mjs`, `factory/shared/`, `factory/web/`, `factory/ui/`, `factory/hooks/`, `factory/jobs/`, `factory/patches/`, `factory/identities.csv`, `factory/release.json`, `factory/contracts/stage-*.contract.md`, `factory/roles/legacy-*.txt` — plus die alte Legacy-Vorlage `factory/.env.example` (Widerspruch zu `factory/keys.example`) und die drei alten Workspace-Marker `factory/workspaces/W/README.md`, `factory/workspaces/W/WORKSPACE_MARKER.txt` und `factory/workspaces/edit/.gitkeep` (Laufzeitdaten sind gitignored).
- **Erhalten:** `factory/skill/` (22 Skills), `factory/roles/` (35 Rollen), `factory/contracts/output.json`, `factory/providers/index.json` (14 Anbieter), `factory/config.json`, `factory/keys.example`, Fundament `factory/core/` und die Batch-1-Bausteine in `skills/` und `delivery/`.
- **Neu in Batch 2:** `factory/runtime/` (10 Dateien), `factory/events/`, `factory/api/` (7 Dateien), `factory/app/` (9 Dateien), `factory/skills/progression.mjs`, `factory/delivery/fs-apply.mjs`, `vite.config.js`, `tests/{runtime,events,api,ui,devtools}/`, `tests/runtime/roles.test.mjs`, `tests/devtools/mutation-gate.test.mjs`, `tests/meta/fixtures/{cross-duplicate,dynamic,invalid-required}/`, Mutationsmanifeste `tests/mutation/{api,core,delivery,devtools,events,keys,llm,runner,runtime,skills,ui}.json`, `devtools/gates/commit-gate.mjs` neu, `.github/workflows/ci.yml` erweitert.

## 6. Abhängigkeiten

| Paket | Bereich | Verwendung im Neubau |
|---|---|---|
| `react`, `react-dom` | dependencies | UI in `factory/app/` |
| `vite`, `@vitejs/plugin-react` | devDependencies | `npm run build:ui`, `npm run dev:ui` |
| `@playwright/test` | devDependencies | deklariert, aber nirgends in `factory/`, `devtools/`, `tests/` oder `vite.config.js` referenziert — Altlast aus Batch 1 |
| `sharp` | devDependencies | deklariert, aber nirgends referenziert — Altlast aus Batch 1 |

Alles Weitere nutzt Node-eingebaute Module (`node:sqlite`, `node:http`, `node:crypto`, `fetch`). In Batch 2 kam keine neue Abhängigkeit dazu.

## 7. Gemessener Ist-Stand (16.12.2026, Batch 2)

| Bereich | Pfade | Gemessen |
|---|---|---|
| Produktdateien | `factory/**` (ohne Laufzeit/Build) | 45 Dateien, alle ≤ 300 Zeilen |
| Werkzeug- und Testdateien | `devtools/**`, `tests/**` | 64 Dateien, alle ≤ 400 Zeilen |
| Legacy-Ausnahmen | `devtools/legacy-loc.json` | 0 Einträge |
| Tests | `tests/**/*.test.mjs` (ohne Fixtures) | 37 Dateien, 407 Fälle, alle bestanden; Metatests 19/19 |
| Mutanten | `tests/mutation/*.json` (11 Manifeste) | 141 Mutanten, alle getötet (Selbsttest 7/7) |
| UI-Build | `factory/ui-dist/` | 21 Module; `index.html` 0,45 kB, CSS 5,59 kB, JS 235,82 kB; 90 ms |
| Bestand | Rollen / Skills / Anbieter | 35 Rollen (7 Stufen-Rollen JSON-konsistent), 22 Bibliotheks-Skills (+3 Builtins), 14 Anbieter |

## 8. Offene Punkte für Batch 3

- **Anwendungsziel trennen:** `applyDeliverable` schreibt in den Agenten-Workspace; dort hat der Agent im `implement`-Turn die Dateien meist schon geändert, sodass `fs-apply` mit Kontextfehler ablehnt (HTTP 409). Der UI-Knopf bleibt aktiv und führt in diese Sackgasse; `applied` wird nicht persistiert und springt nach einem Snapshot-Abgleich zurück. Ein separates Nutzer-Checkout-Ziel und ein persistierter Anwendungszustand fehlen.
- **Missionen über HTTP und in der UI:** kein `POST /api/missions`, keine Missionsliste in `/api/snapshot`, keine Missionsansicht in `factory/app/`.
- **UI im Browser abnehmen:** Build, Node-Tests der Client-Module und ein API-Smoke mit ausgeliefertem `index.html` existieren; die JSX-Komponenten werden in keinem DOM/Browser getestet. Ein Klick- und Sichtlauf mit laufendem Daemon fehlt. Parallele `refreshSnapshot()`-Aufrufe (z. B. `job.completed` + `delivery.created`) ließen sich bündeln; tote Reste (`completed`-Label in `views.jsx`, `.state-completed` in `style.css`) warten auf Entfernung. `?token=` bleibt in der Browser-URL.
- **Echter Provider-Lauf und Pools:** kein Live-Aufruf mit der Keys-Datei; alle Tests nutzen Fake-LLM und synthetische Temp-Dateien. Die lokale `factory/.env` wird gefunden (`keyMeta`: 27 Namen, nur Metadaten, keine Werte) und ist ein reguläres `NAME=wert`-Format. Eine Rotation über mehrere Keys eines Pools bei 401/403/429 fehlt; `_2`-Slots greifen nur, wenn die früheren `keyEnv`-Namen leer sind. Ein gesetzter, aber nicht existierender `FACTORY_KEYS_FILE`-Pfad fällt nicht zurück (Override-Semantik, ungetestet).
- **Rollen-Prompts und Werkzeugrechte:** Die sieben Stufen-Rollen sind JSON-konsistent; 28 weitere Rollen-Prompts enthalten teils noch Legacy-Werkzeug- und Pfadnamen (`main`, `code-searcher`, `team-lead` u. a.), und `write_file` wird technisch jeder Rolle angeboten. Eine Werkzeugfreigabe je Rolle (lesende Rollen ohne Schreibwerkzeug) und das vollständige Nachziehen aller Rollen fehlen.
- **Skill-Auswahl:** Die 22 Bibliotheks-Skills haben keine eigenen Stichwort-/Stufen-Trigger und größtenteils keine `description`; vier sind an keine Rolle gebunden und nie automatisch wählbar. Die Auswahl ist rollengebunden.
- **Hausputz:** ungenutzte Dev-Abhängigkeiten (`@playwright/test`, `sharp`) prüfen und entfernen; `prepare`-Skript für `hooks:install` ergänzen oder weglassen (Kommentar in `install-hooks.mjs` ist korrigiert); `store.mjs` sollte fremde/alte DB-Schemata benannt ablehnen; alte `factory/data/factory.db` (Legacy, gitignored) bleibt bewusst unberührt; `factory/config.json` enthält Altfelder (`optimization`, `batch`), die `loadConfig` nicht liest.
- **Skalierung:** Queue und Missionen laufen sequenziell; bei parallelen Workern braucht die Fortsetzungs-Erzeugung ein Backpressure-Limit pro Tick. Schreibrechte nach Rolle oder Stufe (Work-Capability) sind noch nicht modelliert.
- **Ereigniskatalog:** `message.delivered`, `message.answered` und `skill.fused` sind definiert, haben aber im Neubau keinen Erzeuger. SSE-Ping-Takt (15 s) und Schreibfehler nach Trennung sind ungetestet.
- **Notiz-Keys:** `DUMP_PREFIXES` deckt die bekannten Präfixe ab; ein neuer Anbieter mit Freitext-Keys braucht dort einen Eintrag. Beim toleranten Lesen wird eine Zeile ohne `=` und ohne bekannten Präfix still ignoriert (auch ein Name wie `OPENROUTER_API_KEY` ohne `=`); nur `parseKeys` ist streng. Die echte `.env` des Nutzers wurde nie in Tests gelesen; die Tests nutzen synthetische Notiztexte und Temp-Dateien.
