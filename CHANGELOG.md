## 0.0.1-alpha — Pre-Release vom 14.12.2026

- GitHub-Action `gate` (`.github/workflows/ci.yml`) läuft auf `main` und in Pull Requests mit der vollen Kette: Baseline (`test:docs`), `test:full`, `test:separated`, Benchmarks (`bench:metric`, `test:benchmark`, `bench:harness`), Scheduler, UI-Build, Responsive-Prüfung, Mockup-Messlauf und `version:check`. Fail closed: die früheren `|| true` im GitLab-heavy-Job sind entfernt, das nicht existierende `test:performance` ist gestrichen. Warnung ist nur für `bench-live` und `e2e-live` erlaubt; die Liste steht in `factory/shared/gate-policy.mjs`, `docs/GATE-POLICY.md` und als Etikett im Technik-Schrank. `baseline-gate.mjs` prüft mechanisch, dass kein `|| true` in der CI steht und jede Lockerung registriert ist.
- Bühne: der Graph ist die Fläche. Figuren stehen als Zustands-Cutouts im Raum (`state-<figur>-<zustand>-cut.png`), der Chat ist ein Dock am Rand, Hintergrund ist `backdrop-desk-night.jpg` (Store, 2D-Anime). Keine Panel-Spalte. Bewegung ist ereignisgetrieben: jeder Status-Poll schickt einen Tick (Ring, Kantenlauf), Schleifen laufen nur mit echtem Zustand. Die Raumplatte wird einmal ins Offscreen-Canvas gemalt; gemessen 53 fps statt 37.
- Charakter-Karte je Figur: Ganzkörper oder Silhouette, Antrieb, drei Bogenstationen und Zitate aus `factory/web/neu/character-lore.mjs` — sichtbar getrennt von Level, XP und Belegen. Die fünf Kernfiguren sind Shinon, Vannon, Lhytaria, Lillith und Jenova; sie arbeiten zusammen, jede aus eigenem Antrieb.
- Assets: die fünf Kern-Porträts kommen jetzt aus freigegebenen Store-Büsten (`*-close-neutral`), nicht mehr aus den Template-Bildern mit fremden Gesichtern. Jenova nutzt `proto-cast-jenova-stylefill.png` (weiter `store-prototype`). README zeigt Cast, Bühne und Karte; die Cutouts sind organisch eingebettet.
- Version ist eingefroren: `factory/release.json` traegt `released: 0.0.1-alpha`, `thawed: false`. `factory/lib/version/state.mjs` und `factory/tools/release-state.mjs` halten den Zustand; `version:check` weist jede Abweichung ab (`evaluateFreeze` in `factory/lib/version/rule.mjs`). Erst „wir pushen den release“ oeffnet den Bump: `--thaw` setzt den internen Stand auf `0.0.2-alpha`, `--freeze <stand>` schliesst wieder ab. Zwischen Releases identifiziert sich ein Commit ueber seinen Hash.
- Nachrichten-Gate (Pflichtgate): `.githooks/commit-msg` ruft `factory/tools/message-gate.mjs` auf. Der Kopf muss ein vollstaendiger Satz sein (Grossbuchstabe, drei Woerter, Satzzeichen, max. 72 Zeichen), nach dem Kopf steht eine Leerzeile, Rumpfzeilen bleiben unter 100 Zeichen und der Rumpf hat mindestens 100 Woerter. Trailer `Generated with`/`Co-Authored-By` sind in Commit-, Merge- und PR-Nachrichten verboten (`--pr <nummer>` prueft Titel und Rumpf ueber `gh`); der Merge-Body ist das Dev-Tagebuch der eingegliederten Bodies.
- Sammelzweig-Ablauf: `factory/tools/git-flow.mjs` mit `fetch`, `start`, `close`, `status`. `sammel` ist der einzige primaere Sekundaerzweig, beginnt jeden Turn als HEAD auf der `main`-Basis und nimmt jeden Themenzweig auf. `.githooks/pre-push` weist einen Push nach `main` von jedem anderen Zweig ab.
- Neuer, historienfreier Stand: der Baum wird als einzelner Root-Commit auf dem Zweig `rc-0.0.1-alpha` veroeffentlicht. Das fruehere Tag `v1.0.0` war falsch; dieser Stand ist Pre-Release `0.0.1-alpha`, keine 1.0.0. `main` bleibt unveraendert, kein Force-Push.
- Version `0.0.1-alpha` in `package.json`, `package-lock.json` und `CITATION.cff` gleich gefuehrt, Pre-Release-Suffix in `factory/lib/version/rule.mjs` erlaubt.
- Kopfzeile ab 720 px repariert: Lage-Chips und Technik-Knopf standen in derselben Grid-Zelle (Spalte 2). Der Knopf war 1208 px breit und von den Chips verdeckt; ein Klick lief in einen Timeout, und der geoeffnete Technik-Schrank blockierte danach auch die Navigation. Jetzt sitzt der Knopf in Spalte 3. Beleg: `factory/tools/ui-abnahme.mjs --block-api` und live, je 9/9 Schritte gruen; vorher 2 Timeouts (`docs/evidence/abnahme-2026-12-14/`).
- Debug-Werkzeug `factory/tools/ui-abnahme.mjs`: laeuft die fuenf Ansichten und den Technik-Schrank ab, schreibt `abnahme.jsonl` (Schritt, API-Aufruf, Konsole, Fehler) und `bericht.json` mit Screenshots und dem Arbeitsbaum-Pfad. Mit `--block-api` bricht es jeden `/api/**`-Aufruf vor dem Netz ab, damit die erste Sicht ohne API belegt ist.

