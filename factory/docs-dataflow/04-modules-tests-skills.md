# 04 — Modularisierung, Testbestand, Skills (Slice 4)

> Historische Bestandsaufnahme (datierter Snapshot). Pfade, Zahlen und Befunde sind Momentaufnahmen und werden nicht als Gegenwartsdoku gepflegt; die Systemübersicht steht in [docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md).

Bestandsaufnahme aus dem tatsächlichen Code, Stand: dieser Snapshot (kein `.git` im Workspace).
Methode: Dateizählung (`wc -l`), Importgraph der 273 Dateien unter `factory/lib` + `factory/shared`
(1.121 interne `from '…'`-Kanten, Python-Auswertung gegen `grep`-Zählung gegengeprüft),
Kopfkommentare + `ok()`-Namen der relevanten Tests gelesen, keine Tests ausgeführt (Slice-Auftrag: nur
inventarisieren), keine Skills installiert.

Kurzurteil vorweg: Die Modularisierung ist weiter, als der flache `lib/`-Ordner suggeriert — aber sie
ist uneinheitlich. Hinter den alten Root-Dateien liegen echte, nach Verantwortung geschnittene
Untermodule; daneben stehen große Rest-Owner (`mission.mjs`, `tools.mjs`, `llm.mjs`), drei
Infrastruktur-Wahrheiten mit riesiger Fan-in-Zahl (`db.mjs` 126 Importeure, `store.mjs` 102,
`trace.mjs` 66) und ein statischer Importzyklus-Kern um `llm ↔ tools ↔ dispatch ↔ orchestrator ↔ mission`,
der heute nur funktioniert, weil die_kritischen_ Rückrufe über `configure*`-Hooks injiziert werden
statt importiert. Genau diese drei Muster entscheiden, ob ein neues Datenfluss-Modul andockt oder
mitgerissen wird.

---

## 1. Modulstruktur: Zahlen

- `factory/lib`: 269 `.mjs`-Dateien, 42.262 Zeilen. Davon 70 Dateien direkt in `lib/` (13.622 Zeilen),
  Rest in Unterordnern. `factory/shared`: 4 Dateien (`domain.mjs`, `ereignis-sprache.mjs` 1.060 Zeilen,
  `guild-icons.mjs`, `runtime-mode.mjs`). `factory/server.mjs`: 250 Zeilen (dünne HTTP-Schicht).
- Größte Dateien: `shared/ereignis-sprache.mjs` 1.060, `lib/mission/battle.mjs` 1.030,
  `lib/identities.mjs` 982, `lib/mission.mjs` 711, `lib/intake/question-catalog.mjs` 706,
  `lib/hooks.mjs` 636, `lib/github/integration.mjs` 524, `lib/domain/contract.mjs` 477,
  `lib/tools.mjs` 442, `lib/skills/impulse.mjs` 419. Es gibt also noch echte Brocken — aber keiner ist
  ein 3.000-Zeilen-Monster mehr. Der Schnitt ist offenbar schon gelaufen (mehrfach, s. §2).

### Unterordner nach Größe

| Ordner | Dateien | Zeilen | Rolle (aus Kopfkommentaren) |
|---|---:|---:|---|
| `orchestrator/` (+`turn/`,`api/`,`manager/`) | 40 | 4.630 | Pump, Tick, Turn, Manager, API, Scheduler, Recovery, Restart |
| `mission/` | 21 | 4.224 | Stufen, Gate, Advance, Battle, Plan, Preflight, Rechte, Marker, Lock |
| `db/` | 21 | 2.118 | Connection, Schema, Migrationen (8 Dateien), DDL (7), Stores, Layers, Integrity |
| `skills/` | 12 | 2.307 | Katalog, Sanitizer, Klassifikation, Fusion, Impulse, Outjob |
| `guild/` | 10 | 2.002 | Cast, Snapshot, Metriken, Outjob |
| `intake/` | 7 | 1.437 | Klassifikation, Fragekatalog, Catalog-Store, Prefilter |
| `github/` | 8 | 1.368 | Connector/Integration |
| `domain/` | 9 | 1.216 | Reine Regeln: `contract`, `hierarchy`, `transitions`, `errors`, `project-contract` u. a. |
| `relation/` | 5 | 1.062 | Rivalität etc. |
| `analytics/`, `release/`, `patcher/`, `llm/`, `routing/`, `session/`, `progression/`, `compression/`, `events/`, `forum/`, `scoring/`, `chat/`, `atomizer/`, `self-repair/`, `tools/` | je 1–14 | 171–957 | Fachlich geschnitten, je kleiner desto sauber eingegrenzt |

`factory/server/` (Routen) und `factory/server.mjs` (250 Z.) sind die HTTP-Kante; `factory/mcp.mjs` die
MCP-Kante. Tests, Tools, UI, Workspaces liegen außerhalb von `lib/` — ein neues Modul unter `lib/`
darf also von der Heterogenität Web/HTTP (s. `projection.mjs`-Test gegen `ui/l4-projection.js`) nicht
ausgehen.

