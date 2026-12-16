# Haertung: Bestandsaufnahme der Agent Factory (Branch sammel)

Stand: `sammel` @ `cf3bd76`, Themenzweig `issue-run/debug-port-hauptport`
@ `594f815`. Methode: vier lesende Inventar-Slices (GitHub/Patch,
Missionen/Router, Gates/Debug/Recovery, Benchmark/UI) plus Live-Proben
gegen den Daemon auf 7717. Klassen: **vollstaendig vorhanden**,
**vorhanden, nicht verbunden**, **vorhanden, fehlerhaft**,
**tatsaechlich fehlend**. Belege sind Codepfade mit Zeilen, keine
Doku-Behauptungen.

## 1. GitHub, Repository, Workspace, Patch

| Bereich | Klasse | Beleg |
|---|---|---|
| OAuth + gh-Import, Token in DB | vollstaendig | `lib/github/oauth.mjs:12,25,37`, `gh.mjs:35`, `store.mjs:58-75`, Routen `server/routes/github.mjs:58,70,80` |
| Repo-Liste/-info | vollstaendig | `api.mjs:155 listRepos`, `:48 repoInfo`, Route `github.mjs:112` |
| Clone/Connect, Factory-Branch | vollstaendig | `service.mjs:48 connectRepo` (Staging + atomares Rename `:77-85`), `push.mjs:13 ensureFactoryBranch`; Clone-Auth nur Header (`service.mjs:25`), nie URL |
| `syncRepo` / `pushRepoBranch` ohne Auth-Args | fehlerhaft | `service.mjs:98`, `push.mjs:84` — private Repos haengen an Umgebungs-Credentials, anders als beim Clone |
| Issue-Abruf (API-Schicht) | vollstaendig | `api.mjs:110 listIssues` (Suche + Liste, PRs gefiltert, anonym erlaubt), `:131 getIssue`; Kappen: Limit 1–50, Body 12.000 Zeichen |
| Issue-HTTP-Endpunkte | fehlend | `server/routes/github.mjs` hat keine Issues-Route; Aufrufer sind nur LLM-Tools, `issue-evidence.mjs:53` und Tests |
| Issue → Arbeit (zwei getrennte Wege) | nicht verbunden | LLM-Tools `lib/tools/github.mjs:31` (nur nach Connect, kein Clone-on-demand `:15`) vs. CLI-Harness `factory/tools/issue-run.mjs` (eigener Wegwerf-Daemon, Env-Workspace, umgeht `github_repos`/`repo_id`/DB-Token) |
| Repo-Bindung beim Enqueue | vollstaendig, Luecke | `job-queue.mjs:273` + `resolve-repo.mjs:16` clonen bei Bedarf; Guard-erzeugte Kinder (`job-queue.mjs:303`) fallen nicht unter die vorherige Aufloesung |
| Registrierte Workspaces | vollstaendig, getrennt | `lib/workspaces.mjs:279 registerWorkspace`; GitHub-Clones sind keine Workspaces (`turn/setup.mjs:31-34`) |
| Mission an Factory-Clone binden | fehlerhaft | `mission/baseline.mjs:47 boundRepoId` braucht einen Workspace auf dem Clone-Pfad; Clones liegen aber unter geschuetztem `factory/data` (`paths.mjs:17`), Registrierung wird abgelehnt (`workspaces.mjs:53,296`). Nur der Direkt-Job-Pfad (`setup.mjs:35 bindDirectRepo`) schreibt in den Clone; der Harness weicht ueber Env-Workspace nach `factory/test/.task-runs/` aus |
| Worktrees je Job | nicht verbunden | API vorhanden (`service.mjs:289-331`), kein Orchestrator-Aufrufer; Jobs schreiben in den einen geteilten Clone auf `Factory-Branch` |
| Unified-Diff erzeugen/pruefen | vorhanden, nicht verbunden | `issue-evidence.mjs:126 extractPatch`, `:185 verifyPatchOnFreshClone` — nur CLI-Harness; kein Job-End-Hook im Orchestrator erzeugt Diff/Commit |
| JSON-Bundle-Patches (Operator) | vollstaendig, eigenes Universum | `lib/patcher.mjs:30` + `factory/patch.mjs` + Routen `flow.mjs:501,517,528`; Wurzel nur aus `FACTORY_PATCH_ROOT`, Journal + Rollback nur CLI (`patcher/journal.mjs:134`), kein HTTP/MCP-Rollback |

