# Fehlerindex

Automatisch erzeugt durch `node devtools/gates/error-index.mjs --write` (Teil von `npm run docs:write`).
Nicht von Hand bearbeiten; das Gate prueft Bytegleichheit und Registertreue.

Jede Fehlerzeile der Testlinie hat das Format `datei:zeile CODE meldung`.
Codes ausserhalb des Commit-/Nachrichten-Gates stehen hier mit ihren Fundstellen.

| Code | Bedeutung | Fundstellen |
|---|---|---|
| `E_AFFECTED_USAGE` | Ungueltiger Aufruf der betroffenen Testauswahl. | `devtools/tools/affected-tests.mjs:120` |
| `E_AGG_GAP` | Mutations-Aggregat: Shard fehlt, doppelt, unbekannt oder nicht getoetet. | `devtools/gates/mutation-aggregate.mjs:97` |
| `E_AGG_USAGE` | Ungueltiger Aufruf des Mutations-Aggregats. | `devtools/gates/mutation-aggregate.mjs:88` |
| `E_CACHE_MERGE` | Cache-Teile der CI-Matrix sind unlesbar oder ungueltig. | `devtools/tools/merge-test-cache.mjs:76` |
| `E_CATALOG_COLLECT` | Sammellauf fuer den Katalog lieferte kein gueltiges Ergebnis. | `devtools/catalog/catalog-gate.mjs:96` |
| `E_CATALOG_DRIFT` | Generierte Katalogdatei oder Doku-Marker ist veraltet. | `devtools/catalog/catalog-gate.mjs:97`, `devtools/catalog/catalog-gate.mjs:141` |
| `E_CATALOG_INVALID` | Katalog-Validierung: Schema, Tier, Scope oder Abdeckung rot. | `devtools/catalog/catalog-gate.mjs:98` |
| `E_CATALOG_USAGE` | Ungueltiger Aufruf des Katalog-Gates. | `devtools/catalog/catalog-gate.mjs:105` |
| `E_INDEX_DRIFT` | docs/FEHLERINDEX.md ist nicht auf dem Stand des Registers. | `devtools/gates/error-index.mjs:120` |
| `E_INDEX_UNKNOWN` | Code im Code benutzt, aber im Fehlerregister unbekannt. | `devtools/gates/error-index.mjs:43` |
| `E_INDEX_UNUSED` | Code im Fehlerregister, aber nirgends im Code benutzt. | `devtools/gates/error-index.mjs:48` |
| `E_INDEX_USAGE` | Ungueltiger Aufruf des Fehlerindex-Gates. | `devtools/gates/error-index.mjs:96` |
| `E_LOC_CAP` | Datei ueberschreitet die Zeilengrenze oder Legacy ist gewachsen. | `devtools/gates/loc-cap.mjs:123`, `devtools/gates/loc-cap.mjs:173` |
| `E_LOC_LEGACY` | Legacy-Liste fehlt oder ist nicht lesbar. | `devtools/gates/loc-cap.mjs:97`, `devtools/gates/loc-cap.mjs:169` |
| `E_MIGRATION_ERROR` | Migrationsregister verletzt Abdeckung, Status oder Anker. | `devtools/gates/migration-register-gate.mjs:47` |
| `E_MIGRATION_USAGE` | Ungueltiger Aufruf des Migrations-Gates. | `devtools/gates/migration-register-gate.mjs:36` |
| `E_MUT_ERROR` | Mutant lieferte kein beweiskraeftiges Ergebnis (Timeout, JSON, Import). | `devtools/gates/mutation-gate.mjs:366`, `devtools/gates/mutation-gate.mjs:370` |
| `E_MUT_FATAL` | Mutations-Gate bricht vor dem Lauf ab (Baseline, Filter, Manifest). | `devtools/gates/mutation-gate.mjs:361` |
| `E_MUT_INVALID` | Mutant ist ungueltig (Pfad, find, replace oder scope). | `devtools/gates/mutation-gate.mjs:366` |
| `E_MUT_REPORT` | Mutationsreport ist nicht schreibbar. | `devtools/gates/mutation-gate.mjs:355` |
| `E_MUT_SURVIVED` | Mutant ueberlebt: die zustaendige Suite blieb gruen. | `devtools/gates/mutation-gate.mjs:366` |
| `E_MUT_USAGE` | Ungueltiger Aufruf des Mutations-Gates. | `devtools/gates/mutation-gate.mjs:337`, `devtools/gates/mutation-gate.mjs:343` |
| `E_TEST_ASSERT` | Testfall ist gescheitert (Assertion oder Ausnahme). | `tests/run.mjs:172`, `tests/run.mjs:228` |
| `E_TEST_DIR` | Testverzeichnis fehlt. | `tests/run.mjs:261`, `tests/run.mjs:261` |
| `E_TEST_FILE` | Testdatei nicht ladbar oder Pflichtpruefung rot. | `tests/run.mjs:224`, `tests/run.mjs:232`, `tests/run.mjs:232`, `tests/run.mjs:335` |
| `E_TEST_NO_FILES` | Keine Testdateien gefunden oder Scope/Tier leer. | `tests/run.mjs:278`, `tests/run.mjs:278`, `tests/run.mjs:308`, `tests/run.mjs:308` |
| `E_TEST_TIER` | Tier-Schema fehlt, unlesbar oder unvollstaendig. | `tests/run.mjs:292`, `tests/run.mjs:292` |
| `E_TEST_USAGE` | Ungueltiger Aufruf des Test-Runners. | `tests/run.mjs:252` |
