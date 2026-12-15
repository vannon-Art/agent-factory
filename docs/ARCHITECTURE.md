# Architektur

Diese Datei beschreibt den aktuellen Systemaufbau und Datenfluss von Agent Factory, nicht jeden Endpunkt und nicht jede Datei. Die Betriebsdetails stehen in [`factory/README.md`](../factory/README.md), der aktuelle UI-Stand in [`UI-ARCHITECTURE.md`](UI-ARCHITECTURE.md), die UI-Runtime-Schnittstelle in [`factory/docs-dataflow/07-ui-runtime-contract.md`](../factory/docs-dataflow/07-ui-runtime-contract.md).

## Systembild

```
Oberfläche (factory/web/neu → factory/ui-dist)
  │  HTTP /api/*, SSE /api/events
  ▼
factory/server.mjs
  ├─ Bindungs-, Token-, Host- und Origin-Gates
  ├─ statische Auslieferung von factory/ui-dist
  └─ Routen: system, agents, flow, github, debug, assets
        │
        ▼
factory/lib/orchestrator/          Pump, Heartbeat, Turn, Recovery, Handoff
  ├─ intake / Intake-Leiter       chat | quick | Mission
  ├─ router, llm, routing         Provider-, Modellwahl, Fallback, RPM
  ├─ mission, domain              Stufen, Contracts, Regeln, Evidenz
  ├─ tools, patch, github         Werkzeuge, Patch-Engine, Konnektor
  ├─ db + stores                  SQLite je Workspace (node:sqlite)
  └─ events, trace, progression   Ereignisse, Belege, XP, Skills
        │
        ▼
factory/mcp.mjs (stdio) ──► Daemon (--ensure) ──► dieselben Gates und Regeln
```

## Bausteine

| Baustein | Verantwortung | Einstieg |
|---|---|---|
| Server | HTTP-Schnittstelle, Auth-Gates, Routen, statische UI | `factory/server.mjs` |
| Orchestrator | Jobs annehmen, pumpen, ausführen, wiederaufnehmen | `factory/lib/orchestrator/` |
| Intake | Auftrag klassifizieren: Direktantwort, kurzer Job, Mission | `factory/lib/intake.mjs`, `lib/intake/classify.mjs` |
| Mission | Stufenfolge mit Plan-Gate, Delegation und persistentem Release-Gate | `factory/lib/mission.mjs`, `lib/mission/` |
| Verträge | Struktur- und Evidenzprüfung eines Ergebnisses | `factory/lib/domain/contract.mjs`, `factory/contracts/` |
| Routing | Provider, Modelle, Schlüssel-Pools, RPM, Fallback | `factory/lib/router.mjs`, `lib/routing/`, `lib/llm/` |
| Persistenz | Globaler Store und Workspace-Stores, ein Schreiber | `factory/lib/db/`, `lib/db/stores.mjs` |
| Werkzeuge | Lesen, Suchen, Schreiben nur mit Recht, Patches mit Freigabe | `factory/lib/tools/`, `factory/patch.mjs` |
| Events | Flache Ereignisse in SQLite, SSE-Stream, Replay, Trace | `factory/lib/trace.mjs`, `lib/events/` |
| MCP | Dieselbe Runtime über stdio statt HTTP | `factory/mcp.mjs` |
| Oberfläche | Bühne, Ansichten, Chat, Charakterkarten, Technik-Schrank | `factory/web/neu/`, `factory/ui/` |

Rollen sind Textprofile in `factory/roles/`, Skills liegen in `factory/skill/`, Providerprofile in `factory/providers/`. `factory/shared/` enthält reine Regeln und sichtbare Sätze, die Runtime und Oberfläche gemeinsam lesen.

## Datenfluss eines Auftrags