## 2. Fassaden / Shims: zwei Sorten, nicht verwechseln

18 Root-Dateien re-exportieren aus Untermodulen (`grep "^export .* from '\./"`). Davon sind zwei
Gruppen zu unterscheiden:

**Echte Fassaden (≤ ~70 Zeilen, schreiben nichts selbst):**

| Fassade | Zeilen | Darunter |
|---|---:|---|
| `orchestrator.mjs` | 40 | `orchestrator/*`. Hält nur Namen + Ladereihenfolge der Hooks; ruft `configureJobQueue`, `configureManager`, `configureRoleMode`, `configureApi` — explizit „deshalb kein Zyklus“ (Kommentar). |
| `session-repo.mjs` | 39 | `session/*` (model → lifecycle/notes → digest; Kommentar: „Reihenfolge der Kanten läuft nur nach unten“). |
| `providers.mjs` | 37 | `provider-catalog`, `provider-keys`, `provider-model`. |
| `patcher.mjs` | 38 | `patcher/*` (apply, journal u. a.). |
| `atomizer.mjs` | 18 | `atomizer/config`, `atomizer/mechanical` (reine Regeln, kein Modell/DB/Netz). |
| `progression.mjs` | 16 | `progression/*` (rules → ledger → snapshot). |
| `guild.mjs` | 39 | `guild/*`. |
| `skills.mjs` | 73 | `skills/*`; bewusster Barrel ohne `export *` (Katalogtabellen bleiben modulintern). |
| `db.mjs` | 99 | `db/*` + eigene `tx()`-Logik (Transaktionstiefe je Verbindung, `layer`-Parameter für den globalen Store). **Aber:** Top-Level-Nebeneffekt `applySchema(db); migrate(db, dbExisted)` beim Import. |
| `job-rules.mjs` | 9 | Keine Fassade, sondern die geteilte reine Regel selbst (`isContractRejected`); `job-ledger` und `metrics` lesen dieselbe Definition (Kommentar). |

**Rest-Owner mit Fassade-Aufkleber (nicht verwechseln!):** `mission.mjs` (711 Z.) besitzt den
Lebenszyklus (starten/umsteuern/fortsetzen), re-exportiert Bausteine aus `mission/*` und löst über
`withMissionStore()` den Store zur Mission auf — das ist Logik, kein Shim. Ebenso `llm.mjs` (395 Z.,
besitzt die Werkzeugschleife; Körper in `llm/*`), `tools.mjs` (442 Z., besitzt die read-only
Werkzeuge), `intake.mjs` (397 Z., Session-Lebenszyklus + Umsetzung der Intake-Entscheidung),
`context-compression.mjs` (167 Z., Fassade + Verdrahtung), `router.mjs` (317 Z., besitzt
`pickKey`/`observe`/RPM; Pool-Zustand liegt in `routing/*`).

Konsequenz für die Datenfluss-Arbeit: Wer „die Mission“ oder „die Tools“ ändern will, muss in die
Rest-Owner. Eine neue Schicht gehört als neues Untermodul hinter eine der echten Fassaden **oder**
als eigenes Modul mit Hook-Injektion (Muster `configure*`) — nicht in `mission.mjs`/`tools.mjs`
hineinwachsen lassen.

## 3. Importgraph: Fan-in, Zyklen, Bruchstellen

### Die drei Infrastruktur-Wahrheiten (Fan-in)

- `db.mjs`: **126** Importeure. Fassade über `db/connection|schema|migrate|stores|layers`, plus
  Top-Level `applySchema`+`migrate`. Wer `db.mjs` importiert, migriert. Das ist die einzige
  Persistenz-Wahrheit (SQLite, WAL, `tx`, `withWorkspace`/`withGlobal`, `findRowStoreId`) — gut.
  Aber: Jede neue Datenfluss-Komponente, die `db.mjs` importiert, erbt Migrations-Seiteneffekte und
  Store-Kontext (`withWorkspace` ist impliziter Zustand über AsyncLocalStorage-artige Umschaltung,
  s. `db/stores.mjs`). Für deterministische Übergaben ist das der Punkt, an dem „impliziter globaler
  Zustand“ (Anforderung 3.1) bereits existiert und benannt werden muss.
- `store.mjs`: **102** Importeure. Enthält `ROOT`/`FACTORY_DIR`, `config` (Top-Level `await` auf
  `factory/config.json`, per Env überschreibbar), `nowIso`, `newId` (`prefix-<base36 Zeit>-<uuid6>`),
  Autonomie-Stufen. Globaler veränderlicher Zustand (`config.*` wird an mehreren Stellen zur
  Laufzeit mutiert, z. B. `FACTORY_WORKERS`). IDs sind zeitbasiert + Zufall — nicht deterministisch,
  nicht sortierbar im strengen Sinn, keine Revisionssemantik.
