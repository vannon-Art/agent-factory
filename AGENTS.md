# AGENTS.md — Arbeitsregeln (Neuaufbau ab Batch 1)

## Git und Zweig
- **HEAD ist immer `sammel`** (aktiv und am weitesten). `main` ist ein eingefrorener Snapshot; dort wird nicht gearbeitet.
- **Vor jedem Turn und vor jeder laengeren Aufgabe alle Branches pruefen:**
  `git fetch origin '+refs/heads/*:refs/remotes/origin/*' --prune` und `git ls-remote --heads origin`.
  Branches wandern regelmaessig; nur sauber fast-forwarden oder gute Commits uebernehmen, nie blind zuruecksetzen. Vor dem Push erneut fetchen; bei Ablehnung mergen, nicht force-pushen.
- Kein Force-Push. Keine Commits ohne gruenes Gate. Kein `git push` auf `main`.
- Trailer wie `Generated with` oder `Co-Authored-By` sind verboten.

## Arbeitsrhythmus (jeder Turn)
1. Branch-Lage pruefen, Kontext aus `.freebuff/context/` laden (Worklogs, Feature-Map, Review-Hinweise).
2. **6 Subagenten parallel, jeder mit 1 Scope und 6 Aufgaben.** Scopes sind disjunkt (Dateibesitz), damit niemand den anderen ueberschreibt.
3. Jeder Subagent belegt Rot -> Gruen -> Mutation im Worklog `.freebuff/context/batch<N>-<scope>.md`.
4. Lead integriert, faehrt das volle Gate, laesst die Doku vom Auditor nachziehen, committet durch das Nachrichten-Gate und pusht.
5. Turn endet mit knapper Liste: was erledigt, was rot/gruen belegt, was offen. Naechster 6er-Batch folgt im naechsten Turn.

Kontext wird aktiv lokal gespeichert: `.freebuff/context/` ist gitignored und der einzige Ort fuer Worklogs, Scan-Reports und offene Punkte.

## Bauweise
- **Strikt modular:** neue Produktdateien hoechstens 300 physische Zeilen, Funktionen hoechstens 60 Zeilen; `devtools/` und `tests/` hoechstens 400 Zeilen. `npm run gate:loc` erzwingt den Cap; Legacy-Dateien stehen in `devtools/legacy-loc.json` und duerfen nur schrumpfen.
- **Physische Trennung:** `factory/` ist Produkt, `devtools/` sind Entwicklerwerkzeuge, `tests/` sind Tests. `factory/` importiert nie aus `devtools/` oder `tests/`.
- **Radikal loeschen statt reparieren:** Ballast und alte Umsetzungen werden entfernt, sobald die neue Umsetzung steht. Keine Parallelsysteme auf Dauer.
- **Eine Skill-Engine:** `factory/skills/` ist die einzige Engine; die Bibliothek `factory/skill/*.md` ist die einzige Skill-Quelle. Alte Skill-Pfade in `factory/lib/skills/**` werden im Runtime-Batch entfernt.
- **Keine blockierenden Logiken:** Autonomie ist Standard (`autonomy: 2` in `factory/config.json`, Default 2). Normale Arbeit wartet nicht auf Freigaben; Eskalation nur bei echtem Konflikt.
- **Lieferung ist der Hebel:** Die Factory liefert einen anwendbaren Patch mit Bericht (`factory/delivery`); die UI macht daraus Live-RPG-Beute (Quest, Beute, XP aus echten Runtime-Daten).
- **Ehrliche Daten:** Keine erfundenen Agenten, Jobs, XP, Drops oder Screenshots. Was die API nicht liefert, ist leer oder „unbekannt“.
- **Dependencies** nur ergaenzen, wenn sie echten Mehrwert haben und kein Dead-End-Risiko fuer die Runtime sind (kein Framework-Zoo, keine ungepinnten CDN-Versionen).
- Code-Kommentare deutsch, kurz, begruenden das *Warum*. ESM mit voller Endung (`.mjs`).

## Tests und Gates (nie ein stiller Gruener)
- **Rot zuerst:** Erst den scheiternden Fall schreiben und laufen lassen, dann implementieren. Worklog zeigt beide Laeufe.
- **Pflichtfall je Testdatei:** Jede Testdatei exportiert `export const required = [...]` (nicht leer). Fehlt sie, ist sie leer oder fehlt eine required-ID, ist der Lauf rot. Kein Skip-Mechanismus.
- **Kein Happy Path:** Jede Regel braucht Fehler- und Grenzfaelle (ungueltige Eingabe, kaputte Datei, Pfadausbruch, Timeout, Duplikat, leerer Bericht).
- **Mutationstests als Gate:** Jeder neue Testbereich liefert `tests/mutation/<scope>.json` mit echten Mutanten (exakter `find`-String, der genau einmal vorkommt, plus `replace` und `scope`). Ein ueberlebender Mutant ist Gate-rot; dann Tests schaerfen, nicht den Mutanten entfernen.
- **Test-API:** `tests/helpers/harness.mjs` (`test`, `eq`, `ok`, `notOk`, `includes`, `throws`, `rejects`, `match`); Lauf `node tests/run.mjs [--scope <name>]`.
- **Pflichtbefehle vor jedem Commit:** `npm test`, `npm run gate:loc`, `npm run gate:mutation`. Details: `docs/TESTGATE.md`.

## Nachrichten- und Commit-Gate
- Kopf: ein vollstaendiger Satz (Grossbuchstabe, mindestens drei Woerter, Satzzeichen, hoechstens 72 Zeichen). Keine Prefixe wie `feat:` oder `fix:`.
- Nach dem Kopf genau eine Leerzeile; Rumpf mit mindestens 100 Woertern, Zeilen unter 100 Zeichen, vollstaendigen Saetzen und Bildsprache („wie ein …“, „bildlich …“, „als ob“).
- Der Rumpf erklaert jede Aenderung: was, warum, Beleg. Merge-Bodies sind das Dev-Tagebuch (Schritte mit Hash, Kopf, Body, Begruendung, Dateiliste).
- Hooks: `.githooks/` (`pre-commit` = Commit-Gate, `commit-msg` = Nachrichten-Gate, `pre-push` = Gates + Sammelzweig-Regel + Syntaxcheck). Aktivieren mit `npm run hooks:install`.

## Dokumentation
- Der Baum startet ohne Doku. **Vor jedem Push zieht ein Auditor-Agent die Doku sequenziell nach** (README, AGENTS, Architektur, Testgate) — nur aus geprueftem Stand, keine unbelegten Zahlen.
- **README-Stil:** vom `sammel`-Zweig uebernehmen und verbessern (Novelle „The Factory: Ein illustrierter Vorfallbericht“, redaktioneller Hinweis, Besetzung, Kapitel mit Figurenstimmen, „Was wir nachweisen koennen / Was wir nicht behaupten“, Anhaenge). Wahrheit vor Fiktion; Abschnitt „Was wir nicht behaupten“ ist Pflicht.

## Keys
- Eine Keys-Datei fuer alle Anbieter: `factory/keys.env`, Fallback `.env` im Projektroot, Override `FACTORY_KEYS_FILE`. Prozess-Env schlaegt die Datei.
- Vorlage `factory/keys.example`. Keys nie loggen, nie in Commits, nie in Antworten; sichtbar sind nur Name, Quelle, Anzahl.
