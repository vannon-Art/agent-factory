# 06 — Runtime-Status Phase 4A

Stand: 2026-12-14, Branch `main`, Basis `7e845e3`. Geprüft ist die Runtime
(`factory/lib/`, `factory/server/`, `factory/shared/`, `factory/test/`,
`factory/tools/`). `factory/web/`, `factory/ui/` und `factory/ui-dist/` gehören
dem parallelen UI-Workstream und wurden nicht geändert.

## 1. Lokale Testlinien (Stand 2026-12-13)

| Befehl | Umfang | Gemessen |
| --- | --- | --- |
| `npm test` | nur eigener Diff, nur schnelle Suiten | 27–35 s |
| `npm run test:native` | Standardpool ohne separierten Block | **189 s**, 658 PASS, 0 FAIL, `GATE pass` |
| `npm run test:separated` | Progression, ReleaseLocal, Mission, Delegation, poolKeys | eigener Block, estMs-Summe ~569 s |
| `npm run test:full` | Pool + separierter Block | 478–649 s (Läufe 5/6) |

Der separierte Block läuft nicht mehr in `test:native`, sondern als eigener
CI-Job (`.gitlab-ci.yml`, Stand `ci/offload-heavy-to-ci`): `gate` fährt den Pool,
`separated` den Block, `heavy` die langen Teile und Benchmarks. Lokal bleibt der
volle Lauf über `test:full` verfügbar. `FACTORY_STRICT_REQUIRED=1` macht einen
fehlenden Pflichtfall zum Fehler; die CI setzt den Schalter im `gate`-Job.

## 2. Gate-Ergebnis (gemessen)

| Lauf | Dauer | Exit | PASS | FAIL | skip | not_run |
| --- | --- | --- | --- | --- | --- | --- |
| Baseline (Phase-4A-Start, `17eab92`) | Abbruch nach 295 s | 1 | — | mehrere | 2 | — |
| Abschluss (Lauf 5) | **478 s** | **1** | **763** | **7** | 0 | 7 |
| Externe Provider (Lauf 6) | **540 s** | **1** | **784** | **8** | 0 | 8 |

`node factory/test/verify.mjs` schreibt im Abschlusslauf:
`SUMMARY PASS=763 FAIL=7 missing=7 required=763 not_run=7` und
`GATE fail: baselineGate, uiBundleFresh, locLimit, graph, mission`.
`not_run=7` sind Chromium-/Systemlib-Suiten und der Release-Lauf ohne Remote.

Lauf 6 (`gate+separated`, Stand nach Abschnitt 2a) zählt **784 PASS, 8 FAIL**.
Davon waren drei rot durch diesen Lauf selbst und sind behoben und einzeln
nachgeprüft: die fehlenden Manifeste für `externalProviders` und `keyless`
(`runner-gate` jetzt 0) und ein leerer Catch in `external-providers.mjs:111`
(`catch-hygiene` jetzt 221/221 begründet). Es bleiben die fünf Suiten aus
Abschnitt 3 (Worktree-Gate, UI-Bundle, Zeilenlimit, Graph, Release ohne
Remote) plus das vorbestehende `model-pool` (nicht Teil der Standardlinie).

Lauf 6b (zweiter Vollauf, parallel zum UI-Workstream) zaehlt **785 PASS,
9 FAIL** in **649 s**. Vier der neun sind **Timeouts unter Last**, keine
Assertion-Fehler: `workspaceIsolation` (10,3 s), `baselineGate` (16,9 s),
`keyless` (10,1 s), `browserPin` (4,2 s) rissen ihr Budget. Einzeln
nachgeprueft: `workspace-isolation` 7 s Exit 0, `routing-keyless` 8 s Exit 0,
`browser-pin` 2 s Exit 0; `baseline-gate` ist im schmutzigen Worktree rot und
im sauberen Archiv gruen (Abschnitt 2). `catchHygiene` und `uiBundleFresh`
waren in 6b gruen. `falsification.block_holds_plan` war in 6a gruen, in 6b
rot — flaky, keinem Provider-Pfad zuzuordnen.

Alle **Runtime**-Suiten sind grün, darunter `routing-exhausted`,
`route-provenance`, `routing-fallback`, `routing-keyless` (8,5 s, Exit 0),
`provider-outage` (36,3 s, Exit 0) und `schema-freeze` (8/8).

## 3. Behoben (mit Beleg)

- **`routing-keyless`.** Ursache war die Fixture, nicht das Produkt:
  `gpt-oss:20b` steht im Template mit 4096 Kontext und fällt zu Recht aus dem
  Spread-Scan (16-kB-Reserve). Der Fall nutzt jetzt ein lokales Modell mit
  belegtem 32k-Fenster und hält den gehosteten Pool draußen. Die Produktregel
  ist unverändert; die Prüfung ist jetzt Teil des Gates (`fast: true`) statt
  still übersprungen.
- **`routing-exhausted`.** Alle Provider-Keys der Umgebung werden entfernt;
  der Job endet `failed/3` mit echtem Grund und `routing.retry_abort` +
  `outcomes`.
