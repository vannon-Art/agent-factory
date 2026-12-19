# Testlinien-Audit — Sparsam, Ressourcen, Abdeckung, Vertrauenswürdigkeit

**Stand:** 19.12.2026, Arbeitsbaum auf Branch `freebuff/d3cf60fe68b9e3b4c4eea3a4` (Basis `sammel` `633de34`, lokaler Chat-Stand inklusive Hub). **Umgebung:** Linux Cloud-VM, Node `v24.22.1`, npm-Skripte aus `package.json`.
**Auftrag:** Testlinie härten bis Mindestdurchschnitt **≥ 8** über vier Dimensionen; **Vertrauenswürdigkeit ist P0** und muss selbst ≥ 8 liegen.
**Methode:** Audit direkt mit reproduzierbaren Befehlen und generierten Markern ausgeführt; in dieser Umgebung steht kein allgemeiner Coding-Subagent zur Verfügung (nur `researcher-web`), daher keine Subagent-Behauptung. Jede Zahl unten ist entweder beobachteter Lauf oder aus `docs/testkatalog.json`/Marker erzeugt. Windows und CI wurden in diesem Lauf nicht ausgeführt; was nicht beobachtet wurde, steht unter „Nicht behauptet“.

## Ergebnis

| Dimension | Note | Gewicht | Kernbeleg |
|---|---:|---|---|
| **Sparsamkeit** | **8,8** | 25 % | Lokale Linie nutzt `test:changed` (Git-Diff + Importgraph + Mutationsmanifest-Scopes), `--list` führt keine Tests aus, `docs:write` schreibt nur geänderte Bytes, kein Mutations-Gate lokal; warmer Fast-Lauf: 85 Dateien/831 Fälle in 1,74 s mit 85 Cache-Treffern und 0 Ausführungen. |
| **Ressourcenoptimierung** | **8,6** | 25 % | Versionierte Cache-Basis + gitignoriertes lokales Overlay (kein Git-Schmutz), Content-Hash statt mtime für portable Cache-Treffer, Plattform-/Architektur-/Node-Major-Schlüssel, Cache-Uploads nur bei Push auf `sammel`, Mutation erst nach grüner `quick`-Matrix, 8 Shards + Aggregat, Rebase-Retry ohne Force-Push. |
| **Abdeckung** | **8,7** | 25 % | 105 Testdateien, 1048 Fälle, 1024 Pflichtfälle; 137 Produktdateien, davon 99 erreichbar und 38 mit Owner/Grund begründet ausgenommen; 48 Mutationsmanifeste mit 769 Mutanten und 73 Scopes; Schema-Sync nimmt neue Tests automatisch in `fast` auf, `hard` bleibt explizit; Katalog/Coverage/Exceptions werden automatisch geprüft. |
| **Vertrauenswürdigkeit (P0)** | **9,0** | P0 (höchstes Gewicht) | Kein Skip, kein stiller Ausweg, kein `continue-on-error`; Pflichtfälle je Datei; Baseline + echtes Kill-Kriterium im Mutations-Gate; rote Dateien nie im Cache; Fehlerzeilen `datei:zeile CODE meldung` mit automatischem, dedupliziertem Index; CI-Cache-Job nur nach komplett grünem Lauf mit Nachrichten-Gate; 1048/1048 Tests grün; Testlinien-Mutanten 24/24 getötet; voller Mutationslauf 769/769 getötet. |

**Durchschnitt:** (8,8 + 8,6 + 8,7 + 9,0) / 4 = **8,775** (Ziel ≥ 8 erfüllt; P0 Vertrauenswürdigkeit 9,0 ≥ 8).

## Behobene P0-Befunde