- `trace.mjs`: **66** Importeure. Daneben `events/emit.mjs` (**20**). Ob Trace und Events zwei
  Projektionen derselben Wahrheit oder zwei konkurrierende Logs sind, ist in diesem Slice nicht
  abschließend geklärt (Frage an Slice 2/3) — die Importzahlen sagen nur: beide werden breit
  geschrieben.

Danach: `domain/hierarchy.mjs` 21, `events/emit.mjs` 20, `session-repo.mjs` 18, `domain/errors.mjs` 17,
`model-router.mjs` 16, `orchestrator/prompt.mjs` 16, `providers.mjs` 14, `domain/transitions.mjs` 14.

### Statische Zyklen (18 gefunden, nicht 0)

Meine Auswertung findet **18 statische Importzyklen** (inkl. dynamischer `import()`-Kante). Die
wiederkehrenden Cluster:

1. `llm.mjs → llm/setup.mjs → tools.mjs → dispatch.mjs → mission/stages.mjs → mission/battle.mjs →
   intake/question-catalog.mjs → llm.mjs` — der Kernzyklus.
2. `mission.mjs → intake/catalog-store → intake/question-catalog → llm → … → tools → mission.mjs`.
3. `orchestrator.mjs → orchestrator/api/jobs → orchestrator/manager → manager/wake → mission.mjs`
   (bzw. `… → self-repair → orchestrator.mjs`).
4. `release-service.mjs → release/advance.mjs → (dynamisch, Z. 10) release-service.mjs` — bewusster
   Bruch per `await import()` **innerhalb** der Funktion.

Ebenfalls konkret: `orchestrator/manager/wake.mjs:7` importiert `missionContextForJob` aus der
**Fassade** `../../mission.mjs`, obwohl die Implementierung in `mission/report.mjs` liegt und die
Fassade selbst daraus re-exportiert. Das ist genau die Art Rückimport aus Untermodul in Fassade, die
Zyklen am Leben hält.

Warum läuft das trotzdem? Weil die kritischen Richtungen zur Laufzeit per Funktionsaufruf gehen und
die einzigen harten Kopplungen (Queue→Pump, Manager→Enqueue/Heartbeat) als `configure*`-Hooks von
der Fassade `orchestrator.mjs` injiziert werden — der Kommentar dort sagt es selbst. ESM toleriert
den Rest über hoisted function declarations. Aber die Top-Level-Seiteneffekte (`db.mjs` migriert,
`store.mjs` lädt Config per Top-Level-Await, `orchestrator.mjs` ruft `configure*` beim Import)
machen die Ladereihenfolge faktisch zum Vertrag. **Neue Module dürfen keine Top-Level-Importe aus
diesem Kernzyklus (`llm/tools/dispatch/orchestrator/mission`) ziehen**; sie gehören an die
Hook-Kante oder in die reine `domain/`-Schicht (die fast importfrei ist — `domain/hierarchy.mjs`
hat nach Kommentar in `release/common.mjs` „keine Importe, die Kante kann nicht kreisen“).

Positiv hervorzuheben: `release/common.mjs` dokumentiert seine Zyklenfreiheit explizit und ist
bewusst logikfrei — genau das Muster, das ein neues `dataflow/`-Modul braucht (Konstanten +
Fehlerfabriken + JSON-Helfer, keine Geschwisterimporte).

### Fan-out (die Stellen, die alles kennen)

`mission.mjs` 26 interne Importe, `orchestrator/pool.mjs` 20, `orchestrator/turn/finish.mjs` 19,
`llm.mjs` 16, `mission/advance.mjs` 16, `orchestrator/turn/setup.mjs` 16, `intake.mjs` 15,
`orchestrator/turn/exchange.mjs` 15, `tools.mjs` 15. Das sind die Koordinationspunkte. Ein
zentrales Übergabeobjekt muss an diesen Stellen angedockt werden, sonst umgeht es jeder.

## 4. Parallele Wahrheiten & Doppel-Konzepte (Risiko, teils schon adressiert)

Der Code kennt das Problem und benennt es an mehreren Stellen selbst („Die eine Wahrheit …“ in
`job-exit.mjs`, `job-queue.mjs`, `role-truth.mjs`, `mission/plan.mjs` u. a.). Konkret gefunden:

