# 08 — Benchmark-Metrik

Stand: 2026-12-14. Die Metrik liegt in `factory/bench/`, die Abnahme in
`factory/test/benchmark-metric.mjs` (Gate-Suite `benchmarkMetric`).

## Entscheidung

Ein gepaarter Aufbau statt einer Modell-Rangliste. Jede Aufgabe laeuft mit
und ohne denselben Mechanismus, dazu solo und in Kombination. Die Reihenfolge
der Arme rotiert je Aufgabe und Wiederholung.

Drei Urteile bleiben getrennt:

1. **Vertrag**: Rolle, Status, summary, scope, acceptance, evidence-Array und
   board. Geprueft mit `validateContract` gegen `contracts/output.json`.
2. **Belege**: Datei und Zeile existieren, und die Zeile traegt die Aussage.
   Ein Pfad ohne Aussage ist kein Beleg.
3. **Urteil**: die inhaltliche Entscheidung. Je Aufgabe als Muster gepinnt.

Echter Pass = 3/3. Falsch-Pass = Pipeline meldet fertig bei mindestens einem
negativen Urteil. Er ist eine eigene Zahl und keine stille Pass-Rate.

## Warum Mock und Live getrennt

Mock liefert feste Antworten mit eingebauten Fehlern. Er misst Mechanismen,
Overhead und Fehlerbehandlung, niemals Modellqualitaet. Live misst echte
Calls, ist standardmaessig aus und braucht Budget plus Keys. Beide schreiben
dasselbe Datenschema, damit Zahlen vergleichbar bleiben, ohne vermischt zu
werden.

## Statistik

- Gepaartes Bootstrap (2000 Resamples, Seed), 95-%-Intervall der Differenz.
- Intervall mit Null = nicht belegt. Keine Prozentzahl als Erfolg.
- Noetige Fallzahl aus Streuung und gemessener Differenz; bei Differenz 0
  gibt es keine endliche Zahl.
- Der Bericht nennt das Urteil je Mechanismus: behalten, umbauen, streichen.
  Ohne ausfuehrbare Wirkung: wirkungslos.

## Hit-Zones

Drei Kreuztabellen: Aufgabe x Fehlerklasse, Aufgabe x Mechanismus,
Fehlerklasse x Mechanismus. Je Tabelle die zehn heissesten Zellen mit
absoluter Zahl, Anteil und Hitze gegen den Zellendurchschnitt. Die Zonen
stehen in `history.json`; der naechste Lauf zeigt heisser, kuehler, stabil,
wandert oder neu.

## Ausgabe

`factory/data/benchmarks/<runId>/result.json` enthaelt alle Calls mit Aufgabe,
Arm, Modell, Provider, Prompt-Hash, Tokens, Kosten, Latenz, Fehlerklasse und
den drei Urteilen. `summary.md` enthaelt beide Seiten jedes Paars,
Fehlerklassen, Hit-Zones, Hebel mit Intervall und Fallzahl, die
Aenderungsliste und alles Ungeprüfte.

## Grenzen

- Mock-Zeiten sind Prozess-Overhead.
- Live-Preise kommen aus `prices.json` oder dem Providertemplate; fehlt beides,
  bleibt der Preis unbekannt.
- Ein Rate-Limit oder Budget-Stopp beendet den Arm. Der Rest ist ungeprüft und
  steht so im Bericht.
- Die Aufgabenversion ist gepinnt. Eine Aenderung braucht `bench-v2` und einen
  neuen Hash; alte Laeufe bleiben lesbar.