- **`route-provenance`.** Der letzte Contract-Versuch schreibt
  `routing.contract_retry` (`wechsel:false`, `letzter:true`); die Fixture hat
  genau eine Route (`complete_with_errors/invalid_contract/95`).
- **`provider-outage`.** Der Ausfall scheitert jetzt am 500er-Stub (Exit 90,
  `Provider nicht erreichbar (http_500)`, kein Contract-Fehler). Der
  Kontrolljob läuft auf einem **frischen Daemon**: auf demselben Daemon wartete
  er ~57 s am RPM-Fenster und kostete 38 Suiten das Gate-Budget. Das Fenster
  selbst prüft `rpm-window`.
- **Hermetik.** `factory/test/provider-env.mjs` entfernt alle
  `*_API_KEY`/`*_TOKEN`/`*_SECRET`/`AGENT_KEYS*` und zusätzlich
  `FACTORY_API_KEY` (in `nvidia.keyEnv` ein echter Key-Name).
- **Windows-Dateisperre.** `factory/test/cleanup.mjs` (`rmWithRetry`) ersetzt
  das einzelne `rm` in vier Daemon-Suiten.
- **Zeilenlimit.** `ddl/core.mjs` 261 + neu `ddl/sessions.mjs` 158, in
  `db/schema.mjs` in derselben Transaktion.
- **Inventar.** `factory/tools/inventory.mjs` erzeugt `INVENTAR.csv` aus dem
  Git-Index (oder `--head`), nicht aus der Arbeitskopie. Gemessen wird die
  **Blob-Form** (LF), nicht der Checkout: ein Windows-Baum hat CRLF, ein
  Linux-Runner LF. `baseline-gate` normalisiert beim Vergleich CRLF→LF, damit
  dieselbe CSV auf beiden Plattformen gilt. Sonst kodiert die CSV fremde,
  uncommittete Änderungen und ein sauberer Checkout fällt durch Gate 0.
  Beweis: `git archive HEAD` und ein frischer Klon → `baseline-gate` →
  `Gate 0 und Gate 0.5 gruen`.
  `INVENTAR.md` behauptet keine PASS-Zahl mehr ohne Lauf.
- **Budgets.** Gemessen und gesetzt: `workspaceIsolation` 5000 ms,
  `baselineGate` 6000 ms, `providerOutage` 30000 ms, `keyless` 5000 ms.
- **Testmüll.** Zwölf versehentlich committete Artefakte gelöscht; Test-
  Temp-Bäume stehen jetzt in `.gitignore`.

## 2a. Externe Provider: Z.ai und Inpherio (Lauf 6)

Beide sind echte Templates in `factory/providers/index.json`, keine Konstanten
im Router. Der Router liest sie ueber `providers()` und zeigt sie in
`/api/providers` und `/api/config` — weil `providerStatus()` sie aus derselben
Liste baut, die auch der Aufrufpfad nutzt.

- **Template.** `zai`: `https://api.z.ai/api/paas/v4`, Key-Env `ZAI_API_KEY`,
  `allowAnyModel: true`, kein behaupteter Modellname. `inpherio`:
  `https://inpherio.co.uk/v1`, Key-Env `INPHERIO_API_KEY`, gleiche Form.
  Modell-IDs fuellen `/models` (Discovery) oder `/api/config/models`; die
  Vorlage erfindet keine.
- **Base-URL.** `<ID>_BASE_URL` ist generisch und schlaegt das Template.
  `providerStatus()` meldete bisher die Template-URL statt der wirksamen;
  seit Lauf 6 nennt `/api/providers` die URL, die der Router tatsaechlich ruft.
- **Key→Host.** Neu `factory/lib/provider-trust.mjs`: freigegeben ist der
  Template-Host, Loopback (Tests, lokale Stubs) und jeder Host aus
  `<ID>_ALLOWED_HOSTS`. Jeder andere Host bekommt **keinen** Header; der
  Aufruf bricht mit `untrusted_host` ab (Exit 89) statt still ohne Key zu
  senden. Geprueft an vier Stellen: `llm/request.mjs`, `capability-store.mjs`,
  `keycheck.mjs`, `provider-settings.mjs`.
- **Fehlerpfade getrennt.** „Host nicht erreichbar“ endet `failed/90`
  (`Provider nicht erreichbar (netz)`), „Auth abgelehnt“ endet `failed/91`
  (`Schluessel abgelehnt (HTTP 401, zai/…)`). Beide terminal, kein Retry in
  eine Endlosschleife.
- **Beweis.** `factory/test/external-providers.mjs`: 22 Pruefungen, 41 s,
  vier Daemons gegen lokale Stubs, keine Ambient-Keys (`stripProviderKeys`).
  Je Provider ein Job mit Exit 0, Stub sieht `model` + `Authorization`,
  `/api/providers` nennt Key und Stub-Base-URL. Dazu die Trust-Regeln ohne
  Daemon und die beiden Fehlerpfade.
- **Overlay ohne Shell.** `node factory/tools/key-pool.mjs zai inpherio`
  liefert `zai 1` und `inpherio 3`; die Werte bleiben in der Datei.
  `ZAI_CANDIDATE_KEYS` ist entfernt — kein Datenfeld ohne Consumer.