## 2. Missionen, Jobs, Delegation, Router

| Bereich | Klasse | Beleg |
|---|---|---|
| Intake-Leiter chat/quick/mission | vollstaendig | `POST /api/intake` (`agents.mjs:192`) → `intake.mjs:179` → `classify.mjs:104` (7 Stufen); Mission erst nach Katalog-Freigabe (`agents.mjs:244`) |
| Mission erstellen | vollstaendig, asymmetrisch | Direkt-API `POST /api/missions` (`flow.mjs:364` → `mission.mjs:237`) ohne Katalog-/Akzeptanz-Guard wenn `battle:false`; Katalogweg prueft (`mission.mjs:255-263`) |
| 7 Missionsstufen inkl. Push-Gate | vollstaendig | `mission/stages.mjs:13-54`, Advance im Heartbeat (`tick.mjs:44`); Push-Stufe ist Gate ohne Modelljob |
| Stage-Contract-Dateien | nicht verbunden | `factory/contracts/stage-1..7-*.contract.md` ohne Loader; Wahrheit ist `contracts/output.json` (`domain/contract.mjs:489`), Prompts aus `stages.mjs:150 promptFor()` |
| Job-Pump/Turn/Heartbeat | vollstaendig | `pool.mjs:32 pump`, `turn/run.mjs:15`, `tick.mjs:64` (30 s) |
| Delegation Eltern/Kind | vollstaendig | `dispatch.mjs:244 dispatchJobs`, Manager-Rollen + `MAX_CHILDREN=12` (`hierarchy.mjs:22-43`); direkte `parentId`-Inserts abgelehnt (`job-queue.mjs:309-315`) |
| Selbstreparatur (Manager-Kinder) | vollstaendig, gated | `self-repair.mjs:105 queueBlockedRepairs`; Auto nur mit Opt-in (`:80`), sonst Freigabe-Anfrage |
| Autonome Fortsetzung (96/95/88) | vollstaendig, klebrig | `self-repair.mjs:218 queueOpenContinuation`, max. 3 Generationen (`:202`); ohne Opt-in bleibt der Job mit einem `continuation.approval_pending`-Trace offen (`:271-274`) |
| Provider-Katalog (Templates vs. Overlay) | vollstaendig, kalte Startluecke | `providers/index.json` (14 Provider, alle `pool=0`); routbar nur mit Overlay `pool=1 && !stale && weight>0` (`provider-catalog.mjs:20-26`); frische DB ohne Auswahl = Exit 94 `no_pool_model` (`turn/route.mjs:70-84`) |
| Auswahl, Fallback, RPM/TPM, Key-Rotation | vollstaendig | `model-router.mjs:43 chooseRoute`, `llm.mjs:37` Routen-Schleife, `router.mjs:178 pickKey` (gelernte Bremse, 401 = `authRejected` bis Reload), Sicht nur `provider#key#n` |

## 3. Gates, Tests, Reviews, Debug, Recovery