- **Routing heißt dreimal:** `router.mjs` (Key-Pool, RPM-Fenster, `pickKey`, `observe`; Zustand in
  `routing/keystore`, `routing/window`, `routing/metrics`) vs. `model-router.mjs`
  (`chooseRoute`, provider-neutral; Score-Ledger wird aus `scoring/ledger` re-exportiert) vs.
  `routing/` (keystore, metrics, model-health, timeline, window, calibration) vs.
  `routing-policy.mjs` (klassifiziert/sortiert, von `model-router` importiert). Inhaltlich getrennt
  (Keys ≠ Modellwahl ≠ Metriken), aber die Namensgebung lädt zur falschen Tür ein. Für Slice 2/3:
  dokumentieren, wer welche Routing-Wahrheit besitzt (Keys: `router`, Modellwahl: `model-router`,
  Scores: ableitbar aus Jobs, s. `job-ledger`-Test: „model_scores ist abgeleitet, nicht
  fortgeschrieben“).
- **Provider:** `providers.mjs` (Fassade) + `provider-catalog/-keys/-model` + daneben
  `provider-settings.mjs` (366 Z., **keine** Fassade: Validierung, Persistenz ins Overlay, Reload,
  Key-Test; importiert sowohl `providers.mjs` als auch `router.mjs`). Ownership der
  Provider-Wahrheit ist also gespalten — nicht falsch, aber dokumentationspflichtig.
- **Hosts der Ausführung:** `dispatch.mjs` (`dispatchJobs`, Hierarchie) vs. `job-queue.mjs`
  (`enqueue`, konfigurierbar verdrahtet) vs. `orchestrator/pool.mjs` (Pump). Drei Türen zu einem
  Ablauf. Der Scheduler (`orchestrator/scheduler.mjs`) sitzt im Pump-Pfad; ob Dependenzen,
  Workspace-Leases und Kapazität von allen drei Türen gleichermaßen geprüft werden, ist die
  Kernfrage von Slice 2.
- **Workspace:** `workspaces.mjs` (Registry + Schutzregeln) vs. `workspaces-tree.mjs` vs.
  `db/stores.mjs` (`withWorkspace`, `registerStoreIds`, `findRowStoreId`). Zwei Quellen
  (Env `FACTORY_WORKSPACES` unveränderlich/ro vs. UI-Registry in SQLite) stehen im Kopfkommentar
  von `workspaces.mjs` selbst — bewusste Doppelquelle mit klarer Regel, aber: Store-Auflösung
  (`findRowStoreId`) ist globaler Zustand und für Datenübergaben relevant.
- **Session:** Fassade `session-repo.mjs` → `session/*`; daneben `session/store-resolve.mjs`
  (`workspaceOfSession`, von `mission.mjs` importiert). Kein Widerspruch gefunden, nur indirekt.
- **Trace vs. Events:** `trace.mjs` (66) und `events/emit|bus|dispatcher|handlers` (20 bzw.
  Pipeline-Test zu Envelope v1/SSE) — Klärungsfrage offen (s. §3).
- **Positiv-Beispiele für „eine Wahrheit“:** `role-truth.mjs` konsolidiert drei vorher
  widersprüchliche Rollenlisten (Kommentar führt die drei alten Orte namentlich auf);
  `job-exit.mjs` gibt jedem Grund einen eigenen Exit-Code statt alles auf 99 zu falten;
  `job-rules.mjs` ist die einzige Definition der Contract-Ablehnung für Ledger + Metriken;
  `domain/hierarchy.mjs` ist die importfreie Zustands-Wahrheit (Terminal-States), die
  `release/common.mjs` spiegelt statt kopiert (`TERMINAL = TERMINAL_STATES`, Kommentar erzählt
  sogar den früheren Bug mit fehlendem `cancelled`).

## 5. Testbestand: kein Framework, eigenes `ok()`-Protokoll

**Wie Tests laufen (Befund):**

- 174 Testdateien in `factory/test/` (39.250 Zeilen) plus Helfer in `factory/test/lib/`
  (`daemon-identity.mjs`: PID-Nachweis des eigenen Daemons — „jede 200 auf /api/health galt sonst
  als Beweis“; `tmp-cleanup.mjs`: Windows-`EBUSY`-Retry beim Aufräumen, **nie** für Assertions).
- **Kein `node:test`, kein Jest/Vitest.** Einzige Ausnahme: `factory/test/hierarchy.mjs` schreibt
  *Probe-Dateien*, die `node:test` importieren (Sandbox-/Secret-Proben), führt sie aber selbst im
  `ok()`-Stil aus. Assertion-Lib ist vereinzelt `node:assert/strict` (11 Dateien; `assert.equal`
  290×, `assert.ok` 73×), dominierend ist das handgerollte Muster:
  `ok(name, condition, detail)` zählt `failed`, loggt `PASS/FAIL`, beendet mit `process.exit(failed?1:0)`.
