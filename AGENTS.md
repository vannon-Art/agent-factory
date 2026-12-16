# AGENTS.md — Arbeitsregeln (Neuaufbau ab Batch 2, fortgeschrieben in Batch 3)

## Git und Zweig
- **Arbeitsbranch des Neuaufbaus ist `mobile-rebuild-clean`.** `sammel` und `main` bleiben unberührt; dorthin wird nicht gepusht. Jeder Batch nennt in seinem Auftrag den Branch, auf den gepusht werden darf. In Batch 3 wanderte `origin/sammel` extern von `4a5f784` auf `d1f1517` (`b4b60d4` plus Merge `d1f1517`, nur Legacy-Pfade) — nur gelesen, nicht cherry-gepickt; `origin/main` blieb `332b5d9`, `origin/mobile-rebuild-clean` stand vor den Batch-3-Commits auf `6dbb429`.
- **Vor jedem Turn und vor jeder längeren Aufgabe alle Branches prüfen:**
  `git fetch origin '+refs/heads/*:refs/remotes/origin/*' --prune` und `git ls-remote --heads origin`.
  Branches wandern regelmäßig. Nur sauber fast-forwarden oder gute, neue Commits per Cherry-Pick übernehmen; Legacy-Fixes für gelöschte Pfade werden nicht übernommen, sondern im Kontext begründet. Bei Ablehnung eines Pushes mergen, nie force-pushen.
- Kein Force-Push. Keine Commits ohne grünes Gate, nachgezogene Auditor-Doku und bestandenes Nachrichten-Gate. Kein `git push` auf `main` oder `sammel`, solange der Auftrag es nicht ausdrücklich nennt.
- Trailer wie `Generated with` oder `Co-Authored-By` sind in Commit-Nachrichten verboten.
- Der `sammel`-Fluss (`devtools/flow/git-flow.mjs`, `npm run flow:*`) stammt aus Batch 1 und ist nicht der Ablauf für `mobile-rebuild-clean`.

## Arbeitsrhythmus (jeder Turn)
1. Branch-Lage prüfen, Kontext aus `.freebuff/context/` laden (Feature-Map, Review-Hinweise, vorherige Batch-Summaries und Worklogs).
2. **6 Subagenten parallel, jeder mit 1 Scope und 6 Aufgaben.** Scopes sind disjunkt (Dateibesitz), damit niemand den anderen überschreibt; für Planen/Prüfen/Nachziehen sequenziell.
3. Jeder Bau-Subagent belegt Rot → Grün → Mutation im Worklog `.freebuff/context/batch<N>-<scope>.md` und fasst keine fremden Dateien an.
4. Lead integriert, fährt das volle Gate, lässt die Doku vom Auditor sequenziell nachziehen, committet durch die Hooks/das Nachrichten-Gate und pusht nur auf den freigegebenen Branch.
5. Turn endet mit knappem Bericht: was erledigt, was rot/grün belegt, was offen. Nächster 6er-Batch folgt.

Kontext wird aktiv lokal gespeichert: `.freebuff/context/` ist gitignored und der einzige Ort für Worklogs, Scan-Reports und offene Punkte.