## 0.0.36 — Entwicklungsstand vom 14.12.2026

- Gate-3-Sperre entfernt: Regel in AGENTS.md und zugehörige Verweise in README.md/PHASE4-VORBEREITUNG.md gestrichen; keine Code- oder Test-Prüfung bestand auf Gate 3.

- Versionsregel ohne Wettlauf: `version:check` verlangte von jedem Merge einen Bump gegen den Basisstand (`HEAD~1`). Zwei Merges mit derselben Zahl machten `main` rot; lokal nachgestellt auf `7827555` mit einem Commit ohne Versionsaenderung: „version: 0.0.34 ist nicht groesser als 0.0.34 (Basis HEAD~1)“, Exit 1. Jetzt entscheidet der Kontext (Regel rein in `factory/lib/version/rule.mjs`): `main` verlangt nur "nicht kleiner" (gleiche Zahl ist erlaubt), ein Release (Zweig `release/*` oder Tag `rc-*`) verlangt einen steigenden Stand mit CHANGELOG-Abschnitt `## <version>`, jeder andere Zweig braucht keinen Bump. In allen Kontexten muessen `package.json`, `package-lock.json` und `CITATION.cff` dieselbe Zahl tragen. Kein Autopush, kein Token, kein stiller Skip. Belege: `factory/test/version-gate.mjs` mit zehn echten CLI-Laeufen in Temp-Repos (Merge ohne Bump gruen, zwei gleiche Merges kein Dauerrot, kleinere Version rot, Release ohne Bump/ohne CHANGELOG rot, Release mit Bump und Eintrag gruen, Widerspruch der drei Dateien rot, `release/*` und `rc-*` erkannt).
- End-to-End-Test fuer den Statuspfad: ein echter Missionsjob liest nur Dateien und endet mit `partial` plus Freitextfrage. Er endet als `failed` (Exit 88) und startet ein Battle, statt die Mission still zu beenden.
- Der Test deckte zwei Fehler in der Eskalation auf: `mission_stages` hat keinen `id`-Schluessel, und dem Battle-Job fehlte die Mission-Revision. Beide wurden behoben.
- Rueckfragen ohne Mission bleiben Wartezustand (`partial`, Exit 96). In einer Mission gibt es keinen Nutzer im Loop; dort eskaliert der fehlende Eingang ins Battle.

## 0.0.35 — Entwicklungsstand vom 14.12.2026