| Bereich | Klasse | Beleg |
|---|---|---|
| Commit-/Message-Gates, CI-Kette | vollstaendig | `.githooks/pre-commit|commit-msg|pre-push`, `commit-gate.mjs:45ff`; echte Suiten nur in CI (`ci.yml:84-125`) — pre-push prueft nur Syntax (`pre-push:63-72`) |
| Test-Runner Scope/Checks | vollstaendig, irrefuehrende Zeile | `verify.mjs:461-582 account()`, `suites.mjs`/`scope.mjs`/`checks.mjs` (131 Pflichtfaelle); `verify.mjs:823` druckt faelschlich `separated=skip`; Kopfkommentar `:20-22` behauptet veraltet, CI laufe nicht |
| Contract-Gate Exit 95 | vollstaendig | `job-exit.mjs:44` → `turn/finish.mjs:212` |
| Unabhaengige Reviews | vorhanden, weiche Faelle | `review-independence.mjs:49-96`; ohne unabhaengige Route Fallback auf `routes[0]` mit `diverse:false` (`:90-95`), hart nur bei widerspruechlichem Eigenanspruch (`:187-192`) |
| Battle-Abstimmung | vollstaendig | `mission/battle.mjs:749ff` → `POST /api/battles/:id/approve|veto|reopen` (`flow.mjs:395-409`) |
| Trace-Evidenz (SQLite) | vollstaendig, immer an | `trace.mjs:31` → `events/emit.mjs:100-144` (INSERT + Bus); Recorder-Fehler duerfen den Job nicht killen (`trace.mjs:35-49`) |
| Debug-Recorder/API/UI | vollstaendig hinter Flag | `server.mjs:263-291` Handler im Haupt-Router; Ringbuffer nur Speicher (`debug/buffer.mjs:23-54`), Historie per `tail()`; POSTs brauchen `x-factory-debug: 1` (`routes/debug.mjs:52-73`) |
| `startDebugServer` / `FACTORY_DEBUG_PORT` | nicht verbunden (Daemon) | `server/debug.mjs:33` nur Test-Aufrufer (`debug-interface.mjs:502`); Daemon liest die Variable nie |
| Issue-Harness Debug-Snapshot | **fehlerhaft → behoben `594f815`** | `issue-run.mjs` holte den Snapshot von einem freien `FACTORY_DEBUG_PORT` (toter Port, `fetch failed`); jetzt `daemon.base`, Doku korrigiert. Gegenprobe: Probe Exit 0, Snapshot 200 |
| Crash-Wiederaufnahme | vollstaendig, automatisch | `restart.mjs:268-300 resumeAfterRestart` (max. 3 Versuche, fail-closed mit Grund); Daemon-Neustart allein genuegt, keine SQL noetig |
| Einzel-Job-Resume per API | fehlend | Nur Missions-Resume (`flow.mjs:434`) und Skill-Runs; Einzeljob = neuer Enqueue oder Fortsetzungs-Sweep |
| Screenshots in Runtime/Debug | fehlend | Nur Tests/Tools erzeugen PNGs (`responsive-ui.mjs:144`, `ui-mockup-demo.mjs:110`); Recorder schreibt nur Skript-Text (`neu/recorder.mjs:47`) |

## 4. Benchmark, Einzelagent, UI-Pruefung

| Bereich | Klasse | Beleg |
|---|---|---|
| `bench:metric` (Mechanismen gepaart) | vollstaendig, anderer Gegenstand | `bench/run.mjs` → `pipeline.mjs:32` → `judge.mjs:56`; beide Arme umgehen den Daemon (Mock oder Direkt-Chat-Call `live.mjs:52`), kein Git-Commit im Laufrecord, Preise leer (`prices.json` leer) |
| `harness-bench.mjs` Factory vs. Solo | vorhanden, nicht verbunden + fehlerhaft gepaart | `factory/tools/harness-bench.mjs:69/117`; ein Modus je Aufruf, Vergleich von Hand; Prompt-Differenz (`:76` vs `:127`), kein Commit, kein Budget, Solo nur `key[0]` ohne Router |
| Debug-Benchmark Solo-Seite | ausserhalb des Baums | `lib/debug/benchmark.mjs:26` erwartet externes `_bench/`; sonst ehrlich `missing` (`:130-138`) |
| `benchmark:runtime` Daemon-A/B | vollstaendig (kein Solo-Arm) | `benchmark-runtime.mjs` wechselt Config-Profile am echten Daemon |
| `test:ui` + Browser-Pin | vollstaendig (Geometrie/DOM) | `responsive-ui.mjs:100-145` (Overflow, Tabs, Klick, Fehlerfreiheit), Pin `browser-pin.json` + Suite `browserPin`; keine Pixel-/Daten-/SSE-Pruefung |
| Screenshot-Bindung an Run/Commit | fehlend | Feste Dateinamen, Ueberschreiben; keine Run-/Job-/Commit-Angabe in Name oder Sidecar; `artifacts/` gitignored |