## Bauweise
- **Strikt modular:** neue Produktdateien höchstens 300 physische Zeilen; `devtools/` und `tests/` höchstens 400 Zeilen. `npm run gate:loc` erzwingt diese Dateigrenzen (`.mjs`, `.js`, `.jsx`, `.css`). Funktionen höchstens 60 Zeilen sind eine Konvention, kein Gate. `devtools/legacy-loc.json` ist leer; neue Legacy-Ausnahmen gibt es nicht.
- **Physische Trennung:** `factory/` ist Produkt, `devtools/` sind Entwicklerwerkzeuge, `tests/` sind Tests. `factory/` importiert nie aus `devtools/` oder `tests/`.
- **Radikal löschen statt reparieren:** Ballast und alte Umsetzungen werden entfernt, sobald die neue Umsetzung steht; keine Parallelsysteme, keine Legacy-Importe. Batch 2 hat `factory/{lib,server,shared,web,ui,hooks,jobs,patches}`, alte Startskripte, alte Verträge, `legacy-*`-Rollen und die alte Vorlage `factory/.env.example` gelöscht.
- **Eine Skill-Engine:** `factory/skills/` ist die einzige Engine, `factory/skill/*.md` die einzige Skill-Bibliothek. Alte Skill-Pfade existieren nicht mehr; `tests/skills/one-engine.test.mjs` bewacht das.
- **Eine Erzählwahrheit:** Event-Log mit monotoner Sequenz speist HTTP, SSE und UI; die UI baut ihren Zustand aus echten Runtime-Ereignissen und Snapshots, nie aus erfundenen Daten. Job-Zustände kommen aus `payload.state`; Ereignisse mit Detailbedarf stoßen einen Snapshot-Abgleich an, kein Polling.
- **Keine blockierenden Logiken:** Autonomie ist Standard (`autonomy: 2`), normale Arbeit wartet nicht auf Freigaben. Offene oder vertragsgescheiterte Läufe werden höchstens bis Generation 3 fortgesetzt, Missionen laufen ohne Zwischenfreigabe durch ihre Stufen.
- **Lieferung ist der Hebel:** Jeder Lauf mit Dateiänderung erzeugt Patch, Bericht und Deliverable (`factory/delivery`); die UI macht daraus Beute. Angewendet wird auf ein getrenntes Ziel (`FACTORY_APPLY_DIR`, Default `factory/targets/default`, gitignored), nie auf den Agenten-Workspace; `applied`/`appliedAt`/`appliedTo` werden im Job-Deliverable persistiert (JSON, keine Schema-Migration).
- **Rollen-Schreibrecht:** Nur `editor` darf `write_file` nutzen (`WRITE_ROLES` in `factory/runtime/tools.mjs`). Andere Rollen bekommen nur `list_files`/`read_file` angeboten; ein verbotener Aufruf endet als `tool_forbidden`, ohne Dateiänderung.
- **Ehrliche Daten:** Keine erfundenen Agenten, Jobs, XP, Drops oder Screenshots. Was die API nicht liefert, ist leer oder „unbekannt“.
- **Dependencies** nur ergänzen, wenn sie echten Mehrwert haben und kein Dead-End-Risiko für die Runtime sind. Der Neubau nutzt `react`, `react-dom`, `vite` und `@vitejs/plugin-react`; `@playwright/test` und `sharp` stehen noch ungenutzt in `package.json` und sind Altlast aus Batch 1.
- Code-Kommentare deutsch, kurz, begründen das *Warum*. ESM mit voller Endung (`.mjs`), Node `>= 24.15`, eingebaute Module wo möglich (`node:sqlite`, `node:http`, `fetch`).

## Tests und Gates (nie ein stiller Grüner)
- **Rot zuerst:** Erst den scheiternden Fall schreiben und laufen lassen, dann implementieren. Worklog zeigt beide Läufe.
- **Pflichtfall je Testdatei:** Jede Testdatei exportiert `export const required = [...]` (nicht leer). Fehlt sie, ist sie leer oder fehlt eine required-ID, ist der Lauf rot. Kein Skip-Mechanismus. Die Metatests (`tests/meta/runner.test.mjs`, 19 Fälle) beweisen die roten Ausgänge.
- **Runner-Regeln:** Jeder angefragte `--scope` muss einzeln mindestens eine Testdatei treffen; doppelte Fall-IDs über Dateigrenzen sind rot; späte Registrierung nach Start von `__runAll()` ist gesperrt; ungültige `required`-Einträge und `--json`-Fehlerpfade sind getestet.
- **Kein Happy Path:** Jede Regel braucht Fehler- und Grenzfälle (ungültige Eingabe, kaputte Datei, Pfadausbruch, Timeout, Duplikat, leerer Bericht, falscher Token).
- **Mutationstests als Gate:** Jeder Testbereich liefert `tests/mutation/<scope>.json` mit echten Mutanten (exakter `find`-String, der genau einmal vorkommt, plus `replace` und `scope` = Testscope für `tests/run.mjs --scope`). Das Gate prüft vorher die unmutierte Baseline jedes Scopes; als getötet zählt nur ein Lauf mit Exit ≠ 0, lesbarem Runner-JSON und mindestens einem gescheiterten Testfall. Import-/Syntaxfehler ohne Testfälle, Timeout, fehlendes JSON oder falscher Scope sind Gate-rot. Ein überlebender Mutant ist Gate-rot; dann Tests schärfen, nicht den Mutanten entfernen. Stand Batch 3: 42 Testdateien, 471 Fälle, 12 Manifeste mit 195 Mutanten, alle getötet.
- **Test-API:** `tests/helpers/harness.mjs` (`test`, `eq`, `ok`, `notOk`, `includes`, `throws`, `rejects`, `match`); Lauf `node tests/run.mjs [--scope <name>]... [--json] [--timeout <ms>] [--tests-dir <dir>]`.
- **Pflichtbefehle vor jedem Commit:** `npm test`, `npm run gate:loc`, `npm run gate:mutation`, `npm run build:ui`. Details: [`docs/TESTGATE.md`](docs/TESTGATE.md).

