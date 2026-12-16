# The Factory: Ein illustrierter Vorfallbericht

**Agent Factory · Pre-Release `0.0.1-alpha` · Neuaufbau, Batch 2 (Werkbank, Skills, Beute, Bühne)**  
*Eine Novelle über eine Agentenwerkstatt, die ihren alten Bausschutt weggeräumt hat — und über eine zweite Nacht, in der die Werkstatt zum ersten Mal wirklich läuft, vor Publikum, mit Belegen.*

> **Redaktioneller Hinweis.** Erzähler, Dialoge und Kapitelrahmen sind erfundene Rahmung. Namen, Rollen und Akzente der fünf Kernfiguren stammen aus `factory/app/cast.mjs`; die Sätze, die ihnen hier in den Mund gelegt werden, sind Literatur und keine Zitate aus einer Datei. Jede technische Aussage ist Stand **16.12.2026** auf dem Branch `mobile-rebuild-clean` (Basis `c2eab42`, Batch 2) und im Baum belegbar; Zahlen stehen nur dort, wo ein Lauf sie in dieser Runde ausgegeben hat. Diese Ausgabe erscheint weiterhin ohne Bilder: Der alte Beweis-, Bild- und Doku-Ballast wurde gelöscht, und es gibt keine erfundenen Screenshots. Was die Oberfläche zeigt, ist beschrieben, aber in dieser Runde nicht im Browser angesehen worden.