- Drei Ausführungsarten: (a) reine Funktionen ohne DB/Daemon (`contract-plan`, `contract-fields`,
  `contract-schema-strict`, `context-recovery`, `projection`, `mission-artifact`), (b) echte
  Funktionen gegen eine Temp-SQLite (`FACTORY_DB`/`FACTORY_DATA_DIR` auf Temp-Verzeichnis,
  `FACTORY_WORKERS=0`: `scheduler`, `job-ledger`, `contract-gate`, `mission-markers`,
  `restart-resume`), (c) echter Daemon als Kindprozess auf festem Port mit Stub-Provider
  (`job-input`, `contract-advance`, `route-provenance`, `events-pipeline`, `cancel-ledger`,
  `release-lock`) — abgesichert durch `assureOwnDaemon` (PID-Vergleich).
- Zentrale Kette: `factory/test/suites.mjs` („Eine Wahrheit für die Testkette“, reine Daten,
  `estMs` nur für Pool-Startreihenfolge) + `checks.mjs` (Soll-Fallnamen via `npm run checks:record`;
  fehlender Name = rot, neuer Name = Warnung) + `verify.mjs` (Pool-Runner mit Zeitlimits).
  `run-all.mjs` fährt nur `e2e` + `rotation` (selbst getestet durch `run-all-self.mjs`).
  `npm test` ist **nur eine Teilmenge** (gate-probe, model-health, l4-selectors, ui-modules,
  panel-logic, cast-consistency, verify). Der Rest läuft über die vielen Einzelscripts in der
  `package.json` oder über `verify`. **Für die neuen Datenfluss-Tests heißt das:** neues Script in
  `suites.mjs` + `checks.mjs` registrieren und ein `test:dataflow` in `package.json` ergänzen —
  sonst existiert der Test de facto nicht.

### Relevante vorhandene Tests — was sie tatsächlich prüfen

