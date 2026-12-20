# Testlinien-Audit — Sparsam, Ressourcen, Abdeckung, Vertrauenswürdigkeit

**Stand:** 20.12.2026 (Katalogzahlen; Messwerte vom 19.12.2026 sind als datierte Läufe gekennzeichnet). **Bezug:** Branch `sammel`, Basis `782ff0f`. **Umgebung:** lokale Windows-Arbeitsumgebung mit Node `v26.13.1`; `.node-version` pinnt `24.15.0`, die Cache-Basis wurde mit `24.15.0` erzeugt. Die frühere Messreihe entstand am 19.12.2026 in einer Linux-Cloud-VM (2 CPUs, Node `v24.22.1`, Basis-Cache mit `v24.15.0`).
**Auftrag:** Testlinie härten; Cache, Mutation, CI-Laufzeit und Runner-Leistung verbessern, ohne Vertrauenswürdigkeit zu verkaufen. **Methode:** Die Kennzahlen für den Stand 20.12.2026 stammen aus `docs/testkatalog.json` (von `npm run docs:write` erzeugt). Ein neuer voller Test-, Mutations- oder CI-Lauf wurde für dieses Audit nicht gefahren; was nicht beobachtet wurde, steht unter „Nicht behauptet“.

## Ergebnis

| Dimension | Note | Gewicht | Kernbeleg |
|---|---:|---|---|
| **Sparsamkeit** | **8,9** | 25 % | Lokale Linie `npm run gate` nutzt `test:changed`; `gate:full` fährt `npm test`, Gates und UI-Build, aber bewusst kein Mutations-Gate. Fast-Tier kalt mit Worker-Pool (Messung 19.12.2026): 86 Dateien/847 Fälle in 9,59 s mit einem Job, 6,47 s mit zwei Jobs; warm 106 Dateien/1069 Fälle in 0,75–0,92 s mit 106 Cache-Treffern. Mutation verengt Scopes per Importgraph. |
| **Ressourcenoptimierung** | **9,0** | 25 % | Cache-Schema v2; Salt und Schlüssel nur mit Node-Major; Basis `tests/.cache/test-cache.json` mit Node 24.15.0 erzeugt; unter Node 24.22.1 ebenfalls 100 % Treffer (Messung 19.12.2026). `dataTargets` hasht Dateien immer, Verzeichnisse nur mit Slash oder quellcodefrei. Merge filtert alte Node-Majors/fremde Plattformen, ordnet Fast-/Hard-Artefakte ihrem Tier zu, verlangt per `--expect` die erwartete Artefaktliste und lehnt leere oder unvollständige Teile ab. CI: Quick `test:fast` auf Ubuntu/Windows, Hard einmal Ubuntu, Mutation 8 Shards + Aggregat, Cache-Job nach vier `success`-Prüfungen; Upload mit `include-hidden-files: true` und `if-no-files-found: error`. |
| **Abdeckung** | **8,7** | 25 % | Katalog 20.12.2026: **143 Testdateien (123 fast, 20 hard), 1226 Fälle, 1198 Pflichtfälle; 62 Manifeste, 944 Mutanten, 116 Scopes; 194 Produktdateien, 130 erreichbar, 64 begründet ausgenommen.** Jede Testdatei hat ein Tier und nicht-leere `required`-Liste; jede Produktdatei ist erreichbar oder mit Owner/Grund ausgenommen. |
| **Vertrauenswürdigkeit (P0)** | **9,2** | P0 (höchstes Gewicht) | Kein Skip, kein `|| true`, kein `continue-on-error`; Pflichtfälle je Datei; Kill-Kriterium mit Runner-JSON und echtem Testfall; eine kombinierte Baseline je Shard. Im Audit-Lauf vom 19.12.2026: 804/804 Mutanten in 8 Shards getötet, Testlinien-Mutanten 42/42, Tests 1069/1069 grün; überlebende Mutanten wurden durch schärfere Tests getötet, nicht entfernt. Rote Dateien nie im Cache. |

**Durchschnitt:** (8,9 + 9,0 + 8,7 + 9,2) / 4 = **8,95** (Ziel ≥ 8 erfüllt; P0 Vertrauenswürdigkeit 9,2 ≥ 8). Die Noten stammen aus dem Audit vom 19.12.2026; die Kennzahlen sind auf den Stand 20.12.2026 fortgeschrieben.