## 3. Verbleibend rot — mit Beleg

1. **`locLimit`** — `factory/web/SmartRouterGraph.jsx: 407 Zeilen` (nicht in
   der Baseline) und `factory/ui/scheduler.js: Baseline 626, jetzt 655`. Beide
   Dateien gehören dem UI-Workstream.
2. **`graph` (`scene.six_figures_max`)** — `nodes=9, pos=9` aus den neuen
   UI-Knoten (`factory/ui/l4-scene.js`, `factory/web/ui/stage/*`).
3. **`uiBundleFresh` (`uiBundle.byte_equal`)** — `factory/ui-dist/l4-app.js`
   wurde im Worktree geändert, ohne dass der Bundle-Stand dazu passt. UI-Build.
4. **`mission` (`mission.release_ready`)** — `awaiting_release/blocked
   (Repo ohne Remote)`. Ohne Remote gibt es keinen Release-Pfad.
5. **`baselineGate`** — im Worktree rot an drei Stellen:
   `.gitignore: 500/505`, `AGENTS.md: 3213/3271` (CRLF gegen die Checkout-Form)
   und `docs/ASSET-INVENTORY.md: 7088/6020` (fremde, uncommittete Änderung).
   Die CSV ist commit-konsistent; ein sauberer Checkout ist grün (Abschnitt 2).

## 3a. Modell-Pool: Befund korrigiert

Der fruehere Befund `pool.http_empty_pool_blocks_job` war **kein
Produktfehler**. Der HTTP-Test leerte nur den aktiven Provider und erbte
Provider-Keys aus der Shell; der Router wich auf einen anderen Provider aus,
und der Job wartete dort. Mit `stripProviderKeys` und einem global geleerten
Pool endet derselbe Job korrekt als `failed/94`.

Der Test leert jetzt vor der HTTP-Phase den **globalen** Pool (der Daemon
bootstrapped eine frische DB mit Template-Modellen) und nutzt denselben
Provider-Filter wie die uebrigen Daemon-Suiten. `node
factory/test/model-pool.mjs` ist gruen; die Produktregel ist unveraendert.

## 3b. Agentensystem und UI-Vertrag (geprueft)

- **Identitaetsquelle.** `factory/lib/identities.mjs` liest Name, Ton, Akzent
  und Portraet aus `factory/ui/cast.js`. Der Umbau dieser Kopplung braucht die
  Zustimmung des UI-Workstreams; die Runtime fuehrt keine zweite Namensliste.
- **Fuenf Kernnamen.** `cast-consistency` prueft Shinon, Vannon, Lhytaria,
  Lillith und Jenova als fuenf Rollen mit fuenf Namen (12/12 PASS).
- **`agent_key`.** `identities` prueft, dass ein Modellwechsel den Agenten-Key
  nicht aendert und dass kein XP/Skill ohne Event entsteht (46/46 PASS).
- **UI-Vertrag.** `ui-runtime-contract` liest `docs-dataflow/07` und prueft die
  Routen gegen `server.mjs`/`routes/*` (35 dokumentierte Routen, 67 Handler).

## 4. Lokale Zugänge (Overlay)

- Ablage: `factory/data/env` (`DATA_DIR/env`), per `.gitignore` ausgeschlossen.
  **Nicht** `factory/.env`: das Projekt-.env wird von jedem Daemon-Test gelesen
  und würde echte Netzaufrufe auslösen.
- Belegt ohne Shell-Variablen: `nvidia 3`, `openrouter 4`, `agnes 7`,
  `zai 1`, `inpherio 3` Keys im Key-Pool (`reloadKeys`/`keyCount`, Werkzeug
  `factory/tools/key-pool.mjs`). Z.ai und Inpherio haben ein Template und
  stehen im Pool; `EXTRA_*` (ElevenLabs, Hanzo, Uncenserd) sind weiterhin nur
  gespeicherte Notizen ohne Provider und ohne Route.
- Werte stehen weder in diesem Dokument noch im Chat. `ZAI_CANDIDATE_KEYS`
  wurde entfernt; der Bucket hatte keinen Consumer.

## 5. Repro

```
node factory/tools/inventory.mjs            # CSV aus dem Index
node factory/test/baseline-gate.mjs         # im sauberen Checkout: 15/15, Exit 0
node factory/test/routing-keyless.mjs       # 7/7, Exit 0
node factory/test/route-provenance.mjs      # 8/8, Exit 0
node factory/test/provider-outage.mjs       # 13/13, Exit 0 (~25 s)
node factory/test/external-providers.mjs    # 22/22, Exit 0 (~41 s)
node factory/tools/key-pool.mjs zai inpherio  # zai 1, inpherio 3 (keine Werte)
node factory/test/schema-freeze.mjs         # 8/8, Exit 0
node factory/test/loc-limit.mjs             # Exit 1 (nur UI-Dateien)
node factory/test/verify.mjs                # 763 PASS, 7 FAIL, Exit 1 (478 s)
```