| Datei | Z. | Art | npm-Script | Kernassertionen (Namen aus dem Code) |
|---|---:|---|---|---|
| `scheduler.mjs` | 161 | echte Funktionen + Temp-DB, echter `enqueueBatch`-Pfad | `test:scheduler` | 31 `ok()`: Priorität vor Alter/stabil; `candidateProblem`/`dependencyState` (Dep `waiting` ≠ `blocked`, fehlende Dep wartet, fertige/fehlgeschlagene Dep); Workspace-Lock als Lease (`lock_first`, zweiter Denied, Reader frei, Owner-Renew, abgelaufen→reclaimed, released); Kapazität gemessen (Config, freie Slots, CPU-Last, Keyless ignoriert Host-Last); `setJobPriority` auf running/terminal = `conflict`; `scheduler.no_second_queue` (keine `%queue%`-Tabelle). |
| `job-input.mjs` | 269 | Daemon + HTTP | `test:job-input` | 18: leerer/5-MB-Task, unbekannte Rolle/Session, `context` als Array/zu groß → Ablehnung **an der Tür** (400/404 mit `feld`), **keine Job-Zeile** hinterlassen; gültiger Job persistiert; interne Pfade (`enqueue` direkt) gelten dieselben Regeln. |
| `job-ledger.mjs` | 176 | Temp-DB | `test:ledger` | 17: terminale Zustände (inkl. `cancelled`); Contract-Reject direkt aus der Job-Zeile (keine Kopie in Metriken); `model_scores` abgeleitet/rebuildbar/idempotent; `stale_kept`; Reparatur ersetzt Failure, Fallback behält ihn; Ranking bestraft Rejects. — Die Erfolgsgeschichte für „derived statt parallel truth“. |
| `contract-gate.mjs` | 296 | reine Funktionen + Temp-DB | (in `test`-Kette indirekt) | 58: Outcome (Kind-Failure blockiert, `cancelled` gewinnt, Contract-Fehler = invalid); Evidenz als Beleg (Wort ≠ Zeile, fehlende Datei/Symlink-Escape/Verzeichnis/Range jenseits Datei abgelehnt); Delegierende Rollen brauchen Scope+Abnahme; Warnungen schlagen an Gate-Stufen durch, an Plan/Review nicht; Reparaturzähler „ein Repair pro Block“. |
| `contract-advance.mjs` | 175 | Daemon + Stub (1. Modell Prosa, 2. gültiger Contract) | `test:contract-advance` | 8: Route wechselt nach 1. `invalid_contract`, 2. Kandidat gewinnt; Trace + Stub-Zähler als Beweis; Einzelversuch wird **nicht** fälschlich als Advance verkauft. |
| `contract-plan.mjs` | 159 | rein, kein Daemon/DB | `test:contract:plan` | Plan-Stufen (`mission/stages`) gegen Laufzeit-Stufen, Rollen gegen Prompt, 5 Rollen-Templates gegen Gate; **Project-Contracts v1/v2**: beide entdeckt, Laufzeit akzeptiert v2, Versionsdrift wird abgelehnt, Versionen sind distinkt, unbekannte Version abgelehnt, unbekanntes Schema = Fehler. — Nächster Nachbar für Schema-Versionierung. |
| `contract-fields.mjs` | 177 | rein | — | Jedes Pflichtfeld aus `contracts/output.json` hat eine Prüfer-Entsprechung (Generativprobe: neues Katalogfeld wird automatisch Pflicht). |
| `contract-schema-strict.mjs` | 135 | rein | `test:contract-schema` | Fail-closed bei unbekannten strukturellen JSON-Schema-Keywords; echte Prüfung bei den unterstützten Zusicherungen. |
| `route-provenance.mjs` | 225 | Daemon + Stub | `test:route-provenance` | Trace sagt, **warum** gewechselt wurde (Fallback ≠ hartkodiert `no_key` nach Advance), und sagt auch „nicht gewechselt“ (`default_reason`); Retry auf letzter Route hat Trace; kein Fake-Advance. |
| `events-pipeline.mjs` | 532 | Daemon + SSE + Client-Logik | `test:events` | 29: Envelope v1 ↔ Client-Vertrag gleich; SSE `id/retry/Last-Event-ID/?since=`-Replay, Truncation wird gemeldet statt verschwiegen; Client-Dedupe/Ordnung/Gap-Recovery/Backoff; `contract_mismatch_sticky` (neuerer Vertrag wird nicht still akzeptiert); Heartbeat hält idle Stream; Crash-Restart weckt nur einmal (`crash_dedupe_blocks_second_wake`). |
| `restart-resume.mjs` | 203 | Temp-DB + **echter zweiter Prozess** auf derselben DB-Datei | `test:restart` | running/waiting ohne Prozess wird **derselbe** Job wieder eingeordnet (nicht neu erfunden); unlesbarer Zustand → blockiert; `stale_revision`; Resume-Lock (zweiter Lauf abgewiesen ohne Mutation, Release nur durch Owner); max. Versuche; jede Aktion in Ledger `recoveries` gezählt; echte DB-Neustart-Probe per Kindprozess. |
| `patch-crash.mjs` | 137 | Kind per SIGKILL nach 1. Schreibvorgang, Elternprüfung liest Platte (POSIX-only) | `test:patch-crash` | 5 `check()`: Journal nach Absturz lesbar/ehrlich; Rollback übernimmt verwaisten Lock und stellt wieder her; **fremde Änderung nach Absturz wird nicht überschrieben** (`patch_failed`, Inhalt bleibt); abgeschnittenes Journal = Befund (`unlesbar`/`patch_invalid`), kein leerer Ordner. |
| `context-recovery.mjs` | 35+ | rein | `test:context-recovery` | Exit 93: einmal halbieren + Hint (`read_job_result`), Untergrenze blockiert Winzig-Kontexte, einmal pro Job/Prozesslauf, Reset erlaubt erneut; Exit-Code bleibt unverändert. |
| `cancel-ledger.mjs` | — | Daemon + HTTP | `test:cancel-ledger` | 8: queued/waiting → cancel terminal; Trace + Ledger-Hook vorhanden, aber **kein** Contract-Reject und **kein** Modellwert allein aus Abbruch. |
| `release-lock.mjs` | 327 | Daemon + langsamer git-Shim | `test:release-lock` | Während Snapshot (>1 s) antwortet `/api/health` < 500 ms (kein `spawnSync` unter `missionLock` mehr); 2. `prepare` legt kein 2. Release an (Idempotenz, auch unter Parallelaufrufen); zu kleines Budget bricht mit Grund ab statt zu hängen. |
| `projection.mjs` | 92 | rein, UI-Modul | `test:projection` | 10: `normalizeSnapshot`/`diffSnapshots` erfinden/verschlucken keine Ereignisse, keine zweite Runtime-Wahrheit; Hinweise rein UI; fertiger Job genau einmal gemeldet; `mission_revision` wird durchgereicht (Default 0). |

Ergänzend relevant (nicht im Auftragskatalog, aber fast dieselbe Frage):
`mission-markers.mjs` (CAS-Marker: veralteter `blocked`/`complete` überschreibt `running` nicht —
`marker.cas_rejects_stale`, `marker.no_block_event`, Skip wird getraced), `mission-artifact.mjs`
(Schreiber mit Pfadschutz, gleicher Slug überschreibt statt dupliziert, Rollengrenze),
`mission.mjs` (Stufen-Handoff, `resume_scope_before_report`, kein Fake-Push),
`outbox.mjs`, `recovery.mjs`, `pump-guard.mjs`, `queue-guard`-nahe Suiten,
`ledger-orphans.mjs`, `idle-channel.mjs`, `escalation-close.mjs`.