## Kennzahlen (Stand 20.12.2026, aus `docs/testkatalog.json`)

- **Testdateien:** 143 (fast 123, hard 20); **Fälle:** 1226, davon 1198 Pflichtfälle.
- **Mutation:** 62 Manifeste, 944 Mutanten, 116 Scopes; das volle Mutations-Gate läuft in CI (8 Shards + Aggregat), lokal bewusst nicht in `gate`/`gate:full`.
- **Produktdateien:** 194, davon 130 erreichbar und 64 begründet ausgenommen; 25.126 Zeilen. Werkzeug-/Testdateien: 188 mit 32.995 Zeilen; 0 Legacy-Ausnahmen.
- **Fehlerindex:** 28 Codes in `docs/FEHLERINDEX.md`.
- **CI:** `quick` auf Ubuntu und Windows, `hard` (harte Tests) einmal auf Ubuntu, `mutation` als 8er-Shards mit `aggregate`, `cache` nur auf `sammel` nach komplett grünem Lauf.
- **Node:** `.node-version` pinnt 24.15.0; lokal lief zuletzt Node 26.13.1 (Abweichung dokumentiert, Entscheidung D12: Pin ≥ 24.16.0 und Windows-Hard/Mutation noch offen).

## Behobene Befunde (Audit vom 19.12.2026)

1. **Cache-Upload war unsichtbar für GitHub Actions:** Beide Jobs laden mit `include-hidden-files: true` hoch, `if-no-files-found: error` macht leere Uploads rot, der Merge nutzt `--from-dir cache-parts --expect …` und wirft bei fehlenden, leeren oder unvollständigen Teilen `E_CACHE_MERGE`. `devtools.ci.cache_upload_guarded` prüft beide Upload-Blöcke.
2. **Salt/Key/Basis-Cache/Data-Dirs:** Schema `factory.test-cache.v2`, Salt und Cache-Key tragen nur den Node-Major; `dataTargets` hasht Dateien immer und Verzeichnisse nur mit Slash oder nachweislich quellcodefrei.
3. **Fast-/Hard-Tier-Ownership im Cache-Merge:** Der Merge bewertet Plattform plus Tier des ausführenden Artefakts und verlangt im CI die erwartete Teileliste; `merge_tier_ignored`, `merge_empty_entries`, `merge_expected_parts_ignored` und `merge_incomplete_part` sichern das ab.
4. **Mutation entschlackt:** Breite Scopes werden statisch per Importgraph auf importierende Fast-Tests verengt; Hard-Dateien laufen nur über explizite Dateiscopes oder Hard-only-Breit-Scopes. Pro Shard läuft eine kombinierte Baseline; die Shard-Verteilung gruppiert nach Scope (LPT). Kein Mutant wurde entfernt.
5. **Quick/Hard/Runner-Pool:** CI-Quick fährt `npm run test:fast` auf Ubuntu und Windows; Hard läuft einmal auf Ubuntu; Mutation wartet auf `[quick, hard]`; Cache-Job auf `[quick, hard, mutation, aggregate]`. Der Runner führt Dateien über einen Worker-Pool (`--jobs <n>`, Default `max(1, min(4, verfügbare CPUs))`) parallel aus; Cache-Treffer belegen keinen Worker. `gate:full` enthält kein Mutations-Gate.
6. **Windows-Crash in `tests/api/workspaces.test.mjs` untersucht:** Der Lauf zu `c56bac1` verlor den Windows-Quick-Job mit `E_TEST_FILE kein Ergebnis (exit=3221226505)`; `3221226505` ist `0xC0000409` (STATUS_STACK_BUFFER_OVERRUN). Ursache ist der libuv-Bug libuv#5394 in `uv__tcp_connect`; Node 24.15.0 ist betroffen, ab 24.16.0 ist der Fix enthalten. Der Pin bleibt bis zur Umsetzung von D12 auf 24.15.0; in `docs/TESTGATE.md` als Restrisiko vermerkt.

## Messungen

### Historische Messreihe (19.12.2026, Linux-VM, Node 24.15.0/24.22.1, Basis `d070766`)

