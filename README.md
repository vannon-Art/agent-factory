# Factory_PreRelease

> **Eine Agenten-Runtime, die ihre Arbeit belegen muss.** Aufträge werden angenommen, in Jobs zerlegt, über Provider geroutet und durch Contracts, Tests und Laufzeitdaten geprüft. Ein grüner Prompt ist kein Ergebnis. Ein grüner Testlauf ist ein Ergebnis mit begrenzter Aussage.

<p align="center">
  <strong>Runtime · Routing · Provider · Missionen · Gate</strong><br>
  <sub>Lokaler Node.js-Daemon mit SQLite, HTTP-API, MCP-Schnittstelle und React-Leitstand.</sub>
</p>

## Was hier gebaut wird

Factory_PreRelease ist der zusammengeführte Arbeitsstand der Agent Factory. Der Schwerpunkt liegt auf der Runtime und ihrer Härtung: Auftrags- und Job-Lifecycle, Delegation, Provider- und Modellrouting, Contracts, Persistenz, Ereignisse, Progression sowie Release- und Patch-Gates.

Die Runtime ist die fachliche Quelle. Die Oberfläche liest ihre Daten über die vorhandenen API-Endpunkte und stellt sie dar. Sie soll keine Zustände erfinden und keine zweite Runtime neben der eigentlichen Runtime führen.

Das Repository enthält außerdem den Büro-2.0-UI-Workstream. Die Bühne, Figuren und Drawer sind Entwicklungsstand, kein Nachweis für Produktionsreife. Die Freigabe von Phase 4 bleibt gemäß [AGENTS.md](AGENTS.md) **BLOCKED**, bis der vollständige Gate-3-Nachweis vorliegt.

## Der Arbeitsweg

1. **Auftrag aufnehmen.** Ziel, Kontext und Abnahmekriterien werden in eine Mission überführt.
2. **Arbeit aufteilen.** Der Orchestrator erzeugt Jobs und delegiert sie an passende Rollen.
3. **Modelle auswählen.** Routing berücksichtigt verfügbare Provider, Modelle und deren Betriebszustand. Ein fehlender Schlüssel oder ein nicht erreichbarer Provider ist ein eigener Fehlerpfad, kein erfolgreicher Fallback.
4. **Änderungen ausführen.** Werkzeuge und Schreibrechte bleiben durch Runtime-Regeln begrenzt.
5. **Ergebnis prüfen.** Contracts, Tests, Provenienz und Laufzeitereignisse entscheiden, ob ein Job oder eine Mission abgeschlossen werden darf.
6. **Übergabe kontrollieren.** Release-Aktionen bleiben von der normalen Agentenarbeit getrennt und benötigen die vorgesehene Freigabe.

Die Schritte beschreiben Verantwortlichkeiten, keine künstliche Obergrenze für Delegation oder Job-Tiefe.

## Einstieg

**Voraussetzungen:** Node.js `>=24.15.0` und npm. Die native SQLite-Anbindung ist der Grund für die Node-Mindestversion.

```sh
npm ci
npm start
```

Der Daemon wird über `node factory/server.mjs --ensure` gestartet. Die Standardadresse ist `http://127.0.0.1:7717`.

Für die UI-Entwicklung in einem zweiten Terminal:

```sh
npm run dev:ui
```

Weitere Einstiegspunkte:

| Befehl | Zweck |
|---|---|
| `npm run build:ui` | Produktionsbundle der UI bauen |
| `npm run mcp` | MCP-Server über stdio starten |
| `npm test` | Schneller, diff-bezogener Testlauf |
| `npm run test:native` | Native Standard-Gate-Suiten |
| `npm run test:separated` | Separierter, längerer Testblock |
| `npm run test:full` | Vollständiger lokaler Testpfad |
| `npm run assets:check` | Vorhandene UI-Assets gegen die Regeln prüfen |

`npm test` ist absichtlich nicht mit dem vollständigen Gate gleichzusetzen. Für eine vollständige lokale Prüfung ist `npm run test:full` vorgesehen. Die GitLab-CI führt auf `main` den Standard-Gate-Job und den separierten Block aus; lange Benchmarks und Performance-Suiten liegen in der eigenen Heavy-Stage.

**Wichtig zur Heavy-Stage:** `benchmark:weights`, `benchmark:prompt`, `benchmark:stages`, `bench:harness`, `test:rpm-window` und `test:rpm-wave` werden in der aktuellen CI-Konfiguration mit `|| true` aufgerufen. Ihr Fehlerstatus blockiert die Pipeline nicht. `test:performance` und `test:scheduler` laufen dagegen ohne diese Fehlerunterdrückung. Ein gestarteter Benchmark ist daher noch kein bestandenes Release-Gate.