**Test-Abdeckung der geforderten Szenarien A–H (Ist):** A (Gate/Handoff/Advance) gut abgedeckt ·
B (veraltete Revision) über `mission-markers`-CAS, `restart-resume.stale_revision`,
`contract-plan`-Versionsdrift · C (Parallel) über `patch-crash` (Journal/Lock),
`release-lock` (Idempotenz), Scheduler-Leases · D (fehlendes Pflichtfeld) über `job-input` +
`contract-fields` · E (Abbruch/Recovery) über `restart-resume` + `patch-crash` + `cancel-ledger` ·
F (Schemaänderung) über `contract-schema-strict` (fail-closed), `contract-plan` (v1/v2),
`events-pipeline` (`contract_mismatch_sticky`) · G (Kontextdrift) nur indirekt
(`context-recovery`, `catalog-drift.mjs` existiert, hier nicht vertieft) · H (Eskalation) nur über
`escalation-close.mjs` (hier nicht vertieft). Die Lücke ist also nicht „keine Tests", sondern:
**kein einziger Test prüft eine durchgängige Übergabe mit Revisions-/Herkunftsvertrag über
Komponentengrenzen hinweg** (Szenario A als ein Stück). Genau da gehört der neue Test hin.

## 6. Skill-Suche (durchgeführt, nichts installiert)

Ausgeführt am 13.12.2026: `npx skills find "data architecture"`, `"event driven scheduling"`,
`"schema versioning"` (alle drei Exit 0, Netz OK). Bewertung nach der `find-skills`-Regel
(Installs + GitHub-Stars der Quelle; <100 Installs oder <100 Sterne = skeptisch). Sterne per
GitHub-API zum Suchzeitpunkt.

**„data architecture“** (Top-Treffer, gekürzt):

| Skill | Installs | Repo-Sterne | Bewertung für diese Aufgabe |
|---|---:|---:|---|
| `tt-a1i/archify@archify` | 204,1K | 109.535 | **Irreführend für den Zweck:** Seite gelesen — das ist ein Diagramm-/Explainer-Skill (Architektur-, Datenfluss-, Sequenzdiagramme als HTML). Nützlich für den Datenflussdiagramm-Teil des Abschlussberichts, **keine** Implementierungsgrundlage für Datenarchitektur. |
| `flutter/agent-plugins@flutter-apply-architecture-best-practices` | 50,3K | 3.243 | Flutter-spezifisch. Für Node/SQLite wertlos. |
| `cathrynlavery/diagram-design@diagram-design` | 45K | nicht geprüft | Diagramme, kein Datenmodell. |
| `affaan-m/ecc@backend-patterns` | 19,3K | 322.343 | Generische Backend-Patterns.repo sehr groß; Skill-Inhalt hier nicht gelesen → nur als *Lesekandidat*, nicht als vertrauenswürdig eingestuft. |
| `wondelai/skills@system-design` | 7,9K | 3.414 | Generisches Systemdesign. Lesekandidat, kein Factory-spezifischer Nutzen belegt. |
| `google/skills@secops-siem-data-architecture` | 622 | 26.046 | SIEM/Security-Datenarchitektur — falsches Gebiet. |
| `coreyhaines31/marketingskills@site-architecture` | 153,4K | nicht geprüft | Marketing/Website. Rauschen. |

