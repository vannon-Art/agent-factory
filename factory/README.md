# factory — lokaler Daemon

Ein Prozess, ein Worker-Pool laut `factory/config.json`, SQLite je Workspace.
Rollen aus `factory/roles`, Skills aus `skill/`, Contracts aus
`factory/contracts`. Standardadresse: `http://127.0.0.1:7717`.
Keine Laufzeit-Abhängigkeiten außer Node (`node:sqlite`); die Mindestversion steht in `package.json` (`engines`).

Diese Datei beschreibt Betrieb, Start und HTTP-Schnittstelle des Daemons.
Details verweisen auf die kanonischen Dokumente, statt sie zu kopieren:

| Frage | Wahrheit steht in |
|---|---|
| Betrieb, Start, HTTP, Grenzen | diese Datei |
| Providerprofile und Modelle | [`providers/README.md`](providers/README.md) |
| Interne Hooks und Rechte | [`hooks/README.md`](hooks/README.md) |
| Systemarchitektur | [`../docs/ARCHITECTURE.md`](../docs/ARCHITECTURE.md) |
| UI — aktueller Stand | [`../docs/UI-ARCHITECTURE.md`](../docs/UI-ARCHITECTURE.md) |
| Skill-Format | [`skill/README.md`](skill/README.md) |
| Besetzung, Rollen, Identitäten | [`identities.csv`](identities.csv) und [`ui/cast.js`](ui/cast.js) |

## Start

```bash
node factory/server.mjs --ensure   # detached starten, auf /api/health warten
node factory/server.mjs            # im Vordergrund
node factory/mcp.mjs               # MCP-Server über stdio
npm run build:ui                   # Leitstand nach factory/ui-dist bauen
npm run dev:ui                     # Vite-Dev-Server (proxyt API auf den Daemon)
```

## Assets