- Exit 96 ist als `partial` „offen“, nicht „gescheitert“: `domain/hierarchy.mjs:isFailedJob` zählte jeden Exit ≠ 0 als Fehlschlag, also auch den wartenden Fall (`blocked/partial`, AGENTS.md). Ein wartendes Blatt blockierte damit den ganzen Stamm: der Parent meldete „N Kind-Job(s) nicht erfolgreich“ und endete selbst mit 96. Jetzt trennt `isOpenJob` (`OPEN_EXIT = 96`) „wartet auf Eingang“ (state `complete_with_errors`) von „blockiert“ (state `blocked`, bleibt Fehlschlag — die vier Loop-Tests bleiben unverändert grün); `children.effectiveOpen`/`openChildReason` melden offene Kinder getrennt, `treeState` führt `open` als eigene Zahl, und `outcomeFor({ childOpen })` ergibt `complete_with_warnings`/Exit 0. Belege: `contract-gate.mjs`, `children.exit96_is_open`, `children.exit96_blocked_stays_failed`, `tree.exit96_is_open_not_failed` (96-Kind + 88-Kind), `outcome.waiting_leaf_does_not_kill_stem`.
- HTTP 400 „No function call found for function call output with call_id …“ war ein Job-Tod (Exit 89, kein Retry): der Provider lehnt eine Nachrichtenliste ab, in der ein Tool-Ergebnis ohne zugehörigen Aufruf steht. `llm/tool-repair.mjs` erkennt genau diesen 400 (400/404/422), entfernt die verwaisten Tool-Nachrichten in-place, schreibt `llm.tool_call_repair` und wiederholt den Request einmal — sonst bleibt es beim `bad_request`. Belege: `tool-calls.mjs`, `repair.error_detected`, `repair.orphan_removed`, `repair.400_does_not_throw_bad_request`, `repair.retry_succeeds` (Stub: 1. Request 400, nach der Bereinigung 200).
- `board.checked nennt unbekannte Rolle: editor` war falsch: `validateContract` kannte nur `HIERARCHY[rolle]`, nicht die Besetzung. `domain/role-cast.mjs` liest `factory/roles/*.txt`; die Meldung nennt jetzt gelieferte und bekannte Rollen, ein fehlendes Feld seinen Namen (`Feld: findings[0].problem`). `orchestrator/turn/repair-prompt.mjs` beantwortet ein benanntes Feld mit einer gezielten Reparaturrunde (`exchange.mjs`, Trace `job.contract_repair`). Belege: `contract-gate.mjs`, `contract.cast_role_in_checked_accepted`, `contract.unknown_role_names_both_sides`, `contract.finding_field_named`, `repair.prompt_names_field`.
- `kein routbares Pool-Modell` nennt den echten Grund: die Diagnose (`routing/no-route.mjs:diagnoseProvider`, rein) meldet `pool_stale`, `pool_paused`, `pool_inactive`, `vision_missing` (art-director ohne Bildmodell) und `context` mit KB-Zahlen, statt alles als „kein Kandidat“ zu etikettieren. Belege: `routing-exhausted.mjs`, `noRoute.stale_named`, `noRoute.weight_named`, `noRoute.vision_named`, `noRoute.context_named`.

- Gesperrter Zielhost war kein Client-Fehler mehr: `buildRequest` wirft `untrusted_host` (Exit 89), stand aber im selben `try` wie der `fetch`. Der Netz-Zweig fing den Wächter, zählte ihn als Transportfehler, schlief 250 ms und wiederholte ihn dreimal; das Ergebnis war `provider_unavailable` (Exit 90) bei `requests=0`. Repro auf 0.0.34: `transport`, `retry: true`, `maxAttempts: 3`, 851 ms. Jetzt steht der Aufbau vor dem `try`: `untrusted_host`, Exit 89, 0 Requests, 14 ms, kein `versuche`-Zähler. Belege: `factory/test/llm-auth-error.mjs`, `auth.untrusted_host_is_client_error`, `auth.untrusted_host_without_retry`, `auth.allowed_host_calls_normally`, `auth.network_error_stays_transport`.
- Test-Stubs auf `.localhost`: `stub.invalid` ist kein freigegebener Zielhost. `llm-auth-error.mjs` (16 Fälle), `llm-budget.mjs` und `reasoning.mjs` bauen ihre Modelle jetzt auf `stub.localhost` und `stub-nv.localhost` — Loopback ist immer freigegeben, kein `AGNES_ALLOWED_HOSTS` nötig. `gaps-orchestrator.mjs` bleibt bei `auth: 'none'`; dort greift der Wächter nicht. Ergebnis: `llm-auth-error` von 2/16 auf 22/22 grün.

## 0.0.36 — Entwicklungsstand vom 14.12.2026

