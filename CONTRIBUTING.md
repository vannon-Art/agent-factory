# Beitragen

Factory_PreRelease ist ein laufendes Pre-Release-Projekt. Änderungen sollen den tatsächlichen Runtime-Vertrag respektieren und durch Tests belegbar sein. Ein hübscher Diff ist kein Ersatz für einen reproduzierbaren Lauf.

Doku wird im selben Vorgang aktualisiert und bezieht laufende Arbeit vollständig ein. Lebende Dokumente enthalten keine handgepflegten Bestandszahlen; die Regeln und die kanonische Doku-Struktur stehen in [`AGENTS.md`](AGENTS.md).

## Vor dem ersten Eingriff

1. Lies [README.md](README.md) und [AGENTS.md](AGENTS.md).
2. Prüfe den zuständigen Bereich in `factory/test/scope.mjs`, bevor du neue Pfade oder Tests einordnest.
3. Lies die betroffenen Module und ihre Tests. README-Texte sind Einstiegspunkte, keine technische Autorität.
4. Halte Runtime-, UI-, Asset- und Release-Eigentum getrennt und vermeide parallele Datenwahrheiten.

## Entwicklungsumgebung

- Node.js in der Version laut `package.json` (`engines`).
- npm aus der Node-Installation.
- Chromium und die Systembibliotheken für die browserabhängigen UI-Prüfungen.

~~~bash
node --version
npm ci
~~~

Der Daemon startet lokal mit `npm start` und stellt den Leitstand unter `http://127.0.0.1:7717` bereit. UI-Änderungen können mit `npm run dev:ui` entwickelt und mit `npm run build:ui` gebaut werden.

## Prüfungen

Führe mindestens die zum Diff passenden Prüfungen aus:

~~~bash
npm test
npm run test:docs
npm run test:native
npm run test:separated
npm run build:ui
~~~

Für den vollständigen UI-Block:

~~~bash
npm run test:ui:install
npm run test:ui:libs
npm run test:ui
~~~

`npm run test:ui` läuft in der GitHub-CI (`.github/workflows/ci.yml`) im Job `ui`; lokal braucht er Chromium und die Systembibliotheken. Schreibe in einem Merge Request klar dazu, welche Prüfungen tatsächlich gelaufen sind. `skip` und `not_run` sind kein Pass.

## Inventar aktualisieren

`INVENTAR.csv` wird aus dem Git-Index erzeugt, nicht aus einem beliebigen Arbeitsverzeichnis. Nach dem Stagen der geänderten Dateien:

~~~bash
node factory/tools/inventory.mjs
npm run test:docs
~~~

Prüfe anschließend den Diff von `INVENTAR.csv`. Bestehende Bereichs- und Zweckangaben sollen erhalten bleiben.

## Branches und Merge Requests

- Arbeite auf einem Themenbranch, nicht direkt auf `main`.
- Verwende einen klaren Präfix wie `feat/`, `fix/`, `docs/` oder `test/`.
- Ein Merge Request beschreibt Ziel, betroffene Bereiche, Tests mit Exit-Code und verbleibende Einschränkungen.
- Keine Force-Pushes, keine selbst erteilten Release-Freigaben und keine Secrets in Commits, Logs oder Screenshots.
- Ein grüner Pipeline-Status gilt nur für den Commit und die Jobs, die tatsächlich ausgeführt wurden. Ein fehlender Child-Job ist kein bestandenes Bereichs-Gate.

## Änderungen an Tests und CI

Die Zuordnung Pfad → Bereich → Suite liegt in `factory/test/scope.mjs`. Ergänze neue relevante Pfade dort und sichere sie mit `factory/test/ci-plan.mjs`. Neue Prüfungsnamen werden in `factory/test/checks.mjs` registriert. Eine Suite, die nicht registriert oder nicht aufgerufen wird, schützt nichts.

## Assets

Der Asset-Store [vannon-Art/factory-assets](https://github.com/vannon-Art/factory-assets) ist eine optionale Bezugsquelle für Figuren, Requisiten und Hintergründe; die Nutzung ist freiwillig. Konkrete Store-Dateien und ihre Herkunft stehen in [factory/ui/ASSET-CREDITS.md](factory/ui/ASSET-CREDITS.md) und [factory/ui/ASSET-SOURCES.json](factory/ui/ASSET-SOURCES.json); die Nutzung bleibt offen und Assets können auch aus anderer Quelle stammen. Wer Store-Assets nutzt, nennt Vannon (vannon-Art), CC BY 4.0. Fehlende Figuren oder Daten bleiben neutral; keine Assets, Agenten oder Runtime-Ereignisse erfinden.

## Was in einen guten Merge Request gehört

- Eine knappe Beschreibung des beobachteten Problems und des gewünschten Zustands.
- Die tatsächlich geänderten Module und warum sie dort hingehören.
- Reproduzierbare Tests, Exit-Codes, Laufzeiten und gegebenenfalls Screenshots.
- Offene Risiken, nicht ausgeführte Prüfungen und Abweichungen vom Contract.
- Bei UI-Arbeit: Viewport, Browser, Datenquelle und Screenshot-Artefakt.