1. Die Oberfläche sendet Eingaben über den Adapter `factory/web/neu/api.js` an `/api/*` (Chat, Session, Job, Freigabe).
2. Die Intake-Leiter entscheidet: Direktantwort ohne Werkzeuge, einzelner Job oder Mission mit Stufen.
3. Der Orchestrator claimt Jobs, wählt über Routing Provider und Modell, führt den Turn mit den erlaubten Werkzeugen aus und schreibt Trace-Ereignisse.
4. Der Contract prüft Struktur, Pflichtfelder und Evidenz. Fehlt der Contract oder ist er ungültig, endet der Job mit dem passenden Exit-Code; wartende Zustände bleiben offen.
5. Ergebnisse, Belege und Zustände liegen in SQLite; die Oberfläche liest sie über Polling-Endpunkte. `/api/events` liefert denselben Ereignisstrom als SSE, `factory/ui/events-client.js` hält Deduplizierung, Reconnect, Replay und Vertragsversion dafür testbar.
6. Missionen schieben ihre Stufen über den Heartbeat weiter. Die Push-Stufe bleibt ein persistentes Release-Gate ohne Modelljob.

## Persistenz und gemeinsame Grundlagen

- **Schreibzugriffe:** Sie laufen aktuell über den Daemon. Die Oberfläche spricht HTTP, MCP startet den Daemon bei Bedarf.
- **Zwei Ebenen:** Der globale Store hält Registry, Schlüssel-Overlay, Gilde, Events und Globales. Jeder Workspace hat einen eigenen Store für Sessions, Jobs, Missionen und Eskalationen.
- **Contract-Schema:** Output- und Event-Verträge sind versioniert; Erweiterungen sind additiv.
- **Gemeinsame Regeln:** `factory/shared/` enthält reine Regeln, die Runtime und UI lesen; sichtbare Sätze kommen aus `ereignis-sprache.mjs`, nicht als Rohtext des Modells.
- **Fehlende Werte:** Was eine Quelle nicht liefert, bleibt `null` und wird als „unbekannt“ dargestellt.

## Oberfläche

Die aktuelle Oberfläche liegt in `factory/web/neu/`: `factory/web/main.jsx` mountet `NeuApp.jsx`; `factory/ui/l4-boot.js` lädt das gebaute Bundle `/ui-dist/l4-app.js` (im Dev-Server die Quellen). Der Datenweg verläuft aktuell Runtime/Status → `api.js` → `stage-graph.mjs` (reine Daten) → Darstellung/Interaktion. Bewegung kommt aus `factory/ui/scheduler.js` und echten Zustandswechseln.

Aktueller Stand und Module: [`UI-ARCHITECTURE.md`](UI-ARCHITECTURE.md). UI-Runtime-Schnittstelle: [`factory/docs-dataflow/07-ui-runtime-contract.md`](../factory/docs-dataflow/07-ui-runtime-contract.md). Frühere UI-Design-, Bühnen-, Desktop- und Asset-Inventar-Dokumente wurden entfernt; `factory/ui/DESIGN.md` ist eingestellt und verweist auf den aktuellen Stand.

## Assets