1. **Kaputte Scope-Übergabe in `test:changed`:** `affected-tests.mjs` hängte `tests/` an Scopes, während `tests/run.mjs` Scopes relativ zu `tests/` erwartet; selektive Läufe wären mit „keine Testdateien gefunden“ gescheitert. Jetzt entfernt `runnerArgsFor` das Präfix, Manifest-Scopes werden intelligent aus `tests/mutation/*.json` gelesen, unlesbare Manifeste fallen konservativ auf `fast-all`. Belegt durch `devtools.affected.runner_args`, `devtools.affected.manifest_scopes` und Mutanten `testline.affected.runner_prefix`/`manifest_ignored`.
2. **Lokale Testläufe verschmutzten Git:** Der Runner schrieb direkt in die versionierte `tests/.cache/test-cache.json`. Jetzt ist die versionierte Datei lesbare Basis; lokal schreibt der Runner nur in das gitignorierte Overlay `tests/.cache/test-cache.local.json`; CI setzt `FACTORY_TEST_CACHE_FILE` und schreibt die Basis. Belegt durch `devtools.cache.overlay_files`, Mutanten `overlay_writes_base`/`overlay_base_dropped`.
3. **Cache-Job pushte zu früh und ungeprüft:** Der Job hing nur an `quick`; er konnte bei roter Mutation committen und prüfte das Nachrichten-Gate nicht. Jetzt `needs: [quick, mutation, aggregate]`, explizite `success`-Prüfung aller drei Jobs, Nachrichten-Gate vor dem Commit (`[skip ci]` gate-konform im Rumpf), Rebase-Retry, Upload der Cache-Teile nur bei Push auf `sammel`. Belegt durch `devtools.ci.cache_after_full_green` und Mutanten `testline.ci.cache_needs_only_quick`/`cache_message_gate_missing`.
4. **Cache-Fingerprints waren nicht klonportabel:** Verzeichnis-Fingerprints nutzten `mtimeMs`; committete Einträge konnten nach frischem Checkout nie treffen. Jetzt Inhalt-Hashes (memoized) für Dateien und Verzeichnisse. Belegt durch `devtools.cache.dir_content_portable` und Mutant `testline.cache.dir_mtime_unstable`.
5. **Fehlerindex listete doppelte Fundstellen** (mehrfach dieselbe Datei:Zeile). Jetzt dedupliziert; belegt durch `devtools.failure.current_index_green` und Mutant `testline.index.duplicate_locations`.
6. **Manueller Test-Schema-Rework:** Neue Testdateien mussten von Hand in `tests/test-schema.json` gepflegt werden. Jetzt synchronisiert `catalog-gate.mjs --write` (Teil von `docs:write`) das Schema: neue Dateien → `fast`, explizite `hard`-Einträge bleiben, veraltete Einträge fliegen raus, Konflikte löst `hard`; `--check` bleibt streng. Belegt durch `devtools.catalog.schema_sync` und Mutanten `testline.schema.hard_dropped`/`new_not_added`.
7. **Widersprüchliche und veraltete Regeln/Doku:** Entfernt/vereinheitlicht: „nur auf `sammel`“ ohne Release-Regel (jetzt `main` nur freigegebener Merge aus grünem `sammel`, derselbe Workflow), „getrennte Historie wird nicht gemergt“, „fünf Tabs“ (jetzt sieben Tabs inklusive Hub und Evolution), „Evolution-UI fehlt“/„Gilden fehlen“ (beides gebaut), „Doku-only“-Reste, doppelte/übertriebene Doku-Subagent-Pflicht (jetzt: Doku-Subagents schreiben nur Doku, fahren nie die volle Testlinie, nutzen höchstens `docs:write`/`gate:catalog`/`gate:errors`), veraltete Cache-Beschreibung. README behält seinen Stil (Bühne, Screenshots, Sticker, Charakter, FAQ, „Was FACTORY nicht kann“) und wurde nur faktisch korrigiert; AGENTS/TESTGATE/ARCHITEKTUR auf IST-Stand neu geordnet; Skill-Dokus `factory-daemon`/`factory-ui` auf `.factory/`-Layout, `FACTORY_HOME`, 21 Events, sieben Tabs, Hub/Evolution-Routen und Apply-Ziel aktualisiert.

## Messungen (beobachtet)