**Inhalt:** [Bevor die Vorstellung beginnt](#bevor-die-vorstellung-beginnt) · [Besetzung](#besetzung) · [01 Das Baufeld](#kapitel-01--das-baufeld) · [02 Die Werkbank](#kapitel-02--die-werkbank) · [03 Die eine Skill-Engine und die Beute](#kapitel-03--die-eine-skill-engine-und-die-beute) · [04 Ereignisse, API und die Tür](#kapitel-04--ereignisse-api-und-die-tür) · [05 Die Prüfung](#kapitel-05--die-prüfung) · [06 Die Erkenntnis](#kapitel-06--die-erkenntnis) · [Anhänge](#anhang-a--befehle)

## Bevor die Vorstellung beginnt

**Voraussetzungen:** Node.js `>= 24.15.0` und npm. Zur Laufzeit tragen React 19 und React DOM die Oberfläche; Vite 8 und das React-Plugin bauen sie. Alles andere ist in Node eingebaut (`node:sqlite`, `node:http`, `fetch`).

```sh
npm ci
npm run build:ui    # baut factory/ui-dist (gitignored)
npm start           # Daemon auf http://127.0.0.1:7717 (Port/Host aus factory/config.json)
npm test            # 37 Testdateien, 407 Faelle mit Pflicht-IDs
npm run gate        # Tests + LOC-Cap + Mutations-Gate
```

**Keys-Datei.** Es gibt genau eine Logik für alle Anbieter. Gesucht wird in dieser Reihenfolge: `FACTORY_KEYS_FILE` (Override, relativ zum Projektroot oder absolut), `factory/keys.env`, `factory/.env`, `.env` im Projektroot, sonst wieder `factory/keys.env` (fehlt sie, gibt es keine Keys). Prozess-Umgebungsvariablen schlagen die Datei, jede Abfrage liest frisch. Nach außen gehen nur Metadaten (Name, Quelle, Anzahl), niemals Werte. Vorlage: `factory/keys.example`; die alte Legacy-Vorlage `factory/.env.example` ist gelöscht. `.env`, `factory/.env` und `factory/keys.env` sind gitignored und nicht im Index; `.gitignore` und das Commit-Gate decken alle drei ab. Für die UI und die API gibt es einen getrennten Zugang: `FACTORY_AUTH_TOKEN` ist kein Provider-Key, sondern das Schloss vor der API.

**Notiz-Dateien als Keys-Quelle.** `readKeysFile` liest tolerant: Zeilen mit `=` werden streng geparst (ungültige Namen oder offene Anführungszeichen werfen weiter, ohne Inhalte zu wiederholen), Zeilen ohne `=` gelten als Freitext und werden nur auf bekannte Schlüssel-Präfixe durchsucht. Ein Treffer wird zu einem Pool je Anbieter gebündelt (mindestens 12 Zeichen, höchstens 10 pro Pool, keine Duplikate); explizite Zeilen behalten Vorrang, Freitext ohne bekannten Präfix bleibt folgenlos — auch ein einzelner Name wie `OPENROUTER_API_KEY` ohne `=`. Der strenge Parser `parseKeys(text)` bleibt der Default und verlangt in jeder Zeile `NAME=wert`.

**Providerwahl.** `factory/providers/index.json` nennt 14 Anbieter in Reihenfolge, je mit `baseUrl`, `defaultModel`, `keyEnv` und `maxTokens`. Der erste Kandidat mit hinterlegtem Key gewinnt; leere oder reine Leerzeichen-Werte werden ignoriert und gültige Werte getrimmt. Anbieter mit leerer `keyEnv` (lokale Läufe wie `ollama`, `lmstudio`, `custom`) dürfen ohne Key antreten. `FACTORY_PROVIDER` erzwingt einen Anbieter, `FACTORY_MODEL` überschreibt das Modell. Der Client spricht OpenAI-kompatibel `POST {baseUrl}/chat/completions`. Für Fallback-Slots stehen in `keyEnv` auch `NVIDIA_API_KEY_2`, `CCR_NVIDIA_API_KEY`, `OPENROUTER_API_KEY_2` und `AGNES_API_KEY_2`; genutzt wird der erste nicht-leere Wert des ersten passenden Namens — eine Rotation über mehrere Keys bei 401/403/429 gibt es noch nicht. Die tolerante Lesung erkennt Freitext-Präfixe über `DUMP_PREFIXES` (`sk-or-`/`sk-pro-` → `OPENROUTER_API_KEY`, `nvapi-` → `NVIDIA_API_KEY`, `sk-lnv` → `AGNES_API_KEY`, `sk-ccr-` → `CCR_KEY_LOCAL_GATEWAY`, `ccr-profile-` → `CCR_KEY_PROFILE_CLAUDE_CODE_2`, `sk-6b` → `NINEROUTER_GATEWAY_KEY`, `zlai-` → `ZEROLIMIT_API_KEY`, `sk_` → `ELEVENLABS_API_KEY`).

**Der Stand in einem Satz.** Batch 2 hat die alte Werkstatt radikal gelöscht und den Neubau betriebsbereit gemacht: eine Runtime mit Queue, Turn, Missionen über sieben Stufen und Fortsetzungsdeckel; genau eine Skill-Engine mit XP und Level; Patch, Bericht und Deliverable mit Dateisystem-Anwendung; ein Event-Log mit monotoner Sequenz, HTTP-API, SSE und Auth-Wand; eine neue Live-RPG-Oberfläche in `factory/app/`; und Gates, die 407 Fälle, 141 Mutanten und den LOC-Cap ohne eine einzige Legacy-Ausnahme prüfen.

## Besetzung

Fünf Kernfiguren, fünf Zuständigkeiten, kein gemeinsames Interesse. Namen, Rollen und Akzente stehen in `factory/app/cast.mjs`; die Stimmen sind redaktionelle Rahmung.

| Figur | Rolle · Akzent | Stimme |
|---|---|---|
| **SHINON** | Orchestrierung · `orchestrator` · Mint `#6ef7c8` | „Ich verteile keine Arbeit. Ich verteile Verantwortung.“ |
| **VANNON** | Betreiber · `main` · Pfirsich `#ffae82` | „Ein Beleg ist kein Papier. Ein Beleg ist etwas, das noch steht.“ |
| **LHYTARIA** | Präzise Änderungen · `editor` · Lavendel `#c29bff` | „Hübsch ist kein Kriterium.“ |
| **LILLITH** | Adversariales Review · `evil-twin` · Pink `#ff5cae` | „Wer alles prüft, prüft am Ende nichts.“ — sie findet trotzdem den Fehler. |
| **JENOVA** | Unabhängiger Belegabgleich · `crosscheck` · Himmelblau `#78c8ff` | „Zwei Blicke, ein Befund. Ein Blick ist eine Meinung.“ |

Die Zeichen der Redaktion sind geblieben: `▸` Mission, `⇢` Delegation, `│` Schnitt, `!` Review, `≡` Evidenz, `↯` Eskalation.

## Kapitel 01 · Das Baufeld

**ERZÄHLER**

In Batch 1 war das Baufeld geräumt worden, aber die alte Werkstatt stand noch da: `factory/lib`, `factory/server`, `factory/web`, `factory/ui`, `factory/shared`, `factory/hooks`, `factory/jobs`, `factory/patches`, ein halbes Dutzend alte Startskripte, 40 Rollen samt `legacy-*`-Altlasten und eine 65 Dateien lange Legacy-Liste über dem LOC-Cap.

> **⇢ SHINON · ORCHESTRIERUNG**
>
> „Ein Altbau, in dem noch das Licht brennt, ist kein Bestand. Er ist eine Baustelle mit Publikum.“

**! LILLITH · REVIEW**

„Und die halbe Oberfläche war ein Türklingel-Client: ein SSE-Signal, das nur ,neu laden' rief, während neun Endpunkte nach dem selben Zustand fragten.“

**ERZÄHLER**

Batch 2 hat deshalb nicht überklebt, sondern abgerissen. In diesem Batch fallen **662 getrackte Dateien** aus dem Baum: 658 aus dem Abriss der alten Runtime, Server- und Werkzeugskripte, Web- und UI-Schicht, alten Hooks, Jobs und Patch-Ablagen, `identities.csv`, `release.json`, alten Stufenverträge und `legacy-*`-Rollen — dazu die alte Legacy-Vorlage `factory/.env.example`, die der neuen Vorlage `factory/keys.example` widersprach, und drei alte Workspace-Marker (`factory/workspaces/W/README.md`, `factory/workspaces/W/WORKSPACE_MARKER.txt`, `factory/workspaces/edit/.gitkeep`). `factory/workspaces/` ist jetzt reine Laufzeitablage und gitignored. Was bleibt, ist Bestand mit Wert: die Skill-Bibliothek `factory/skill/` mit 22 Markdown-Skills, 35 Rollen in `factory/roles/`, der Vertrag `factory/contracts/output.json`, 14 Providerprofile in `factory/providers/index.json`, `factory/config.json`, `factory/keys.example` und das Fundament aus Batch 1.

**≡ JENOVA · CROSSCHECKING**

„Auch die Außenwelt war nicht still. Während wir bauten, wanderte `origin/sammel` von `1439e4d` über neun Commits bis `4a5f784`: `f9f8ac1`, `b5fbd37`, `e756a0a`, `824c045`, `c7b2876`, den Merge `f79c8e4`, `84dfd12`, `ae1e012` und den Merge `4a5f784`. Sie betreffen ausschließlich Legacy-Dateien, die alte README, `INVENTAR.csv` und einen alten Phasen-Audit (`docs/PHASE-AUDIT.md`, `docs/audits/*`, `factory/lib/domain/audit.mjs`, `factory/tools/phase-audit.mjs`). Kein Cherry-Pick: Sie hätten nur den Abriss rückgängig gemacht oder Alt-Doku zurückgebracht. Zwei Ideen daraus waren brauchbar und sind in neuer Form eingebaut: Notiz-Keys ohne Gleichheitszeichen und der Keys-Fundort im Arbeitsbaum. `sammel` und `main` bleiben unberührt.“

## Kapitel 02 · Die Werkbank

**ERZÄHLER**

Die neue Runtime wohnt in `factory/runtime/` und ist von der Annahme eines Auftrags bis zur Lieferung ein durchgehender Pfad — ohne Freigabeschleuse, ohne Warteschleife auf einen Menschen.

> **│ LHYTARIA · EDITOR**
>
> „Eine Datei, eine Zuständigkeit. Wenn ich scrollen muss, um die Aufgabe zu finden, ist es keine Datei, sondern ein Zimmer.“

**1. Eingang und Queue** — `factory/runtime/service.mjs`, `factory/runtime/store.mjs`
- `createRuntime().submitJob({ role, goal, stage?, missionId? })` prüft Rolle und Ziel, legt den Job in SQLite (`node:sqlite`, WAL aus) an und emittiert `job.assigned`. `claimNextJob()` nimmt den ältesten wartenden Job atomar, `tick()` arbeitet die Queue ab, bis sie leer ist. Es gibt bewusst keine Worker-Parallelität: ein Lauf nach dem anderen.
- Ein Job endet in genau einem Zustand: `complete`, `complete_with_warnings`, `partial`, `blocked` oder `failed`. Offene oder vertragsgescheiterte Läufe (Exit `95` oder `96`) bekommen genau bis Generation 3 einen Folgejob mit `replacesJobId`; danach ist Schluss. Keine stille Endlosschleife.

**2. Der Turn** — `factory/runtime/turn.mjs`
- Rolle laden (`factory/roles/<role>.txt`) → Skill-Engine wählen (max. 3) → Provider und Key auflösen → Werkzeugschleife (`list_files`, `read_file`, `write_file`, höchstens `maxSteps` Runden) → Ergebnisvertrag als JSON aus der Antwort schneiden → `validateContract` aus `factory/core/contract.mjs` → Skill-Validatoren → Deliverable bauen → XP/Level fortschreiben → Job abschließen und Ereignis schreiben.
- `CONTRACT_RULES` und `buildMessages` sind für Tests exportiert. Die Regeln nennen die drei echten Werkzeuge, die rollenspezifischen Pflichtfelder (`scope`/`acceptance` für `orchestrator`, `verdict`/`findings` für `crosscheck` und `evil-twin`), die Status-Werte und den Hinweis, dass eine leere `evidence`-Liste als Warnung gemeldet wird. `buildMessages` ersetzt `{{auftrag}}` und `{{"Skillinhalt"}}` und entfernt danach übrig gebliebene `{{...}}`-Platzhalter, sodass kein rohes Token im Systemprompt stehen bleibt.
- Jeder Ausgang hat einen benannten Exit-Code: `0` gültig, `3` kein Key, `90` Anbieter nicht erreichbar, `91` Key abgelehnt, `95` Vertrag fehlt oder ungültig, `96` offen, `97` Rolle unbekannt, `99` Laufzeitfehler. Skill-Befunde bei Status `complete` stufen den Lauf auf `complete_with_warnings` herunter, statt sie zu verschlucken.
- Die Werkzeuge schreiben nur im Agenten-Workspace (`FACTORY_WORKSPACE`, Default `factory/workspaces/default`) und nutzen den Pfadwächter aus `factory/core/paths.mjs`; `.git`, `.githooks`, `.env*`, `keys.env` und `factory/secrets` sind schreibgeschützt. Pfadfehler gehen als Fehlertext an das Modell zurück, statt den Turn abzustürzen.

**3. Missionen in sieben Stufen** — `factory/runtime/missions.mjs`, `factory/runtime/service.mjs`
- `submitMission({ goal })` legt eine Mission in Stufe `plan` an und reiht den passenden Rollen-Job ein. Nach jedem Turn entscheidet `advanceForMission` anhand des Ergebnisses, ob die nächste Stufe startet. Die Stufen und Rollen sind fest:

| Stufe | Rolle |
|---|---|
| `plan` | `orchestrator` |
| `plan-review` | `crosscheck` |
| `implement` | `editor` |
| `adversarial-review` | `evil-twin` |
| `harden` | `test-agent` |
| `final-gate` | `gate` |
| `push` | `publish` |

- `complete` und `complete_with_warnings` gehen eine Stufe weiter; nach `push` steht die Mission auf `done`. `partial` und `blocked` setzen sie auf `blocked`, `failed` auf `failed`. Fortsetzungen desselben Laufs laufen über den Generationsdeckel weiter. Die Missionen sind über die Runtime-API (`submitMission`) startbar; die HTTP-API kennt bisher nur `POST /api/jobs` mit optionalem `missionId` und `stage`, keinen eigenen Missions-Endpunkt.
- Die sieben Stufen-Prompts in `factory/roles/` sind auf den JSON-Ergebnisvertrag gezogen: Sie nennen nur die echten Werkzeuge, keine Legacy-Pfade oder Freigabeschleusen und kein Klartext-Urteil; `gate` verlangt ausdrücklich ein JSON-Objekt. Die SKILLS-Zeilen sind erhalten, damit die Skill-Engine weiterlädt. Die übrigen 28 Rollen-Prompts stammen teils noch aus dem alten Harness (siehe „Was wir nicht behaupten“).

**4. Provider und Keys** — `factory/runtime/providers.mjs`, `factory/runtime/llm-client.mjs`
- `resolveProvider` geht die Kandidaten aus `factory/providers/index.json` durch und nimmt den ersten mit Key (oder mit leerer `keyEnv`). Leere oder Whitespace-Werte gelten nicht als Key; gültige Werte werden getrimmt. Unbekannter oder schlüsselloser `FACTORY_PROVIDER` endet als `no_key` (Exit 3). Der HTTP-Client hat ein injizierbares `fetch`, wirft bei `401`/`403` `key_rejected` (91), bei `429`, `5xx`, Netzfehler, Timeout oder unlesbarer Antwort `provider_unavailable` (90) und bricht per `AbortController` ab. Bei HTTP-Fehlern außer 401/403 wird ein Antworttext vor dem Kürzen auf 200 Zeichen um den gesendeten Key redigiert (`[redigiert]`). Tests sprechen mit einem geskripteten Fake-LLM, nie mit dem Netz.

## Kapitel 03 · Die eine Skill-Engine und die Beute

**ERZÄHLER**

Es gibt genau eine Skill-Engine, eine Skill-Bibliothek und einen Weg, wie aus einem Lauf Beute wird.

**1. Genau eine Engine** — `factory/skills/`
- `loader.mjs` liest `factory/skill/**/*.md` (22 Dateien) und leitet Rollen-Trigger aus den `SKILLS:`-Zeilen der 35 Rollen ab; dazu kommen drei Builtins (`output-guard`, `evidence-guard`, `diff-guard`). Die Engine listet damit 25 Einträge.
- `select.mjs` wählt deterministisch höchstens drei Skills: Rollentreffer wiegen 3, Stufentreffer 2, jeder Stichworttreffer 1; Gleichstand entscheidet die ID. `run.mjs` prüft Validatoren und liefert Befunde als Liste statt als stilles Log.
- `progression.mjs` vergibt XP an derselben Skill-ID: `complete` 10, `complete_with_warnings` 6, `partial` 2, sonst 0. Skill-Level folgen den Schwellen `[0, 30, 80, 150, 250, 400]`, das Rollen-Level ist `1 + floor(Gesamt-XP / 100)`. Der Turn schreibt Fortschritt in den Store und emittiert `skill.learned`, `skill.upgraded` und bei Rollen-Aufstieg `progression.level_up`.
- `tests/skills/one-engine.test.mjs` bewacht den Zustand: alte Skill-Pfade existieren nicht mehr, `createSkillEngine` wird im ganzen Produktbaum genau einmal definiert, und es gibt nur die Skill-Orte `factory/skill` (Bibliothek) und `factory/skills` (Engine).
- Drei Bibliotheks-Skills wurden in Batch 2 auf die neue Runtime gezogen: `factory-ui.md` (App, Vite, SSE-Reducer), `game-projection.md` (echte XP-/Level-Formel, keine erfundenen Mechaniken) und `factory-daemon/SKILL.md` (Daemon, Routen, Keys-Lookup, Missionen). Die Auswahl bleibt rollengebunden; nicht alle Markdown-Skills sind automatisch wählbar (siehe Grenzen).

**2. Lieferung: Patch, Bericht, Paket** — `factory/delivery/`
- `udiff.mjs` erzeugt Unified Diffs, `apply.mjs` wendet sie strikt an (Kontext Zeichen für Zeichen, Hunk-Zähler, relative Pfade).
- `report.mjs` ergänzt `buildReport(contract, files)`: Kurzfassung aus dem Vertrag, je Datei ein Grund aus `changeReasons` oder der Standardgrund, Tests nur aus dem Vertrag, nie erfunden.
- `deliverable.mjs` schnürt `{ id, createdAt, status, patch, report, files }`; der Patch muss auf der Basis anwendbar sein und das Ergebnis exakt reproduzieren. `fs-apply.mjs` prüft zuerst das Paket, löst jeden Pfad sicher innerhalb des Zielbaums auf (kein `..`, kein absoluter Pfad, kein Symlink-Ausbruch), rechnet den Patch komplett durch, bevor sie schreibt, und rollt bei einem Schreibfehler zurück. Statusregel im Turn: `complete` mit bestandenem Test ergibt Lieferstatus `complete`, `blocked` bleibt `blocked`, alles andere `partial`; ohne Dateiänderung entsteht kein Deliverable.

> **▸ VANNON · BETREIBER**
>
> „Endlich etwas, das ich anfassen kann: ein Diff, ein Bericht, ein Paket. Kein ,lief durch'.“

**3. Die Bühne: Live-RPG aus echten Daten** — `factory/app/`
- Drei Tabs: **Quests** (Job anlegen mit Rolle und Ziel, Liste mit Zustand und Exit), **Figuren** (Level, XP und Skills aus Snapshot und Events), **Beute** (Deliverables mit Status, Dateien, Bericht mit Kurzfassung, Belegen/Tests, Risiken und nächsten Schritten, Patch-Vorschau und Knopf „Anwenden“).
- Die fünf Figuren kommen aus `cast.mjs`; Akzente und Rollen sind echt, es gibt keine erfundenen Agenten, Jobs, XP oder Drops. Leere Listen zeigen einen ehrlichen Leertext.
- Der Live-Strom ist ein `fetch`-SSE-Stream auf `/api/events/stream?after=<lastSeq>`, damit der Token-Header mitgeht. Der reine Reducer `client/store.mjs` ignoriert Duplikate (`seq <= lastSeq`), erkennt Lücken (`seq > lastSeq + 1`) und fordert dann einen neuen Snapshot an; unbekannte Ereignisse werden gezählt, nicht geworfen. Job-Zustände kommen aus `payload.state` (`complete`, `complete_with_warnings`, `partial`, `blocked`, `failed`), der Event-Typ ist nur Rückfall. Für Ereignisse, deren Details nur der Snapshot trägt (`delivery.created`, `job.completed`, `job.waiting`, `job.blocked`, `job.failed`), stößt `needsSnapshotRefresh` einen einmaligen Snapshot-Abgleich an — kein Polling, kein Timer. Der Parser `client/sse.mjs` und der API-Client `client/api.mjs` laufen in Node-Tests ohne DOM.
- Gebaut wird mit `npm run build:ui` nach `factory/ui-dist/` (gitignored). Im Dev-Betrieb proxyt `npm run dev:ui` `/api` auf `FACTORY_DEV_API` (Default `http://127.0.0.1:7717`).

## Kapitel 04 · Ereignisse, API und die Tür

**≡ JENOVA · CROSSCHECKING**

„Ein Ereignis ohne Nummer ist eine Behauptung. Mit Nummer ist es eine Kette.“

**ERZÄHLER**

- **Event-Log** (`factory/events/log.mjs`): `append` validiert gegen den Katalog in `factory/core/events.mjs` (15 Typen), vergibt eine streng monotone `seq` ab 1 und hängt JSONL an (`factory/data/runtime-events.jsonl`). Eine kaputte, doppelte oder rückwärts laufende Zeile in einer vorhandenen Datei ist ein benannter Fehler, kein stilles Überspringen. `list({ after, limit })`, `lastSeq()` und `subscribe(fn)` speisen API und SSE.
- **API** (`factory/api/`): Jede Antwort ist JSON, jeder Fehler hat die Form `{ error, code }`. Unbekannte Route 404, falsche Methode 405, kaputtes JSON 400, Body über 1 MB 413, unbekannte Rolle `unknown_role` 400 und unbekannte Mission-Stufe `unknown_stage` 400. `POST /api/jobs` antwortet sofort mit 201 und stößt den Tick im Hintergrund an (`autoTick`).

| Methode und Pfad | Zweck |
|---|---|
| `GET /api/health` | Lebenszeichen `{ ok, at }`, immer frei |
| `GET /api/snapshot` | `{ lastSeq, jobs, deliverables, progression }` |
| `GET /api/jobs`, `POST /api/jobs` | Jobs lesen / anlegen (`role`, `goal`, optional `missionId`, `stage`) |
| `GET /api/jobs/:id` | ein Job |
| `GET /api/jobs/:id/deliverable` | Deliverable eines Jobs |
| `GET /api/deliverables` | alle Deliverables, je mit `jobId` |
| `POST /api/deliverables/:id/apply` | Deliverable auf den Workspace anwenden; 200 `{ applied, removed }`, 404 oder 409 |
| `GET /api/skills` | Skill-Liste der Engine |
| `GET /api/agents` | Figuren aus dem Skill-Fortschritt: `{ role, level, xp, skills }` |
| `GET /api/events?after=N` | Ereignisse ab Sequenz `N` plus `lastSeq` (ein `after` über `lastSeq` liefert die leere Liste, verlustfrei) |
| `GET /api/events/stream?after=N` | SSE: Replay, dann live, Ping alle 15 s; `after > lastSeq` wird vor dem Öffnen mit 400 `bad_request` abgelehnt statt einen tauben Strom zu öffnen |
| `GET /` und weitere Nicht-API-Pfade | gebaute UI aus `factory/ui-dist`, ohne Verzeichnislisting und ohne Pfadausbruch |

- **Auth-Wand** (`factory/api/auth.mjs`): Auf Loopback (`127.x`, `localhost`, `::1`) ist die API ohne Token frei, solange `FACTORY_AUTH_TOKEN` nicht gesetzt ist. Ist ein Token gesetzt oder bindet der Host nicht auf Loopback, gilt die Wand für jede `/api`-Route außer `/api/health` — auch für den SSE-Strom und für fehlerhafte Anfragen; die Wand läuft vor den Routen. Ein exponierter Host ohne Token startet gar nicht erst. Akzeptiert werden `Authorization: Bearer <token>` oder `x-factory-token`, verglichen timing-safe; ein Query-Token wird nie akzeptiert, weil es in Logs landen würde. Die UI liest das Token aus `?token=` oder `localStorage` und schickt es als Header; die URL wird dabei nicht bereinigt.
- Der Daemon (`npm start` → `factory/api/main.mjs`) nutzt eigene Laufzeitdateien `factory/data/runtime.db` und `factory/data/runtime-events.jsonl`; die alte `factory/data/factory.db` hat ein anderes Schema und bleibt außen vor. Geloggt wird nur die Adresse, nie ein Schlüssel.

## Kapitel 05 · Die Prüfung

**≡ JENOVA · CROSSCHECKING**

„Ich glaube dir. Aber ich prüfe es.“

**ERZÄHLER**

Entwicklerwerkzeuge wohnen physisch getrennt von der Fabrik: `factory/` ist Produkt, `devtools/` und `tests/` sind Werkzeug und Prüfung, und `factory/` importiert nichts daraus. `devtools/legacy-loc.json` ist leer — es gibt keine Ausnahme mehr vom LOC-Cap.

- **Test-Runner** (`tests/run.mjs`): Jede Testdatei läuft in einem eigenen Kindprozess mit Timeout und exportiert `export const required = [...]`. Fehlt `required`, ist sie leer, fehlt eine Pflicht-ID, gibt es 0 Fälle, doppelte IDs, einen Importfehler, einen Timeout oder 0 Testdateien, ist der Lauf rot. Jeder angefragte `--scope` muss einzeln mindestens eine Testdatei treffen; doppelte Fall-IDs über Dateigrenzen sind rot; nach dem Start von `__runAll()` ist keine späte Testregistrierung mehr möglich. Einen Skip-Mechanismus gibt es nicht. Die 19 Metatests in `tests/meta/runner.test.mjs` beweisen diese roten Ausgänge mit Fixtures, ebenso den `--json`-Fehlerpfad und ungültige `required`-Einträge.
- **Mutations-Gate** (`devtools/gates/mutation-gate.mjs`): 141 Mutanten in elf Manifesten (`tests/mutation/*.json`). Der Gate kopiert den Baum in ein Temp-Verzeichnis, prüft vorher die unmutierte Baseline jedes Scopes (grün, Dateien > 0, Fälle > 0) und ersetzt je Mutant genau eine Stelle. Als „getötet“ zählt nur ein Lauf mit Exit ≠ 0, lesbarem Runner-JSON und mindestens einem wirklich gescheiterten Testfall; ein reiner Import-/Syntaxfehler ohne gelaufene Fälle, ein Timeout, fehlendes JSON oder ein falscher Scope ist Gate-rot. Die sieben Selbsttestfälle decken genau diese Fälle ab.
- **LOC-Cap** (`devtools/gates/loc-cap.mjs`): Produktdateien unter `factory/` höchstens 300 Zeilen, `devtools/` und `tests/` höchstens 400. `--write` verweigert jeden Zuwachs. Das Gate prüft Dateilängen; die Regel „Funktionen höchstens 60 Zeilen“ ist Konvention, kein Gate.
- **Nachrichten- und Commit-Gate**: `message-gate.mjs` verlangt einen Satz als Kopf (höchstens 72 Zeichen, Satzzeichen, mindestens drei Wörter), eine Leerzeile, mindestens 100 Wörter Rumpf, Zeilen unter 100 Zeichen, vollständige Sätze, Bildsprache und verbietet Trailer wie `Generated with` oder `Co-Authored-By`. `commit-gate.mjs` blockt Geheimnisse im Index (`.env`, `.env.*` außer `.env.example`, `keys.env`, `factory/secrets/**`; damit auch `factory/.env`). Die Hooks unter `.githooks/` rufen beide auf; aktiviert werden sie mit `npm run hooks:install`.
- **CI** (`.github/workflows/ci.yml`): Trigger für Push auf `main`, `sammel` und `mobile-rebuild-clean`, für Pull Requests und manuell; Schritte `npm ci`, `npm test`, `npm run gate:loc`, `npm run gate:mutation`, `npm run build:ui`; kein `|| true`, kein `continue-on-error`.

### ≡ Was wir in Batch 2 nachweisen können

Alle Angaben sind in dieser Runde auf `mobile-rebuild-clean` (Basis `c2eab42` plus Batch 2) ausgeführt:

| Befehl | Beobachtetes Ergebnis |
|---|---|
| `npm test` | Exit 0 — 37 Testdateien, 407 Fälle, 407 bestanden, 0 gescheitert, `GATE gruen` |
| Verteilung der Fälle | api 4/34, core 6/73, delivery 5/56, devtools 2/22, events 1/9, meta 1/19, runtime 8/91, skills 7/72, ui 3/31 |
| `node tests/run.mjs --scope meta` | Exit 0 — 1 Datei, 19 Fälle; beweist Rot bei fehlendem/leerem `required`, fehlender Pflicht-ID, 0 Fällen, Doppel-ID, Importfehler, Timeout, 0 Testdateien, mehreren Scopes mit fehlendem Treffer, doppelten IDs über Dateien, später Registrierung, ungültigen `required`-Einträgen und im `--json`-Fehlerpfad |
| `npm run gate:loc` | Exit 0 — 45 Produktdateien, 64 Werkzeug-/Testdateien, 0 Legacy-Einträge, Grenze 300/400 |
| `node devtools/gates/loc-cap.mjs --self-test` | Exit 0 — 8/8 Fälle |
| `npm run gate:mutation` | Exit 0 — 141/141 Mutanten getötet (11 Manifeste: api 14, core 16, delivery 15, devtools 6, events 5, keys 21, llm 2, runner 2, runtime 27, skills 21, ui 12) |
| `node devtools/gates/mutation-gate.mjs --self-test` | Exit 0 — 7/7 Fälle |
| `npm run build:ui` | Exit 0 — 21 Module; `index.html` 0,45 kB, CSS 5,59 kB, JS 235,82 kB; gebaut in 90 ms |
| `node devtools/gates/commit-gate.mjs --self-test` | Exit 0 — 8/8 Fälle; CLI: `COMMIT GATE pass — keine Geheimnisse im Index.` |
| `node devtools/gates/message-gate.mjs` | kaputte Nachricht Exit 1 mit Begründung; gültige Batch-1-Nachricht Exit 0 |
| Engine-Bestand | 22 Bibliotheks-Skills plus 3 Builtins = 25 Einträge; 35 Rollen; 14 Providerprofile |

Rot → Grün ist belegt: Jeder Bau-Scope lief zuerst rot (Importfehler, fehlende Module oder fehlgeschlagene Fälle) und danach grün; die Worklogs liegen lokal in `.freebuff/context/batch2-*.md` (gitignored, nicht Teil des Commits). Die Missionen in der Runtime waren zuerst rot (`submitMission is not a function`, 3 von 10 Fällen gescheitert), nach der Verdrahtung grün (91 Runtime-Fälle in 8 Dateien) und mit drei zusätzlichen Mutanten belegt. Die tolerante Lesung für Notiz-Keys war zuerst rot (drei neue Fälle scheiterten mit `erwartet NAME=wert`), danach grün (`tests/core/keys.test.mjs` jetzt 17 Fälle), der neue Fundort `factory/.env` und die hartnäckigen API-/UI-/Gate-Lücken ebenso: `unknown_stage` lieferte 500 statt 400 und der SSE-Strom mit `after` über `lastSeq` öffnete taub — beide zuerst rot, dann grün. Das Mutations-Gate selbst zählte vor der Härtung falsche Scopes und reine Importfehler als „getötet“; die neue Logik ist über `tests/devtools/mutation-gate.test.mjs` und sieben Selbsttestfälle belegt. Die Stufen-Rollen waren zuerst rot (Gate verlangte Klartext, Platzhalter blieben roh), jetzt prüft `tests/runtime/roles.test.mjs` alle 35 Rollen auf rohe Platzhalter und die sieben Stufen-Rollen auf den JSON-Vertrag. Kein Mutant wurde entfernt, um ein Gate grün zu bekommen.

### ≡ Was wir nicht behaupten

- **Die UI ist nicht im Browser geprüft.** Sie baut, ihre reinen Client-Module (Reducer, SSE-Parser, API-Client) sind in Node getestet, und die JSX-Komponenten sind weder in einem DOM noch in einem Browser gerendert worden. Ein Klicklauf, ein Screenshot oder eine visuelle Abnahme fehlen.
- **Kein echter Provider-Aufruf.** Alle Runtime- und API-Tests nutzen einen geskripteten Fake-LLM. Die lokale, gitignorierte `factory/.env` in diesem Arbeitsbaum wird über den neuen Lookup gefunden; `keyMeta` meldete 27 Namen (nur Metadaten, keine Werte), und eine sanitisierte Strukturprüfung zeigte ein reguläres `NAME=wert`-Format. Ein echter Chat-Aufruf mit Schlüsseln steht aus.
- **Notiz-Keys nur für bekannte Präfixe.** Die tolerante Lesung ist mit synthetischen Notiztexten getestet. Freitext ohne bekannten Präfix wird ignoriert; auch ein einzelner Name wie `OPENROUTER_API_KEY` ohne `=` bleibt im toleranten Modus folgenlos, statt als Tippfehler zu werfen. Ein neuer Anbieter mit Freitext-Keys braucht einen Eintrag in `DUMP_PREFIXES`.
- **Keine Key-Rotation.** Ein Pool aus mehreren Keys wird der Reihe nach nur auf leere Slots geprüft; genutzt wird der erste nicht-leere Wert. Bei `401`/`403` oder `429` wird nicht auf den nächsten Key oder Slot ausgewichen.
- **Anwenden auf den Agenten-Workspace.** `POST /api/deliverables/:id/apply` wendet einen Patch auf den Workspace der Runtime an. Dort hat der Agent die Dateien im `implement`-Turn oft schon geschrieben; dann lehnt der Kontextschutz mit 409 ab. Der Knopf in der UI ist trotzdem aktiv und führt in eine Sackgasse. Der Anwendungszustand `applied` wird nicht persistiert und springt nach einem Snapshot-Abgleich zurück. Ein separates Zielverzeichnis für den Nutzer-Checkout ist Batch 3.
- **Missionen nur in der Runtime.** Stufen, Rollen und automatischer Weitergang sind getestet, aber es gibt noch keinen HTTP-Endpunkt für Missionsstart und keine Missionsliste im Snapshot. Missionen laufen sequenziell, ebenso die Queue: keine parallelen Worker. Die sieben Stufen-Prompts sind JSON-konsistent; 28 weitere Rollen-Prompts enthalten teils noch Legacy-Werkzeug- und Pfadnamen, und `write_file` wird technisch jeder Rolle angeboten.
- **Skill-Auswahl ist rollengebunden.** Die Engine kennt 25 Einträge, aber die Markdown-Skills haben keine eigenen Stichwort- oder Stufen-Trigger; vier von 22 sind an keine Rolle gebunden und damit nicht automatisch wählbar.
- **Zwei alte Dev-Abhängigkeiten schlummern.** `@playwright/test` und `sharp` stehen in `package.json`, werden aber nirgends in `factory/`, `devtools/`, `tests/` oder `vite.config.js` referenziert. Sie sind Altlast aus Batch 1 und Kandidaten für den nächsten Aufräumschnitt.
- **Hooks muss man selbst einschalten.** `npm run hooks:install` setzt `core.hooksPath=.githooks`; `package.json` hat derzeit kein `prepare`-Skript, das dies bei `npm ci` automatisch täte. Der Kommentar in `devtools/install-hooks.mjs` sagt das jetzt ehrlich.
- **Kleinere Grenzen.** `GET /api/events/stream` sendet alle 15 s einen Ping; Ping-Takt und Schreibfehler nach Trennung sind ungetestet. Die Token-Übergabe `?token=` bleibt in der Browser-URL stehen. Tote Labels (`completed` in `views.jsx`, `.state-completed` in `style.css`) sind nach dem Zustandsfix ohne Wirkung stehen geblieben. Die Event-Typen `message.delivered`, `message.answered` und `skill.fused` haben keinen Erzeuger.
- **CI und Push.** Der Workflow deckt `mobile-rebuild-clean` ab; ein Lauf auf GitHub nach dem Push ist in dieser Runde nicht beobachtet. Die Messläufe fanden vor dem Push statt: Der lokale Batch-2-Commit `e7b25cd` wurde vor dem Push auf `9a237ae` amendiert (Doku-Korrekturen, Entfernen der alten Vorlage `factory/.env.example` und der drei Workspace-Marker) und fast-forward auf `origin/mobile-rebuild-clean` gepusht (`c2eab42..9a237ae`), wo vorher `c2eab42` stand. Diese Doku-Korrektur folgt als eigener Commit.
- **`sammel` und `main` sind nicht unsere Baustelle.** Der Branch `mobile-rebuild-clean` trägt den Neubau; die neun neuen `sammel`-Commits seit Batch 1 (bis `4a5f784`) betreffen nur Legacy-Bestand und alte Doku und wurden nicht per Cherry-Pick übernommen; die Notiz-Key-Idee und der Arbeitsbaum-Fundort stecken in neuer Form in `factory/core/keys.mjs`. `origin/main` steht unverändert auf `332b5d9`.

## Kapitel 06 · Die Erkenntnis

**ERZÄHLER**

Zwei Nächte Arbeit, und zum ersten Mal gibt es eine Werkstatt, die einen Auftrag annimmt, ihn abarbeitet, ein Paket schnürt und darüber eine Geschichte mit nummerierten Ereignissen erzählt, die die Bühne lesen kann.

> **! LILLITH · REVIEW**
>
> „Vierhundert Zeilen weniger Lüge wären mir lieber als sieben Stufen, die noch kein Mensch im Browser gesehen hat.“
>
> **⇢ SHINON · ORCHESTRIERUNG**
>
> „Beides kommt. Erst die sieben Stufen, dann die Augen. Aber die Stufen sind schon keine Behauptung mehr.“

Die nächsten Bausteine für **Batch 3**: ein separates Anwendungsziel für Deliverables statt des Agenten-Workspaces samt persistiertem `applied`-Zustand, ein HTTP-Weg für Missionen samt Missionssicht im Snapshot und in der UI, die Browser-Abnahme der Live-RPG-Bühne mit echtem Daemon und Fake- oder Testanbieter, ein echter Provider-Lauf mit der Keys-Datei samt Key-Rotation über Pools bei 401/429, das Aufräumen der übrigen 28 Rollen-Prompts und eine Werkzeugfreigabe je Rolle (lesende Rollen ohne `write_file`), Skill-Trigger und Beschreibungen für die Bibliothek, das Entfernen der ungenutzten Dev-Abhängigkeiten, `prepare` für die Hooks, ein Schema-Wächter im Store sowie das Entfernen toter UI-Reste. Details stehen im lokalen, gitignorierten Kontext unter `.freebuff/context/`.

## Anhang A · Befehle

| Befehl | Zweck |
|---|---|
| `npm ci` | Abhängigkeiten aus dem Lockfile |
| `npm run build:ui` | UI nach `factory/ui-dist` bauen |
| `npm start` / `npm run daemon` | Daemon starten (`node factory/api/main.mjs`) |
| `npm run dev:ui` | Vite-Dev-Server, proxyt `/api` auf `FACTORY_DEV_API` |
| `npm test` | Test-Runner mit Pflichtfällen (`node tests/run.mjs`) |
| `npm run gate` | Tests + LOC-Cap + Mutations-Gate |
| `npm run gate:loc` | LOC-Cap (300/400, Legacy-Liste leer) |
| `npm run gate:mutation` | Mutations-Gate (141 Mutanten in 11 Manifesten) |
| `npm run gate:message -- --file <datei>` | Nachrichten-Gate prüfen |
| `npm run gate:commit` | Geheimnis-Gate gegen den Index prüfen |
| `npm run hooks:install` | lokale Git-Hooks aktivieren |
| `npm run flow:*` | Werkzeuge für den `sammel`-Fluss (Batch 1); nicht für diesen Branch |

## Anhang B · Struktur

```
factory/              Produkt
  core/               Fundament: status, contract, events, paths, keys, config
  runtime/            Queue, Turn, Missionen, Provider, LLM-Client, Store, Werkzeuge
  skills/             die eine Skill-Engine: model, loader, builtins, select, run, progression
  delivery/           udiff, apply, report, deliverable, fs-apply
  events/             Event-Log mit monotoner Sequenz
  api/                auth, http, routes, sse, static, server, main
  app/                React-UI (Quests, Figuren, Beute) + client/{store,api,sse}
  roles/              35 Rollenprofile (7 Stufen-Rollen JSON-konsistent)
  skill/              22 Skill-Bibliotheken (*.md)
  contracts/          output.json
  providers/          index.json (14 Anbieter, inkl. Fallback-Slots)
  config.json         Konfiguration (Port 7717, Host 127.0.0.1, autonomy 2)
  keys.example        Vorlage für die eine Keys-Datei
  data/ state/ workspaces/ ui-dist/   Laufzeit und Build (gitignored)
devtools/             Entwicklerwerkzeuge (nie von factory/ importiert)
  gates/              message-gate, commit-gate, loc-cap, mutation-gate
  flow/               git-flow (sammel-Fluss)
  legacy-loc.json     leer
tests/                Tests (nie von factory/ importiert)
  run.mjs, helpers/   Runner und Harness
  core/ runtime/ skills/ delivery/ ui/ events/ api/ devtools/ meta/
  mutation/           11 Mutations-Manifeste
.github/workflows/    ci.yml (main, sammel, mobile-rebuild-clean)
.githooks/            pre-commit, commit-msg, pre-push
docs/                 ARCHITEKTUR.md, TESTGATE.md
```

## Anhang C · Redaktionsregeln dieser README

- Jede Zahl braucht einen Lauf aus dieser Runde; keine geschätzten Zähler, keine alten Momentaufnahmen.
- Was nicht geprüft ist, steht unter „Was wir nicht behaupten“ — auch wenn es unangenehm ist.
- Die Doku wird vor jedem Push von einem Auditor sequenziell nachgezogen; der Stil dieser README bleibt die Vorlage, der Inhalt der aktuelle Baum.
- Keine kaputten Bildlinks, keine erfundenen Screenshots, keine erfundenen Agenten, Jobs, XP oder Drops.