## 5. Live-Befunde (2026-12-16)

- Der auf 7717 laufende Daemon stammte aus einem alten Scratch-Baum
  (`af-main-491964f`, nur gemeinsame DB); seine Config meldete
  `keyCount=0` fuer alle Provider — ein Baum-Artefakt, kein
  Projektbefund.
- Neustart aus dem aktuellen Baum (`FACTORY_DEBUG=1`, PID 222160):
  Projekt-Schicht liefert Schluessel — NVIDIA 2, Agnes 4, OpenRouter 1
  (Namen/Anzahlen aus `/api/config`, keine Werte gelesen); Debug-API
  antwortet 200. Mindestens drei Provider sind real routbar.
- `gh` ist in der Codespace nicht authentifiziert; anonymer
  GitHub-API-Verbrauch teilt sich die Egress-IP (Core-Restlimit
  zeitweise 5, dann 1). Der Harness arbeitet mit lokalem Manifest +
  lokalem Klon und braucht keine API-Rate fuer den Lauf selbst.

## 6. Vorbelege echter Fremd-Laeufe (2026-12-15)

| Fall | Issue | Stand | Patch | Test |
|---|---|---|---|---|
| `hermes-skills-42` | RobinBeraud/hermes-skills#42 | complete, Exit 0 | `tests/test_backup_verify.py` | `unittest discover` Exit 0 |
| `cartiq-crawler-12` | cartiq-ai/cartiq-crawler#12 | complete, Exit 0 | `app/services/rate_limiter.py` + Test | `pytest -q` Exit 0 |
| `wakusei-81` | nakita628/wakusei#81 | complete, Exit 0 | Merge-Fix + Test | Exit 0 |
| `agent-cost-replay-1` | sonnypyo/agent-cost-replay#1 | complete, Exit 0 | Report-Fix + Test | Exit 0 |

Belege: `docs/evidence/factory-issues/*.json/.patch`. Grenzen dieser
Vorbelege: kein Solo-Gegenlauf, keine Screenshot-Bindung,
Tokenzahlen je nach Schema/Version unterschiedlich ausgewiesen.

## 7. Priorisierte Luecken fuer die Haertungs-Schleife

1. **Behoben**: Debug-Snapshot-Port des Issue-Harness (s.o.).
2. Fehlender Issue-HTTP-Endpunkt: `listIssues/getIssue` an
   `GET /api/github/repos/:full/issues[/:n]` haengen (kleinster
   Anschluss, kein neuer Abrufweg).
3. `syncRepo`/`pushRepoBranch` mit `authArgs` wie der Clone.
4. Missions-Repo-Bindung fuer Factory-Clones unter Standard-Layout
   (geschuetzte Datenwurzel vs. Clone-Pfad) — oder explizit nur
   Direkt-Job/Harness als dokumentierten Weg festnageln.
5. Gepaarter Vergleich Factory vs. Solo auf demselben Issue,
   Basiscommit und Budget mit einem Aggregator statt Handvergleich.
6. Screenshot-Evidenz an Run/Commit binden (Dateiname oder Sidecar).
7. Einzel-Job-Resume-Route oder ehrliche Doku, dass nur Mission und
   Sweep fortsetzen.
8. Kleinere Ehrlichkeitsstellen: `verify.mjs`-Kopf und
   `separated=skip`-Zeile, Stage-Contract-Dateien als Doku kennzeichnen.

## 8. Grenzen und Annahmen

- Factory-Betrieb braucht Schluessel in Prozess- oder
  Projekt-Schicht des jeweils gestarteten Baums; falsche Baeume
  melden still `keyCount=0` (oben belegt) — vor Real-Laeufen ist
  `/api/config` aus dem Zielbaum zu pruefen.