- Gate-3-Fixes zusammengepackt: Secret-Env-Schicht (`factory/lib/env.mjs`, `factory/lib/provider-keys.mjs`) macht die dokumentierte Kette `FACTORY_SECRETS_DIR` + `/run/secrets/<NAME>` lesbar, statt Keys als Dateien gemountet unsichtbar zu lassen; read-only-Sperre in `factory/lib/write-guard.mjs` wird vor dem Symlink-Fehler gemeldet; `normalizeContract` fuellt `scope`/`acceptance`-Listen zu Strings, damit alle nachgelagerten Verbraucher einen String sehen. Belege: `node factory/test/e2e-live.mjs` 10/10, `node factory/test/e2e.mjs` 80/80, `docs/evidence/gate3/2026-12-14-gate3.md`.
- Scope-Zuordnung: `factory/lib/env.mjs` gehoert in `factory/test/scope.mjs` zum Bereich `router` (Provider-/Key-Schicht), `factory/lib/write-guard.mjs` zum Bereich `tools` (Schreibgrenze). Ohne diese Zeilen brach der Scope-Lauf mit `Datei ohne Bereich` ab, bevor ein Test lief. Bestandszahlen und LOC-Baseline auf den gemessenen Blob-Stand fortgeschrieben.
- `keys.stored_key_chosen` repariert (nur Test-Harness): `stripProviderKeys` ersetzt gestrippte Credentials durch `''`; als Prozessvariable uebergeben bleibt ein leerer Wert eine bewusste Sperre (`keyLayers` liefert `[]`), sodass kein gespeicherter Key aus der Overlay-Schicht den Pool erreichte (`keys:0`, exit 3). Die Suite uebergibt jetzt nur explizit gesetzte Variablen an den Daemon. Beleg: `factory/test/pool-keys-live.mjs` 7/7 gruen, `factory/lib/env.mjs` und `factory/lib/provider-keys.mjs` unveraendert.
- Versionsbump: Branch hebt 0.0.35 -> 0.0.36 in `package.json`, `package-lock.json`, `CITATION.cff`, damit `version:check` gegen die Basis `origin/main` (0.0.35, Stand `38fcc43`) besteht. Beleg: `node factory/tools/version-check.mjs --base origin/main`.

## 0.0.33 — Entwicklungsstand vom 14.12.2026

- Ziehen ohne Zufall: `factory/web/ui/stage/useStageControls.js` zog per `Math.random()` einen Gildensitz und legte per `POST /api/agents` einen echten Agenten an — ein Klick auf „Ziehen“ war eine Freischaltung per Zufall. Jetzt wählt `factory/web/ui/stage/gacha-logic.js` die Karte deterministisch: belegte Sitze zuerst, dann Job-Zähler absteigend, dann Skill-XP, dann Rolle und Sitz-ID. Kein Netz, kein neuer Agent, kein neuer Sitzplatz. Ein Sitz ohne aktiven Agenten erscheint gesperrt (Schloss, Rolle, „Agenten 0/1“); das Anlegen eines Agenten bleibt der API vorbehalten. Belege: neun Prüfungen in `factory/test/stage-dialog.mjs`; im Browser bei 1024 px 11 Agenten vor und nach zwei Zügen, 0 `POST /api/agents`, belegte und gesperrte Karte gerendert.
- Drei Layoutfehler in `factory/ui/theme-base.css` behoben, im Browser bei 1024 und 408 px gemessen: Kopfzeile hatte vier Spalten für fünf Kinder (Freigaben-Knopf in zweiter Zeile, Kopf 91 statt 62 px); `.orch-scope-btn` durfte schrumpfen („Kapitel wähl…“); `#palette-select` stand unter 899 px allein in einer eigenen Kopfzeile. Jetzt fünf Spalten, `flex: 0 0 auto` mit Umbruch und `display: none` für die Palette auf dem Telefon. Messung danach: Kopf 63 px, Knopf 94/94 px, Palette `none`.

## 0.0.34 — Entwicklungsstand vom 14.12.2026

