# The Factory: Ein illustrierter Vorfallbericht

**Agent Factory · Pre-Release `0.0.1-alpha` · Neuaufbau, Batch 3, Gate-Wahrheit + Batch 4 P0-1 (Missions-HTTP) + P0-2 (Missions-UI)**<br>
*Eine Novelle über eine Agentenwerkstatt, die ihren alten Bausschutt weggeräumt hat — und über eine vierte Nacht, in der Missionen ein offenes Auftragsfenster bekommen, eine ehrliche View im Snapshot und eine Missionsbühne in der Oberfläche, die im Browser noch auf ihre Abnahme wartet.*

> **Redaktioneller Hinweis.** Erzähler, Dialoge und Kapitelrahmen sind erfundene Rahmung. Namen, Rollen und Akzente der fünf Kernfiguren stammen aus `factory/app/cast.mjs`; die Sätze, die ihnen hier in den Mund gelegt werden, sind Literatur und keine Zitate aus einer Datei. Jede technische Aussage ist Stand **17.12.2026** auf dem Branch `mobile-rebuild-clean` (Basis `6dbb429`, Batch 2, plus Batch 3, Slice Gate-Wahrheit, Batch 4 P0-1 Missions-HTTP und P0-2 Missions-UI) und im Baum belegbar; Zahlen stehen nur dort, wo ein Lauf sie in dieser Runde ausgegeben hat. Diese Ausgabe erscheint weiterhin ohne Bilder: Der alte Beweis-, Bild- und Doku-Ballast wurde gelöscht, und es gibt keine erfundenen Screenshots. Was die Oberfläche zeigt, ist beschrieben, aber in dieser Runde nicht im Browser angesehen worden; die Missions-UI ist in reinen Client-Modulen (Store, API-Client, Missionslogik) in Node getestet und baut mit Vite, die JSX-Komponenten wurden aber nicht im Browser gerendert oder geklickt. Die echten Provider- und Apply-Nachweise liefen über die Runtime und die Missions-CLI, der Missions-Endpunkt wurde per echtem HTTP-Aufruf gegen einen lokalen Server auf Port 0 geprüft, nicht über einen Browser-Klick.