## Stand und Nachweis

**Stand: 14.12.2026 · Default-Branch: `main` · geprüfter HEAD: `7e845e3252f5dbfb7301bde2a8608f5cb20c271b`.**

Die zu diesem HEAD gehörende GitLab-Pipeline **#16** war erfolgreich und lief 322 Sekunden. Das belegt genau diesen CI-Lauf, nicht automatisch jeden optionalen Benchmark, jeden Provider-Live-Aufruf oder die Produktionsreife der UI.

Der HEAD-Commit `7e845e32` trennt die Drawer-Akten aus dem bisherigen `DrawerHost` in eigene Module. Laut Commit-Nachricht wurde dabei kein Runtime-Verhalten geändert. Der Dokumentationscommit auf diesem Branch ist davon getrennt und hat noch keinen eigenen Pipeline-Nachweis.

Aktuelle Grenzen:

- **Phase 4 bleibt BLOCKED**, bis Gate 3 mit Befehl, Exit-Code, vollständigem Lauf ohne Timeout, PASS/FAIL/skip/not_run-Zählern und Zeitstempel nachgewiesen ist.
- Die 30 zuletzt eingebundenen Porträts sind als Store-Templates dokumentiert, aber nicht pauschal als Produktionsassets freigegeben.
- Ein UI-Test oder Screenshot belegt nicht automatisch, dass die dargestellten Werte aus einem echten Runtime-Lauf stammen. Die Datenquelle muss jeweils nachvollziehbar sein.
- Provider- und Modell-Live-Tests benötigen die passende Umgebung und gültige Zugangsdaten. Ein Fixture-Lauf ist kein Live-Provider-Nachweis.

## Architektur und Dokumentation

| Dokument | Wofür es zuständig ist |
|---|---|
| [AGENTS.md](AGENTS.md) | Arbeitsregeln, Dateigrenzen, Freigaben und harte Blocker |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Lokaler Entwicklungs- und Merge-Request-Ablauf |
| [CHANGELOG.md](CHANGELOG.md) | Datierte Änderungen; keine erfundenen Releases |
| [CITATION.cff](CITATION.cff) | Zitiermetadaten für den aktuellen Paketstand |
| [INVENTAR.md](INVENTAR.md) | Struktur- und Funktionsinventar; als datierte Momentaufnahme lesen |
| [INVENTAR.csv](INVENTAR.csv) | Maschinenlesbare Dateiliste |
| [Phase-4-Vorbereitung](PHASE4-VORBEREITUNG.md) | Gate-3-Vorbereitung, Baselines, UI- und Asset-Befunde |
| [UI-Architektur](docs/UI-ARCHITECTURE.md) | Modulgrenzen der Weboberfläche |
| [Büro-Vertrag](docs/BUREAU-CONTRACT.md) | Daten- und Darstellungsvertrag der Büro-Bühne |
| [Asset-Inventar](docs/ASSET-INVENTORY.md) | Sichtung und Herkunft der UI-Assets |

Die Inventar- und Vorbereitungsdokumente tragen eigene Stichtage. Bei Widerspruch gilt der aktuelle Repository-Code samt Tests und CI-Nachweis, nicht eine ältere Bestandszahl in einer Markdown-Datei.

## Assets

Die einzige vorgesehene Asset-Quelle ist [factory-assets](https://github.com/vannon-Art/factory-assets) am Referenz-Commit `497a76c8a045113669d58f8278d0b2d52ccfbae1`. Nur Manifest-Einträge mit Status `keep` sind Produktionskandidaten. `prototype`, `regenerate`, `superseded`, `drop` und nicht registrierte Dateien sind keine stillschweigende Freigabe.

Fehlende Assets bleiben neutral. Figuren, Jobs, XP oder Sperren werden nicht aus einer Illustration abgeleitet.

## Git und Release

Dieses Repository ist der Arbeits- und Prüfstand. Die Regeln in [AGENTS.md](AGENTS.md) trennen lokale Sicherung, Remote-Arbeit und Release ausdrücklich. Ein historienfreier Public-Release unter `vannon-Art` ist ein eigener Vorgang und wird nicht durch einen grünen CI-Lauf oder einen Merge automatisch freigegeben.

---

**Kurz gesagt:** Die Factory soll nicht behaupten, dass Agenten zuverlässig arbeiten. Sie soll messen, wann sie es tun, zeigen, wann sie scheitern, und einen Abschluss verweigern, wenn der Nachweis fehlt.