- Versionsbump nachgeholt: der Merge `feat/rpg-stage-line` (`2209468`) kam ohne Bump nach `main`, dort stand 0.0.31 gegen die Basis 0.0.31 und `version:check` fiel rot („version: 0.0.31 ist nicht groesser als 0.0.31 (Basis HEAD~1)"). Dieser Branch hebt 0.0.33 -> 0.0.34 in `package.json`, `package-lock.json`, `CITATION.cff`. Beleg: `node factory/tools/version-check.mjs --base origin/main` meldet „0.0.33 -> 0.0.34 — Bump belegt“.
- Git-Hooks greifen jetzt: `.githooks/pre-commit` und `.githooks/pre-push` waren mit Modus `100644` committet, `core.hooksPath` zeigte auf den Ordner, und Git uebersprang beide still. Jetzt `100755` im Index (`git update-index --chmod=+x`), damit der Modus im Repo ankommt und nicht nur lokal. Beleg: ein Commit mit offener Eskalation im Store wird vom `pre-commit` abgelehnt, eine Datei mit Syntaxfehler vom `pre-push` (`node --check`).

## 0.0.32 — Entwicklungsstand vom 14.12.2026

- Gespeicherte Schluessel sind im Pool sichtbar: `OPENROUTER_API_KEY` ueber `/api/config/key` gespeichert ergibt `keyCount=1`, vier gespeicherte Keys ergeben vier Kandidaten, die Auswahl zieht alle vier (Zuege 0,1,2,3,0,1). Der Verdacht "der Router liest nur Umgebungsvariablen" ist widerlegt: `keyLayers` liest Overlay, Projektdatei und `process.env` in einer Liste. Beleg: `factory/test/pool-keys-live.mjs`, `keys.stored_key_chosen`, `keys.both_sources_two`.
- Modell-Pin ueber die Provider-Grenze: `chooseRoute()` loeste ein gepinntes Modell nur gegen den aktiven Provider auf. Ein Modell mit Gewicht 1 und gueltigem Key bei einem anderen Provider ergab `no_pool_model` (Exit 94) — der Job starb, ohne den Provider zu fragen. Der Pin laeuft jetzt ueber alle routbaren Provider. Beleg: `keys.pin_cross_provider`, vorher `failed/94`, jetzt `complete/0` auf dem gepinnten Modell.
- `routing.fallback` nennt den Grund aus Fakten: `no_key` stand als Default im Trace, auch wenn der Pin zwei gueltige Schluessel hatte. Jetzt entscheiden Schluesselzahl, Rangfolge und Modellwunsch (`no_key`, `pin_elsewhere`, `route_ranked`); das Ereignis traegt `schluessel`, `pinInRangfolge` und `reihenfolge`.
- `kein routbares Pool-Modell` nennt den Grund: `routing/no-route.mjs` prueft je Provider Schluessel, Pool-Aufnahme, Gewicht, stale, Kontextfenster und freie Slots. Beispiel: `kein routbares Pool-Modell (pin_paused): Pin muse-ember-1.1:free; openrouter: muse-ember-1.1:free hat Gewicht 0 (pausiert)`.
- Reserve ist kein Loch: `Atem 0/5` heisst 0 von 5 verbraucht, `phase: reserve` heisst "noch kein Sample". Nach einem Aufruf steht `1/6`. Zwei gesunde Keys werden beide gezogen (`keys.reserve_is_idle`).
- Ein toter Schluessel toetet den Lauf nicht: 401 auf Key 0, Key 1 antwortet, der Job endet `complete/0` mit zwei `routing.pick` (`keys.dead_key_dropped`).

## 0.0.30 — Entwicklungsstand vom 14.12.2026

- RPG-Slice 1 und 2: reine Projektion aus Status/Progression (`factory/ui/rpg/projection.mjs`) und Novellen-Zeile aus dem Ereignisstrom (`factory/ui/rpg/novel.mjs`), Satz aus ereignis-sprache. Tests `rpg-projection`, `rpg-novel`.

# Changelog

Änderungen an Factory_PreRelease werden hier nach nachvollziehbaren Repository-Ständen dokumentiert. Ein Eintrag ist keine Release-Freigabe. Ein grüner CI-Lauf ersetzt weder ein Tag noch die ausdrücklich vorgesehene Release-Abnahme.



## 0.0.31 — Entwicklungsstand vom 14.12.2026

- Runden-Schleife: Wall-Clock-Notbremse statt Endlosschleife. Ohne Freigabe endet die laufende Runde jetzt sauber als `escalated`, sobald 20 Minuten Wanduhr (`BATTLE_LIMITS.wallClockMs`) oder 16 Runden ohne Ergebnis (`BATTLE_LIMITS.roundsWithoutResult`) erreicht sind. Grund, Zeitstempel und Rundenzahl stehen in `floor.brake`, in `floor.reason` und in der Kurzfassung; der Battle bleibt `awaiting_approval` und wird als Stufe im Board sichtbar. Beide Grenzen sind ueber `limits` einstellbar, `0` schaltet die jeweilige Grenze ab. `maxRounds` bleibt abgeschafft, `exhausted` nach identischen Runden unveraendert (Beleg: `factory/test/battle-mandatory.mjs`, `floor.wall_clock_brake_escalates`, `floor.round_brake_escalates`, `floor.normal_round_unchanged_with_limits`, `floor.exhaustion_is_the_only_block`).
- CI: `test:rpm-window` und `test:rpm-wave` laufen im heavy-Job ohne `|| true`. Beide Suiten waren vor dem Entfernen lokal gruen (13 bzw. 6 Faelle).

## 0.0.29 — Entwicklungsstand vom 14.12.2026

- Vollständiger Testlauf belegt: `npm run test:full` auf `ab22c85` (0.0.26) endet mit Exit 0, `PASS=985 FAIL=0 missing=0 required=985 not_run=0`, `run=complete`, 49,2 s. Beleg: `docs/testlauf-2026-12-14-voll.md`, Rohlog `factory/test/.testlauf-full.log`. Der Tiefenlauf (`test:deep`) und die Live-E2E-Kette waren nicht Teil des Laufs und werden nicht behauptet.

## 0.0.28 — Entwicklungsstand vom 14.12.2026

- RPM-Bremse kann wieder steigen: ein einzelner 429 ist nur noch ein Verdacht, die Bremse gilt nach dem zweiten 429 im 30-s-Fenster. Nach 10 Minuten ohne 429 rückt `brakeRpm` eine Stufe die halbe Reststrecke zum Provider-Deckel hoch; damit friert ein geteilter Key oder ein zweiter Client den Key nicht mehr ein (vorher: `learnedLimit` 2 nach 10.000 Erfolgen, persistiert in SQLite). Belege: `factory/test/rpm-calibration.mjs`, `brake.single_429_leaves_no_brake`, `brake.recovers_after_quiet_phase`, `brake.follows_raised_limit`, `brake.two_fast_429_lower_immediately`.
- Die Rampe ohne Bremspunkt ist an die beobachtete Last gekoppelt (höchstens 25 Prozent über dem Fenster-Peak). Vorher trieben 34 Erfolge bei 1 RPM Last `learnedLimit` auf 103; der erste Burst kassierte die 429-Kaskade. Beleg: `ramp.no_growth_without_load`, `ramp.step_bounded_by_load`, `ramp.grows_with_load`.
- `nextProbeAt` wird jetzt gelesen (Gate vor jedem Probe-Schritt) statt nur geschrieben; der Kommentar in `observe()` nennt 90 Prozent statt „5-10 RPM darunter“. Der Deckel ist ausdrücklich die Provider-Konfiguration (`factory/providers/index.json`, `rpmLimit` 20–120), kein globaler 40er-Fallback.
- `factory/lib/routing/` ist dem Bereich `router` in `factory/test/scope.mjs` zugeordnet; `npm run verify` ist ein Alias auf das Gate.

## 0.0.27 — Entwicklungsstand vom 14.12.2026

- Die Sperre fuer produktive Phase-4-Aenderungen ist entfernt: die Arbeitsregel in `AGENTS.md`, der Status-Satz in `README.md` und der Sperr-Rahmen in `PHASE4-VORBEREITUNG.md`. Die Befunde der Vorbereitung (SHA-256-Baselines, UI-, Asset- und Scheduler-Befunde, Schnittstellen, Konfliktkarte) bleiben erhalten.

## 0.0.26 — Entwicklungsstand vom 14.12.2026

- Eskalationsschritt ausgebaut: bei >=2 Fehlschlägen treten die beteiligten Figuren nach vorn, eine Konfliktlinie mit „Konflikt“-Schild erscheint zwischen ihnen, das Banner nennt die beiden Rollen. Nur aus Runtime-Ereignissen (fehlgeschlagene Jobs).

## 0.0.25 — Entwicklungsstand vom 14.12.2026

- Battle-Abstimmung: `approved` verlangte nur `approve > reject`. Bei vollem Quorum gab daher 1 Ja mit 6 Enthaltungen den Kauf frei — nachgestellt mit den Regeln von `main`: `adjudicateRound` liefert `approved` mit dem Grund „Mehrheit 1:0…“. Jetzt gilt zusaetzlich eine Mindestzahl an Zustimmungen: die Mehrheit der Sitze, bei sieben Sitzen vier. Wird sie verfehlt, ist die Runde `revote`, nicht `approved`. Eine Enthaltung bleibt eine gueltige Stimme fuers Quorum, zaehlt aber nicht als Zustimmung.
- Veto exakt benannt: Veto = Einstimmigkeit der Veto-Sitze (`team-lead`, `department-manager`, Schwelle 2 = Zahl der Veto-Sitze). Ein einzelner Lead-Reject ist nur eine Nein-Stimme; „unabhaengig“ heisst im Code „zwei verschiedene Rollen“. Die Semantik bleibt, Code-Header, `factory/README.md` und die Job-Anweisung benennen sie jetzt so.
- Neue Pruefungen in `factory/test/battle-mandatory.mjs`: 1 Ja/6 Enthaltungen → `revote`; 4 Ja/3 Enthaltungen → `approved`; 6 Ja/1 Lead-Reject → `approved`; 5 Ja/2 Lead-Rejects → `vetoed`; 2 Stimmen bei 5 Sitzen unveraendert; Enthaltungen erfuellen das Quorum, nicht die Zustimmung.

## 0.0.24 — Entwicklungsstand vom 14.12.2026

- Job-Dispatch und Rollenwechsel erzeugen echte Routing-Ereignisse (`routing.dispatch`, `routing.role_switch`, `routing.role_mode`, `routing.agent_spawn`, `routing.agent_retired`), damit Pakete nicht nur bei vorhandenem Schluessel sichtbar werden. Gemessen: 20 Routing-Ereignisse / bis zu 10 gleichzeitige Pakete ueber die Kanten waehrend zwei laufender Jobs.

## 0.0.23 — Entwicklungsstand vom 14.12.2026

- (Cache-Fix, siehe 0.0.22)

## 0.0.22 — Entwicklungsstand vom 14.12.2026

- Statuspfad korrigiert: eine read-only Erkundung mit belegtem Fund endete nach dem Statuspfad-Merge als `failed` (Exit 88), weil die Ergebnisregel einen Diff oder eine Messung verlangte — beides kann eine Rolle ohne Schreibrecht nicht liefern. `complete` verlangt jetzt Diff, gueltige Messung oder Evidenz, deren Datei und Zeile existieren; eine erfundene Zeile faellt weiter (Beleg: `factory/test/factory-turns.mjs`, `turns.exploration_evidence_completes` rot auf main mit 88, gruen mit dem Fix; `turns.exploration_without_evidence_fails` bleibt 88).
- Rueckfrage ist kein Grabstein: ein `partial` ohne maschinellen `missing_input` endet als `partial` mit Exit 96 und wartet auf den Nutzer, statt als `failed` zu sterben. Ein `complete` ohne Ergebnis bleibt `failed` (Beleg: `turns.question_waits_for_user`, auf main `failed`/88, jetzt `partial`/96).
- Der Retry nennt den Grund (`contract-route.mjs`, aus `exchange.mjs` ausgelagert): fehlender Eingang, fehlender Beleg oder fehlende Delegation bekommen je einen eigenen Korrekturauftrag.
- Delegation, Routingdauer und Modellvielfalt waren von den Merges nicht betroffen: zwei Modelle im Pool, Delegation ueber zwei Ebenen, Routing 23–37 ms, ein Modellaufruf fuer einen einfachen Auftrag (Beleg: `factory-turns.mjs`, `turns.delegation_ends_with_result`, `turns.routing_single_call`).

## 0.0.21 — Entwicklungsstand vom 14.12.2026

- Platzraster auf vier Tiefenreihen; die Bühne schiebt Figuren auseinander, bis keine eine andere deckt. Sitzschilder weichen einander aus, auf schmalen Bühnen tragen nur arbeitende oder neue Figuren eines.
- Regie aus echten Zeitstempeln (Auftrag, Aufteilung, Arbeit, Ergebnis, Eskalation) im Banner; Klasse, Stufe und Erfahrungsanteil stehen an jedem Platz aus `/api/progression`.
- Router: drei Pakete liefen nach `idx % 2`, keine der fünf Kanten war live. Pakete reisen jetzt nur mit echten `routing.*`-Ereignissen; unter Job-Last sind 5/5 Kanten live, 0 Deko-Pakete.
- Last unter Event-Sturm: 39,7 → 59,8 fps. Ursache war nicht die Bühne (Zeichenzeit 0,5 ms je Frame), sondern `backdrop-filter` über dem Canvas (32,1 fps mit, 60,3 ohne). Kopfzeile auf der Bühne ist deckend; Events werden gebündelt, der Einschlag-Effekt läuft nicht mehr auf jedem Event.

## 0.0.20 — Entwicklungsstand vom 14.12.2026

- Evidenz-Gate im Job-Pfad: `evidenceProblem` lief nur im Missions-Gate; ein normaler Job kam mit `mission.mjs:99999` als `complete` durch. Der Turn prüft jetzt jeden Beleg, der eine Datei mit Zeile behauptet (freie Sätze bleiben Evidenz), gegen den Arbeitsbaum und schreibt `job.evidence_gate`.
- Kontext-Tiering wirksam: `optimization.prompt.budgetTokens` stand auf 0, `selectPromptParts` setzt dann `Infinity`. Ohne Konfiguration leitet die Runtime das Budget aus dem Modellfenster ab (Viertel der Eingabe, 2000–16000) und meldet Budget, Verbrauch und verworfene Blöcke im `prompt_build`-Event.
- UI-Boot repariert: `weighting.mjs` hing über `store.mjs` an `node:path/url/fs` und wird als `/ui/weights.js` in den Browser geladen. Dort fehlt `fileURLToPath`, der Leitstand blieb mit `(0 , ui.fileURLToPath) is not a function` stehen. Die Profilwerte kommen jetzt direkt aus `config.json`.
- CI: die Baum-Suiten aus `main` übernommen (`ALWAYS_SUITES` laufen in jedem Bereichslauf).
- Version im Merge-Pfad: `version:bump` (brauchte ein nie gesetztes `CI_PUSH_TOKEN`, sprang still raus) ersetzt durch lokalen `npm run version:bump` plus `version:check` in der Pipeline. Beleg: dieses Paket steht auf 0.0.20.

## Unreleased

- README, Beitragsregeln und Zitiermetadaten ergänzt.
- Root-Dokumente dem GitLab-CI-Bereich `docs` zugeordnet; der Scope-Runner prüft diese Zuordnung als Regressionstest.
- Den wiederholt scheiternden dynamischen Child-Pipeline-Bridge-Trigger durch einen normalen diff-basierten Scope-Job ersetzt.
- Den `.npm/`-Runner-Cache als ignorierten Laufzeitordner markiert und den Scope-Scanner gegen Git-ignorierte Dateien abgesichert.
- Git-Arbeitsregeln auf den tatsächlichen privaten GitLab-Workflow mit Themenbranches und Merge Requests aktualisiert.

## 0.0.19 — Entwicklungsstand vom 14.12.2026

Dies ist der Paketstand aus `package.json`, **kein bestätigter öffentlicher Release**.

- Runtime mit Node.js-`node:sqlite`, SQLite-Persistenz, HTTP-API und MCP-Einstieg.
- Provider- und Modellrouting, Missions-/Job-Lifecycle, Contracts, Patch- und Release-Prüfungen.
- Büro-Bühne in der React-Oberfläche mit Gilde, Büro und Routing als getrennte Ansichten.
- GitLab-Gate auf `main`: Pipeline #16 meldete 658/658 Prüfungen im Standard-Pool und 162/162 im separierten Block erfolgreich. Optionale Heavy-Kommandos mit `|| true` sind davon ausdrücklich nicht umfasst.

Ältere Änderungen werden nicht rückwirkend als veröffentlichte Versionen rekonstruiert. Für neue Einträge gilt: Änderung, Datum und Beleg gehören zusammen.