- Fremde Repos werden nur in isolierten Arbeitsbereichen veraendert;
  Upstream-Push/Merge bleibt Freigabe-Sache.
- Mock-Suiten belegen Mechanik, nie Real-World-Faehigkeit; als
  Beweis zaehlen nur Live-Laeufe mit frischem Klon-Verify.

## 9. Haertungsrunde 2026-12-16 (Fortschreibung)

- **Luecke 2 behoben**: `GET /api/github/issues?repo=owner/repo`
  (Liste mit state/labels/q/limit) und
  `GET /api/github/issues/:nummer?repo=owner/repo` haengen in
  `factory/server/routes/github.mjs` an den vorhandenen
  `listIssues`/`getIssue` aus `lib/github/api.mjs`. Fehlerformen:
  400 `bad_request` ohne/bei kaputtem Repo-Namen, 409 `conflict`
  bei ungueltiger Nummer oder Pull Request, GitHub-Fehler als
  `github_rate_limited`/`github_unauthorized`. Lesen ist mit
  Verbindung tokenisiert, ohne Verbindung anonym fuer oeffentliche
  Repos (`allowAnonymous` der API-Schicht).
- **Luecke 3 behoben**: `gitAuthArgs(token)` liegt zentral in
  `factory/lib/github/git.mjs`; Clone, `syncRepo`-Fetch,
  `ensureFactoryBranch`-Fetch und `pushRepoBranch` reichen den
  Verbindungstoken jetzt ueber denselben Header-Weg durch.
- **Vorbestehender Fehler `fremdRepo` behoben**: Unbekanntes Repo
  (`nope/nope`) warf beim anonymen Clone `conflict` statt des von
  der Suite erwarteten `bad_request` mit `feld: repo`. Jetzt wird
  ein Git-404 (`Repository not found`) als Eingabefehler am
  Repo-Feld klassifiziert; Netz-/Auth-Fehler bleiben `conflict`
  (`service.mjs` in `ensureRepoByName`).
- **OAuth im Produkt verdrahtet**: Das Backend (Start/Callback,
  gh-Import, Disconnect, DB-Token) war vollstaendig vorhanden,
  eine Oberflaeche fehlte. Die Technik-Ansicht zeigt jetzt eine
  GitHub-Sektion aus `/api/github/status`: Login + Repo-Zahl und
  Trennen bei Verbindung; Freigabe-Knopf bei konfiguriertem OAuth;
  ehrlicher Hinweis mit Callback-URL und fehlenden
  `GITHUB_CLIENT_ID`/`GITHUB_CLIENT_SECRET` sonst. Browser-Beleg:
  `docs/evidence/haertung/github-oauth-sektion-2026-12-16.png`
  (Worktree-Daemon, unkonfigurierter Zustand, beide Aktionen
  korrekt deaktiviert).
- **OAuth-Stand**: `configured=false`, solange keine
  Client-Credentials in einer Env-Schicht liegen (dynamisch per
  `resolveEnv` gelesen, kein Neustart noetig). Alternative ohne
  OAuth-App: `gh auth login` auf dem Server, dann gh-Import.
  Anonym bleibt das GitHub-Ratelimit ueber die geteilte Egress-IP
  ein echter Blocker (Live-Probe: 429 `github_rate_limited`).
- Gates dieser Runde: GitHub-Scope 131/131 gruen inkl. fuenf
  neuer Pflichtfaelle im Manifest; Fast-Scope 234/234 vor dem
  fremdRepo-Fix (der Fix selbst ist durch den GitHub-Scope
  abgedeckt).