## Nachrichten-, Commit- und Geheimnis-Gate
- Kopf: ein vollständiger Satz (Großbuchstabe, mindestens drei Wörter, Satzzeichen, höchstens 72 Zeichen). Keine Prefixe wie `feat:` oder `fix:`.
- Nach dem Kopf genau eine Leerzeile; Rumpf mit mindestens 100 Wörtern, Zeilen unter 100 Zeichen, vollständigen Sätzen und Bildsprache („wie ein …“, „bildlich …“, „als ob“).
- Der Rumpf erklärt jede Änderung: was, warum, Beleg. Merge-Bodies sind das Dev-Tagebuch (Schritte mit Hash, Kopf, Body, Begründung, Dateiliste).
- `commit-gate.mjs` blockt Geheimnisse im Index: `.env`, `.env.*` (außer `.env.example`), `keys.env`, `factory/secrets/**`; über den Basisnamen `.env` ist auch `factory/.env` blockiert. `.gitignore` deckt `.env`, `factory/.env`, `factory/.env.*` und `factory/keys.env` ab.
- Vorlage ist `factory/keys.example`; die alte `factory/.env.example` ist gelöscht.
- Hooks: `.githooks/` (`pre-commit` = Geheimnis-Gate, `commit-msg` = Nachrichten-Gate, `pre-push` = Geheimnis-Gate, Nachrichten-Range, `main`-Regel, Syntaxcheck geänderter `.mjs/.js`). Aktivieren mit `npm run hooks:install`; `package.json` hat derzeit kein `prepare`-Skript, das dies automatisch tut.

## Dokumentation
- Der Baum startet ohne Doku. **Vor jedem Push zieht ein Auditor-Agent die Doku sequenziell nach** (README, AGENTS, Architektur, Testgate) — nur aus geprüftem Stand, keine unbelegten Zahlen.
- **README-Stil:** vom `sammel`-Zweig übernehmen und verbessern (Novelle „The Factory: Ein illustrierter Vorfallbericht“, redaktioneller Hinweis, Besetzung, Kapitel mit Figurenstimmen, „Was wir nachweisen können / Was wir nicht behaupten“, Anhänge). Wahrheit vor Fiktion; Abschnitt „Was wir nicht behaupten“ ist Pflicht.