Figuren, Requisiten und Hintergründe können aus dem Store [vannon-Art/factory-assets](https://github.com/vannon-Art/factory-assets) bezogen werden; der Store ist eine optionale Bezugsquelle; die Nutzung ist freiwillig. Aktuelle Store-Dateien, Prototypen und Attribution stehen in [factory/ui/ASSET-CREDITS.md](../factory/ui/ASSET-CREDITS.md) und [factory/ui/ASSET-SOURCES.json](../factory/ui/ASSET-SOURCES.json); erwartete Namen aus `factory/ui/cast.js` und `factory/web/neu/portraits.js`. Beispiele sind die [Shinon-Büste](https://github.com/vannon-Art/factory-assets/blob/497a76c8a045113669d58f8278d0b2d52ccfbae1/cutouts/shinon-close-neutral-red.png) und der [Nachthintergrund](https://github.com/vannon-Art/factory-assets/blob/497a76c8a045113669d58f8278d0b2d52ccfbae1/backgrounds/vannon-desk-night-v2.jpg).

## Prüfung und Betrieb

- Jede Suite ist ein eigenständiges Node-Skript unter `factory/test/`. Die Registry steht in `suites.mjs`, die Bereichszuordnung in `scope.mjs`, die Pflichtfälle in `checks.mjs`.
- Die GitHub-CI ist die maßgebliche Pipeline: Bereichsplan, Baseline, volle Kette, separierter Block, Benchmarks, Oberfläche und Version. Erlaubte Warnungen stehen in `factory/shared/gate-policy.mjs` und `docs/GATE-POLICY.md`.
- Gate 0 prüft das generierte Inventar (`INVENTAR.csv`), Pfade, Bytes und DB-Integrität. `INVENTAR.csv` entsteht aus dem Git-Index über `factory/tools/inventory.mjs`.
- Arbeitsbaum, Start, Konfiguration und Exit-Codes stehen im Betreiber-Handbuch [`factory/README.md`](../factory/README.md).

## Dokumentationsstruktur (Drift-Schutz)

Jede Aussage hat einen klaren Ort. Andere Dokumente verweisen darauf, statt sie zu kopieren. Aussagen beschreiben den aktuellen Stand; offene Vorhaben stehen in [`ROADMAP.md`](../ROADMAP.md), nicht als gesetzte Vorgabe in der Doku.

| Dokument | Rolle | Nicht hier |
|---|---|---|
| [`README.md`](../README.md) | Präsentation des Projekts | Referenzhandbuch, Bestandszahlen |
| [`AGENTS.md`](../AGENTS.md) | Arbeitsregeln und Pflichten | Architekturerklärung |
| [`ROADMAP.md`](../ROADMAP.md) | Offene Punkte und mögliche nächste Schritte | erledigte Historie |
| [`CHANGELOG.md`](../CHANGELOG.md) | Datierte Änderungen | aktuelle Gegenwartsversprechen |
| Diese Datei | Systemarchitektur und Datenfluss | UI-Detailregeln, Betriebsanleitung |
| `docs/UI-ARCHITECTURE.md` | UI: aktueller Stand (Module, Datenfluss, Tests) | Designvorgaben, Runtime-Interna |
| [`factory/README.md`](../factory/README.md) | Betrieb, HTTP, Lanes, Exit-Codes | Systemübersicht |
| `factory/docs-dataflow/07-ui-runtime-contract.md` | UI-Runtime-Schnittstelle | freie Analyse |
| `factory/docs-dataflow/01`–`06` | datierte Bestandsaufnahmen | aktuelle Zusage |
| `docs/evidence/` | datierte Nachweise | lebende Doku |
| `INVENTAR.csv`, `factory/ui/ASSET-SOURCES.json`, `factory/ui-dist/` | maschinell erzeugte Wahrheiten | Handpflege |

Regeln gegen Drift:

1. Lebende Dokumente und datierte Berichte enthalten keine handgepflegten Bestandszahlen und keine kopierten Messwerte (Suiten, Dateien, Skripte, Prüfungen, PASS/FAIL, Rollen, Assets, Ladezeiten, Bildraten, Kontraste). Wo eine Zahl nötig ist, verweist sie auf die erzeugende Quelle oder fällt weg.
2. Messwerte stehen nur in maschinell erzeugten Berichten und CI-Artefakten (z. B. `artifacts/mockup-demo/bericht.json`, CI-Job `ui`) oder in datierten JSON-Belegen unter `docs/evidence/`; Prosa verweist darauf, statt sie zu kopieren.
3. Jede Änderung aktualisiert die zuständige Doku im selben Vorgang und bezieht laufende Arbeit vollständig ein.
4. Entfernte Zustände werden ersetzt, entfernt oder als historisch markiert; veraltete Dateien bleiben nicht als scheinbare Gegenwartsbeschreibung stehen.