| Prüfung | Ergebnis | Beleg |
|---|---|---|
| `npm test` (Linux, cold cache nach Salt-Wechsel) | **105 Dateien, 1048 Fälle, 1048 bestanden, 0 gescheitert**, Exit 0, 39,6 s | Lauf vom 19.12.2026 |
| `node tests/run.mjs --tier fast` (warm) | **85 Dateien, 831 Fälle, 831 bestanden**, 85 Cache-Treffer, 0 ausgeführt, **1,74 s** | Lauf vom 19.12.2026 |
| `npm run gate` (lokal, warm) | Exit 0, **85 Dateien, 831 Fälle, 831 bestanden**, 82 Cache-Treffer / 3 ausgeführt (geänderte Testdateien), **6,5 s** | Lauf vom 19.12.2026 |
| `npm run gate:migration` | grün, 1035 Pfade, Anker unverändert | Lauf vom 19.12.2026 |
| `npm run gate:loc` | grün, 137 Produkt-/145 Werkzeugdateien, 0 Legacy-Ausnahmen | Lauf vom 19.12.2026 |
| `npm run gate:catalog` | grün, 105 Dateien, 1048 Fälle, 769 Mutanten | Lauf vom 19.12.2026 |
| `npm run gate:errors` | grün, 28 Codes, `docs/FEHLERINDEX.md` aktuell | Lauf vom 19.12.2026 |
| `npm run build:ui` | grün, Bundle 388,40 kB JS (gzip 118,62 kB) in 226 ms | Lauf vom 19.12.2026 |
| Testlinien-Mutanten `--only testline.` | **24/24 getötet**, 0 überlebt/ungültig/Fehler | Lauf vom 19.12.2026 |
| Voller Mutationslauf (8 Shards + Aggregat) | **769/769 Mutanten in 8 Shards getötet**, 0 überlebt/ungültig/Fehler, Aggregat grün (Exit 0) | Lauf vom 19.12.2026 |
| Cache-Dateien | Basis `tests/.cache/test-cache.json`: 102 Einträge (Windows-Basis aus dem Remote-Stand, unverändert im Git); lokales Overlay `test-cache.local.json`: 207 Einträge (102 durchgereichte Basis-Einträge + 105 frische Linux-Läufe), 284 KB, gitignoriert | `git status` sauber für `tests/.cache` |
| Test-Schema-Sync | `docs:write` ist idempotent (zweiter Lauf „unveraendert“), `--check` grün | `devtools.catalog.schema_sync` + Gate |

## Nicht behauptet / Restrisiken

- **Windows und CI nicht in diesem Lauf beobachtet:** Die Matrix Ubuntu/Windows, der Cache-Job und der Watcher sind konfiguriert und durch `devtools.ci.*`-Tests abgesichert; ein tatsächlicher CI- oder Windows-Lauf nach diesem Stand ist erst nach dem Push beobachtbar. Die Parität ist über `.gitattributes` (LF), `.node-version`, CRLF-Normalisierung, Junctions und plattformgetrennte Cache-Schlüssel vorbereitet, nicht durch einen aktuellen Windows-Beleg bewiesen.
- **Basis-Cache nach Salt-Wechsel:** Weil `tests/helpers/test-cache.mjs` gehärtet wurde, tragen alte Basis-Einträge den alten Salt und werden beim ersten Lauf bewusst ignoriert (nie falsch grün). Das lokale Overlay ist warm; die versionierte Basis hebt der CI-Cache-Job nach dem nächsten grünen Push auf `sammel` auf den neuen Stand.
- **Hub/Evolution-UI nicht im Browser gesichtet:** In diesem Lauf wurden keine Browser-Screenshots erstellt; `build:ui`, Node-Tests der Client-Module und API-/Runtime-Tests sind grün. Die visuelle Abnahme der neuen Tabs bleibt manuell im Preview-Browser.
- **Mutations-Baselines je Shard:** Jeder Shard prüft die Baseline seiner eindeutigen Scopes selbst; das ist bewusst konservativ (kein geteilter Zustand zwischen Shards) und kostet in Summe Baseline-Zeit, hält aber jeden Shard unabhängig beweiskräftig. Innerhalb eines Shards wird jede Scope-Baseline nur einmal ausgeführt.
- **Keine Live-Provider-Läufe:** Die Evolution- und Hub-Logik ist mit Fake-LLM/SQLite-Tests belegt; echte Provider-Keys werden nicht gelesen oder behauptet.
- **Kein Push/Commit in diesem Lauf:** Die Änderungen liegen lokal im Arbeitsbaum; Regeln für Batch-Push und Release-Merge sind dokumentiert, nicht durch einen Push ausgeführt.