- Der Asset-Store [vannon-Art/factory-assets](https://github.com/vannon-Art/factory-assets) ist eine
  optionale Bezugsquelle; die Nutzung ist freiwillig. Aktuell liegen die Bilder unter `ui/`; Herkunft,
  konkrete Store-Dateien und Prototypstatus stehen in
  [`ui/ASSET-CREDITS.md`](ui/ASSET-CREDITS.md) und maschinenlesbar in
  [`ui/ASSET-SOURCES.json`](ui/ASSET-SOURCES.json).
- Die erwarteten Namen ergeben sich aus `ui/cast.js` und
  `web/neu/portraits.js` (`agent-*`, `state-*`, `room-*`, `prop-*`,
  `guild-*`). Fehlt ein Bild, zeigen Avatare Initialen oder Silhouetten; es
  wird kein Bild erfunden. `npm run assets:check` prüft die aktuell erwarteten
  Dateien und Formate.

Für den Browser-E2E einmalig `npm run test:ui:install` und
`npm run test:ui:libs` ausführen.

## Architektur

Der Daemon ist ein HTTP-Prozess mit Worker-Pool: `factory/server.mjs` bindet,
prüft Token/Origin/Host und reiht Routengruppen aneinander
(`server/routes/{system,agents,flow,github}.mjs`). Der Orchestrator
(`factory/lib/orchestrator/`) besitzt Pump, Heartbeat, Turn-Ausführung und
Wiederaufnahme; die Domänenlogik liegt in `lib/` und teilt reine Regeln über
`shared/domain.mjs` mit der UI. Die Landkarte folgt der Ordnerstruktur unter
`factory/lib`.

Der Leitstand (L4) wird vom Daemon selbst aus `factory/ui-dist` ausgeliefert;
die Dev-Variante läuft über Vite und proxyt `/api` auf denselben Daemon.
Die Bühne zeigt Delegation, Forum und Gilde als ein Gespräch — Sätze kommen
aus der gemeinsamen Sprachstelle (`factory/shared/ereignis-sprache.mjs`),
nie als Rohtext des Modells.

## Persistenz

- SQLite über `node:sqlite`, WAL, `synchronous=FULL`; Mehrzeilen-Schreiben
  in Transaktionen, kein halber Zustand nach Abbruch.
- **Ein Store je Workspace.** Der globale Store (`FACTORY_DB` bzw.
  `factory/data/factory.db`) hält Registry, Schlüssel-Overlay, Gilde,
  Events und alles Globale. Jede Session lebt in `factory/data/stores/<id>/factory.db`
  ihres Workspace (ungebunden = global): Sessions, Jobs, Missionen,
  Eskalationen und deren Kinder. Geroutet wird über `db/stores.mjs`
  (AsyncLocalStorage, Default global). Altbestand wandert beim Start
  idempotent in die eigenen Stores (`migrateWorkspaceStores`).
- Ein Schreiber: der Daemon. Die UI redet nur HTTP, der MCP-Server startet
  im Hostbetrieb bei Bedarf den Daemon (`--ensure`).
- Belege sind eine Wahrheit (`receipts`); Schema und Output-Contract sind
  global v1 und werden additiv erweitert, ohne Migrationskette.
- Offene Läufe werden beim Start als derselbe Job fortgesetzt (gleiche
  Rolle, Rechte, Workspace, Contract), begrenzt und protokolliert.
- Trace-Events sind auf 50.000 Einträge begrenzt.
- Leeren auf Zurücksetzen-freie Art geht über
  `node factory/tools/reset-factory.mjs --confirm-empty` (Daemon gestoppt):
  löscht alles Operative global und je Workspace-Store, behält
  Konfiguration. Schlüssel liegen in Env-Dateien und bleiben unberührt.

## Was es tut

Annehmen, zerlegen, delegieren, ausführen, prüfen, bewerten: Ein Auftrag
wird in der Intake-Leiter entschieden (direkt antworten, ein kurzer Job oder
eine gestufte Mission), von Rollen mit Werkzeugrechten ausgeführt und
gegen seinen Contract geprüft. Freigaben, Zustände, Routing-Entscheidungen
und Evidenz gehören der Runtime, nicht dem Prompt.

## HTTP

Die UI spricht über die API (Loopback, Token- und Origin-Gates; Fehlerform
`{ error, code, feld?, nextAction? }`):

- `GET /api/health` — Bereit vor/nach dem Boot (`503 booting` bis `ready`).
- Sessions & Chat: `GET/POST /api/sessions`, Nachrichten, Archiv/Wiederherstellen/Löschen (Löschen braucht `confirm=1`).
- Intake: `POST /api/intake`, `POST /api/intake/preview` — die Leiter entscheidet Chat/Job/Mission; ein absoluter Pfad im Satz ist die Zugriffsfreigabe und wird als Lese-Job ausgeführt.
- Jobs & Missionen: Einreihen, Abbrechen (kaskadiert), Nachrichten in laufende Jobs.
- Forum: `GET /api/board?sessionId=` (session-scharf; ohne Parameter der globale Bestand), Posten mit `sessionId` stempelt den Thread.
- Workspaces: `GET/POST/DELETE /api/workspaces` (Listen-API ohne Root-Pfade, nur Ordnername), `GET /api/workspaces/browse` zur Auswahl.
- `GET /api/status?sessionId=`, `/api/events` (SSE), `/api/trace` — der Leitstand liest primär hierüber.

## Lanes: direkt, schnell, Mission

- **Direkt (chat):** eine Modellantwort ohne Werkzeuge. Sie behauptet nie fehlenden Zugriff; was Projektstand braucht, leitet die Runtime vorher als Job um.
- **Schnell (quick):** ein einzelner Job (Default-Rolle aus der Absicht: Recherche, Test oder Editor). In einem schreibbaren Workspace bekommt er `edit` automatisch; im Direktkanal entscheidet die Leiter, die Rolle bleibt austauschbar.
- **Mission:** sieben Stufen mit Katalog-Freigabe, Plan-Gate und persistenter Release-Stufe. Der Heartbeat schiebt sie weiter, sobald der Delegationsbaum einer Stufe terminal ist.
- **Battle (Vorlauf `team-meeting`):** sieben Sitze antworten und stimmen ab. `approved` braucht die Mehrheit der Ja/Nein-Stimmen **und** mindestens die Mehrheit der Sitze (bei sieben Sitzen vier Ja); eine Enthaltung ist eine gueltige Stimme und zaehlt fuers Quorum, aber nicht als Zustimmung. Ein Veto ist die Einstimmigkeit der beiden Veto-Sitze (`team-lead`, `department-manager`); ein einzelner Lead-Reject ist nur eine Nein-Stimme. Regeln: `factory/lib/mission/battle-rules.mjs`.

Die reine Klassifikation steht in `factory/lib/intake/classify.mjs`, die
Ausführung in `factory/lib/intake.mjs`.

## Fremd-Issues und Debug-Option

`node factory/tools/issue-run.mjs run --case <name> --attempt <rN>` fuehrt
ein echtes GitHub-Issue eines fremden Repositories durch die Mission-Pipeline:
der Treiber bindet das Ziel-Repository vor dem Start als `github_repos` in die
globale Daemon-Datenbank, startet den Daemon mit `FACTORY_DEBUG=1` in einem
frischen Datenverzeichnis, startet die Mission ueber `POST /api/missions`,
wartet ohne Eingriff bis terminal (Standard-Timeout 180 Minuten), extrahiert
den Workspace-Diff samt neuen Dateien als Patch und schreibt ein Ergebnis-JSON
unter `docs/evidence/factory-issues/` mit `patchSha256`, `changedFiles`, Trace-
und Job-Daten sowie Testlauf. `prepare`, `probe`, `verify` und `extract` stehen
für Vorpruefung, Startweg-Probe, Patch-Pruefung auf frischem Klon und
Diff-Sicherung bereit; `probe` erzeugt keinen Patch und zaehlt nicht als
Erfolg. Erfolg verlangt Mission `complete`, einen echten Patch und einen
gruenen Test. Betriebsdetails und Fallvorlagen: [docs/EXTERNAL-ISSUES.md](../docs/EXTERNAL-ISSUES.md)
und `factory/tools/issue-cases.json`.

Die Debug-Option (`FACTORY_DEBUG=1` oder `--debug-ui`) oeffnet zusaetzlich
einen Loopback-Listener fuer Debug-Ansicht, Snapshot und Schreibrouten
(`x-factory-debug: 1`); die regulaere Daemon-API bleibt unveraendert.

## GitHub-Konnektor

Der Konnektor (`factory/lib/github/`) verbindet registrierte Repos als
lokale Klone unter `factory/data/github/` mit verwalteten Worktrees je
Branch. Nur ein Klon der Fabrik selbst darf Arbeitsbaum einer Mission sein;
Write-Guards prüfen die Bindung je Job.

### Issue lösen in einem Schritt

Repo verbinden (`POST /api/github/connect/gh`, dann
`POST /api/github/repos/connect` mit `fullName`), danach einen Job mit
`repo`-Bindung senden — kein Workspace auf den Klon-Pfad registrieren und
keine Mission von Hand bauen:

```bash
curl -X POST http://127.0.0.1:7717/api/jobs -H 'Content-Type: application/json' -d '{
  "role": "editor",
  "repo": "owner/name",
  "task": "Issue owner/name#42: ...",
  "acceptance": "npm test grün; nur die genannten Dateien geändert"
}'
```

Die Queue löst `repo` gegen die verbundenen Repos auf (unbekannt = 400 mit
`feld: repo`), persistiert `repo_id` am Job und gibt Schreibrollen die
`edit`-Freigabe für genau diesen Klon. Der Turn setzt Arbeitsbaum und
Schreibziel auf den Klon (`job.worktree`-Trace mit `grund: repo_gebunden`);
die GitHub-Werkzeuge `github_issues`/`github_issue` lesen die Bindung aus
derselben Zeile. Das Ergebnis ist ein Diff auf `Factory-Branch` im Klon —
prüfen mit `git -C factory/data/github/repos/<owner__name> diff`.

### Branch-, Diff- und PR-Übersicht

Die GitHub-Ansicht listet Branches, PRs und Diffs der verbundenen Repos;
Ground Truth bleibt `gh` bzw. die GitHub-API, der lokale Klon ist Arbeitsstand.

### Optionale Git-QA

Mit Vertrauen (opt-in je Repo) laufen PR-Prüfungen als Jobs gegen den
Branch; `main` bleibt gesperrt, Pushes nur auf `factory/integration/<branch>`.

## Atomare Patch-Schnittstelle

Änderungen an geschützten Dateien laufen über die Patch-Schnittstelle
(`factory/patch.mjs`): JSON-beschrieben, Ziel nur unter `FACTORY_PATCH_ROOT`,
kein Shell-Ersatz und nicht crash-atomar gegen Stromausfall mitten im Rename.

## MCP

`factory/mcp.mjs` exponiert die Factory als MCP-Server über stdio
(Hostbetrieb startet bei Bedarf den Daemon). Werkzeuge spiegeln die
HTTP-API; Rechte und Gates gelten identisch. Die Werkzeugliste steht in
`factory/lib/tools/defs.mjs`.

## Runtime-Tuning und Messung

Alle Performance- und Kontextparameter liegen gebuendelt in
`factory/config.json` unter `optimization.profiles`. Das aktive Profil wird
ueber `optimization.activeProfile` gewaehlt; fuer einen isolierten Lauf kann
`FACTORY_OPTIMIZATION_PROFILE=baseline|candidate` gesetzt werden. Promptbudget,
Kontext- und Sessionbudgets, Notizgroessen, Kompressionsschwellen, Atomizer-
Grenzen, Notizgewichtung und Benchmarklimits werden aus derselben Profilquelle
geladen. Prozessvariablen bleiben explizite Overrides, nicht eine zweite
Konfigurationsdatei.

`npm run benchmark:runtime` startet echte lokale Daemon-/Provider-Laeufe
gepaart gegen beide Profile. Der erste Kandidat halbiert isoliert das
Session-Digest-Budget von 16 KiB auf 8 KiB; alle anderen Tuningwerte bleiben
gleich, damit die Wirkung zurechenbar ist. Es protokolliert Input-/Output-Tokens, Prompt-
Bytes, Provider-Calls, Stufenzeiten und Vertrags-/Werkzeugqualitaet. Mock- und
Stub-Benchmarks zaehlen nicht als Nachweis fuer reale Tokenersparnis oder
Modellqualitaet. Verlauf und Kalibrierungsentscheidungen werden in
`factory/data/benchmarks/runtime/history.json` und `calibration.jsonl`
protokolliert. Steigende Ersparnis bei stabiler Qualitaet erlaubt genau einen
naechsten kleinen Eingriff; fallende Ersparnis oder sinkende Qualitaet loest
Ruecknahme/Entschaerfung aus. Das Profil wird nur nach reproduzierbarem
Live-Vorteil hochgestuft.

## Provider-Templates

Providerprofile (Basis-URL, Modelle, Limits) liegen versioniert unter
`factory/providers/`; entdeckte Modelle und manuelle Pflege landen im
Overlay (`provider_models`). Capability-Fakten und gelernte Scores sind
getrennte Tabellen — eine Zahl aus der einen wird nie für die andere verkauft.

## Testmatrix

Pflicht ist der lokale Lauf `npm test` (Standardlinie, Kern-Suiten). Tiefe
(`test:deep`), separierte Suiten (`test:separated`) und Browser-Läufe
(`test:ui:*`) laufen ausdrücklich. Neue Prüfungen werden in bestehende
Suiten eingebaut und per `checks:record` ins Manifest eingetragen, statt
neue Aufrufer zu erfinden.

## Schlüssel

Quellen in dieser Reihenfolge: `process` → `data` (Overlay im Datenverzeichnis)
→ `project` (`factory/.env`) → `secret` (`/run/secrets/<ENV_NAME>`). Ein
gesetzter Prozesswert gewinnt, auch als leerer Wert. `FACTORY_SECRETS_DIR`
ändert den Secret-Pfad, der Dateiname ist exakt der Variablenname. Werte
werden nie zurückgegeben oder getrackt; nach außen sichtbar sind nur Name,
Quelle, Anzahl und `provider#key#n`. Mehrere Schlüssel stehen kommagetrennt
in einer Variablen.

## Sandbox und Patch-System

Der kanonische Arbeitsweg ist das Workspace-System: jeder Workspace läuft
in einem eigenen Baum (Git-Worktree) mit eigener Datenbank
(`factory/data/stores/<id>/factory.db`); der Originalcode wird nie direkt
angefasst. Änderungen entstehen als Patches und werden nur mit Freigabe
übernommen — automatisch bei definiertem Schreibrecht im Workspace oder
per expliziter Freigabe des Nutzers (Opt-in).

## Editor-Shell und Pfadschutz

Der Editor hat im schreibbaren Workspace Schreibrecht; Analyse-Rollen bleiben
read-only. `write_file`, `replace_in_file` und `shell` nutzen dieselbe
Pfadwahrheit (`factory/lib/paths.mjs`): `PROTECTED_PATHS` (u.a. `.git`,
`.env`-Varianten, `factory/secrets`, `factory/data`, `factory/state`) sind nie
les- oder schreibbar, `WRITE_PROTECTED_PATHS` (Runtime- und Werkzeugkern,
Rollen, Vertraege) sind nur lesbar. Die Editor-Shell prueft zusaetzlich die von
der Shell gebildeten Woerter, Redirektionen, Symlinks und verschachtelte
Aufrufe und sperrt Git- sowie Veroeffentlichungsbefehle. Das ist eine
Textgrenze, kein Container: ein Programm, das selbst Dateien oeffnet, kann sie
umgehen; Secrets gehoeren deshalb nicht in den Workspace.

Die einheitliche Factory-Shell (`factory/lib/shell-runtime.mjs`) waehlt bash
auf Linux und Windows (inkl. Git Bash), sonst `/bin/sh`, unter Windows
PowerShell und zuletzt `cmd.exe`. `FACTORY_SHELL` ueberschreibt die Auswahl.
Jedes Ergebnis nennt die gefundene Shell und ihre Version (`shellVersion`).
Terminal-Freigaben nutzen denselben Ausfuehrungspfad mit leerem HOME und
Umgebungs-Whitelist.

## Exit-Codes der Jobs

| Code | Bedeutung |
|---|---|
| 0 | Contract gültig, Status `complete` oder `complete_with_warnings` |
| 95 | Contract fehlt oder ungültig (nach zwei Korrekturversuchen) |
| 96 | Contract gültig, aber Status `blocked` / `partial` / `invalid_*` |
| 97 | Rolle unbekannt |
| 99 | Laufzeitfehler im Job oder Daemon beim Start abgebrochen |
| 3 | keine Schlüssel im Primär- und keinem Fallback-Pool (der Fehler nennt den Grund) |

Ein eigenstaendiger Job, der mit Exit 96 offen bleibt oder mit Exit 95/88
am Vertrag scheitert und einen benannten `contract_error` traegt, wird nicht
liegen gelassen: Der Heartbeat-Sweep legt in `factory/lib/self-repair.mjs`
eine Fortsetzung als neuen Spawn unter demselben Auftrag an (gleiche Rolle,
Session, Workspace und Mission, uebernommene Freigaben und Vorarbeit,
verlinkt ueber `replaces_job_id`). Die Kette ist auf drei Generationen
gedeckelt, je Vorgaenger dedupliziert und entsteht nur mit
Auto-Repair-Opt-in oder Schreibrecht im Workspace; eine verwaiste
Missionskennung faellt auf einen eigenstaendigen Spawn zurueck.
Provider-, Auth- und Kapazitaetsfehler (3/90/91/93/94) bleiben aussen vor.
Die Trace-Ereignisse heissen `continuation.queued`,
`continuation.limit_reached`, `continuation.approval_pending` und
`continuation.sweep_error`.

## Grenzen

- Einzelplatzbetrieb auf Loopback. Exponierte Bindungen brauchen einen Token;
  Wildcard-Bindings werden abgewiesen.
- Werkzeuge sind standardmäßig read-only; Rechte vergibt die Runtime über
  Rollen und Capabilities, nicht der Prompt. Ein ausdruecklich schreibbarer
  Workspace gilt als Freigabe des Betreibers: Editor-Jobs erhalten dort `edit`
  automatisch, Terminal-Freigaben werden dauerhaft entschieden.
- Die Patch-Schnittstelle ist ein Betreiberpfad (JSON statt Skripte, Ziel nur
  über `FACTORY_PATCH_ROOT`), kein Shell-Ersatz und nicht crash-atomar gegen
  Stromausfall mitten im Rename.
- Ein Contract prüft Struktur und Pflichtfelder — er beweist keine inhaltliche
  Wahrheit. Dafür stehen Diff, Trace, Test und Gegenprüfung.

## Skill-Lernen, Aktivierung und Skill-Outjobs

Abgeschlossene Jobs speisen Telemetrie und den Progression-Ledger. Rollen
aktivieren Skills aus ihrem Vorrat; aus der Arbeit selbst geschmiedete
Outjobs (`skill_outjob`) erzeugen neue Fähigkeiten, die in den Pool und
die Gilden-Identitäten einfließen. Der Ledger ist append-only: Löschen einer
Session archiviert ihre Jobs, statt Belege zu vernichten.
