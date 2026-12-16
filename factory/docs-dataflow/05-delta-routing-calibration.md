# Slice 5 — Delta: Stand aus dem Worktree nachgezogen (Routing-Kalibrierung + Messhistorie)

> Historische Bestandsaufnahme (datierter Snapshot). Pfade, Zahlen und Befunde sind Momentaufnahmen und werden nicht als Gegenwartsdoku gepflegt; die Systemübersicht steht in [docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md).

Anlass: Der Arbeitsbaum `C:\Users\vanno\.freebuff\worktrees\4fbb5156\…\Factory_PreRelease`
(Branch `freebuff/zip-entpacken-und-projekt-inventarisieren`, HEAD `b35b1f3`) enthielt
einen neueren Stand als das entpackte Arbeitsverzeichnis. Dieser Stand ist jetzt
übernommen. Die Inventar-Dokumente 01–04 beschreiben damit den aktuellen Code.

## 1. Diff, der übernommen wurde

Quelle → Ziel, alle Änderungen sind rein additiv (Router zusätzlich umgestellt):

| Datei | Änderung |
|---|---|
| `lib/db/ddl/core.mjs` | +18: Tabelle `routing_key_events` (append-only Messhistorie je Key, zwei Indizes) |
| `lib/db/layers.mjs` | +1: `routing_key_events` in der Tabellen-Schichtliste |
| `lib/router.mjs` | +30/−10: nutzt `routing/calibration.mjs` (`onSuccess/onBrake/onError/snapshotFor`) und `routing/timeline.mjs` (`recordKeyEvent/keyTimeline`), Snapshot trägt `limit/safeRpm/phase/confidence` |
| `lib/routing/keystore.mjs` | +36/−2: `startFor()` — `FACTORY_RPM_LIMIT` ist Deckel, nicht Startwert; `clearKeyTimeline(providerId)` beim Key-Reload |
| `lib/routing/metrics.mjs` | +51: `routingSavings()`, `routingStability()` — beide über alle Stores (`mapStores`), `null` statt erfundener Verfügbarkeit |
| `test/rpm-calibration.mjs` | neu (100 Z.): Start/Bremse/Abstand/Marge/Persistenz/Timeline/Snapshot |
| `test/suites.mjs`, `package.json` | nachgetragen: Suite `rpmCalibration` + `npm run test:rpm-calibration` |

`lib/routing/calibration.mjs` (149 Z.) und `lib/routing/timeline.mjs` (69 Z.) lagen
bereits im Arbeitsverzeichnis; der Router hat sie vorher nur nicht benutzt.

## 2. Warum das für diese Analyse zählt

Hier ist zum ersten Mal im Bestand das Muster **sauber getrennt**, das Slice 1 als
fehlend beschreibt:

- `routing`-Zeile = **was der Router jetzt glaubt** (aktueller Zustand, mutabel).
- `routing_key_events` = **wie er dahin kam** (Verlauf, nur INSERT, gelesen per
  `keyTimeline(keyId)`).

Damit existiert genau die Zweiteilung „State + Historie“, die für Missionen,
Artefakte und Übergaben fehlt. Statt ein neues Versionierungssystem zu erfinden, ist
dieses Paar der Referenzfall, den die Mission-Seite nachziehen sollte.

Grenzen des Musters, ehrlich benannt:

- **Pruning statt Unveränderlichkeit:** `recordKeyEvent` löscht je Key alles außer den
  letzten `MAX_ROWS_PER_KEY = 200` Zeilen. Kein Trigger, kein UNIQUE — append-only ist
  wieder Konvention (`timeline.mjs`).
- **Kein Hash, kein Vorgängerzeiger:** Zeilen sind nicht verkettet, eine gelöschte
  Zeile fällt nicht auf.
- **Kein Schema-Versionsfeld** an der Tabelle (wie überall: `meta.schema='1'` fix).
- **Key-Identität ist positionsbasiert** (`provider#i`). Deshalb löscht
  `clearKeyTimeline(providerId)` beim Key-Reload die Historie — korrekt, weil die
  Zuordnung danach falsch wäre, aber die Vergangenheit verschwindet still.
- **Keine FK** auf Provider/Konfiguration; die Tabelle hängt an keinem Lifecycle.

Für die Bewertung ändert das nichts an der Kernlücke aus Slice 1 (kein Payload-Hash,
kein OCC außerhalb `jobs.state`, keine Provenienzkette), es zeigt aber, dass die
Bausteine im Haus bekannt sind.

## 3. Testbelege (tatsächlich gelaufen, 13.12.2026)

| Befehl | Ergebnis |
|---|---|
| `node factory/test/rpm-calibration.mjs` | 17/17 PASS, Exit 0 („RPM-Kalibrierung gruen") |
| `node factory/test/routing-db.mjs` | grün |
| `node factory/test/key-pool.mjs` | grün |
| `node factory/test/routing-metrics.mjs` | grün |
| `node factory/test/rpm-window.mjs` | **3 FAIL**, Exit 0 |

`rpm-window.mjs` schlägt fehl: `rpm.cap_exit_3`, `rpm.cap_reason`, `rpm.cap_binds`
(Wartezeit 297 s gegen `capMs: 250`). **Der Fehler ist nicht durch die Übernahme
entstanden:** dieselbe Datei im Worktree direkt ausgeführt liefert dieselben 3 FAILs.
Ursache ist ein echter Konflikt zwischen den beiden Ständen: die Kalibrierung startet
jeden Key bei `START_RPM = 5`, der Test erwartet die alte feste Grenze und ein sofort
greifendes Cap.

Das gehört dem Routing-Strang, nicht diesem hier. Der Test darf nicht weichgeklopft
werden — die richtige Korrektur ist, `rpm-window.mjs` mit ausdrücklichem
`FACTORY_RPM_LIMIT` bzw. vorgesetztem `learnedLimit` zu fahren, damit er die
Fensterlogik prüft und nicht die Kalibrierung. Bis dahin gilt: **`npm test` ist an
dieser Stelle rot, unabhängig von dieser Arbeit.**

## 4. Folge für die Inventar-Dokumente

- `01-db-versioning.md` → Gap 1 („Immutabilität ist Fassade"): `routing_key_events`
  ist der Gegenbeleg für das *Muster*, nicht für die Erzwingung.
- `03-handover-contracts.md` → Hinweis zu `lib/routing/*`: dort entsteht jetzt
  Mess-Provenienz (Zeitpunkt, rpm, brake/safe/margin, Status je Key), aber keine
  Übergabe-Provenienz. Die Aussage „keine Provenienz" gilt für Übergaben weiter.
