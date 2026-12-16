# Benchmark-Metrik

Dauerhaftes Messverfahren, kein Einmal-Skript. Es vergleicht Mechanismen
gepaart: dieselbe Aufgabe, dasselbe Modell, derselbe Prompt bis auf den einen
Eingriff. Jeder Modell-Call wird als Datensatz gespeichert.

## Schnellstart

```bash
npm run bench:metric -- --runs 3
npm run bench:metric -- --tasks wrong-judgment,empty-evidence --arms baseline,solo:contract,solo:evidence
npm run bench:metric -- --list
npm run test:benchmark
```

Mock ist Standard: kein Netz, keine Keys, feste Antworten mit eingebauten
Fehlern. Ergebnisse liegen unter `factory/data/benchmarks/<runId>/`:
`result.json` (alle Calls) und `summary.md` (lesbar). `history.json` sammelt
die Hit-Zones der letzten 20 Laeufe.

## Live

Standard aus. Start nur mit Deckel:

```bash
npm run bench:metric:live -- --budget-usd 2 --runs 2 --max-calls 20 \
  --provider nvidia --model <modell-id>
```

Der Wert `--max-calls 20` oben ist der Config-Default und deckt nur einen
Teil des Satzes ab. Ein Live-Vollauf ueber alle 17 Aufgaben braucht
`--max-calls` in Hoehe von Aufgaben × Wiederholungen × maximale Versuche
je Aufgabe (`17 × <runs> × 2`; Retry-Arme versuchen eine Aufgabe bis zu
zweimal, Cache-Treffer zaehlen nicht als Call). Mit `--runs 3`
(Config-Default) sind das 102 Calls je Arm als Obergrenze, mit `--runs 4`
entsprechend 136. Bleibt der Default 20 stehen, stoppt jeder Arm nach
20 Calls vorzeitig — mitten in der Aufgabenliste, `long-context` wird
dann nie erreicht. Fuer einen kleineren Ausschnitt `--tasks` setzen.

Keys kommen ausschliesslich aus der Umgebung (`NVIDIA_API_KEY` usw.). Der
Aufruf schreibt weder Key noch Authorization-Header in Logs oder Ergebnisse.
Preise: `prices.json` (USD pro Million Input-/Output-Tokens). Fehlt ein Preis,
bleibt `USD` unbekannt; der Call-Deckel gilt weiter.

Ein Rate-Limit stoppt den Arm. Ein Budget-Stopp stoppt den Arm. Beides steht
als Ergebnis im Bericht, nicht als umgangener Fehler.

## Runtime-Konfigurationsvergleich

Der Vollruntime-Vergleich startet fuer jeden Messpunkt einen frischen Daemon,
seedet denselben gewichteten Session-Kontext und fuehrt denselben Job durch
Orchestrator, Promptbau, Router, Provider, Werkzeug und Contract-Gate:

```bash
npm run benchmark:runtime
npm run benchmark:runtime -- --runs 5 --provider nvidia --model <modell-id>
```

Der erste Kandidat isoliert genau einen Hebel: `sessionContextBytes` sinkt
von 16.000 auf 8.192 Bytes. Prompt-Tiers, globale Kontextgrenze, Kompressions-
stufen, Notizbewertung, Atomizer und Messlimits bleiben unveraendert. Der
Befehl vergleicht `baseline` und `candidate` in alternierter Reihenfolge. Jeder Call wird mit
Provider-Usage (Input-/Output-Tokens, Prompt-Bytes), Laufzeit, Stage-Events,
Werkzeugfolge und einem unabhaengigen Qualitaetsurteil protokolliert.
Ein Kandidat gilt nicht als Verbesserung, wenn Sentinel, Kind-Job, Contract,
erwarteter Werkzeugaufruf oder Delegations-Gate scheitern. Der Bericht liegt
unter `factory/data/benchmarks/runtime/` samt JSON-Rohdaten. `history.json`
vergleicht die letzten 50 Runs, `calibration.jsonl` protokolliert geaenderte
Parameter, Trendrichtung und den naechsten sicheren Kalibrierungsschritt.

Profile werden mit `FACTORY_OPTIMIZATION_PROFILE=baseline|candidate`
ausgewaehlt. `baseline` ist initial aktiv. `candidate` ist ein
Messvorschlag, keine ungepruefte Produktionsfreigabe. Erst nach wiederholten
Live-Laeufen mit stabiler Qualitaet soll `activeProfile` in
`factory/config.json` umgestellt werden.

## Aufbau

- `tasks.mjs`: eingefrorener Satz v1, 17 Aufgaben, Versionshash.
- `mechanisms.mjs`: Contract, Evidenz, Retry, Dedupe, Kontext, Relation,
  Gewichte; Baseline, Solo-Arme, Gate-Kombination, Alle-Arme.
- `judge.mjs`: drei getrennte Urteile (Vertrag, Belege, inhaltliches Urteil).
- `errors.mjs`: elf feste Fehlerklassen mit Reparierbarkeit.
- `pipeline.mjs`: ein Arm auf einer Aufgabe; Retry nur bei erkannter
  reparierbarer Klasse; Dedupe cached nur echte Pässe; jeder Call ein Datensatz.
- `stats.mjs`: gepaartes Bootstrap, Wilson, noetige Fallzahl.
- `report.mjs`: Fehlerklassen, Hit-Zones, Hebel, Aenderungsliste.
- `live.mjs`: Provider-Call mit Usage und Preis, ohne Secret-Ausgabe.

## Regeln

- Echter Pass = alle drei Urteile positiv.
- Falsch-Pass = Pipeline meldet fertig, mindestens ein Urteil negativ. Wird
  getrennt gezaehlt, nie in der Pass-Rate versteckt.
- Ein Intervall, das die Null enthaelt, ist nicht belegt.
- Reicht die Fallzahl nicht, nennt der Bericht die noetige Zahl.
- Mock-Zeiten sind Prozess-Overhead, keine Modelllatenz.
- `weights` ist in diesem Ein-Modell-Lauf wirkungslos und wird so markiert.

## Grenzen

- Mock misst Mechanismen und Fehlerbehandlung, nie Modellqualitaet.
- Live braucht Budget und Keys; ohne beides startet nichts.
- Die Preistabelle ist manuell. Ein fehlender Preis bleibt unbekannt.
- Ein Budget-Deckel wird vor jeder Aufgabe geprueft. Ein laufender Retry kann
  ihn um einen Call ueberschreiten; danach stoppt der Arm.