**Inhalt:** [Bevor die Vorstellung beginnt](#bevor-die-vorstellung-beginnt) · [Besetzung](#besetzung) · [01 Das Baufeld](#kapitel-01--das-baufeld) · [02 Die Werkbank](#kapitel-02--die-werkbank) · [03 Die eine Skill-Engine und die Beute](#kapitel-03--die-eine-skill-engine-und-die-beute) · [04 Ereignisse, API und die Tür](#kapitel-04--ereignisse-api-und-die-tür) · [05 Die Prüfung](#kapitel-05--die-prüfung) · [06 Die Erkenntnis](#kapitel-06--die-erkenntnis) · [Anhänge](#anhang-a--befehle)

## Bevor die Vorstellung beginnt

**Voraussetzungen:** Node.js `>= 24.15.0` und npm. Zur Laufzeit tragen React 19 und React DOM die Oberfläche; Vite 8 und das React-Plugin bauen sie. Alles andere ist in Node eingebaut (`node:sqlite`, `node:http`, `fetch`).

```sh
npm ci
npm run build:ui    # baut factory/ui-dist (gitignored)
npm start           # Daemon auf http://127.0.0.1:7717 (Port/Host aus factory/config.json)
npm test            # 44 Testdateien, 503 Faelle mit Pflicht-IDs
npm run gate        # Tests + LOC-Cap + Mutations-Gate
npm run mission -- --goal "<Ziel>" [--apply] [--target <dir>] [--json]
```

**Keys-Datei.** Es gibt genau eine Logik für alle Anbieter. Gesucht wird in dieser Reihenfolge: `FACTORY_KEYS_FILE` (Override, relativ zum Projektroot oder absolut), `factory/keys.env`, `factory/.env`, `.env` im Projektroot, sonst wieder `factory/keys.env` (fehlt sie, gibt es keine Keys). Prozess-Umgebungsvariablen schlagen die Datei, jede Abfrage liest frisch. Nach außen gehen nur Metadaten (Name, Quelle, Anzahl) und bei Läufen Provider-ID, Modell, Key-Slot-Namen, Versuche und Status — niemals Werte. Vorlage: `factory/keys.example`; die alte Legacy-Vorlage `factory/.env.example` ist gelöscht. `.env`, `factory/.env` und `factory/keys.env` sind gitignored und nicht im Index; `.gitignore` und das Commit-Gate decken alle drei ab. Für die UI und die API gibt es einen getrennten Zugang: `FACTORY_AUTH_TOKEN` ist kein Provider-Key, sondern das Schloss vor der API.

**Das tatsächliche Format der vorhandenen `factory/.env`.** Eine rein strukturelle Prüfung (ohne Werte zu lesen oder auszugeben) ergab: 7266 Bytes, 134 Zeilen, 76 Kommentarzeilen, 30 Leerzeilen und 27 schlichte `NAME=wert`-Zeilen mit 27 eindeutigen Namen — kein `export`, keine Anführungszeichen, keine Komma-Listen, keine Leerzeichen in Werten, keine Fortsetzungen, keine Duplikate, kein BOM, kein CRLF. Der Parser liest diese Datei bereits vollständig (27 Einträge, 0 Fehler); die frühere Abweichung war der fehlende Lookup-Pfad `factory/.env`, nicht das Format. Für verwandte `.env`-Formen wurde der Parser in Batch 3 generisch gehärtet: BOM am Dateianfang, CRLF, `export NAME=wert`, Leerzeichen um Name/`=`, unquoted Komma-Listen, doppelte Namen, Zeilenfortsetzung mit `\` am Zeilenende (Kommentarzeilen werden nicht fortgesetzt, Fehler nennen die Startzeile), Inline-Kommentare bei unquoted nur bei Leerzeichen vor `#` (`a#b` bleibt Wert) und Quotes mit Trailing-Leerzeichen/`#`-Kommentar (sonst Fehler). Unbekannte Feldnamen bleiben erhalten und werden von `keyMeta()` als Metadaten gelistet. `KEY: wert` ist kein Zuweisungsformat: der strenge Parser wirft, das tolerante Lesen behandelt es als Freitext für bekannte Präfixe.

**Notiz-Dateien als Keys-Quelle.** `readKeysFile` liest tolerant: Zeilen mit `=` werden streng geparst (ungültige Namen oder offene Anführungszeichen werfen weiter, ohne Inhalte zu wiederholen), Zeilen ohne `=` gelten als Freitext und werden nur auf bekannte Schlüssel-Präfixe durchsucht. Ein Treffer wird zu einem Pool je Anbieter gebündelt (mindestens 12 Zeichen, höchstens 10 pro Pool, keine Duplikate); explizite Zeilen behalten Vorrang, Freitext ohne bekannten Präfix bleibt folgenlos — auch ein einzelner Name wie `OPENROUTER_API_KEY` ohne `=`. Der strenge Parser `parseKeys(text)` bleibt der Default und verlangt in jeder Zeile `NAME=wert`.

**Providerwahl und Rotation.** `factory/providers/index.json` nennt 14 Anbieter in Reihenfolge, je mit `baseUrl`, `defaultModel`, `keyEnv` und `maxTokens`. Der erste Kandidat mit hinterlegtem Key gewinnt; leere oder reine Leerzeichen-Werte werden ignoriert, gültige Werte getrimmt und dedupliziert. Anbieter mit leerer `keyEnv` (lokale Läufe wie `ollama`, `lmstudio`, `custom`) dürfen ohne Key antreten. `FACTORY_PROVIDER` erzwingt einen Anbieter, `FACTORY_MODEL` überschreibt das Modell. Der Client spricht OpenAI-kompatibel `POST {baseUrl}/chat/completions`; 401/403 liefern `key_rejected` (Exit 91) ohne Upstream-Body, 429/5xx `provider_unavailable` (Exit 90) mit auf 200 Zeichen gekürztem, um den gesendeten Key redigiertem Body, Netz/Timeout/JSON-Fehler ohne HTTP-Status. Für Pools und Fallback-Slots stehen in `keyEnv` u. a. `NVIDIA_API_KEY`, `NVIDIA_API_KEY_2`, `CCR_NVIDIA_API_KEY`, `OPENROUTER_API_KEY`, `OPENROUTER_API_KEY_2`, `AGNES_API_KEY`, `AGNES_API_KEY_2`. `resolveProvider` liefert alle nicht-leeren Werte aller Slots als geordnete Kandidaten (`keys: [{apiKey, keyName}]`); `apiKey`/`keyName` bleiben der erste Kandidat. Der Turn rotiert auf den nächsten Kandidaten nur bei `key_rejected` (401/403) oder `provider_unavailable` mit HTTP-Status 429 oder ≥ 500 — nicht bei Netzfehlern, Timeouts, anderen 4xx oder Vertragsfehlern. Sichtbar sind `provider.resolved` (`providerId`, `model`, `keyName`, `keyNames`) und `result.provider`/`result.attempts` (`keyName`, `code`, `status`), niemals Key-Werte. Die tolerante Lesung erkennt Freitext-Präfixe über `DUMP_PREFIXES` (`sk-or-`/`sk-pro-` → `OPENROUTER_API_KEY`, `nvapi-` → `NVIDIA_API_KEY`, `sk-lnv` → `AGNES_API_KEY`, `sk-ccr-` → `CCR_KEY_LOCAL_GATEWAY`, `ccr-profile-` → `CCR_KEY_PROFILE_CLAUDE_CODE_2`, `sk-6b` → `NINEROUTER_GATEWAY_KEY`, `zlai-` → `ZEROLIMIT_API_KEY`, `sk_` → `ELEVENLABS_API_KEY`).

**Der Stand in einem Satz.** Batch 3 hat den Neubau aus Batch 2 auf echte Abnahme gezogen: die vorhandene `factory/.env` wird vollständig gelesen, Key-Pools rotieren bei 401/403/429/5xx, Deliverables landen über ein getrenntes Ziel (`FACTORY_APPLY_DIR`) mit persistiertem `applied` auf der Platte, Missions-CLI und eine echte Mission gegen NVIDIA liefen bis zum Patch mit Bericht durch sieben Stufen, und nur `editor` darf technisch schreiben. **Batch 4 P0-1** ergänzt den Missions-HTTP-Endpunkt: `POST /api/missions` startet nicht blockierend mit 201, `GET /api/missions` und `GET /api/missions/:id` lesen, `GET /api/snapshot` trägt zusätzlich `missions`, und die bestehende Auth-Wand schützt alle Missionspfade. **Batch 4 P0-2** ergänzt die Missions-UI: ein Tab Missionen zeigt `snapshot.missions` mit Zustand, Stufe und echten Job-Referenzen, startet Missionen über `POST /api/missions` mit ehrlichen Fehler- und Auth-Meldungen und lädt bei `job.assigned` über den bestehenden SSE-Pfad einmal den Snapshot; die Browser-Abnahme bleibt offen. Gates prüfen 503 Fälle in 44 Dateien, 239 Mutanten in 14 Manifesten und den LOC-Cap (50 Produktdateien, 72 Werkzeugdateien, 0 Legacy-Ausnahmen).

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

**≡ JENOVA · CROSSCHECKING (Batch 3)**

„Auch vor dieser Runde stand die Außenwelt nicht still: `origin/sammel` ging von `4a5f784` auf `d1f1517` — `b4b60d4` (‚Schleifen brechen jetzt von selbst …‘) plus Merge `d1f1517`. Wieder nur Legacy-Pfade (`factory/lib/**`, `factory/test/**`, `factory/ui-dist/l4-app.js`, `docs/audits/*`, `INVENTAR.csv`), wieder kein Cherry-Pick; die Schleifen-Idee liegt als offener Punkt im Kontext. `origin/main` blieb `332b5d9`, und die Batch-3-Commits bewegen nur `mobile-rebuild-clean`.“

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
- Rolle laden (`factory/roles/<role>.txt`) → Skill-Engine wählen (max. 3) → Provider und Key-Kandidaten auflösen (`provider.resolved`) → Werkzeugschleife (höchstens `maxSteps` Runden) → Ergebnisvertrag als JSON aus der Antwort schneiden → `validateContract` aus `factory/core/contract.mjs` → Skill-Validatoren → Deliverable bauen → XP/Level fortschreiben → Job abschließen und Ereignis schreiben.
- **Werkzeugrechte je Rolle:** `WRITE_ROLES = ['editor']` in `factory/runtime/tools.mjs`; nur `editor` bekommt `write_file` angeboten und darf schreiben, alle anderen Rollen sehen nur `list_files` und `read_file`. Ein verbotener Aufruf endet als `tool_forbidden`, ohne Dateiänderung. Die Werkzeuge schreiben nur im Agenten-Workspace (`FACTORY_WORKSPACE`, Default `factory/workspaces/default`) und nutzen den Pfadwächter aus `factory/core/paths.mjs`; `.git`, `.githooks`, `.env*`, `keys.env` und `factory/secrets` sind schreibgeschützt. Pfadfehler gehen als Fehlertext an das Modell zurück, statt den Turn abzustürzen.
- `CONTRACT_RULES` und `buildMessages` sind für Tests exportiert. Die Regeln nennen die drei echten Werkzeuge, die rollenspezifischen Pflichtfelder (`scope`/`acceptance` für `orchestrator`, `verdict`/`findings` für `crosscheck` und `evil-twin`), die Status-Werte, die Evidence-Warnung und die prüfbare Berichtsregel: `summary` braucht mindestens drei Wörter und ein Satzzeichen am Ende, bei Dateiänderungen mindestens ein Test mit `status: "passed"` und Beleg, `changeReasons` genau für die geänderten Pfade; `complete` ohne bestandenen Test wird zu `partial`. `buildMessages` ersetzt `{{auftrag}}` und `{{"Skillinhalt"}}` und entfernt danach übrig gebliebene `{{...}}`-Platzhalter, sodass kein rohes Token im Systemprompt stehen bleibt.
- Jeder Ausgang hat einen benannten Exit-Code: `0` gültig, `3` kein Key, `90` Anbieter nicht erreichbar, `91` Key abgelehnt, `95` Vertrag fehlt oder ungültig, `96` offen, `97` Rolle unbekannt, `99` Laufzeitfehler. Skill-Befunde bei Status `complete` stufen den Lauf auf `complete_with_warnings` herunter, statt sie zu verschlucken. Ergebnisse tragen `provider` (`providerId`, `model`, `keyName`) und `attempts` (`keyName`, `code`, `status`) ohne Key-Werte.
- **Key-Rotation im Turn:** Bei `key_rejected` (401/403) oder `provider_unavailable` mit HTTP-Status 429 oder ≥ 500 probiert der Turn den nächsten Kandidaten aus `route.keys` mit frischer Message-Kopie; Netzfehler, Timeouts, andere 4xx und Vertragsfehler rotieren nicht. Der HTTP-Client setzt bei HTTP-Fehlern `error.status`; 401/403 geben keinen Body wieder, 429/5xx redigieren den Body um den gesendeten Key, bevor er auf 200 Zeichen gekürzt wird.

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

- `complete` und `complete_with_warnings` gehen eine Stufe weiter; nach `push` steht die Mission auf `done`. `partial` und `blocked` setzen sie auf `blocked`, `failed` auf `failed`. Fortsetzungen desselben Laufs laufen über den Generationsdeckel weiter. Missionen sind über `runtime.submitMission`, die CLI (`npm run mission -- --goal "..."`, `factory/cli/mission.mjs`) und den HTTP-Endpunkt (`GET/POST /api/missions`, `GET /api/missions/:id`) startbar und lesbar; die API kennt zusätzlich `POST /api/jobs` mit optionalem `missionId` und `stage`. Die UI hat jetzt einen Tab Missionen mit Missionsliste aus `snapshot.missions`, Startknopf über `POST /api/missions` und ehrlichen Fehlermeldungen; die Browser-Abnahme steht noch aus.
- Die sieben Stufen-Prompts in `factory/roles/` sind auf den JSON-Ergebnisvertrag und ehrliche Rollenpflichten gezogen: `findings: []` ist für Reviews ausdrücklich gültig, `block` braucht ein konkretes Problem, `test-agent` und `gate` erfinden keine Testläufe, nur `editor` schreibt Dateien, `publish` liefert den Abschlussbericht; `gate` verlangt ausdrücklich ein JSON-Objekt. Die SKILLS-Zeilen sind erhalten, damit die Skill-Engine weiterlädt. Neun weitere Rollen-Prompts (`basher`, `main`, `preflight`, `department-manager`, `team-lead`, `kontext`, `code-searcher`, `code-researcher`, `file-picker`) enthalten noch Legacy-Werkzeug- und Pfadnamen (siehe „Was wir nicht behaupten“).

**4. Provider und Keys** — `factory/runtime/providers.mjs`, `factory/runtime/llm-client.mjs`
- `resolveProvider` geht die Kandidaten aus `factory/providers/index.json` durch und nimmt den ersten mit Key (oder mit leerer `keyEnv`). Leere oder Whitespace-Werte gelten nicht als Key; gültige Werte werden getrimmt und dedupliziert. Das Ergebnis enthält `keys: [{apiKey, keyName}]` über alle `keyEnv`-Slots in Reihenfolge (keyless: `keys: []`); `apiKey`/`keyName` bleiben der erste Kandidat. Unbekannter oder schlüsselloser `FACTORY_PROVIDER` endet als `no_key` (Exit 3). Der HTTP-Client hat ein injizierbares `fetch`, wirft bei `401`/`403` `key_rejected` (91) und bei `429`, `5xx`, Netzfehler, Timeout oder unlesbarer Antwort `provider_unavailable` (90) und bricht per `AbortController` ab; HTTP-Fehler tragen `error.status`. Bei 401/403 wird kein Antworttext übernommen; bei 429/5xx wird der Antworttext vor dem Kürzen auf 200 Zeichen um den gesendeten Key redigiert (`[redigiert]`). Tests sprechen mit einem geskripteten Fake-LLM, nie mit dem Netz; der echte Provider-Lauf ist in Kapitel 05 belegt.

## Kapitel 03 · Die eine Skill-Engine und die Beute

**ERZÄHLER**

Es gibt genau eine Skill-Engine, eine Skill-Bibliothek und einen Weg, wie aus einem Lauf Beute wird.

**1. Genau eine Engine** — `factory/skills/`
- `loader.mjs` liest `factory/skill/**/*.md` (22 Dateien) und leitet Rollen-Trigger aus den `SKILLS:`-Zeilen der 35 Rollen ab; dazu kommen drei Builtins (`output-guard`, `evidence-guard`, `diff-guard`). Die Engine listet damit 25 Einträge.
- `select.mjs` wählt deterministisch höchstens drei Skills: Rollentreffer wiegen 3, Stufentreffer 2, jeder Stichworttreffer 1; Gleichstand entscheidet die ID. `run.mjs` prüft Validatoren und liefert Befunde als Liste statt als stilles Log.
- `progression.mjs` vergibt XP an derselben Skill-ID: `complete` 10, `complete_with_warnings` 6, `partial` 2, sonst 0. Skill-Level folgen den Schwellen `[0, 30, 80, 150, 250, 400]`, das Rollen-Level ist `1 + floor(Gesamt-XP / 100)`. Der Turn schreibt Fortschritt in den Store und emittiert `skill.learned`, `skill.upgraded` und bei Rollen-Aufstieg `progression.level_up`.
- `tests/skills/one-engine.test.mjs` bewacht den Zustand: alte Skill-Pfade existieren nicht mehr, `createSkillEngine` wird im ganzen Produktbaum genau einmal definiert, und es gibt nur die Skill-Orte `factory/skill` (Bibliothek) und `factory/skills` (Engine).
- In Batch 2 wurden `factory-ui.md`, `game-projection.md` und `factory-daemon/SKILL.md` auf die neue Runtime gezogen; Batch 3 bereinigte die übrigen Legacy-Ausgabeformate (`CONTRACT:`-Block, Markdown-Ergebnisse, JSON-Beispiele ohne `role`/`summary`/`evidence`/`board`) in den Skill-Markdowns auf den JSON-Ergebnisvertrag und aktualisierte `factory-ui.md`/`game-projection.md` auf getrenntes Ziel und persistiertes `applied`. `tests/skills/contract-consistency.test.mjs` bewacht das. Die Auswahl bleibt rollengebunden; vier von 22 Markdown-Skills sind an keine Rolle gebunden und nicht automatisch wählbar (siehe Grenzen).

**2. Lieferung: Patch, Bericht, Paket** — `factory/delivery/`
- `udiff.mjs` erzeugt Unified Diffs, `apply.mjs` wendet sie strikt an (Kontext Zeichen für Zeichen, Hunk-Zähler, relative Pfade).
- `report.mjs` ergänzt `buildReport(contract, files)`: Kurzfassung aus dem Vertrag, je Datei ein Grund aus `changeReasons` oder der Standardgrund, Tests nur aus dem Vertrag, nie erfunden.
- `deliverable.mjs` schnürt `{ id, createdAt, status, patch, report, files }`; der Patch muss auf der Basis anwendbar sein und das Ergebnis exakt reproduzieren. `fs-apply.mjs` prüft zuerst das Paket, löst jeden Pfad sicher innerhalb des Zielbaums auf (kein `..`, kein absoluter Pfad, kein Symlink-Ausbruch), rechnet den Patch komplett durch, bevor sie schreibt, und rollt bei einem Schreibfehler zurück. Statusregel im Turn: `complete` mit bestandenem Test ergibt Lieferstatus `complete`, `blocked` bleibt `blocked`, alles andere `partial`; ohne Dateiänderung entsteht kein Deliverable.
- **Getrenntes Anwendungsziel und persistiertes `applied`:** `service.applyDeliverable(id)` schreibt nie in den Agenten-Workspace, sondern in das getrennte Ziel aus `FACTORY_APPLY_DIR` (relativ zu root oder absolut, Default `factory/targets/default`, gitignored). `apply-target.mjs` verweigert gleiche, verschachtelte oder über Symlinks verbundene Ziele (`apply_target_invalid`); ein fehlendes Ziel ergibt `apply_target_missing`, ein bereits angewendetes Deliverable `already_applied` (beide vor jedem Schreibversuch). Nach erfolgreichem Schreiben wird `{ applied: true, appliedAt, appliedTo }` im Job-Deliverable persistiert (JSON, keine Schema-Migration), Event `delivery.applied` mit `{ deliveryId, appliedAt, target }` emittiert und `{ applied, removed, target, appliedAt }` zurückgegeben. Fehler aus `fs-apply` (Kontext/Schreiben) speichern nichts.

> **▸ VANNON · BETREIBER**
>
> „Endlich etwas, das ich anfassen kann: ein Diff, ein Bericht, ein Paket. Kein ,lief durch'.“

**3. Die Bühne: Live-RPG aus echten Daten** — `factory/app/`
- Vier Tabs: **Quests** (Job anlegen mit Rolle und Ziel, Liste mit Zustand und Exit), **Missionen** (Liste aus `snapshot.missions` mit Ziel, Zustands-Badge, `Stufe X/7`, Fortschrittsbalken und echten Job-Chips; unbekannte Jobs bleiben `unbekannt`; keine erfundenen XP, Prozente oder Zeitstempel; Startformular „Neue Mission“ mit Label „Missionsziel“, Zeichenzähler und Knopf „Mission starten“), **Figuren** (Level, XP und Skills aus Snapshot und Events), **Beute** (Deliverables mit Status, Dateien, Bericht mit Kurzfassung, Belegen/Tests, Risiken und nächsten Schritten, Patch-Vorschau und Knopf „Anwenden“). Der Beute-Knopf ist bei bereits angewendeter Beute (`applied`) oder fehlendem Ziel (`applyReady === false`, Hinweis „Ziel fehlt“) deaktiviert und zeigt sonst Ziel und Zeit der Anwendung; nach Erfolg lädt `App.jsx` den Snapshot neu und nennt das Ziel im Feedback. Die Missions-UI liegt in `factory/app/MissionsView.jsx` und den reinen Helfern `factory/app/client/missions.mjs`; sie ist in Node-Tests und im Build belegt, aber nicht im Browser gerendert oder geklickt.
- Die fünf Figuren kommen aus `cast.mjs`; Akzente und Rollen sind echt, es gibt keine erfundenen Agenten, Jobs, XP oder Drops. Leere Listen zeigen einen ehrlichen Leertext.
- Der Live-Strom ist ein `fetch`-SSE-Stream auf `/api/events/stream?after=<lastSeq>`, damit der Token-Header mitgeht. Der reine Reducer `client/store.mjs` ignoriert Duplikate (`seq <= lastSeq`), erkennt Lücken (`seq > lastSeq + 1`) und fordert dann einen neuen Snapshot an; unbekannte Ereignisse werden gezählt, nicht geworfen. Job-Zustände kommen aus `payload.state` (`complete`, `complete_with_warnings`, `partial`, `blocked`, `failed`), der Event-Typ ist nur Rückfall. Für Ereignisse, deren Details nur der Snapshot trägt (`delivery.created`, `delivery.applied`, `job.completed`, `job.waiting`, `job.blocked`, `job.failed`) sowie für `job.assigned` (in der separaten Konstante `MISSION_REFRESH_EVENTS`; die bestehende Zeile `SNAPSHOT_REFRESH_EVENTS` bleibt unverändert), stößt `needsSnapshotRefresh` einen einmaligen Snapshot-Abgleich an — kein Polling, kein Timer. `applySnapshot` übernimmt persistiertes `applied`, `appliedAt`, `appliedTo` sowie `applyReady` aus `snapshot.apply.ready` (Default true) und ersetzt `missions` vollständig durch die normalisierte, deduplizierte Liste aus `snapshot.missions`; `listMissions(state)` liefert eine Kopie. Das Event `delivery.applied` setzt `applied: true` und übernimmt Zeit und Ziel (`payload.appliedTo` oder `payload.target`). Der Parser `client/sse.mjs`, der API-Client `client/api.mjs` (inklusive `createMission`) und die Missionslogik `client/missions.mjs` laufen in Node-Tests ohne DOM; die JSX-Verdrahtung in `App.jsx`/`MissionsView.jsx` wird nur gebaut, nicht gerendert.
- Gebaut wird mit `npm run build:ui` nach `factory/ui-dist/` (gitignored). Im Dev-Betrieb proxyt `npm run dev:ui` `/api` auf `FACTORY_DEV_API` (Default `http://127.0.0.1:7717`).

## Kapitel 04 · Ereignisse, API und die Tür

**≡ JENOVA · CROSSCHECKING**

„Ein Ereignis ohne Nummer ist eine Behauptung. Mit Nummer ist es eine Kette.“

**ERZÄHLER**

- **Event-Log** (`factory/events/log.mjs`): `append` validiert gegen den Katalog in `factory/core/events.mjs` (**16 Typen**, darunter `provider.resolved` mit `providerId`, `model`, `keyName`, optional `keyNames`), vergibt eine streng monotone `seq` ab 1 und hängt JSONL an (`factory/data/runtime-events.jsonl`). `delivery.applied` trägt `deliveryId`, `appliedAt` und `target`. Eine kaputte, doppelte oder rückwärts laufende Zeile in einer vorhandenen Datei ist ein benannter Fehler, kein stilles Überspringen. `list({ after, limit })`, `lastSeq()` und `subscribe(fn)` speisen API und SSE.
- **API** (`factory/api/`): Jede Antwort ist JSON, jeder Fehler hat die Form `{ error, code }`. Unbekannte Route 404, falsche Methode 405, kaputtes JSON 400, Body über 1 MB 413, unbekannte Rolle `unknown_role` 400 und unbekannte Mission-Stufe `unknown_stage` 400. `POST /api/jobs` antwortet sofort mit 201 und stößt den Tick im Hintergrund an (`autoTick`).

| Methode und Pfad | Zweck |
|---|---|
| `GET /api/health` | Lebenszeichen `{ ok, at }`, immer frei |
| `GET /api/snapshot` | `{ lastSeq, jobs, missions, deliverables, progression, apply: { ready } }`; `missions` = MissionView[] `{ id, goal, stageIndex, stage, state, jobIds, createdAt, updatedAt }` (die Missions-UI nutzt dieses Feld für ihre Liste); Deliverables tragen `applied`, `appliedAt`, `appliedTo` |
| `GET /api/jobs`, `POST /api/jobs` | Jobs lesen / anlegen (`role`, `goal`, optional `missionId`, `stage`) |
| `GET /api/missions`, `POST /api/missions` | Missionen lesen / starten; POST Body `{ goal }` (String, getrimmt, 1–4000 Zeichen, nur dieses Feld), 201 `{ mission }`; nicht blockierend (Tick als Mikrotask bei `autoTick`); ungültige Eingabe 400 `bad_request` ohne Speichern, Body > 1 MB 413 `payload_too_large` |
| `GET /api/missions/:id` | MissionView; unbekannte/fremde ID 404 `mission_missing`; falsche Methode 405 `method_not_allowed` mit `Allow` |
| `GET /api/jobs/:id` | ein Job |
| `GET /api/jobs/:id/deliverable` | Deliverable eines Jobs, einheitlich mit `applied`, `appliedAt`, `appliedTo` |
| `GET /api/deliverables` | alle Deliverables, je mit `jobId` und den Applied-Feldern |
| `POST /api/deliverables/:id/apply` | Deliverable in das getrennte Ziel (`FACTORY_APPLY_DIR`) anwenden; 200 `{ applied, removed, target, appliedAt }`; 404 `deliverable_missing`; 409 `already_applied`, `apply_target_missing`, `apply_target_invalid` oder `apply_failed` |
| `GET /api/skills` | Skill-Liste der Engine |
| `GET /api/agents` | Figuren aus dem Skill-Fortschritt: `{ role, level, xp, skills }` |
| `GET /api/events?after=N` | Ereignisse ab Sequenz `N` plus `lastSeq` (ein `after` über `lastSeq` liefert die leere Liste, verlustfrei) |
| `GET /api/events/stream?after=N` | SSE: Replay, dann live, Ping alle 15 s; `after > lastSeq` wird vor dem Öffnen mit 400 `bad_request` abgelehnt statt einen tauben Strom zu öffnen |
| `GET /` und weitere Nicht-API-Pfade | gebaute UI aus `factory/ui-dist`, ohne Verzeichnislisting und ohne Pfadausbruch |

- **Auth-Wand** (`factory/api/auth.mjs`): Auf Loopback (`127.x`, `localhost`, `::1`) ist die API ohne Token frei, solange `FACTORY_AUTH_TOKEN` nicht gesetzt ist. Ist ein Token gesetzt oder bindet der Host nicht auf Loopback, gilt die Wand für jede `/api`-Route außer `/api/health` — auch für den SSE-Strom und für fehlerhafte Anfragen; die Wand läuft vor den Routen. Ein exponierter Host ohne Token startet gar nicht erst. Akzeptiert werden `Authorization: Bearer <token>` oder `x-factory-token`, verglichen timing-safe; ein Query-Token wird nie akzeptiert, weil es in Logs landen würde. Die UI liest das Token aus `?token=` oder `localStorage` und schickt es als Header; die URL wird dabei nicht bereinigt. Die Wand gilt automatisch für `/api/missions*`: ohne Token 401, mit Token und unbekannter/fremder ID 404 `mission_missing`; eine Owner-/Mandantentrennung gibt es nicht.
- Der Daemon (`npm start` → `factory/api/main.mjs`) nutzt eigene Laufzeitdateien `factory/data/runtime.db` und `factory/data/runtime-events.jsonl`; die alte `factory/data/factory.db` hat ein anderes Schema und bleibt außen vor. Das Apply-Ziel kommt aus `FACTORY_APPLY_DIR` (relativ zu root oder absolut), sonst Default `factory/targets/default`; nur das Default-Ziel wird beim Start angelegt, ein explizit gesetztes Ziel muss der Betreiber mit Basisstand vorbereiten. Geloggt wird nur die Adresse, nie ein Schlüssel.
- **Missions-CLI und HTTP-Missionsroute:** `factory/cli/mission.mjs` (`npm run mission -- --goal "..."`) startet eine Mission ohne Server, arbeitet alle sieben Stufen sequenziell ab und gibt mit `--apply` alle noch nicht angewendeten Deliverables in Job-Reihenfolge ins getrennte Ziel frei. Optionen: `--workspace`, `--target`, `--data-dir`, `--provider`, `--model`, `--apply`, `--json`, `--max-ticks`, `--help`; Exit 0 nur bei `ok`, 1 bei Fehler/nicht ok, 2 bei Argumentfehlern. Die Ausgabe ist eine Whitelist-Metadata-Summary ohne Keys, Header, Bodies oder rohe Verträge. Zusätzlich startet `POST /api/missions` eine Mission über die HTTP-API (nicht blockierend, Antwort 201 `{ mission }` vor dem Hintergrund-Tick); `GET /api/missions`, `GET /api/missions/:id` und `snapshot.missions` lesen denselben Store. Missionen erzeugen keine eigenen `mission.*`-Events; der erste Stufen-Job loggt `job.assigned`, Folgestufen laufen über Job-/Delivery-Events. Die Missions-UI nutzt `snapshot.missions`, startet über `POST /api/missions` mit `{ goal }` (getrimmt, 1–4000 Zeichen), zeigt Fehler wie 400 `bad_request`, 401 `unauthorized`, 409 `mission_exists`, 413 `payload_too_large`, 500 oder Netzwerkfehler ehrlich als `role="alert"` mit Code und Status an (kein Erfolgstext bei Fehler) und lädt nach einem erfolgreichen POST sowie bei `job.assigned` einmal den Snapshot; kein Polling. Die Browser-Abnahme bleibt offen.

## Kapitel 05 · Die Prüfung

**≡ JENOVA · CROSSCHECKING**

„Ich glaube dir. Aber ich prüfe es.“

**ERZÄHLER**

Entwicklerwerkzeuge wohnen physisch getrennt von der Fabrik: `factory/` ist Produkt, `devtools/` und `tests/` sind Werkzeug und Prüfung, und `factory/` importiert nichts daraus. `devtools/legacy-loc.json` ist leer — es gibt keine Ausnahme mehr vom LOC-Cap.

- **Test-Runner** (`tests/run.mjs`): Jede Testdatei läuft in einem eigenen Kindprozess mit Timeout und exportiert `export const required = [...]`. Fehlt `required`, ist sie leer, fehlt eine Pflicht-ID, gibt es 0 Fälle, doppelte IDs, einen Importfehler, einen Timeout oder 0 Testdateien, ist der Lauf rot. Jeder angefragte `--scope` muss einzeln mindestens eine Testdatei treffen; doppelte Fall-IDs über Dateigrenzen sind rot; nach dem Start von `__runAll()` ist keine späte Testregistrierung mehr möglich. Einen Skip-Mechanismus gibt es nicht. Die 19 Metatests in `tests/meta/runner.test.mjs` beweisen diese roten Ausgänge mit Fixtures, ebenso den `--json`-Fehlerpfad und ungültige `required`-Einträge.
- **Mutations-Gate** (`devtools/gates/mutation-gate.mjs`): **239 Mutanten in 14 Manifesten** (`tests/mutation/*.json`), darunter `missions.json` mit 18 Mutanten und das neue `ui-missions.json` mit 26 Mutanten (10 Store, 5 API-Client, 11 Missions-Logik; Scope `ui/missions.test.mjs`). Der Gate kopiert den Baum in ein Temp-Verzeichnis (ohne `.env`, `keys.env`, `factory/targets`, `factory/workspaces`, `factory/data`, Build u. a.), prüft vorher die unmutierte Baseline jedes Scopes (grün, Dateien > 0, Fälle > 0) und ersetzt je Mutant genau eine Stelle. Als „getötet“ zählt nur ein Lauf mit Exit ≠ 0, lesbarem Runner-JSON und mindestens einem wirklich gescheiterten Testfall; ein reiner Import-/Syntaxfehler ohne gelaufene Fälle, ein Timeout, fehlendes JSON oder ein falscher Scope ist Gate-rot. Die sieben Selbsttestfälle decken genau diese Fälle ab. Mit `--report <datei>` schreibt das Gate zusätzlich ein persistentes JSON (`factory.mutation-report.v1`) mit ISO-Zeitstempel, reproduzierbarem Befehl, `argv`, ehrlichem `exitCode` und einer Bilanz aus den tatsächlichen Statuswerten (`totals {total, killed, survived, invalid, error}`), der Liste der `manifests` und allen `results`. Der Report wird auch bei überlebenden, ungültigen oder fatal gescheiterten Läufen mit `ok: false` und `exitCode: 1` geschrieben; ein nicht schreibbarer Pfad oder ein fehlender Wert hinter `--report` beendet das Gate rot, nie still grün. Ohne `--report` bleibt das Verhalten unverändert. Der aktuelle vollständige Lauf mit Report liegt lokal unter `.freebuff/context/mutation-20261216T235530Z.json` (gitignored, regenerierbar mit `npm run gate:mutation -- --report <datei>`); die früheren Läufe `.freebuff/context/mutation-20261216T225324Z.json` (P0-1) und `.freebuff/context/mutation-20261216T221308Z.json` (Gate-Wahrheit) bleiben als Historie liegen.
- **LOC-Cap** (`devtools/gates/loc-cap.mjs`): Produktdateien unter `factory/` höchstens 300 Zeilen, `devtools/` und `tests/` höchstens 400; `workspaces`, `targets`, `data`, `state`, `secrets`, `ui-dist` und `.freebuff` werden nicht mitgezählt. `--write` verweigert jeden Zuwachs. Das Gate prüft Dateilängen; die Regel „Funktionen höchstens 60 Zeilen“ ist Konvention, kein Gate.
- **Nachrichten- und Commit-Gate**: `message-gate.mjs` verlangt einen Satz als Kopf (höchstens 72 Zeichen, Satzzeichen, mindestens drei Wörter), eine Leerzeile, mindestens 100 Wörter Rumpf, Zeilen unter 100 Zeichen, vollständige Sätze, Bildsprache und verbietet Trailer wie `Generated with` oder `Co-Authored-By`. `commit-gate.mjs` blockt Geheimnisse im Index (`.env`, `.env.*` außer `.env.example`, `keys.env`, `factory/secrets/**`; damit auch `factory/.env`). Die Hooks unter `.githooks/` rufen beide auf; aktiviert werden sie mit `npm run hooks:install`.
- **CI** (`.github/workflows/ci.yml`): Trigger für Push auf `main`, `sammel` und `mobile-rebuild-clean`, für Pull Requests und manuell; Schritte `npm ci`, `npm test`, `npm run gate:loc`, `npm run gate:mutation`, `npm run build:ui`; kein `|| true`, kein `continue-on-error`.

### ≡ Was wir in Batch 3, Gate-Wahrheit, Batch 4 P0-1 und P0-2 nachweisen können

Alle Angaben sind in dieser Runde auf `mobile-rebuild-clean` (Basis `6dbb429` plus Batch 3, Slice Gate-Wahrheit, Batch 4 P0-1 und P0-2) ausgeführt:

| Befehl | Beobachtetes Ergebnis |
|---|---|
| `npm test` | Exit 0 — 44 Testdateien, 503 Fälle, 503 bestanden, 0 gescheitert, `GATE gruen` |
| Verteilung der Fälle | api 6/52, cli 1/7, core 6/80, delivery 5/56, devtools 2/28, events 1/9, meta 1/19, runtime 10/123, skills 8/79, ui 4/50 |
| `node tests/run.mjs --scope ui` | Exit 0 — 4 Dateien, 50 Fälle, 50 bestanden; darunter `tests/ui/missions.test.mjs` mit 13 Pflichtfällen `ui.missions.*` und `tests/ui/api.test.mjs` mit 13 Fällen (3 neue `ui.api.create_mission_*`) |
| `node tests/run.mjs --scope ui/missions.test.mjs` | Exit 0 — 1 Datei, 13 Fälle, 13 bestanden |
| `node tests/run.mjs --scope api` | Exit 0 — 6 Dateien, 52 Fälle, 52 bestanden; darunter die Datei `tests/api/missions.test.mjs` mit 9 Pflichtfällen `api.missions.*` |
| `node tests/run.mjs --scope runtime/store.test.mjs` | Exit 0 — 1 Datei, 15 Fälle, 15 bestanden; Pflichtfall `runtime.store.missions_listed` |
| `node tests/run.mjs --scope meta` | Exit 0 — 1 Datei, 19 Fälle; beweist Rot bei fehlendem/leerem `required`, fehlender Pflicht-ID, 0 Fällen, Doppel-ID, Importfehler, Timeout, 0 Testdateien, mehreren Scopes mit fehlendem Treffer, doppelten IDs über Dateien, später Registrierung, ungültigen `required`-Einträgen und im `--json`-Fehlerpfad |
| `node tests/run.mjs --scope devtools` | Exit 0 — 2 Dateien, 28 Fälle, 28 bestanden; die 6 neuen `report_*`-Pflichtfälle (Berichts-Payload, Survivor, fatal, Schreiben, Schreibfehler, Argumentfehler) waren zuerst rot (Importfehler: Exporte fehlten), danach grün |
| `npm run gate:loc` | Exit 0 — 50 Produktdateien, 72 Werkzeug-/Testdateien, 0 Legacy-Einträge, Grenze 300/400 |
| `node devtools/gates/loc-cap.mjs --self-test` | Exit 0 — 8/8 Fälle |
| `node devtools/gates/mutation-gate.mjs --report .freebuff/context/mutation-20261216T235530Z.json` | Exit 0 — 239/239 Mutanten getötet, 0 überlebt, 0 ungültig, 0 Fehler (14 Manifeste: api 19, cli 6, core 16, delivery 15, devtools 6, events 5, keys 26, llm 5, missions 18, runner 2, runtime 53, skills 24, ui 18, ui-missions 26); Lauf 23:55:30Z–00:03:29Z (ca. 8 min), `generatedAt` 2026-12-17T00:03:29.085Z; Report, Log und Exit-Datei unter `.freebuff/context/` (gitignored, nicht im Commit; regenerierbar mit `npm run gate:mutation -- --report <datei>`); Validator PASS (14 Manifeste, 239 Mutanten, 26 `ui.missions.*`, 18 `missions.*`) |
| `node devtools/gates/mutation-gate.mjs --only ui.missions.` | Exit 0 — 26/26 Mutanten getötet, 0 überlebt, 0 ungültig, 0 Fehler |
| Batch 4 P0-1 (historisch, `.freebuff/context/mutation-20261216T225324Z.json`) | Exit 0 — 213/213 Mutanten getötet, 0 überlebt, 0 ungültig, 0 Fehler (13 Manifeste: api 19, cli 6, core 16, delivery 15, devtools 6, events 5, keys 26, llm 5, missions 18, runner 2, runtime 53, skills 24, ui 18); Lauf 22:53:24Z–23:05:39Z (12 min 15 s), `generatedAt` 2026-12-16T23:05:39.076Z |
| `node devtools/gates/mutation-gate.mjs --only missions.` (P0-1-Historie) | Exit 0 — 20/20 Mutanten getötet (18 neue `missions.*` plus 2 bestehende `runtime.missions.*`, die der Filter mit trifft), 0 überlebt |
| Gate-Wahrheit-Lauf (historisch, `.freebuff/context/mutation-20261216T221308Z.json`) | Exit 0 — 195/195 Mutanten getötet, 0 überlebt, 0 ungültig, 0 Fehler (12 Manifeste: api 19, cli 6, core 16, delivery 15, devtools 6, events 5, keys 26, llm 5, runner 2, runtime 53, skills 24, ui 18); Lauf 22:13:08Z–22:20:04Z (6 min 56 s), `generatedAt` 2026-12-16T22:20:04.691Z |
| `node devtools/gates/mutation-gate.mjs --self-test` | Exit 0 — 7/7 Fälle |
| `npm run build:ui` | Exit 0 — 23 Module; `index.html` 0,45 kB, CSS 6,88 kB, JS 243,93 kB (gzip 76,31 kB); gebaut in 94 ms (weitere Läufe 116/119 ms) |
| Timeout-Härtung (`tests/cli/mission.test.mjs`) | Ursache: SQLite-Fsync im `/tmp`-Overlay (Benchmark 75 Writes + 75 EventLog-Appends: 5765 ms `/tmp` vs. 6,6 ms `/dev/shm`; echter `runMission`-Lauf 3805 ms vs. 13 ms). Test-only `tempBase()` nutzt `/dev/shm` mit Fallback `os.tmpdir()`, kein Timeout erhöht, kein Skip, keine Assertion abgeschwächt. Isoliert mit Default-Timeout: Exit 0, 7/7 in 118 ms (Verify 121–141 ms, 3×); voller Lauf 44/503 in 14,963 s; Restrisiko: Umgebungen ohne beschreibbares `/dev/shm` bleiben langsam |
| Live-HTTP-Probe (`node .freebuff/context/probe-missions.mjs`, lokal/gitignored) | Exit 0 — 22/22 Checks grün gegen einen echten Server auf Port 0; ohne/falsches/Query-Token 401, ungültige Goals 400 `bad_request` ohne Speichern, gültiger Start 201 mit Mission-ID, Snapshot mit `missions`, fremde Mission 404 `mission_missing`, `job.assigned` ohne `mission.*`-Events, kein Fehlerpfad mit 200 |
| `node devtools/gates/commit-gate.mjs --self-test` | Exit 0 — 8/8 Fälle; CLI: `COMMIT GATE pass — keine Geheimnisse im Index.` |
| `node devtools/gates/message-gate.mjs` | kaputte Nachricht Exit 1 mit Begründung; gültige Nachricht Exit 0 |
| Engine-Bestand | 22 Bibliotheks-Skills plus 3 Builtins = 25 Einträge; 35 Rollen; 14 Providerprofile |
| Echter E2E-Lauf (`npm run mission -- --goal ... --workspace factory/workspaces/e2e-run --target factory/targets/e2e-run --data-dir factory/data/e2e-run --provider nvidia --apply --json`) | Exit 0, `ok: true`; Mission `mission-mxpw7kwu-4f232d` `done` nach 7 Stufen; Provider `nvidia`, Modell `nvidia/nemotron-3.5-super-vl-120b-a12b`, Key-Slot `NVIDIA_API_KEY` (Kandidaten `NVIDIA_API_KEY`, `NVIDIA_API_KEY_2`, `CCR_NVIDIA_API_KEY`), `attempts` leer; ein Deliverable `dlv-02d10ec72f7e` aus `implement`/`editor` (`greeting.txt`, Status `complete`, Report mit gelesenem Test), angewendet nach `factory/targets/e2e-run`; 70 Events, keine Apply-Fehler |
| Ziel-Beleg (`git -C factory/targets/e2e-run status --short` / `diff`) | `M greeting.txt`; Diff fügt eine Zeile hinzu: `+Die Factory war hier` (Modell ließ Punkt und Zeilenumbruch weg; Patch gültig und real angewendet) |
| Secret-Audit des echten Laufs | Whitelist-Summary (3860 Bytes) ohne `apiKey`/Header/Bodies/rohe Verträge; Muster-Scan in Summary, stderr, Events und DB-Struktur ohne Key-Muster |

**Rot zuerst belegt** sind in Batch 3 nur die im Kontext dokumentierten Fälle: die drei Parser-Fälle `core.keys.parse_continuation`, `parse_inline_comment_unquoted` und `parse_quoted_comment` (zuerst 21/24 grün), 5 von 6 `keyfail`-Fällen (zuerst 1/6 grün), 4 neue Provider-Kandidatenfälle (`route.keys` fehlte; im Worklog `batch3-doku-drift.md` notiert), die Store-Fälle um `markDeliverableApplied` (`is not a function`), 4 von 6 `applyflow`-Fällen (fehlende explizite `applied:false`-Felder; danach 6/6) und die Store-/Service-Fälle A1/A2. Im Slice Gate-Wahrheit kamen sechs neue `report`-Pflichtfälle hinzu (`devtools.mutation.report_killed`, `report_survivor`, `report_fatal`, `report_write`, `report_write_error`, `report_arg_error`): Sie waren vor der Implementierung rot (Importfehler, weil `buildReport`, `writeReport` und `parseReportArg` fehlten; 15 Fälle grün, Gate rot), danach 28/28 im Scope `devtools` grün. **Nur Regression, schon vorher grün** waren das 27-Namen-Format-Muster, `export` und unbekannte Namen (`core.keys.parse_bom_and_crlf`, `parse_export_and_spaces`, `parse_unknown_names_kept`, `factory_format_pattern`); sie sind ehrlich als Regressionstests geführt, kein künstlicher Rot-Fall. **Kein roter Erstlauf protokolliert** ist für die HTTP-Statusmetadaten (3 neue LLM-Fälle), die Rollen- und Skill-Konsistenzprüfungen, die CLI-Tests und die UI-Store-Fälle; sie gelten als grün abgenommen, nicht als Rot→Grün-Beleg. Der Write-Guard entstand aus einem echten E2E-Fund: Vor `WRITE_ROLES = ['editor']` in `factory/runtime/tools.mjs` schrieben `crosscheck` und `test-agent` Dateien und erzeugten zwei Deliverables; die Tests in `tests/runtime/tools.test.mjs` und `tests/runtime/turn.test.mjs` sind kein protokollierter roter Erstlauf, der saubere Rerun danach ist belegt. Kein Mutant wurde entfernt, um ein Gate grün zu bekommen; ein nicht beobachtbarer BOM-Mutant wurde begründet weggelassen. Die Worklogs liegen lokal in `.freebuff/context/batch3-*.md` und `.freebuff/context/gate-truth-*.md`; der Mutationslauf liegt unter `.freebuff/context/mutation-20261216T221308Z.json` (gitignored, nicht Teil des Commits). Die Batch-2-Nachweise (Notiz-Keys, Fundort `factory/.env`, `unknown_stage`, SSE-after, Mutations-Gate-Härtung, Stufen-Rollen) stehen in `.freebuff/context/batch2-*.md`.

**Batch 4 P0-1 (Missions-HTTP)** sind neun API-Pflichtfälle in `tests/api/missions.test.mjs` (`api.missions.create_and_snapshot`, `validation_bad_goal`, `body_errors_and_limits`, `method_and_not_found`, `auth_wall`, `non_blocking_tick`, `events_and_sse`, `real_runtime_flow`, `error_mapping`) und der Store-Fall `runtime.store.missions_listed` zuerst rot gelaufen: API 9/9 rot mit Exit 1 (404 statt 201/400/409, `missions` fehlte im Snapshot, `mission_missing` fehlte), Store 14/15 mit `runtime.store.missions_listed — s.listMissions is not a function` (Exit 1). Danach waren sie grün (damals 43/487). Die globale Auth-Wand selbst ist bestehende Regression und war vorher grün; der neue Auth-Integrationstest war rot, weil der gültige POST 201 erwartete und 404 bekam. Die bestehenden 477 Fälle und 195 Mutanten sind Regression, kein künstlicher Rot-Fall. Das Manifest `tests/mutation/missions.json` trägt 18 Mutanten (16 API, 2 Store); der Teillauf tötete 20/20 einschließlich zweier bestehender `runtime.missions.*`, der volle Lauf damals 213/213 in 13 Manifesten. Logs `.freebuff/context/batch4-missions-red-api.log`, `batch4-missions-red-store.log`, `batch4-missions-manifest-run.log`, `mutation-20261216T225324Z.log`; Worklogs `batch4-missions-*.md` (alle gitignored).

**Batch 4 P0-2 (Missions-UI)** sind die neuen Pflichtfälle zuerst rot gelaufen: `tests/ui/missions.test.mjs` mit 13 Fällen war 13/13 rot (Exit 1, `files[0].errors: []`, keine Top-Level-Importkatastrophe; Ursachen: `missions` im Zustand fehlte, `listMissions` fehlte, `job.assigned` löste keinen Refresh aus, das neue Modul `client/missions.mjs` fehlte pro Fall). `tests/ui/api.test.mjs` hatte 13 Fälle: die zehn Altfälle blieben grün, die drei neuen `ui.api.create_mission_*` waren rot mit `api.createMission is not a function` (Exit 1). Danach sind 44 Dateien mit 503 Fällen grün (UI-Scope 4/50). Die bestehenden 487 Fälle und 213 Mutanten sind Regression, kein künstlicher Rot-Fall; die Server-Auth-Wand bestand vorher, die neue UI-Auth-Fehleranzeige war rot. Das neue Manifest `tests/mutation/ui-missions.json` trägt 26 Mutanten (10 Store, 5 API-Client, 11 Missions-Logik); der Teillauf `--only ui.missions.` tötete 26/26, der volle Lauf 239/239 in 14 Manifesten. Logs `.freebuff/context/batch4-ui-red-missions.{json,log}`, `batch4-ui-red-api.{json,log,exit}`, `batch4-ui-manifest-run.log`, `mutation-20261216T235530Z.log`; Worklogs `batch4-ui-*.md` und `batch4-timeout-*.md` (alle gitignored).

### ≡ Was wir nicht behaupten

- **Die UI ist nicht im Browser geprüft.** Sie baut, ihre reinen Client-Module (Reducer, SSE-Parser, API-Client, Missionslogik) sind in Node getestet, und der Server liefert `/api/snapshot`, `/api/missions`, `/api/missions/:id`, `/api/deliverables` und `/api/deliverables/:id/apply` samt persistiertem `applied` korrekt; die JSX-Komponenten (`App.jsx`, `MissionsView.jsx`, `views.jsx`) sind aber weder in einem DOM noch in einem Browser gerendert worden. Ein Klicklauf, ein Screenshot oder eine visuelle Abnahme fehlen; die Bundle-Strings aus `npm run build:ui` sind ein Build-Beleg, kein DOM-Beleg.
- **Missions-UI ist nicht im Browser abgenommen.** Der Tab Missionen, die Liste aus `snapshot.missions` (Ziel, Zustands-Badge, `Stufe X/7`, Fortschrittsbalken, echte Job-Chips), das Startformular „Neue Mission“ mit Knopf „Mission starten“, ehrliche Fehler-/Auth-Meldungen (`role="alert"`, Code und Status, kein Erfolgstext bei Fehler) und der Snapshot-Refresh nach POST sowie bei `job.assigned` existieren und sind in Node-Tests und im Build belegt; ein Browser-/DOM-Klicklauf, Screenshots und visuelle Abnahme fehlen. Queue und Missionen laufen sequenziell, es gibt keine parallelen Worker. Ein Review mit `verdict: block` stoppt die Mission nicht (nur der Status zählt). Missionen erzeugen keine eigenen `mission.*`-Events; der Stand kommt aus Snapshot/Liste. Es gibt keine Mehrbenutzer-/Owner-Trennung: Die globale Auth-Wand schützt alle `/api`-Routen; eine unbekannte/fremde Mission-ID ist mit gültigem Token 404 `mission_missing`.
- **Der echte Provider-Lauf ist ein einzelner Lauf.** Er lief über `nvidia` mit dem Indexmodell `nvidia/nemotron-3.5-super-vl-120b-a12b` und dem ersten Slot `NVIDIA_API_KEY`; eine echte Rotation bei 401/403/429/5xx war nicht nötig, weil der erste Slot griff. Die Rotation ist mit synthetischen Temp-Keys und Fake-LLM belegt. `final-gate` endete im echten Lauf bei `complete_with_warnings` (Exit 0), die Mission lief weiter; der Editor schrieb die zweite Zeile ohne den verlangten Schlusspunkt und ohne Zeilenumbruch — der Patch ist gültig und wurde real angewendet, erfüllt aber nicht den exakten Wortlaut. Alle Tests nutzen weiterhin Fake-LLM und synthetische Temp-Dateien; die echte `factory/.env` wird nie in Tests geöffnet und in keinem Log, Commit oder Test mit Werten genannt.
- **Keys-Format und Grenzen.** Die echte `factory/.env` ist ein flaches Format aus Kommentaren, Leerzeilen und 27 schlichten `NAME=wert`-Zeilen; sie war bereits vollständig lesbar, die frühere Abweichung war der Lookup-Pfad. Die Batch-3-Härtung (BOM, Fortsetzung, Inline-Kommentar nur bei Leerzeichen+#, Quote mit Trailing-Kommentar) ist für verwandte Formen getestet, nicht Teil der echten Datei. `KEY: wert` bleibt streng ein Fehler/tolerant Freitext. Unbekannte Feldnamen werden erhalten und in `keyMeta()` gelistet, aber kein Anbieter nutzt sie ohne Eintrag in `keyEnv`; Freitext-Pools brauchen einen Eintrag in `DUMP_PREFIXES`. Ein gesetzter, aber nicht existierender `FACTORY_KEYS_FILE`-Pfad fällt nicht zurück (Override-Semantik, ungetestet).
- **Apply-Ziel-Ränder.** Das getrennte Ziel über `FACTORY_APPLY_DIR` (Default `factory/targets/default`, gitignored) ist Pflicht und getestet; es muss existieren und für Änderungen an bestehenden Dateien denselben Basisstand enthalten wie der Agenten-Workspace vor dem Turn (neue Dateien funktionieren auch in leerem Ziel). Der Zielpfad kommt nie aus einem HTTP-Request. Ein Crash-Fenster bleibt: Schreiben ins Ziel gelingt, DB-Persistenz scheitert → Retry endet als `apply_failed`, ohne doppelt zu schreiben. `applied`/`appliedAt`/`appliedTo` liegen als JSON im Job-Deliverable (keine Schema-Migration); ein Wächter für fremde/alte DB-Schemata fehlt weiterhin, die alte lokale `factory/data/factory.db` bleibt unberührt.
- **`diff-guard` und Rollen-Prompts.** `diff-guard` verlangt bei Ziel-Wörtern `diff`/`patch`/`aenderung`/`änderung` ein `patch`-Feld im Vertrag, obwohl der Patch aus dem Workspace entsteht. Die sieben Stufen-Rollen sind JSON-konsistent und nur `editor` erhält technisch `write_file` (`WRITE_ROLES`); neun weitere Rollen-Prompts (`basher`, `main`, `preflight`, `department-manager`, `team-lead`, `kontext`, `code-searcher`, `code-researcher`, `file-picker`) enthalten noch Legacy-Werkzeug- und Pfadnamen. Weitere Schreibrollen für Nicht-Stufen-Aufträge sind nicht freigeschaltet.
- **Skill-Auswahl ist rollengebunden.** Die Engine kennt 25 Einträge, aber die Markdown-Skills haben keine eigenen Stichwort- oder Stufen-Trigger; vier von 22 sind an keine Rolle gebunden und damit nicht automatisch wählbar. Die Skill-Markdowns wurden auf den JSON-Vertrag bereinigt und durch `tests/skills/contract-consistency.test.mjs` bewacht.
- **Zwei alte Dev-Abhängigkeiten schlummern.** `@playwright/test` und `sharp` stehen in `package.json`, werden aber nirgends in `factory/`, `devtools/`, `tests/` oder `vite.config.js` referenziert. Sie sind Altlast aus Batch 1 und Kandidaten für den nächsten Aufräumschnitt; in Batch 3, Batch 4 P0-1 und P0-2 kam keine neue Abhängigkeit dazu (Lockfile unverändert).
- **Hooks muss man selbst einschalten.** `npm run hooks:install` setzt `core.hooksPath=.githooks`; `package.json` hat derzeit kein `prepare`-Skript, das dies bei `npm ci` automatisch täte. Der Kommentar in `devtools/install-hooks.mjs` sagt das ehrlich.
- **Kleinere Grenzen.** `GET /api/events/stream` sendet alle 15 s einen Ping; Ping-Takt und Schreibfehler nach Trennung sind ungetestet. Die Token-Übergabe `?token=` bleibt in der Browser-URL stehen. Tote Labels (`completed` in `views.jsx`, `.state-completed` in `style.css`) sind nach dem Zustandsfix ohne Wirkung stehen geblieben. `message.delivered`, `message.answered` und `skill.fused` stehen im Katalog, haben aber keinen Erzeuger. `factory/config.json` enthält Altfelder (`optimization`, `batch`), die `loadConfig` nicht liest. Identische Contract-Fehler über zwei Fortsetzungsgenerationen werden nicht als Schleife erkannt. Der bekannte Timeout-Flake in `tests/cli/mission.test.mjs` (SQLite-Fsync im `/tmp`-Overlay) ist test-only über `tempBase()` mit `/dev/shm` und ehrlichem Fallback `os.tmpdir()` gehärtet; kein Timeout wurde erhöht, kein Fall geskippt, keine Assertion abgeschwächt. In Umgebungen ohne beschreibbares `/dev/shm` bleibt der langsame Fallback als Restrisiko. Der `App.jsx`-Untertitel nennt weiterhin nur „Quests, Figuren, Beute“; das ist kosmetisch und kein Beleg für die Missions-UI.
- **CI und Push.** Der Workflow deckt `mobile-rebuild-clean` ab; ein Lauf auf GitHub nach dem Push ist in dieser Runde nicht beobachtet. Die Messläufe fanden vor dem Push statt; gepusht wird nur `mobile-rebuild-clean` nach grünem Gate, Doku-Nachzug und Commit-Gate, `main`/`sammel` bleiben unberührt.
- **`sammel` und `main` sind nicht unsere Baustelle.** Der Branch `mobile-rebuild-clean` trägt den Neubau. `origin/sammel` wanderte extern von `4a5f784` (Batch-2-Basis) auf `d1f1517`: `b4b60d4` („Schleifen brechen jetzt von selbst …“) plus Merge `d1f1517`. Beide Commits betreffen ausschließlich Legacy-Pfade (`factory/lib/**`, `factory/test/**`, `factory/ui-dist/l4-app.js`, `docs/audits/*`, `INVENTAR.csv`), die es hier nicht mehr gibt; sie wurden nur gelesen, nicht per Cherry-Pick übernommen, die Schleifen-Idee liegt als offener Punkt im Kontext. `origin/main` steht unverändert auf `332b5d9`.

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

Erledigt in **Batch 3**: getrenntes Anwendungsziel (`FACTORY_APPLY_DIR`) mit persistiertem `applied`, Key-Kandidaten und Rotation über Pools, `provider.resolved`/secret-freie Fehlermetadaten, Format-Härtung des Keys-Parsers, technisches Schreibrecht nur für `editor`, Bereinigung der Skill-Markdowns auf den JSON-Vertrag und die Missions-CLI samt echtem Provider-Lauf bis zum angewendeten Patch. Der Slice **Gate-Wahrheit** ergänzt den persistenten Mutations-Report (`--report`) und die ehrliche Trennung von Rot→Grün-Belegen und Regressionen in der Doku.

Erledigt in **Batch 4 P0-1**: der Missions-HTTP-Endpunkt (`GET/POST /api/missions`, `GET /api/missions/:id`) mit ehrlicher Validierung, bestehender Auth-Wand, nicht blockierendem Tick und `missions` im Snapshot; neun API-Pflichtfälle und der Store-Fall waren zuerst rot, 18 neue Mutanten im Manifest `missions.json` sind Teil des vollen Laufs mit 213/213 getöteten Mutanten (historischer P0-1-Lauf).

Erledigt in **Batch 4 P0-2**: die Missions-UI mit Tab Missionen, `MissionsView.jsx` und `client/missions.mjs`; Liste aus `snapshot.missions` mit Zustand, Stufe und echten Job-Referenzen, Start über `POST /api/missions` mit ehrlichen Fehler-/Auth-Meldungen, `job.assigned` in separater `MISSION_REFRESH_EVENTS`-Konstante und Snapshot-Refresh über den bestehenden SSE-Pfad (kein Polling, keine `mission.*`-Events). 13 Missions-UI-Pflichtfälle und 3 neue API-Client-Fälle waren zuerst rot; das Manifest `ui-missions.json` trägt 26 Mutanten, der volle Lauf tötete 239/239 in 14 Manifesten. Die Timeout-Härtung in `tests/cli/mission.test.mjs` nutzt `/dev/shm` mit Fallback `os.tmpdir()`, ohne Timeout-Anhebung oder Skip. Die Browser-Abnahme der JSX-Oberfläche bleibt offen.

Die nächsten Bausteine für **Batch 4**: die Browser-Abnahme der Live-RPG-Bühne mit laufendem Daemon (inklusive Tab Missionen, Startknopf, Fehleranzeige und `job.assigned`-Refresh im DOM), eine echte Rotation im Realbetrieb (die Mechanik ist synthetisch belegt), eine Mehrbenutzer-/Owner-Trennung (die globale Auth-Wand schützt alle `/api`-Routen; unbekannte/fremde Mission-IDs sind mit gültigem Token 404 `mission_missing`), das Aufräumen der neun übrigen Legacy-Rollen-Prompts, Skill-Trigger und Beschreibungen für die Bibliothek, eine Entscheidung zu `diff-guard`s `patch`-Pflicht, das Entfernen der ungenutzten Dev-Abhängigkeiten (`@playwright/test`, `sharp`), `prepare` für die Hooks, ein Schema-Wächter im Store, Schleifenerkennung über Fortsetzungsgenerationen, SSE-Ping-/Trennungstests und das Entfernen toter UI-Reste. Details stehen im lokalen, gitignorierten Kontext unter `.freebuff/context/`.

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
| `npm run mission -- --goal "<Ziel>" [--apply] [--json]` | Mission über die CLI starten (`factory/cli/mission.mjs`) |
| `node devtools/e2e/prepare-run.mjs --name e2e-run` | getrenntes E2E-Set (Ziel-Repo, Workspace, Daten) vorbereiten |
| `npm run gate:mutation` · `npm run gate:mutation -- --report <datei>` | Mutations-Gate (239 Mutanten in 14 Manifesten); mit `--report` zusätzlich persistentes JSON-Artefakt (z. B. `.freebuff/context/mutation-<zeitstempel>.json`, gitignored) |
| `npm run gate:message -- --file <datei>` | Nachrichten-Gate prüfen |
| `npm run gate:commit` | Geheimnis-Gate gegen den Index prüfen |
| `npm run hooks:install` | lokale Git-Hooks aktivieren |
| `npm run flow:*` | Werkzeuge für den `sammel`-Fluss (Batch 1); nicht für diesen Branch |

## Anhang B · Struktur

```
factory/              Produkt
  core/               Fundament: status, contract, events, paths, keys, config
  runtime/            Queue, Turn, Missionen, Provider, LLM-Client, Store, Werkzeuge, apply-target
  cli/                mission.mjs (Missionslauf ohne HTTP, secret-freie Summary)
  skills/             die eine Skill-Engine: model, loader, builtins, select, run, progression
  delivery/           udiff, apply, report, deliverable, fs-apply
  events/             Event-Log mit monotoner Sequenz
  api/                auth, http, missions, routes, sse, static, server, main
  app/                React-UI (Quests, Missionen, Figuren, Beute) + MissionsView.jsx + client/{store,api,sse,missions}
  roles/              35 Rollenprofile (7 Stufen-Rollen JSON-konsistent, Schreibrecht nur editor)
  skill/              22 Skill-Bibliotheken (*.md, auf JSON-Vertrag bereinigt)
  contracts/          output.json
  providers/          index.json (14 Anbieter, inkl. Fallback-Slots)
  config.json         Konfiguration (Port 7717, Host 127.0.0.1, autonomy 2)
  keys.example        Vorlage für die eine Keys-Datei (Format, Lookup, Rotation)
  data/ state/ workspaces/ targets/ ui-dist/   Laufzeit, Ziele und Build (gitignored)
devtools/             Entwicklerwerkzeuge (nie von factory/ importiert)
  gates/              message-gate, commit-gate, loc-cap, mutation-gate
  e2e/                prepare-run.mjs (getrenntes Ziel-Repo + Workspace + Daten)
  flow/               git-flow (sammel-Fluss)
  legacy-loc.json     leer
tests/                Tests (nie von factory/ importiert)
  run.mjs, helpers/   Runner und Harness
  cli/ core/ runtime/ skills/ delivery/ ui/ events/ api/ devtools/ meta/
  mutation/           14 Mutations-Manifeste (239 Mutanten)
.github/workflows/    ci.yml (main, sammel, mobile-rebuild-clean)
.githooks/            pre-commit, commit-msg, pre-push
docs/                 ARCHITEKTUR.md, TESTGATE.md
```

## Anhang C · Redaktionsregeln dieser README

- Jede Zahl braucht einen Lauf aus dieser Runde; keine geschätzten Zähler, keine alten Momentaufnahmen.
- Was nicht geprüft ist, steht unter „Was wir nicht behaupten“ — auch wenn es unangenehm ist.
- Die Doku wird vor jedem Push von einem Auditor sequenziell nachgezogen; der Stil dieser README bleibt die Vorlage, der Inhalt der aktuelle Baum.
- Keine kaputten Bildlinks, keine erfundenen Screenshots, keine erfundenen Agenten, Jobs, XP oder Drops.
