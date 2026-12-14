# Agent Factory

Eine lokale Fabrik für Agentenaufträge: Ein Daemon nimmt Arbeit an, zerlegt
sie, verteilt sie an Rollen, prüft das Ergebnis gegen einen Contract und
legt Belege ab. Die Oberfläche zeigt denselben Zustand, den die API liefert.

Kein Cloud-Konto, kein fremder Server: die Factory läuft auf dem eigenen
Rechner, spricht mit dem Modell-Provider deiner Wahl und schreibt in eine
lokale SQLite-Datenbank. Fehlt ein Schlüssel oder ein Modell, sagt sie das.
Sie erfindet keinen Erfolg.

## Was die Factory tut

Ein Auftrag kommt als Satz an. Die Intake-Leiter entscheidet, was daraus
wird:

| Weg | Was passiert | Wann |
|---|---|---|
| **Direkt** | Eine Antwort ohne Werkzeuge | Eine Frage, die kein Projektwissen braucht |
| **Schnell** | Ein einzelner Job mit passender Rolle | Eine klare, kleine Aufgabe |
| **Mission** | Sieben Stufen mit Plan, Review, Umsetzung, Härtung und Abnahme | Arbeit, die Bestand haben soll |

Danach gilt für jeden Job: Rolle, Rechte, Workspace und Contract stehen
vor dem ersten Modellaufruf fest. Der Prompt entscheidet sie nicht.

## Aufbau

```
Browser (L4-Oberfläche)
        │  HTTP/JSON, SSE
        ▼
factory/server.mjs ── Token-, Host- und Origin-Prüfer
        │
        ├── server/routes/system.mjs    Status, Konfiguration, Events
        ├── server/routes/agents.mjs    Agenten, Rollen, Board, Intake
        ├── server/routes/flow.mjs      Jobs, Missionen, Releases, Patches
        └── server/routes/github.mjs    Repos, Worktrees, OAuth
        │
        ▼
Orchestrator ── Queue, Worker, Heartbeat, Wiederaufnahme
│
        ├── Rollen (factory/roles)      Anweisungen je Aufgabe
        ├── Werkzeuge                   Lesen, Suchen, Schreiben, Terminal
        ├── Contracts                   Prüfung des Ergebnisses
        └── Provider                    NVIDIA, OpenRouter, Groq, lokal …
        │
        ▼
SQLite (global + je Workspace)      Trace, Belege, Jobs, Sessions
```

Der Daemon ist ein Node-Prozess ohne Laufzeit-Abhängigkeiten außer Node
selbst. Die Oberfläche ist React, wird mit Vite gebaut und vom Daemon
ausgeliefert. Der MCP-Server spricht stdio und reicht an dieselbe HTTP-API
weiter.

## Die sieben Stufen einer Mission

Die Contracts liegen als Markdown in `factory/contracts/` und sind die
Prüfliste jeder Stufe:

| Stufe | Contract | Ergebnis |
|---|---|---|
| 1 | `stage-1-plan.contract.md` | Plan mit Ziel, Schritten und Risiken |
| 2 | `stage-2-plan-review.contract.md` | Gegenlesen des Plans |
| 3 | `stage-3-implement.contract.md` | Umsetzung im Workspace |
| 4 | `stage-4-adversarial-review.contract.md` | Angriff auf die eigene Arbeit |
| 5 | `stage-5-harden.contract.md` | Härtung der gefundenen Lücken |
| 6 | `stage-6-final-gate.contract.md` | Endabnahme gegen den Auftrag |
| 7 | `stage-7-push.contract.md` | Veröffentlichung, nur mit Freigabe |

Der Heartbeat schiebt eine Mission weiter, sobald der Delegationsbaum einer
Stufe terminal ist. Ein Push ohne Repo oder Freigabe wird als `blocked`
gemeldet, nicht ausgeführt.

## Rollen

`factory/roles/` enthält die Anweisungen: `orchestrator`, `main`, `thinker`,
`reason`, `editor`, `test-agent`, `red-team`, `gate`, `harden`, `preflight`,
`git-*`, `legacy-*` und weitere. Eine Rolle ist kein Modell. Sie beschreibt
Auftrag, Grenzen und Ausgabeform; das Modell kommt aus dem Provider-Pool.

Die Besetzung samt Porträts steht in `factory/ui/cast.js` und
`factory/identities.csv`. Fehlt ein Bild, zeigt die Oberfläche Initialen.
Es wird kein Gesicht erfunden.

## Oberfläche

Fünf Ansichten, ein Zustand:

- **Chat** – der einzige Eingang. Ein Satz, ein Vorschlag mit Rolle, die
  Freigabe startet den Job. Fortschritt kommt aus echten Job-Zuständen.
- **Bühne** – Figuren, Zustand, Fortschritt und XP; öffnet sich, sobald
  Arbeit läuft, und kehrt zurück, wenn sie endet.