## Keys und Rotation
- Eine Keys-Datei für alle Anbieter. Lookup-Reihenfolge: `FACTORY_KEYS_FILE` (Override, relativ zum Projektroot oder absolut) → `factory/keys.env` → `factory/.env` → `.env` im Projektroot → Default `factory/keys.env` (fehlt sie, keine Keys). Prozess-Env schlägt die Datei. Jede Abfrage liest frisch.
- Das tatsächliche Format der lokalen `factory/.env` (nur strukturell geprüft: 76 Kommentare, 30 Leerzeilen, 27 schlichte `NAME=wert`-Zeilen, 27 eindeutige Namen, keine Sonderformen) wird vollständig gelesen; die frühere Abweichung war der fehlende Lookup-Pfad, nicht das Format.
- Parser-Härtung (Batch 3): BOM, CRLF, `export NAME=wert`, Leerzeichen um Name/`=`, unquoted Komma-Listen, doppelte Namen, Zeilenfortsetzung mit `\` am Zeilenende (Kommentarzeilen werden nicht fortgesetzt, Startzeile in Fehlern), Inline-Kommentar bei unquoted nur über Leerzeichen + `#` (`a#b` bleibt Wert), Quotes mit Trailing-Leerzeichen/`#`-Kommentar (sonst Fehler). `KEY: wert` bleibt streng ein Fehler und tolerant Freitext; unbekannte Feldnamen bleiben erhalten; explizite Zeilen haben Vorrang vor Freitext-Pools.
- Key-Dateien dürfen Notizformat haben: `readKeysFile` liest tolerant (`loose: true`). Zeilen mit `=` werden streng geparst (ungültige Namen oder offene Anführungszeichen werfen, ohne Inhalte zu wiederholen); Zeilen ohne `=` gelten als Freitext und werden nur auf bekannte Präfixe aus `DUMP_PREFIXES` durchsucht (mindestens 12 Zeichen, höchstens 10 pro Pool, keine Duplikate). Freitext ohne bekannten Präfix bleibt folgenlos — auch ein einzelner Name wie `OPENROUTER_API_KEY` ohne `=`. `parseKeys(text)` bleibt streng als Default und verlangt in jeder Zeile `NAME=wert`.
- Vorlage `factory/keys.example`. Keys- und `.env`-Dateien niemals lesen, ausgeben, loggen, kopieren oder committen; sichtbar sind nur Name, Quelle, Anzahl. Tests nutzen ausschließlich Temp-Dateien oder injizierte Werte; die vorhandene lokale `factory/.env` wird nie in Tests geöffnet. Echte Läufe nutzen die Runtime (Lookup) und berichten nur Metadaten (Provider-ID, Modell, Key-Slot-Namen, Versuche, Status).
- `FACTORY_AUTH_TOKEN` schützt die HTTP-API (Bearer oder `x-factory-token`; exponierter Host ohne Token startet nicht). Er ist kein Provider-Key und gehört ebenfalls nicht in den Index.
- Anbieterwahl: `factory/providers/index.json`, Overrides `FACTORY_PROVIDER` und `FACTORY_MODEL`; Anbieter mit leerer `keyEnv` sind lokale Anbieter ohne Key. Leere oder Whitespace-Werte gelten nicht als Key. `resolveProvider` liefert eine geordnete Kandidatenliste `keys: [{apiKey, keyName}]` über alle `keyEnv`-Slots (inkl. `_2`/`CCR`); der Turn rotiert nur bei `key_rejected` (401/403) oder `provider_unavailable` mit Status 429 oder ≥ 500, nicht bei Netz/Timeout/anderen 4xx/Vertragsfehlern. `provider.resolved` und `result.provider`/`result.attempts` tragen nur Slot-Namen, Codes und Status, nie Key-Werte; 401/403 geben keinen Upstream-Body wieder, 429/5xx redigieren vor dem Kürzen auf 200 Zeichen den gesendeten Key.

## Missionen, CLI und Apply-Ziel
- `npm run mission -- --goal "<Ziel>"` (`factory/cli/mission.mjs`) startet eine Mission ohne HTTP-Server, arbeitet die sieben Stufen sequenziell ab und gibt optional mit `--apply` das Deliverable in das getrennte Ziel frei. Optionen: `--workspace`, `--target`, `--data-dir`, `--provider`, `--model`, `--apply`, `--json`, `--max-ticks`, `--help`; Exit 0 nur bei `ok`, 1 bei Fehler/nicht ok, 2 bei Argumentfehlern. Ein HTTP-Missions-Endpunkt und ein UI-Missionsknopf existieren noch nicht.
- Das Ziel wird über `FACTORY_APPLY_DIR` (relativ zu root oder absolut) oder `--target`/`applyDir` gesetzt, Default `factory/targets/default` (gitignored). `applyDeliverable` schreibt nie in den Agenten-Workspace, prüft `already_applied`/`apply_target_missing` und verweigert gleiche, verschachtelte oder über Symlinks verbundene Ziele (`apply_target_invalid`). Für Änderungen an bestehenden Dateien muss das Ziel denselben Basisstand enthalten wie der Agenten-Workspace vor dem Turn; neue Dateien funktionieren auch in einem leeren Zielverzeichnis.