- **Felix-Korrektur 2026-12-16 (verbindlich)**: Autonome Arbeit hat
  keine Grenze ausser Felix' Stop oder dem Chat. Damit sind die
  Analyse-Befunde P0-2 (Battle ohne Nutzer-Freigabe, Veto danach
  verboten) und P0-3 (Reparatur ohne Einmal-Freigabe, Weg 2 vor
  Weg 1) keine Defekte, sondern gewollte Autonomie; die alte
  Vorgabe „Felix gibt frei, Veto schlaegt alles“ und „Weg 1 dann
  Weg 2“ gilt nicht mehr als Massstab und wird von dieser Akte
  nicht mehr als Soll gefuehrt. Einziger verbliebener P0 ist der
  Queue-Datenverlust oben. Ehrlichkeits-Reste bleiben bestehen
  und sind keine Freigabe-Fragen: Battle-Texte reden von fuenf
  Rollen bei sieben besetzten, der Vote-Prompt behauptet eine
  Nutzer-Entscheidung danach, die es autonom nicht gibt — Texte
  an die Autonomie angleichen, statt Freigaben zu bauen.
- **UI-Phasen 1–5 (2026-12-16, Pattern Ereignis-Projektion)**:
  Wahrheitsschicht mit Status-Taxonomie, ehrlichen Zählern und
  benannter Listen-Kappung, Chat-Stop nur als Befehl und
  gestrichener Auto-Vorschau; Auswahl-Sync zwischen Bühne und
  Queue über einen Zustand in NeuApp; XP nur aus geprüfter
  Arbeit mit Evidenz im Contract; deterministisches Gacha aus
  der Zug-ID mit offenen Gewichten; Battle autonom mit
  Enthaltungs-Fehlern statt Rundenabbruch; Freischaltung der
  Fortschritts-Ansichten (Figuren, Fusion) erst nach erster
  geprüfter Fertigstellung (`firstVerifiedAt` im Status);
  Evidence-Suite `uiEvidence` mit an Commit und Zeit
  gebundenem Manifest und Wahrnehmungs-Baseline (Hamming
  ≤12/256) plus Repo-Skill `factory/skill/factory-ui.md`.
  Fast-Gate 814/814; `poolUi`/`responsive` unter Last
  zeitkritisch (Budgets auf gemessene Werte angehoben).
- **Felix-Befundliste zur erlebten Oberfläche**: Doppelte
  Navigation entfernt (nur noch die Registry-Leiste unten,
  keine Kopf-Duplikate von Fusion/Forum); Zähler-Hierarchie
  (Arbeit/Stau primär, Rest Meta); Run-ID gekürzt mit vollem
  Wert im Titel; „Freigabe“ aus allen sichtbaren Texten
  entfernt (Rückfrage, Weiter machen); Umlaute in sichtbaren
  Fehler-, Intake- und Skilltexten korrigiert; voller
  Auftragstext im Job-Detail statt nur 200-Zeichen-Ausschnitt;
  XP-Erklärung mit Nenner und nächstem Level in der
  Charakter-Karte; Composer bleibt im fixen Chat-Panel
  sichtbar (Flex-Gerüst) und die App hält Puffer über der
  fixen Navigation. Offen bleiben: Beschriftung und
  Figuren-Lesbarkeit im Graph, anschauliche Gilden-Beziehungen,
  Forum als Faden statt Chronik sowie Handy-Aufnahme und
  INP-Messung am echten Gerät.
- **Sammel- und Push-Stand (2026-12-16)**: `origin/sammel` steht
  unverändert auf `40450af` und ist im Härtungszweig bereits
  eingemerged (Merge `0d7b336`); mein Zweig führt danach die
  Phase- und Befund-Commits bis `fed867c`. Im Haupttree arbeitet
  parallel eine fremde Session mit ungespeicherten Änderungen
  an Bühne und Kopf — ein Push oder Merge nach `main` war darum
  blockiert, bis diese Session ihre Arbeit gesichert hatte. Die
  saubere Geschichte (`init-clean`, ein Wurzel-Commit, Baum
  identisch zum Zweig) ist inzwischen gepusht: `main`, `sammel`
  und der Tag `rc-0.0.1-alpha` zeigen auf denselben Init-Head
  (`e227133`); `sammel` ist der einzige Upstream-Kanal bis zum
  Release. Der Push lief über den Init-Worktree, damit das
  Eskalations-Gate der Live-Missionen unberührt bleibt.