- **Quests** – wartende Aufträge ändern; laufende und fertige Aufträge sind
  sichtbar gesperrt.
- **Fusion** – zwei Skills verbinden, Vorher und Nachher mit den Werten aus
  der API, keine zweite Rechnung.
- **Forum** – Fäden lesen, Beitrag schreiben.

Dazu der **Technik-Schrank** mit Rohdaten je Ansicht. Die Oberfläche pollt
nicht doppelt und hält keinen zweiten Store: sie liest die API. Auf 390 px
bleibt der Chat bedienbar und die Navigation erreichbar;
`prefers-reduced-motion` schaltet die Animationen ab.

[Die Oberfläche als Präsentation](https://agent-factory-ui-1nzddv.freebuff.site)

## Provider

Profile liegen in `factory/providers/index.json`: Basis-URL, Modelle, Limits
und Key-Namen. Der Key-Pool mischt mehrere Schlüssel je Provider und fällt
bei Klemmung auf den nächsten Provider zurück, wenn du das konfigurierst.

| Provider | Zugang | Bemerkung |
|---|---|---|
| NVIDIA NIM | `NVIDIA_API_KEY` | Free-Endpoint, ca. 40 RPM |
| Agnes AI | `AGNES_API_KEY` | Flash-Modelle, großer Kontext |
| OpenRouter | `OPENROUTER_API_KEY` | nur `:free`-Modelle |
| Groq | `GROQ_API_KEY` | Free-Tier mit Tageslimit |
| Google Gemini | `GEMINI_API_KEY` | OpenAI-kompatibler Pfad |
| Mistral | `MISTRAL_API_KEY` | Abrechnung nötig |
| Cerebras | `CEREBRAS_API_KEY` | Trial-Guthaben |
| Together | `TOGETHER_API_KEY` | Prepaid nötig |
| Z.ai | `ZAI_API_KEY` | Modell-Liste per Discovery |
| Inpherio | `INPHERIO_API_KEY` | Modell-Liste per Discovery |
| Ollama | kein Key | lokal, `127.0.0.1:11434` |
| LM Studio | kein Key | lokal, `127.0.0.1:1234` |
| Eigener Endpoint | `OPENAI_API_KEY` | Base-URL und Modell selbst eintragen |

GitHub Models ist seit dem 30.07.2026 abgeschaltet und bleibt nur als
historischer Eintrag im Katalog.

Schlüssel kommen aus vier Quellen, in dieser Reihenfolge: Prozess, Overlay
im Datenverzeichnis, `factory/.env`, `/run/secrets/<NAME>`. Nach außen
sichtbar sind Name, Quelle und Nummer, nie der Wert.

## Contracts und Ehrlichkeit

Ein Contract prüft Struktur und Pflichtfelder. Er beweist keine Wahrheit.
Dafür stehen Diff, Trace, Test und Gegenprüfung daneben.

| Exit-Code | Bedeutung |
|---|---|
| 0 | Contract gültig, `complete` oder `complete_with_warnings` |
| 95 | Contract fehlt oder ungültig, auch nach Korrekturversuchen |
| 96 | Contract gültig, aber `blocked`, `partial` oder `invalid_*` |
| 97 | Rolle unbekannt |
| 99 | Laufzeitfehler im Job oder beim Start |
| 3 | kein Schlüssel im Primär- und keinem Fallback-Pool |

## Daten

- **Global:**
`factory/data/factory.db` – Registry, Schlüssel-Overlay,
  Gilde, Events.
- **Je Workspace:** `factory/data/stores/<id>/factory.db` – Sessions, Jobs,
  Missionen, Eskalationen.
- SQLite über `node:sqlite`, WAL und `synchronous=FULL`. Mehrzeilige
  Schreibvorgänge laufen in Transaktionen.
- Offene Läufe werden beim Start als derselbe Job fortgesetzt, mit gleicher
  Rolle, Rechten und Contract.
- Sessions werden archiviert, nicht gelöscht. Der Ledger ist append-only.
- Trace-Einträge sind begrenzt, damit die Datenbank nicht unbegrenzt wächst.

## Formate

| Bereich | Format |
|---|---|
| API | JSON über HTTP, Events als SSE |
| Datenbank | SQLite |
| Oberfläche | ES-Modul und CSS in `factory/ui-dist/` |
| Figuren | PNG |
| Schriften | WOFF2 mit Lizenztexten |
| Konfiguration | JSON (`factory/config.json`), `.env` |
| Rollen und Skills | Text und Markdown |
| Dokumentation | Markdown |

## HTTP-API

Die API ist die einzige Schnittstelle der Oberfläche. Auf Loopback ist sie
offen; eine exponierte Bindung verlangt `FACTORY_TOKEN` für jede `/api`-Route.
Fehler haben die Form `{ error, code, feld?, nextAction? }`.

- `GET /api/health` – `503 booting` bis `ready`.
- `GET/POST /api/sessions` – Sessions lesen, anlegen, archivieren.
- `POST /api/intake` und `/api/intake/preview` – Leiter entscheiden lassen.
- Jobs und Missionen: einreihen, abbrechen, Nachricht in laufende Jobs.
- `GET
/api/board?sessionId=` – Forum, session-scharf oder global.
- `GET/POST/DELETE /api/workspaces` – Arbeitsbäume verwalten.
- `GET /api/status?sessionId=`, `/api/events` (SSE), `/api/trace` – der
  Leitstand liest hierüber.

## MCP

`npm run mcp` startet den MCP-Server über stdio. Werkzeuge wie
`factory_status`, `factory_enqueue`, `factory_job`, `factory_last_run` und
`factory_mission` spiegeln die HTTP-API. Rechte und Gates gelten identisch.
Im Hostbetrieb startet der MCP-Server den Daemon bei Bedarf selbst.

## Installation

Voraussetzung: Node.js `>= 24.15.0` und npm.

```sh
npm ci
cp factory/.env.example factory/.env
```

Trage in `factory/.env` den Schlüssel des Providers ein, den du nutzen
willst. Ohne Schlüssel startet die Runtime, kann aber keine Aufträge
ausführen. Der erste Start füllt Katalog, Cast, Gilde und Team idempotent.

## Start

```sh
npm start
```

- Oberfläche: `http://127.0.0.1:7717/`
- Gesundheit: `http://127.0.0.1:7717/api/health`

Weitere Befehle:

```sh
npm run daemon          # Daemon im Vordergrund
npm run daemon:restart  # laufenden Daemon neu starten
npm run bootstrap       # Katalog, Cast und Gilde für eine frische Datenbank füllen
npm run build:ui        # Oberfläche neu bauen
npm run dev:ui          # Oberfläche mit Hot Reload entwickeln
npm run mcp             # MCP-Server starten
```

## Konfiguration

`factory/config.json` hält Port, Worker-Zahl, Schrittgrenzen, Batch-Größen
und das Tuning-Profil. Umgebungsvariablen überschreiben einzelne Werte,
zum Beispiel:

```sh
FACTORY_PROVIDER=nvidia
FACTORY_MODEL=nvidia/nemotron-3.5-super-vl-120b-a12b
FACTORY_PORT=7717
FACTORY_HOST=127.0.0.1
FACTORY_WORKERS=3
FACTORY_RPM_LIMIT=40
FACTORY_DATA_DIR=factory/data
```

Für Preview- oder LAN-Zugriff gehören zusätzliche Adressen in
`FACTORY_EXTRA_ORIGINS`. Der Host-Header wird nie pauschal vertraut.

## Release

Ein Release entsteht aus einem Git-Tag `v*`. Der Workflow liest die Version
aus dem Tag, setzt sie in
`package.json` und `package-lock.json`, baut die
Oberfläche, startet den Daemon mit einer temporären Datenbank und prüft
Gesundheit und Startseite. Danach legt er das Release mit automatisch
erzeugten Notizen an.

```sh
git tag v<version>
git push origin v<version>
```

Es gibt keinen manuellen Versionsschritt. Die Zahlen stehen nur in
`package.json` und `package-lock.json`; der Rest kommt aus dem Tag.

## Grenzen

- Einzelplatzbetrieb auf Loopback. Eine exponierte Bindung ohne Token wird
  beim Start verweigert.
- Werkzeuge sind standardmäßig lesend. Schreibrechte vergibt die Runtime
  über Rollen und Workspaces, nicht der Prompt.
- Die Patch-Schnittstelle ist ein Betreiberpfad mit JSON und eigenem Wurzel-
  verzeichnis. Sie ist kein Shell-Ersatz.
- Ein Contract prüft Form, nicht Inhalt.
- Die Oberfläche ist deutsch und auf einen Bediener ausgelegt.

## Sicherheit

- Keine Schlüssel im Repo. `factory/.env` ist ausgeschlossen, die Vorlage
`factory/.env.example` enthält nur Platzhalter.
- Der Daemon bindet standardmäßig nur an `127.0.0.1`.
- Bei exponierter Bindung gilt der Token für jede `/api`-Route. `/api/health`
  und der GitHub-OAuth-Callback sind die einzigen Ausnahmen.
- Der Origin-Prüfer lässt nur konfigurierte Adressen zu.
- Werte von Schlüsseln werden nie zurückgegeben oder protokolliert.

## Lizenz

AGPL-3.0-or-later. Siehe [LICENSE](LICENSE).

Die Figurenporträts stehen unter CC BY 4.0. Herkunft und Attribution stehen
in [factory/ui/ASSET-CREDITS.md](factory/ui/ASSET-CREDITS.md).