**„event driven scheduling“:** Praktisch leer. Bester Treffer `upstash/skills@upstash-qstash-js`
(2,9K Installs, **38 Sterne** — Vendor-Skill für QStash, als „Scheduling" nicht übertragbar);
`aaronontheweb/dotnet-skills@r3-reactive-extensions` 206 Installs (.NET/Rx); Rest <70 Installs
(`cron-scheduling` 10, `background-jobs` 3 …). **Kein brauchbarer Skill.** Das ist kein
Suchfehler — die Factory hat ihr Scheduling selbst gebaut (`orchestrator/scheduler`, `pool`, `tick`),
und genau dafür gibt es am Markt nichts Passendes.

**„schema versioning“:** Namensgleich, aber schwach:

| Skill | Installs | Repo-Sterne | Bewertung |
|---|---:|---:|---|
| `terminalskills/skills@schema-versioning` | **2** | 240 | Seite gelesen: setzt Knex/Prisma/TypeORM/Flyway/Alembic + Shadow-DB voraus. Die Factory hat eigene Migrationen über `node:sqlite` (`factory/lib/db/migrations/*`, 8 Dateien) — der Skill würde ein fremdes Migrationssystem einführen. **Nicht installieren.** |
| `samber/developer-platform-skills@api-versioning-policy` | 10,1K | **13** | Inhaltlich am ehesten verwandt (API-Vertragsversionierung), aber 13 Sterne bei 10K Installs ist genau das Misstrauensmuster (Installs ≠ Qualität, ggf. gebündelte Auslieferung). Nur nach Sichtung des SKILL.md erwägenswert. |
| `mattpocock/skills@to-spec` | 916,5K | nicht geprüft | Spec-Schreiben, kein Schema-Thema. Rauschen trotz Masse. |
| `langchain-ai/skills-benchmarks@database-migrations` | 61 | — | <100 Installs. Rauschen. |

**Ergebnis:** Kein Skill wird für diese Aufgabe installiert. Zwei Lesekandidaten (nicht
Installationsfreigaben): `affaan-m/ecc@backend-patterns` und `tt-a1i/archify@archify` (nur fürs
Diagramm im Abschlussbericht). Die Begründung ist simpel: Die Aufgabe ist Factory-spezifisch
(SQLite-Store-System, `node:sqlite`-Migrationen, eigenes Scheduler-/Marker-/Ledger-Modell) — die
Treffer sind entweder fachfremd (Flutter/Marketing/SIEM/QStash), diagrammorientiert oder
Tool-gebunden (Knex & Co.). Ein generischer „data architecture"-Skill würde hier mehr schaden
(fremde Annahmen) als nützen. Falls der Hauptagent dennoch einen installieren will: erst
SKILL.md lesen, dann entscheiden — nicht blind per Install-Spread.

## 7. Konsequenzen für die Datenfluss-Implementierung (Slice-4-Beitrag)

1. **Andocken, nicht einbauen:** Neues Modul als eigenes Untermodul (z. B. `lib/dataflow/`) mit
   reinem Kern (nach Vorbild `domain/` und `release/common.mjs`: keine Geschwisterimporte, keine
   Top-Level-Seiteneffekte) + Hook-Injektion an die bestehenden Türen (`configure*`-Muster aus
   `orchestrator.mjs`). Kein Import aus dem Kernzyklus `llm/tools/dispatch/orchestrator/mission`
   auf Top-Level-Ebene; keine Verwendung von `mission.mjs` als Importziel aus Untermodulen
   (Gegenbeispiel `manager/wake.mjs:7`).
2. **Die drei Wahrheiten respektieren:** Persistenz nur über `db.mjs`/`tx`/`withWorkspace`
   (126 Importeure — da gehört die Revisionstabelle hin, DDL in `db/ddl`, Migration in
   `db/migrations` nummeriert wie die bestehenden 8), IDs/Zeit/Config über `store.mjs`
   (`newId`/`nowIso` — aber: nicht-deterministisch, für Revisions-IDs ungeeignet; die
   Revisionsnummer muss die DB vergeben oder aus Hash+Parent abgeleitet werden),
   Protokoll über `trace.mjs` **oder** `events/emit` — nicht beide (Klärung Slice 2/3 vorab).
3. **Fassaden-Disziplin:** Jede neue öffentliche Fläche bekommt eine Root-Fassade mit festen
   Exportnamen (Muster `session-repo.mjs`), damit alte Importe (`mission.mjs`, `orchestrator.mjs`
   werden von 7 bzw. 5 Dateien importiert) unangetastet bleiben. Bestehende CAS-Marker
   (`mission/markers.mjs`), Scheduler-Guard (`orchestrator/scheduler.mjs`, `queue-guard.mjs`),
   Release-Lock und Patcher-Journal sind die vorhandenen Konsistenzmechanismen — wiederverwenden
   statt parallel bauen.
4. **Tests im Hausstil:** ein Script `factory/test/dataflow-*.mjs` im `ok()`-Protokoll
   (Temp-SQLite, `FACTORY_WORKERS=0`, keine neue Assertion-Lib), registriert in `suites.mjs` +
   `checks.mjs` (Soll-Fälle) und als `test:dataflow` in `package.json`. Szenarien A–H als
   durchnummerierte `ok()`-Namen (`dataflow.*`), damit `checks:record` sie als Soll führt.
   POSIX-only-Teile (wie `patch-crash`) mit `requires: 'posix'` in `suites.mjs` markieren.

## 8. Lücken in diesem Slice

- Zyklen: statische Auswertung (1.121 Kanten). Ob jeder Zyklus zur Laufzeit harmlos ist, habe ich
  nicht per Import-Probe verifiziert — das wäre ein eigener Lauf pro Einstiegspunkt
  (`server.mjs`, `mcp.mjs`, Tests). Die Aussage „läuft heute" stützt sich auf den Code (Hooks +
  Funktions-Hoisting), nicht auf einen Starttest.
- Trace-vs.-Events-Doppelwahrheit: nur gezählt, nicht inhaltlich verglichen (Slice 2/3).
- `catalog-drift.mjs`, `escalation-close.mjs`, `outbox.mjs`, `recovery.mjs` nur am Namen
  eingeordnet, nicht gelesen.
- Skill-Sterne sind API-Schnappschüsse vom Suchtag; Installszahlen stammen aus der
  `skills find`-Ausgabe (skills.sh). Zwei Skill-Seiten wurden gelesen (`archify`,
  `schema-versioning`), der Rest ist nach Installs/Sternen/Fachgebiet bewertet, nicht inhaltlich.
- Keine Tests ausgeführt (Auftrag: nur inventarisieren). Aussagen wie „der Scheduler wartet statt
  zu scheitern" sind Test-*Behauptungen* aus den `ok()`-Namen, keine verifizierten Läufe.