| Prüfung | Ergebnis | Beleg |
|---|---|---|
| Kaltlauf `node tests/run.mjs --cache-file tests/.cache/test-cache.json --jobs 2` (Node 24.15.0, Basis vorher gelöscht) | 106 Dateien, 1069 Fälle, alle bestanden, Exit 0, 34,25 s | Lauf vom 19.12.2026 |
| Warmlauf mit Node 24.15.0 (gleiche Datei) | 106/106 Cache-Treffer, 0 ausgeführt, Exit 0, 0,76 s | Lauf vom 19.12.2026 |
| Warmlauf mit lokalem Node 24.22.1 gegen Kopie der 24.15.0-Basis | 106/106 Cache-Treffer, Exit 0, 0,75 s | Lauf vom 19.12.2026 |
| `npm test` (lokal, Node 24.22.1, Overlay) | 106/106 Cache-Treffer, 1069/1069 grün, Exit 0, 0,92 s | Lauf vom 19.12.2026 |
| Fast-Tier kalt mit Worker-Pool (`--tier fast --no-cache`) | `--jobs 1`: 86 Dateien/847 Fälle, 9,59 s; `--jobs 2`: 6,47 s, Exit 0 | Läufe vom 19.12.2026 |
| `npm run gate` (lokal) | Exit 0, Migration/LOC/Katalog/Fehlerindex grün, 4,89 s | Lauf vom 19.12.2026 |
| `npm run gate:full` | Exit 0, 106 Dateien/1069 Fälle aus Cache, Gates grün, UI-Build 394,42 kB JS (gzip 120,76 kB) in 404 ms, 6,08 s | Lauf vom 19.12.2026 |
| Voller Mutationslauf (8 Shards + Aggregat) | 804/804 Mutanten getötet, Aggregat grün (Exit 0); Testlinien-Mutanten 42/42 | Läufe vom 19.12.2026 |
| Aufgelöste Mutations-Scopes | 804 Mutanten, 78 deklarierte Scopes, 1837 Datei-Starts, davon 142 Hard-Starts | `resolveMutantScopes` auf dem damaligen Arbeitsbaum |
| Cache-Basis | `tests/.cache/test-cache.json`: 106 Einträge, Schema v2, `linux-x64-24` | Datei + `git status` am 19.12.2026 |

### Stand 20.12.2026

| Prüfung | Ergebnis | Beleg |
|---|---|---|
| Katalog (`npm run docs:write`/`gate:catalog`) | 143 Testdateien (123 fast, 20 hard), 1226 Fälle, 1198 Pflichtfälle, 62 Manifeste, 944 Mutanten, 116 Scopes, 194 Produktdateien (130 erreichbar, 64 ausgenommen) | `docs/testkatalog.json`, Marker in AGENTS/README/TESTGATE |
| Voller Test-/Mutations-/CI-Lauf auf diesem Stand | **nicht neu gemessen** — Mutations-Gate ist CI-offen; die lokale Linie prüft `test:changed` + Migration/LOC/Katalog/Fehlerindex, `gate:full` zusätzlich `npm test` + UI-Build | CI-Workflow, `package.json` |
| Node/Plattform | Lokale Windows-Umgebung mit Node 26.13.1; Pin und Basis-Cache 24.15.0 | `.node-version`, lokale Beobachtung |

## Nicht behauptet / Restrisiken

- **Kein neuer voller Lauf für den Stand 20.12.2026:** Die Zahlen sind aus dem Katalog erzeugt; ein vollständiger Testlauf, Mutationslauf oder CI-Lauf nach diesem Stand wurde nicht beobachtet. Die historischen Messwerte vom 19.12.2026 gelten für die damalige Basis, nicht als aktuelle Laufzeitgarantie.
- **Windows und CI:** Die CI-Matrix ist durch Workflow-Tests und Pflichtfälle abgesichert; ein tatsächlicher Ubuntu-/Windows-Lauf mit dem aktuellen Stand ist erst nach einem Push beobachtbar.
- **Windows-Crash nicht im Code behoben:** Solange `.node-version` auf 24.15.0 steht, kann der libuv-Bug (siehe oben) einen Windows-Lauf sporadisch nativ abstürzen lassen. Beschlossen ist ein Pin ≥ 24.16.0 sowie Hard-Tests und Mutation zusätzlich auf Windows (D12); beides ist offen.
- **Windows-spezifische Pfade:** Die Parität ist über LF, Junctions, CRLF-Normalisierung und plattformgetrennte Cache-Schlüssel vorbereitet; ein aktueller Windows-Beleg für die Hard-Tests steht aus.
- **Browser/E2E:** manuell, nicht in CI; `build:ui` ist ein Build-Beleg, kein DOM-Beleg.
