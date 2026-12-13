# 06 — Runtime-Status Phase 4A

Stand: 2026-12-13, Branch `main`, Basis `730b911`. Geprüft ist die Runtime
(`factory/lib/`, `factory/server/`, `factory/shared/`, `factory/test/`,
`factory/tools/`). `factory/web/`, `factory/ui/` und `factory/ui-dist/` gehören
dem parallelen UI-Workstream und wurden nicht geändert.

## 1. Gate-Ergebnis (gemessen)

| Lauf | Dauer | Exit | PASS | FAIL | skip | not_run |
| --- | --- | --- | --- | --- | --- | --- |
| Baseline (Phase-4A-Start, `17eab92`) | Abbruch nach 295 s | 1 | — | mehrere | 2 | — |
| Abschluss (Lauf 5) | **478 s** | **1** | **763** | **7** | 0 | 7 |

`node factory/test/verify.mjs` schreibt im Abschlusslauf:
`SUMMARY PASS=763 FAIL=7 missing=7 required=763 not_run=7` und
`GATE fail: baselineGate, uiBundleFresh, locLimit, graph, mission`.
`not_run=7` sind Chromium-/Systemlib-Suiten und der Release-Lauf ohne Remote.

Alle **Runtime**-Suiten sind grün, darunter `routing-exhausted`,
`route-provenance`, `routing-fallback`, `routing-keyless` (8,5 s, Exit 0),
`provider-outage` (36,3 s, Exit 0) und `schema-freeze` (8/8).

## 2. Behoben (mit Beleg)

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
  Git-Index (oder `--head`), nicht aus der Arbeitskopie. Bytes und Zeilen werden
  in der **Checkout-Form** gemessen (LF→CRLF wie `core.autocrlf=true`); sonst
  kodiert die CSV fremde, uncommittete Änderungen und ein sauberer Checkout
  fällt durch Gate 0. Beweis: `git archive $(git write-tree)` → `baseline-gate`
  → `Gate 0 und Gate 0.5 gruen`.
  `INVENTAR.md` behauptet keine PASS-Zahl mehr ohne Lauf.
- **Budgets.** Gemessen und gesetzt: `workspaceIsolation` 5000 ms,
  `baselineGate` 6000 ms, `providerOutage` 30000 ms, `keyless` 5000 ms.
- **Testmüll.** Zwölf versehentlich committete Artefakte gelöscht; Test-
  Temp-Bäume stehen jetzt in `.gitignore`.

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

## 4. Lokale Zugänge (Overlay)

- Ablage: `factory/data/env` (`DATA_DIR/env`), per `.gitignore` ausgeschlossen.
  **Nicht** `factory/.env`: das Projekt-.env wird von jedem Daemon-Test gelesen
  und würde echte Netzaufrufe auslösen.
- Belegt ohne Shell-Variablen: `nvidia 3`, `openrouter 4`, `agnes 7` Keys im
  Key-Pool (`reloadKeys`/`keyCount`). Weitere Notizen (Z.ai, Inpherio,
  ElevenLabs, Hanzo, Uncenserd) liegen als `ZAI_*`, `INPHERIO_*`, `EXTRA_*`
  daneben. Für sie gibt es **kein** Provider-Template; sie sind gespeichert,
  aber nicht routbar.
- Werte stehen weder in diesem Dokument noch im Chat.

## 5. Repro

```
node factory/tools/inventory.mjs            # CSV aus dem Index
node factory/test/baseline-gate.mjs         # im sauberen Checkout: 15/15, Exit 0
node factory/test/routing-keyless.mjs       # 7/7, Exit 0
node factory/test/route-provenance.mjs      # 8/8, Exit 0
node factory/test/provider-outage.mjs       # 13/13, Exit 0 (~25 s)
node factory/test/schema-freeze.mjs         # 8/8, Exit 0
node factory/test/loc-limit.mjs             # Exit 1 (nur UI-Dateien)
node factory/test/verify.mjs                # 763 PASS, 7 FAIL, Exit 1 (478 s)
```
