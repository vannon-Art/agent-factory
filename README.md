# The Factory: Ein illustrierter Vorfallbericht

**Agent Factory · Pre-Release `0.0.1-alpha` · Neuaufbau, Batch 1 (Fundament)**  
*Eine Novelle über eine Agentenwerkstatt, die ihren alten Bausschutt selbst wegräumt — und über Figuren, die jede Behauptung so lange zerlegen, bis ein Prüfbefehl übrig bleibt.*

> **Redaktioneller Hinweis.** Erzähler, Dialoge und Kapitelrahmen sind erfundene Rahmung. Die Figuren, ihre Rollen, Akzente und zitierten Sätze stammen aus `factory/ui/cast.js` und `factory/web/neu/character-lore.mjs`. Jede technische Aussage ist Stand **16.12.2026** und im Baum belegbar; Zahlen stehen nur dort, wo ein Lauf sie in dieser Runde ausgegeben hat. Diese Ausgabe beginnt bewusst ohne Bilder: Der alte Beweis- und Doku-Ballast (`docs/`, `INVENTAR.csv`, 123 Evidence-Dateien) wurde in Batch 1 gelöscht. Die Spiel-Assets liegen weiter unter `factory/ui/` und werden in den UI-Batches neu angebunden.

**Inhalt:** [Bevor die Vorstellung beginnt](#bevor-die-vorstellung-beginnt) · [Besetzung](#besetzung) · [01 Das Baufeld](#kapitel-01--das-baufeld) · [02 Das Fundament](#kapitel-02--das-fundament) · [03 Die Werkzeuge](#kapitel-03--die-werkzeuge) · [04 Die Prüfung](#kapitel-04--die-prüfung) · [05 Die Erkenntnis](#kapitel-05--die-erkenntnis) · [Anhänge](#anhang-a--befehle)

## Bevor die Vorstellung beginnt

**Voraussetzungen:** Node.js `>= 24.15.0` und npm. Zur Laufzeit tragen nur React 19 und React DOM die Oberfläche; Vite 8 baut sie.

```sh
npm ci
npm test            # 16 Testdateien, 180 Faelle, Pflichtfaelle
npm run gate        # Tests + LOC-Cap + Mutations-Gate
npm run build:ui    # baut factory/ui-dist (nicht mehr im Index)
npm start           # startet den Legacy-Daemon auf http://127.0.0.1:7717
```

**Keys-Datei.** Es gibt genau eine Logik für alle Anbieter: `factory/keys.env`. Fehlt sie, liest das Fundament ein `.env` im Projektroot; ein anderer Pfad geht ueber `FACTORY_KEYS_FILE`. Prozess-Umgebungsvariablen schlagen die Datei. Jede Abfrage liest frisch, eine Rotation wirkt ohne Neustart. Nach aussen gehen nur Metadaten (Name, Quelle, Anzahl), niemals Werte. Vorlage: `factory/keys.example`. Keys werden nie committet (`.gitignore` deckt `.env`, `.env.*` und `factory/keys.env` ab).

**Der Stand in einem Satz.** Batch 1 hat das Baufeld geraeumt und das Fundament gelegt: `factory/core`, `factory/skills` und `factory/delivery` sind neu, getestet und mit Pflichtfaellen plus Mutations-Gate belegt. `factory/lib`, `factory/server`, `factory/web`, `factory/ui`, `factory/shared` und `factory/roles` stehen noch als **Legacy** im Baum und werden in den naechsten Batches Feature fuer Feature ersetzt und geloescht — nicht repariert.

## Besetzung

Fuenf Kernfiguren, fuenf Zustaendigkeiten, kein gemeinsames Interesse. Die Zitate sind aus `factory/web/neu/character-lore.mjs` uebernommen, die Akzente aus `factory/ui/cast.js`.

| Figur | Rolle · Akzent | Stimme |
|---|---|---|
| **SHINON** | Orchestrierung · `orchestrator` · Mint `#6ef7c8` | „Ich verteile keine Arbeit. Ich verteile Verantwortung.“ |
| **VANNON** | Betreiber · `main` · Pfirsich `#ffae82` | „Ein Beleg ist kein Papier. Ein Beleg ist etwas, das noch steht.“ |
| **LHYTARIA** | Praezise Aenderungen · `editor` · Lavendel `#c29bff` | „Huebsch ist kein Kriterium.“ |
| **LILLITH** | Adversariales Review · `evil-twin` · Pink `#ff5cae` | „Wer alles prueft, prueft am Ende nichts.“ — sie findet trotzdem den Fehler. |
| **JENOVA** | Unabhaengiger Belegabgleich · `crosscheck` · Himmelblau `#78c8ff` | „Zwei Blicke, ein Befund. Ein Blick ist eine Meinung.“ |

Die Zeichen der Redaktion sind geblieben: `▸` Mission, `⇢` Delegation, `│` Schnitt, `!` Review, `≡` Evidenz, `↯` Eskalation.

## Kapitel 01 · Das Baufeld

**ERZÄHLER**

Die Werkstatt war beeindruckend. 1.205 getrackte Dateien, 183 Testdateien mit 45.372 Zeilen, 140 npm-Skripte, 3.207 Pflichtfall-Namen, dazu eine 139 KB grosse Inventarliste und ein gebautes UI-Bundle im Git-Index.

Eine bemerkenswert umfangreiche Werkstatt.

> **⇢ SHINON · ORCHESTRIERUNG**
>
> „Umfang ist kein Verdienst. Das ist ein Lagerbestand.“

**! LILLITH · REVIEW**

„Und die Haelfte davon ruft niemand auf. Der Testapparat ist groesser als manche Produkte, die er prueft.“

**≡ JENOVA · CROSSCHECKING**

„Zwei Laeufe, ein Befund: Der Bereich `docs` war rot, weil der LOC-Ratchet und ein leerer Catch klemmten. Der Rest war gruen und schwer. Beides ist wahr.“

**ERZÄHLER**

Batch 1 hat deshalb nicht repariert, sondern geraeumt und neu angefangen. Geloescht wurden: die alte Doku samt `docs/evidence` und Bildbeilagen, `README.md`, `AGENTS.md`, `CHANGELOG.md`, `CONTRIBUTING.md`, `ROADMAP.md`, `INVENTAR.*`, die alte Testkette (`factory/test/`), die alten Werkzeuge (`factory/tools/`, `factory/metrics/`), Benchmarks (`factory/bench/`, Benchmark-Skripte), `.github/agents`, `.github/skills`, das eingecheckte `factory/ui-dist/` und die alten Unter-READMEs. Erhalten blieben `LICENSE`, `THIRD-PARTY.md`, die Skill-Bibliothek `factory/skill/*.md`, Rollen, Contracts, Providerprofile und die Legacy-Runtime — als Altlast, die in den naechsten Runden zerlegt wird.

## Kapitel 02 · Das Fundament

**ERZÄHLER**

Was in Batch 1 neu steht, ist klein genug zum Lesen und streng genug zum Pruefen. Jedes Modul bleibt unter 300 Zeilen.

> **│ LHYTARIA · EDITOR**
>
> „Eine Datei, eine Zustaendigkeit. Wenn ich scrollen muss, um die Aufgabe zu finden, ist es keine Datei, sondern ein Zimmer.“

**1. Zugang und Konfiguration** — `factory/core/keys.mjs` und `factory/core/config.mjs`
- Eine Keys-Datei, Default `factory/keys.env`, Fallback `.env` im Root, Override `FACTORY_KEYS_FILE`. Der Parser kennt Kommentare, Anfuehrungszeichen, `export`, Komma-Listen und Mehrfach-Keys; eine kaputte Zeile nennt Datei und Zeile, nie den Inhalt. `keyMeta()` liefert nur Name, Quelle, Anzahl. `factory/keys.example` nennt die Platzhalter aller Provider-Schluessel aus `factory/providers/index.json`.
- `loadConfig()` liest `factory/config.json` mit Defaults und Validierung (Port 7717, 3 Worker, Autonomie-Standard **2 = automatisch**, Budgets). Fehlende Datei ergibt Defaults; kaputtes JSON oder falsche Felder ergeben einen benannten `ConfigError`. Die echte `factory/config.json` steht jetzt auf `autonomy: 2`.

**2. Spielregeln der Arbeit** — `factory/core/status.mjs`, `contract.mjs`, `events.mjs`, `paths.mjs`
- Exit-Codes: `0` gueltig, `3` keine Keys, `95` Vertrag fehlt/ungueltig, `96` gueltig aber teilweise/offen, `97` Rolle unbekannt, `99` Laufzeitfehler. `partial` mit 96 ist offen, `blocked` mit 96 ist gescheitert; ein unbekannter Status wirft, ein unbekannter Grund endet bei 99.
- Der Vertrags-Validator prueft `role`, `status`, `summary`, `evidence`, `board`, statusspezifische Pflichtfelder (`partial` braucht `missingInput`, `blocked` braucht `blockedReason`, `invalid_*` braucht `reason`), Rollenpflichten und Plaene inklusive doppelter IDs, unbekannter Abhaengigkeiten und Zyklen — als Liste `{code, field, message}`, nicht als erstes Stoepsel.
- Der Ereigniskatalog kennt genau 15 Klassen mit echtem Erzeuger (`job.*`, `message.*`, `skill.*`, `progression.level_up`, `delivery.created`, `delivery.applied`). Ein erfundener Typ wie `ambient.decor` wird abgelehnt.
- Der Pfadwaechter verbietet absolute Pfade, `..`-Ausbrueche (auch mit Backslash), Nullbytes und leere Pfade. Schreibgeschuetzt sind `.git`, `.githooks`, `.env*`, `keys.env` und `factory/secrets`; Lesen bleibt erlaubt.

**3. Eine Skill-Engine** — `factory/skills/`
- **Ein Modell** (`model.mjs`): id, name, description, source, guidance, triggers, validators, steps, progression. IDs werden normalisiert (`skill/x.md`, `factory/skill/x.md`, `x.md`, `ordner/SKILL.md`), Muell und Duplikate werden abgelehnt.
- **Ein Loader** (`loader.mjs`): liest die bestehende Bibliothek `factory/skill/` (21 Einzeldateien plus `factory-daemon/SKILL.md` = 22 Skills), leitet Rollen-Trigger aus den `SKILLS:`-Zeilen der 40 Rollen in `factory/roles/` ab und nimmt programmatische Builtins auf. Doppelte IDs, unbekannte Rollen-Referenzen und kaputte Dateien sind benannte Fehler.
- **Ein Matcher** (`select.mjs`): deterministisch, Rolle 3, Stufe 2, Stichwort 1, keine Duplikate, harte Grenze drei Skills, Gleichstand nach ID, leere Auswahl erlaubt.
- **Ein Validator-Runner** (`run.mjs`): `requires_fields`, `non_empty_array`, `one_of`, `custom`; Befunde `{skill, validator, code, detail}` statt stillem Trace.
- Drei Builtins (`builtins.mjs`: `output-guard`, `evidence-guard`, `diff-guard`) und eine Fassade (`index.mjs`: `list/resolve/select/run/reload`). Die alten fuenf Skill-Teilsysteme der Legacy-Runtime werden im Runtime-Batch ersetzt und geloescht.

**4. Die Lieferung** — `factory/delivery/`
- `udiff.mjs`: reiner Unified Diff (Myers) fuer neue, geaenderte und geloeschte Dateien, mehrere Hunks, fehlendes Zeilenende; Binaerinhalt und unsichere Pfade werden abgelehnt.
- `apply.mjs`: strikte Anwendung. Kontext und Loeschzeilen muessen Zeichen fuer Zeichen passen, Hunk-Zaehler und Startzeilen werden geprueft, Pfade bleiben relativ im Baum, Mehrdatei-Patches sind atomar.
- `report.mjs`: Bericht mit Satz-Summary, einer nicht-leeren Begruendung je geaenderter Datei, Teststatus aus fester Menge, Beleg je Test; `complete` mit Dateien verlangt einen bestandenen Test.
- `deliverable.mjs`: `createDeliverable({baseline, result, report, status})` liefert `{id, createdAt, status, patch, report, files}`. Der Patch muss auf der Basis anwendbar sein und das Ergebnis exakt reproduzieren; `validateDeliverable` erkennt getamperte Patches.

> **▸ VANNON · BETREIBER**
>
> „Endlich etwas, das ich anfassen kann: ein Diff, ein Bericht, ein Paket. Kein 'lief durch'.“

## Kapitel 03 · Die Werkzeuge

**ERZÄHLER**

Entwicklerwerkzeuge wohnen jetzt physisch getrennt von der Fabrik: `devtools/` und `tests/` gehoeren nicht ins Produkt, und `factory/` importiert nichts daraus.

- **`devtools/gates/message-gate.mjs`** — Pflichtgate fuer jede Git-Nachricht: Kopf ist ein vollstaendiger Satz (Grossbuchstabe, mindestens drei Woerter, Satzzeichen, hoechstens 72 Zeichen); danach genau eine Leerzeile; Rumpf mit mindestens 100 Woertern, Zeilen unter 100 Zeichen, vollstaendigen Saetzen und Bildsprache; keine Trailer wie `Generated with` oder `Co-Authored-By`; Merge-Bodies tragen das Dev-Tagebuch.
- **`devtools/gates/commit-gate.mjs`** — Eskalations-Gate vor dem Commit (normalisiert Metadaten). Es haengt bis zum Umbau der Eskalations-Domaene noch am Legacy-Import `factory/lib/domain/escalation.mjs`.
- **`devtools/gates/loc-cap.mjs`** — Produktdateien unter `factory/` hoechstens 300 Zeilen, `devtools/` und `tests/` hoechstens 400. Die 65 bestehenden Legacy-Dateien ueber 300 Zeilen stehen eingefroren in `devtools/legacy-loc.json` und duerfen nur schrumpfen; `--write` verweigert jeden Zuwachs.
- **`devtools/gates/mutation-gate.mjs`** — kopiert den Baum in ein Temp-Verzeichnis, prueft je Mutant, dass `find` genau einmal vorkommt, ersetzt es und verlangt, dass die zustaendige Suite rot wird. Ein ueberlebender Mutant ist Gate-rot. `--self-test` beweist beides (4 Faelle).
- **`devtools/flow/git-flow.mjs`** — `fetch/start/close/status` fuer den Sammelzweig `sammel`; baut Merge-Bodies als Dev-Tagebuch.
- **Hooks** (`.githooks/`): `pre-commit` = Commit-Gate, `commit-msg` = Nachrichten-Gate, `pre-push` = Commit-Gate + Nachrichten-Range + Sammelzweig-Regel + Syntaxpruefung geaenderter `.mjs/.js`. `npm run hooks:install` setzt `core.hooksPath=.githooks` lokal, ohne fremde Einstellungen zu ueberschreiben.
- **CI** (`.github/workflows/ci.yml`): Node 24, `npm ci`, `npm test`, `npm run gate:loc`, `npm run gate:mutation` — kein `|| true`, kein stiller Skip.
- **Test-Runner** (`tests/run.mjs`): `npm test` startet jede Testdatei in einem eigenen Kindprozess mit Timeout. Jede Testdatei exportiert `export const required = [...]`; fehlt sie, ist sie leer, fehlt eine required-ID, gibt es 0 Faelle, doppelte IDs, einen Importfehler, einen Timeout oder 0 Testdateien, ist der Lauf rot. Einen Skip-Mechanismus gibt es nicht. Details: [`docs/TESTGATE.md`](docs/TESTGATE.md).

## Kapitel 04 · Die Prüfung

**≡ JENOVA · CROSSCHECKING**

„Ich glaube dir. Aber ich pruefe es.“

### ≡ Was wir in Batch 1 nachweisen koennen

Alle Angaben sind ausgefuehrt in dieser Runde auf `sammel` (Basis `1439e4d` plus Batch 1):

| Befehl | Beobachtetes Ergebnis |
|---|---|
| `node tests/run.mjs` | Exit 0 — 16 Testdateien, 180 Faelle, 180 bestanden, 0 gescheitert, `GATE gruen` |
| `node devtools/gates/mutation-gate.mjs` | Exit 0 — 55/55 Mutanten getoetet (core 16, keys 14, skills 14, delivery 11) |
| `node devtools/gates/mutation-gate.mjs --self-test` | Exit 0 — 4/4 (getoetet gruen, ueberlebend rot, ungueltig rot, Pfadausbruch rot) |
| `node devtools/gates/loc-cap.mjs` | Exit 0 — 435 Produktdateien, 38 Werkzeug-/Testdateien, 65 Legacy-Eintraege, Grenze 300/400 |
| `node devtools/gates/loc-cap.mjs --self-test` | Exit 0 — 8/8 Faelle |
| `npm run build:ui` | Exit 0 — `factory/ui-dist/l4-app.js` 598 KB, CSS 322 KB (Build-Ausgabe, nicht getrackt) |
| `node devtools/gates/message-gate.mjs --file ...` | kaputte Nachricht Exit 1, gueltige Satz-Nachricht Exit 0 |
| `node devtools/gates/commit-gate.mjs` | Exit 0 — keine offene Eskalation |

Rot -> Gruen ist fuer jeden neuen Scope belegt: Die Tests liefen zuerst rot (Importfehler bzw. fehlende Faelle), dann gruen; zwei ueberlebende Mutanten (`delivery.report.test_status_guard`, `delivery.report.summary_words_guard`) wurden durch praezisere Tests getoetet, nicht durch Aufweichen des Gates. Der Keys-Fallback auf das Root-`.env` kam als roter Fall dazu (`core.keys.root_env_fallback`), bevor er implementiert wurde.

### ≡ Was wir nicht behaupten

- **Die Legacy-Runtime ist nicht neu getestet.** `factory/lib` (344 Dateien), `factory/server`, `factory/web`, `factory/ui`, `factory/shared`, `factory/roles` stehen unveraendert im Baum, aber ohne die alte Testkette. `npm start` startet den Legacy-Daemon; er ist nicht Teil der Batch-1-Abnahme.
- **Kein echter Modelljob, kein Live-Benchmark.** Die Keys-Datei ist vorbereitet, echte End-to-End-Laeufe mit Providern stehen aus.
- **Die Lieferung ist rein.** `factory/delivery` rechnet in-memory; HTTP-Endpunkt, Workspace-Anwendung mit Knopfdruck und die Beute-Ansicht im UI folgen.
- **Die Skill-Engine ist noch nicht an die Runtime angeschlossen.** Die alten Skill-Pfade in `factory/lib/skills/**` existieren weiter; erst der Runtime-Batch loescht sie.
- **Die UI ist der alte Stand.** Sie ist nicht im Browser geprueft; bekannte Befunde (SSE nur als Tuerklingel, Burst verliert Zwischenzustaende, tote Test-Module, 55 MB PNG, Base64 im CSS) sind in `.freebuff/context/07-review-hinweise.md` fuer den UI-Batch festgehalten.
- **`main` ist eingefroren.** Arbeits- und Pruefzweig ist `sammel`.

## Kapitel 05 · Die Erkenntnis

**ERZÄHLER**

Ein Fundament ist kein Gebaeude. Aber man kann jetzt darauf stehen, ohne dass der Boden nachgibt.

> **! LILLITH · REVIEW**
>
> „Du hast 45.000 Zeilen Tests geloescht und nennst das Fortschritt?“
>
> **⇢ SHINON · ORCHESTRIERUNG**
>
> „Nein. Ich nenne es Aufraeumen. Fortschritt ist, dass jede neue Zeile einen Pflichtfall und einen toten Mutanten hat.“

Die naechsten 6er-Batches, in dieser Reihenfolge: (1) Runtime-Kern: Job, Queue, Turn, Autonomie ohne Blockadenschleusen, Anbindung von `core` und der einen Skill-Engine; alte Skill-Pfade loeschen. (2) Lieferung an die Runtime: Deliverable je Job, HTTP-Endpunkt, Anwendung im Workspace. (3) UI: Event-Log mit Sequenznummer statt Snapshot-Raten, Animations-Warteschlange, Beute-/Werkbank fuer Patch und Bericht, DevTools aus dem RPG loesen; Legacy-UI und tote Module loeschen. (4) Router/Provider/Keys-Anbindung und echte E2E-Abnahme mit der Keys-Datei. (5) Legacy-LOC-Ratchet auf null und Doku-Nachzug durch den Auditor vor jedem Push.

## Anhang A · Befehle

| Befehl | Zweck |
|---|---|
| `npm ci` | Abhaengigkeiten aus dem Lockfile |
| `npm test` | Test-Runner mit Pflichtfaellen (`node tests/run.mjs`) |
| `npm run gate` | Tests + LOC-Cap + Mutations-Gate |
| `npm run gate:loc` | LOC-Cap und Legacy-Ratchet |
| `npm run gate:mutation` | Mutations-Gate (55 Mutanten) |
| `npm run gate:message -- --message "..."` | Nachrichten-Gate pruefen |
| `npm run gate:commit` | Eskalations-Gate pruefen |
| `npm run build:ui` / `npm run dev:ui` | UI bauen / Dev-Server |
| `npm start` / `npm run daemon` / `npm run mcp` | Legacy-Daemon / MCP |
| `npm run hooks:install` | lokale Git-Hooks aktivieren |
| `npm run flow:fetch` / `flow:status` / `flow:start` / `flow:close` | Sammelzweig-Fluss |
| `.githooks` | `pre-commit`, `commit-msg`, `pre-push` |

## Anhang B · Struktur

```
factory/              Produkt
  core/               NEU: status, contract, events, paths, keys, config
  skills/             NEU: eine Skill-Engine (model, loader, builtins, select, run, index)
  delivery/           NEU: udiff, apply, report, deliverable
  skill/              Skill-Bibliothek (22 Skills, von der Engine gelesen)
  roles/              40 Rollenprofile
  contracts/          output.json (Schema-Referenz)
  providers/          index.json (Providerprofile)
  config.json         Konfiguration (autonomy 2)
  keys.example        Vorlage fuer die eine Keys-Datei
  lib/ server/ web/ ui/ shared/ hooks/ server.mjs mcp.mjs patch.mjs   LEGACY
devtools/             Entwicklerwerkzeuge (nie von factory/ importiert)
  gates/              message-gate, commit-gate, loc-cap, mutation-gate
  flow/               git-flow
  legacy-loc.json     eingefrorene Legacy-Dateien >300 Zeilen
tests/                Tests (nie von factory/ importiert)
  run.mjs, helpers/   Runner und Harness
  core/ skills/ delivery/ meta/
  mutation/           Mutations-Manifeste
```

## Anhang C · Redaktionsregeln dieser README

- Jede Zahl braucht einen Lauf aus dieser Runde; keine geschaetzten Zaehler, keine alten Momentaufnahmen.
- Was nicht geprueft ist, steht unter „Was wir nicht behaupten“ — auch wenn es unangenehm ist.
- Die Doku wird vor jedem Push von einem Auditor sequenziell nachgezogen; der Stil dieser README bleibt die Vorlage, der Inhalt der aktuelle Baum.
- Keine kaputten Bildlinks, keine erfundenen Screenshots, keine erfundenen Agenten, Jobs, XP oder Drops.
