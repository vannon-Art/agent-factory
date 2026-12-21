# Testlinien-Audit — Sparsam, Ressourcen, Abdeckung, Vertrauenswürdigkeit

<!-- testkatalog:start -->
Automatisch erzeugt aus dem Baum (Tests, Manifeste, Code, CI). Nicht von Hand aendern.

- Testdateien: 162 (fast: 142, hard: 20)
- Faelle: 1349, Pflichtfaelle: 1320
- Mutation: 72 Manifeste, 1082 Mutanten, 139 Scopes
- Produktdateien: 216, erreichbar: 147, begruendet ausgenommen: 69
- Umfang: 216 Produktdateien mit 27463 Zeilen; 209 Werkzeug-/Testdateien mit 36594 Zeilen; 0 Legacy-Ausnahmen
- Bestand: Event-Typen: 24; Leitstand-Tabs: 8; Rollen: 35; Skill-Dateien: 23; Anbieter: 12; Missionsstufen: 7; Store-Schema: v4; Fehlercodes: 31; Migrationspfade: 1035; Assets: 90 PNG, 3 WOFF2, 9 WAV
- Grenzen: LOC-Cap: 300/400; Workspaces max: 24; Delegationen max: 8; Effort-Generationen: 1/3/5; Archiv-Tage: 30; History-Tage: 30; Prompt-Budget-Messwerte: 3; CI-Mutationsshards: 8; Node-Pin: 24.15.0
- Details: docs/TESTKATALOG.md und docs/FEHLERINDEX.md
<!-- testkatalog:end -->

Stand: 20.12.2026. Dieses Audit nennt Kriterien und den qualitativen Stand; alle Bestandszahlen stehen im erzeugten Marker oben und im [Testkatalog](TESTKATALOG.md). Beobachtete Messwerte vergangener Läufe stehen ausschließlich in datierten [Auswertungen](auswertungen/README.md), nicht als Dauerzahlen hier.

## Prüfkriterien

- **Sparsamkeit:** Die lokale Linie (`npm run gate`) behandelt nur das isolierte Problem (`test:changed` plus Gates); die CI fährt die volle Linie in getrennten Jobs und Shards. Die Mutation verengt Scopes per Importgraph.
- **Ressourcenoptimierung:** Der Test-Cache speichert nur grüne Dateien, trennt Plattform, Architektur und Node-Major und schreibt lokal nur ins Overlay. Die CI lädt Cache-Teile nur nach grünem Gesamtlauf hoch; der Cache-Job committet nur auf `sammel` nach komplett grünem Lauf.
- **Abdeckung:** Der Katalog berechnet Erreichbarkeit ab den Tests; nicht erreichbare Produktdateien brauchen eine begründete Ausnahme mit Owner. Jede Testdatei hat ein Tier und Pflichtfälle. Die Einzelwerte stehen im Marker und in [TESTKATALOG.md](TESTKATALOG.md).
- **Vertrauenswürdigkeit (P0):** Kein Skip, kein `|| true`, kein `continue-on-error`; Pflichtfälle je Datei; Kill-Kriterium mit Runner-JSON und echtem gescheiterten Testfall; eine kombinierte Baseline je Shard; rote Dateien nie im Cache; rote Gates stehen in der CI isoliert da.

## Regeln

- Die vier Dimensionen werden qualitativ gegen die Kriterien bewertet; Noten und Bestandszahlen werden nicht von Hand gepflegt.
- Aktuelle Bestandszahlen werden mechanisch erzeugt (`npm run docs:write`) und von `npm run gate:docs` gegen handgepflegte Zahlen geprüft.
- `.freebuff/context` enthält nie Wissen, das zur Arbeit gebraucht wird; nach dem Push wird der Kontext bereinigt.
- Datierte Messwerte stehen nur in datierten Auswertungen unter `docs/auswertungen/` mit Stand, Bezug und Beleg.

## Offene Punkte

- Die CI-Matrix läuft auf Ubuntu und Windows; die harten Tests und Mutations-Shards laufen auf Ubuntu. Ein Pin-Wechsel auf Node ≥ 24.16 und Hard/Mutation zusätzlich auf Windows bleibt als D12 offen.
- Das volle Mutations-Gate fährt die CI als Shards; die lokale Linie `npm run gate` enthält keine Mutation, lokal laufen nur gezielte Mutanten der eigenen Änderung.
- Browser- und E2E-Tests bleiben manuell; `build:ui` ist ein Build-Beleg, kein DOM-Beleg.
- Laufzeiten werden in diesem Audit nicht neu gemessen; Messwerte werden nur als datierte Beobachtung geführt.