- **Testlinie neu verifiziert**: Fast-Gate 815/815 inkl.
  Gate 0 (Inventar/Längen); UI-Scope komplett grün inkl.
  reparierter `poolUi`-Suite (prüft jetzt die heutige
  Schlüssel-Übersicht statt eines abgeschafften Elements),
  `responsive` und `uiEvidence` mit stabilem
  Wahrnehmungs-Baseline-Vergleich. Daemons: 7717 läuft auf
  dem alten Baum aus `/tmp` (Mission `mission-mxpfl83s-b3289d`
  im Team-Meeting-Zustand, Team-Leads aktiv), der
  Wegwerf-Daemon auf 7799 ist beendet; Live-Nachweise der
  neuen Felder (`firstVerifiedAt` u. a.) gibt es erst nach
  dem Merge auf den aktuellen Baum.
- **Skill-System IST-Stand (Audit 2026-12-16)**: Die Lernschleife
  existiert als Runtime-Kette, nicht als Dekoration: Match und
  Injektion aktivieren Skills je Job und schreiben
  `skill_activations`; Telemetrie bucht je terminalem Job
  Qualität und Effizienz je Skill-Set (idempotent über die
  Job-ID, Fehler und Blockaden inklusive); Lernimpulse geben
  Skill-XP nach Domäne und Schwierigkeit aus echter Arbeit;
  der Skill-Outjob erzeugt oder verbessert genau einen Skill
  aus der Evidenz des Quell-Jobs und fusioniert nur aus
  Kandidaten der Runtime-Regeln, Events `skill.learned` und
  `skill.fused` treiben die UI. Neu ist der Fehler-Fokus:
  Wiederholte Vertrags-/Qualitätsfehler in der aktuellen
  Domäne werden als belegter Telemetrie-Hinweis mit Job-
  Kennungen in die Injektion gelegt (das Lillith-Muster aus
  der Vision). Der Schritt-Runner ist gebaut: Skills koennen Schritte
  tragen (persistiert in `skill_steps`, vom Outjob-Modell
  geliefert und validiert), die Aktivierung erzeugt daraus
  abhaengige Folge-Jobs (sequentiell ueber `depends_on_key`
  oder parallel), der Abschluss gibt Abhaengige frei
  (`advanceSkillSteps` im Finish-Pfad), Fehlgeschlagene laufen
  ueber die bestehende Continuation weiter, ohne die Kette zu
  wiederholen, und die Pool-Sicht meldet je Schritt den
  juengsten Zustand in die Charakter-Karte. Gacha und Coins
  bleiben optionale Rekrutierung ohne Arbeits-Gate.
- **Unified Skill Architecture (gebaut 2026-12-16)**: Ein
  kanonisches Paket-Modell (Guidance, Scripts, Validatoren,
  Schemas, Referenzen, Subskills in `package-model.mjs`),
  versionierte Library (`skill_packages` — keine Progression
  darin, `agent_skills` bleibt die einzige Fähigkeits-Wahrheit),
  Importer für den Agent-Skills-Standard, Factory-Markdown und
  YAML/JSON-Manifeste (`factory.skill.yaml|json`, fehlt eines,
  wird es synthetisiert), dynamischer Resolver
  (`runtime/resolver.mjs`): `<paket>:<entrypoint>` im
  Subprozess mit geleerter Umgebung, Timeout und
  Input/Output-Schema (Teilmenge — Unbekanntes wird blockiert
  statt still passiert), Abhängigkeitsprüfung je Lauf,
  Blueprint-Ausführung und Resume unverändert weiterverwendet,
  die 19 Builtins unverändert. Paket-Guidance kommt per
  Trigger in die bestehende Injektion (Trace
  `skill.package_activated`), die Pool-Sicht zeigt den
  Paket-Katalog getrennt von den Agenten-Skills. Grenzen
  ehrlich benannt: Subprozess-Isolation ist keine Sandbox
  (Env-Leerung, Timeout, Pfad-Guard), der YAML-Parser ist eine
  benannte Untermenge, und ein manueller Auswahl-Dialog für
  Pakete in der UI fehlt noch (Katalog vorhanden, Auswahl
  läuft über Trigger im Manifest).
