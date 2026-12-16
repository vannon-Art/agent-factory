# 02 — Taktung, Ausführungskoordination und Lebenszyklen (Bestandsaufnahme)

> Historische Bestandsaufnahme (datierter Snapshot). Pfade, Zahlen und Befunde sind Momentaufnahmen und werden nicht als Gegenwartsdoku gepflegt; die Systemübersicht steht in [docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md).

Stand: nur tatsächlich vorhandener Code in `factory/lib/...` gelesen, keine
README-Aussagen. Keine Tests ausgeführt (read-only-Auftrag).

## 1. Trigger-Modell: Hybrid aus festem Takt, Events und Polling

Es gibt **keinen** zentralen Scheduler im Sinne einer Trigger-Registry und
**keine** zeitgesteuerten Jobs (`scheduled_at`/`not_before` existieren im Code
nicht). Die Taktung ist ein Gemisch aus drei Mechanismen:

| Mechanismus | Wo | Verhalten |
|---|---|---|
| Fester Intervall-Takt (Heartbeat) | `orchestrator/tick.mjs` `startHeartbeat()` | `setInterval`, Default `config.heartbeatMs = 30000`, Untergrenze 250 ms (`tick.mjs:70`). Erster Beat sofort beim Start. |
| Ereignis-Fast-Paths | `orchestrator/pool.mjs` (`startJob` finally), `manager/wake.mjs`, `events/handlers.mjs` | Nach Job-Ende: Outbox leeren (`dispatchOutbox`), `pump()` sofort, `advanceReleases()`. Beim Wake: `setImmediate(pump)`. Beim Enqueue: `runtime.pump()` (`job-queue.mjs`). |
| Polling im Takt | `tick.mjs` `heartbeatSync()` | Jeder Beat ruft unawaitet (fire-and-forget, Fehler nur in Trace): `managerHeartbeat()`, `advanceMissions()`, `reconcile()`, `advanceReleases()`; plus `pump()`, wenn `queued > 0 && work.active === 0`. |

Wichtig für die Koordination: Der Heartbeat ist damit gleichzeitig
Keepalive, Missions-Advance, Reconciler und Release-Advance. Die Reihenfolge
im Code ist `managerHeartbeat → advanceMissions → reconcile → advanceReleases`
(`tick.mjs` `heartbeatSync`), parallel gestartet, nicht sequenziell
synchronisiert. Ein Beat-Fehler beendet den Takt nicht: `heartbeat()` fängt und
tracet (`heartbeat.error`), der nächste Takt versucht es erneut.

Event-Auslöser für Manager-Wakes sind in `loop.mjs` (`LOOP_TRIGGERS`) eine
geschlossene Tabelle: `event.job.end`, `event.manager.wait`, `child_end`,
`user_message`, `timeout`, `heartbeat` (alle → `wake`) und `manager_turn`
(→ `manager`). Unbekannter Trigger = harter Fehler (`decideLoop` wirft).
Zustellung läuft über die persistierte Outbox (`events/handlers.mjs`:
Handler für `job.end` und `manager.wait`, idempotent per CAS in
`wakeParent`); der Heartbeat ist nur noch das Sicherheitsnetz (begrenzt:
20 Events/Beat, `dispatchOutbox` 200).

## 2. Lebenszyklus: Jobs

### Zustände und erlaubte Kanten (`domain/transitions.mjs`)

Zustände: `queued`, `running`, `waiting`, terminal: `complete`, `failed`,
`blocked`, `cancelled`, `complete_with_errors`, `retired`
(`TERMINAL_STATES` in `domain/hierarchy.mjs`, eine Wahrheit für alle Leser).

Kanten: `claim: queued→running`, `start: queued|running→running`,
`wait: queued|running→waiting`, `resume: waiting→queued`,
`requeue: running→queued`, `finish: running→(terminal, Ziel im Patch)`,
`block: queued|running|waiting→blocked`, `cancel: queued|waiting→cancelled`
(nicht aus `running`!), `crash: running→failed`.

Durchsetzung: zentraler Guard `transition()` mit CAS auf
`(state, state_version)`; verlorener CAS → `{changed:false, reason:'cas_lost'}`,
kein stilles Überschreiben. Optionen `expectState`/`expectVersion` für
Stale-Checks. Terminale Jobs werden nie wiederbelebt (Reparatur = neuer Job
mit `replaces_job_id`). `job-queue.mjs` ist der einzige Insert-Pfad;
Kind-Jobs nur über `dispatch.mjs` (guard in `enqueueBatch`).

### Ablauf im Pump (`orchestrator/pool.mjs`, `scheduler.mjs`, `queue-guard.mjs`)

1. Kapazität rechnen (s. §5), solange `work.active < maxWorkers` Kandidaten holen.
2. `nextCandidate()`: nur `state='queued'`, je Store begrenzt (Limit 50),
   global gemischt nach `priority DESC, created_at ASC, row_id ASC`.
3. Pro Kandidat in seinem eigenen Workspace-Store (`withWorkspace(row.workspace)`):
   a. **Stale-Guard** `jobRunnableProblem()`: `superseded_by` gesetzt →
      `superseded`; Mission fehlt → `mission_missing`; Job-Revision ≠
      aktuelle Missions-Revision → `stale_revision`; Parent fehlt →
      `parent_missing`; Parent fehlgeschlagen (`isFailedJob`) →
      `parent_terminal`. Treffer: Job wird sichtbar `blocked` (Exit
      `blockedBeforeStart`), Trace `queue.blocked_unsafe`, Eskalation
      `job_blocked_unsafe:<job>:<reason>` (idempotent).
   b. **Abhängigkeiten** `candidateProblem()` (s. §4). `wait` → überspringen
      (nächster Kandidat, kein Block, keine Eskalation). Block → wie (a).
   c. **Workspace-Lock** für Schreibrollen (s. §6). Kein Lock → bleibt
      `queued`, nächster Kandidat.
   d. **Claim**: `transition(id,'claim',…, {expectState:'queued'})`,
      Lease starten (`claimLease`), asynchron `runJob()` im selben Store.
4. `finally`: Lease + Workspace-Lock freigeben, `work.active--`, Outbox
   leeren, `pump()` erneut, `advanceReleases()`.

Rollen-Whitelist (`config.workerRoles`): `blockWhitelisted()` blockiert
sichtbar, wenn die Liste nicht leer ist und ein Kandidat nicht enthalten ist.

### Zeitstempel (Ist-Stand)

Vorhanden an `jobs`: `created_at` (Enqueue), `started_at` (Claim),
`finished_at` (Finish/Block), `lease_until` (Epoch-ms), `state_version`
(int, CAS-Zähler), `superseded_at`, `job_waits.waiting_at/updated_at`.
An Missionen: `created_at`, `updated_at` (dient zugleich als CAS-Version in
den Markern), `stall_at`. Events haben `seq` + Payload (Trace-Strom).

**Fehlt** die saubere Trennung Ereigniszeit / Ausführungszeit /
Abschlusszeit / Datenstand / Freigabezeitpunkt als eigene Felder:
- Kein `data_as_of`/Input-Revision-Snapshot pro Job außer der Integer
  `revision` (nur Missionsbezug). Task/Context sind Freitext-Snapshots zum
  Enqueue-Zeitpunkt.
- Kein `ready_at`/`released_at`: Bereitschaft wird bei jedem Pump/Advance aus
  dem aktuellen Zustand neu berechnet (Polling-Semantik), nicht als
  historisches Ereignis festgehalten.
- Keine Transition-Historie pro Job: `state_version` zählt nur mit;
  Wer/Wann/Warum steht — wenn überhaupt — im globalen Event-/Trace-Strom,
  nicht in einer Job-Übergangstabelle. `transition()` hat einen `onTrace`-Hook,
  den die Produktionsaufrufer nicht nutzen.
- Kein `scheduled_at`/`not_before`, kein Job-Deadline-Feld.

## 3. Lebenszyklus: Missionen und Stufen

### Mission (`mission/advance.mjs`, `markers.mjs`, `schedule.mjs`)

Zustände: `running`, `blocked`, `complete` (+ Anzeige-Status). Die aktuelle
Stufe ist eine persistierte ID (`missions.stage`), kein Index
(`stageIndexOf` nur abgeleitet). Stufenfolge fest in `mission/stages.mjs`
(`MISSION_STAGES`: plan, plan-review, implement, adversarial-review,
harden, final-gate, push[gate]) plus Vorlauf `team-meeting` (Battle, `prelude`).

**Serialisierung:** `withMissionLock()` (`mission/lock.mjs`) ist eine
prozessweite Promise-Kette (Singleton). Alle mutierenden Advance-/Start-Pfade
laufen dadurch in genau einem Prozess seriell. **Kein** Timeout, kein
Cross-Process-Lock — die Annahme ist ein einziger Daemon (abgesichert nur
durch die Restart-Sperre, s. §8).

**Advance pro Takt** (`advanceMissions`, läuft im Heartbeat, `guarded` durch
`advancing`-Flag + Mission-Lock; Release-Snapshot bewusst *nach*
Lock-Freigabe):

1. `replan_pending` (Scope-Wechsel): wenn alter Stufenjob noch nicht terminal
   → Stall-Bericht, warten. Sonst Stufe unter aktueller Revision neu
   einordnen (`enqueueStage`), Baseline vorher anwenden. Vorlauf/unkannte
   Stufe → `blockMission`.
2. Aktuelle Stufe ohne Job-ID: `starting` → exakt ein Legacy-Kandidat wird
   adoptiert (Trace `mission.legacy_adopted`), mehrere → Block, keiner →
   Re-Enqueue; `pending` → Block („nie eingeordnet").
3. `job_id` zeigt auf keinen Job → Trace `mission.stage_recovered` + Re-Enqueue.
4. Job `queued|running|waiting` → Stall-Prüfung, weiter. Baum noch aktiv
   (`treeState.active > 0`, inkl. `waiting`) → weiter.
5. Nur bei terminalem, fehlerfreiem Baum: erst Falsifizierung
   (`plan-review`, `verdict: block` → neue Planungsrunde statt Block),
   dann `stageGate()` (Contract-Status/Rolle, blockierende Findings,
   Evidenz ab `implement`, Warnungen/Findings strikt ab `harden`/`final-gate`,
   scope/acceptance im Contract, Delegationspflicht für
   department-manager/team-lead).
6. Fehlschlag: begrenzt Retry (s. §7), sonst `blockMission`.
7. Erfolg: nächstes Ziel aus `nextStage()` (Plan-Schritte mit
   `depends_on`, sonst feste Folge; `final-gate`/`push` sind Pflichtstufen;
   unauflösbare Plan-Abhängigkeit → Block). Stufe + Schritte + Plan in einer
   Transaktion abschließen; Gate-Stufe `push` → Release-Intent statt Modelljob;
   sonst `enqueueStage()` (Job-ID wird *vor* dem Insert in
   `mission_stages` geschrieben → Crash-sicher zuordenbar; Revision wird
   Pflichtfeld am Job).

**Marker-CAS:** `completeMission`/`blockMission` schreiben nur mit
`WHERE state='running' AND updated_at=<gelesener Stand>`. Kein
`updated_at` im gelesenen Stand → Marker wird **nicht** angewendet
(Fail-closed per Skip + Trace `mission.marker_skipped` — Mission steht dann
weiter auf `running` und wird im nächsten Takt erneut geprüft).

Der Stufenjob selbst ist ein normaler Job der Rolle `orchestrator`
(`schedule.mjs` `enqueueStage`); er delegiert über `dispatch.mjs` an
Abteilungsmanager → Teamleads → Arbeiter (Tabelle `HIERARCHY` in
`domain/hierarchy.mjs`). Ein wartender Manager gibt seinen Worker frei
(`waiting` + Zeile in `job_waits` mit `rounds`/`waiting_at`) und wird per
`wakeParent` (`manager/wake.mjs`, CAS auf `waiting`, Entscheidung in
`loop.mjs`) geweckt, sobald kein direktes Kind mehr aktiv ist. Leere
Handoffs (alle Kinder ohne Contract terminal) verzögern den Wake
bewusst bis zum Heartbeat-Sicherheitsnetz.

### Agenten

`agents.state` (`active` u. a. über `ensureAgent`; der Orchestrator wird in
jedem Beat erneut gesichert — auch nach manuellem Retirement, „Default B" in
`tick.mjs`). Sichtbarer Status steht in `agent_status`
(`working`/`idle`/`blocked`/`Wartet…` via `saveAgentStatus`/`markManagerIdle`).
**Der Scheduler prüft keine Agenten-Verfügbarkeit**: Er kennt nur die
Rollen-Zeichenkette des Jobs (+ Legacy-Zielkey, einmal beim Enqueue validiert
in `job-queue.mjs`). Agentenzuordnung passiert erst im Turn (`turn/setup.mjs`,
hier nicht vertieft). Eine pensionierte/fehlende Agenteninstanz ist **kein**
Start-Gate im Pump.

## 4. Abhängigkeiten und Bereitschaftsprüfung

Drei getrennte, nicht vereinheitlichte Mechanismen:

1. **Job-Level** (`scheduler.mjs` `dependencyState`): `jobs.depends_on`
   (JSON-Liste). Fehlender Vorgänger → `wait` (ewig, s. §9); Vorgänger nicht
   in (`complete`, `complete_with_warnings`) und nicht terminal → `wait`;
   terminal & nicht erfolgreich → `failed:<id>` → sichtbares Blockieren.
   **Befund: Dieser Pfad ist in Produktion tot.** `enqueueBatchInTx`/`queuedJob`
   (`job-queue.mjs`) schreiben die Spalte nie (Insert-Liste ohne
   `depends_on`, kein `dependsOn`-Parameter) — einziger Schreiber ist
   `test/scheduler.mjs` (direktes INSERT). Produktions-Jobs haben immer `'[]'`.
2. **Parent/Child** (`dispatch.mjs` + `wakeParent` + `treeState`): Kind wird
   sofort `queued`, während der Parent läuft; der Parent geht auf `waiting`.
   Weiter geht es erst, wenn der gesamte Kind-Baum terminal ist
   (`activeChildren`/`treeState.active == 0`) **und** das Gate den Baum als
   fehlerfrei abnimmt (inkl. ersetzter Zweige via `replaces_job_id`).
   `dispatch.mjs` prüft vor dem Insert: Parent existiert, aktive Rolle passt,
   Session gehört dazu, Parent aktiv (`queued|running`, `waiting` nur für
   interne Reparatur), `cancel_requested == 0`, Session aktiv, Hierarchie +
   Stufenrollen (`STAGE_ROLES`), `acceptance` Pflicht (außer Reparatur erbt),
   max. 12 Kinder, Dedupe-Key (SHA-1 aus Parent+Rolle+Task+Acceptance+
   Context+Replaces) im selben Tx wie die Inserts.
3. **Plan-Schritte** (`mission/plan.mjs` `nextStage`): Schritt gilt bereit,
   wenn alle `depends_on`-Schritte `complete` sind. Validierung in
   `domain/contract.mjs` (`planProblem`): unbekannte/self/later-stage-Deps und
   Zyklen werden beim Plan abgelehnt. Granularität ist faktisch die Stufe:
   Schritte werden erst beim Stufenabschluss gemeinsam `complete`
   (`completeStepsForStage`), der Stufenjob führt alle Schritte seiner Stufe
   aus, nicht ein Job pro Schritt.

**Zum Kriterium „kein Start auf veralteten/unvollständigen Daten":**
Abgesichert sind Missions-Revision (Enqueue *und* Start-Guard, s. o.),
Session-Aktivität (Enqueue + `assertStageOrderable` vor jedem
`enqueueStage`), Parent-Aktivität/Fehlerzustand, Baseline vor Stufenstart
(`applyBaselineBeforeStage` im Advance, bei `false` wird der Übergang
verschoben). **Nicht** geprüft wird: ob konkrete Eingabe-Artefakte,
Kontexte oder Referenzen in benötigter Revision vorliegen (es gibt dafür
kein Feld am Job), und ob sich die Mission-Revision *während* eines
laufenden Jobs ändert — ein laufender Job wird nicht per Revision-CAS
gestoppt; Schutz besteht nur indirekt über `cancel_requested` (Scope-Patch
außerhalb dieser Slices) und die Cancel-Notiz im Step-Hook
(`turn/step-hook.mjs`). Der Plan-Review darf explizit *ohne* Plan weiterlaufen
(„fehlender Plan = Finding `pass_with_notes`, kein Block", `stages.mjs`).

## 5. Ressourcen, Modell- und Provider-Verfügbarkeit, Priorität

**Kapazität** (`pool.mjs` + `scheduler.mjs` `capacityWorkers`):
`min(config.workers [Default 3, config.json], freie Provider-Slots, CPU-Deckel)`.
Freie Slots/CPU drosseln nur, wenn Provider-Keys vorhanden sind (`keyCount > 0`);
ohne Keys bleibt die Konfiguration alleinige Wahrheit. RPM-Fenster kommt aus
`router.mjs` (`providerCapacity`, `rpmLimitFor`, Default 40). Überschuss
bleibt `queued` — kein Exit 3, kein Verwerfen.

**Nicht** geprüft werden im Scheduler: Verfügbarkeit des *konkreten* Modells
von `job.model`, Provider-Gesundheit pro Rolle, Agenteninstanz (s. §3).
Routing/Fallback passiert erst im Turn; der Pump sieht nur globale
Slot-Zahlen.

**Priorität:** `priority DESC, created_at ASC, row_id ASC` (stabil,
deterministisch). Setzbar beim Enqueue, geklemmt auf [-100, 100]
(`job-queue.mjs`); nachträglich über die Job-API (`setJobPriority`).
**Kein Aging** → Niedrigpriorität kann unter Dauerlast verhungern. Keine
Fairness-Quoten pro Rolle/Workspace/Projekt; implizite Serialisierung nur
für Schreibrollen pro Workspace (s. §6). `batch_id` ist nur eine Adresse
(Batches-Tabelle, `state='open'`); eine Batch-Fertigstellungsbedingung
prüft der Scheduler nicht — Batches sind unabhängige Jobs.

**Parallele Schreibzugriffe:**
- Jobs: CAS auf `(state, state_version)`; Claim nur aus `queued`.
- Workspace: genau ein Schreiber (nur Rolle `editor` = `WRITE_ROLES`, nur
  mit gesetztem Workspace), Lease 120 s (`acquireWorkspaceLock`,
  `INSERT … ON CONFLICT` nur bei eigener oder abgelaufener Lease). Leser und
  Workspace-lose Jobs locken nicht.
- Mission: Prozess-Lock-Kette + Marker-CAS auf `updated_at`.
- Enqueue-Batches: `BEGIN IMMEDIATE`-Tx, Dedupe per UNIQUE-Index; Batch darf
  nur einen Workspace mischen (sonst Fehler).
- **Lücken:** `mission_stages.state` wird per direktem `UPDATE` ohne
  Versions-CAS geschrieben (Schutz nur Lock + Sequenz im Advance);
  „Aufrufer hält den Lock" ist Konvention (`schedule.mjs`, `markers.mjs`),
  keine Durchsetzung. Nicht-State-Felder am Job laufen über `setJob` ohne
  Guard (`orchestrator/prompt.mjs`, bewusst). Store-übergreifende Zählungen
  (Heartbeat-Meta, `nextCandidate`-Merge) sind nicht-atomare Snapshots.

## 6. Timeouts, Retries, Eskalation, Deadlock-Verhalten

| Mechanismus | Wert/Ort | Wirkung bei Ablauf |
|---|---|---|
| Job-Lease | 120 s (`recovery.mjs` `LEASE_MS`, `claimLease` beim Claim, `renewLease` nur im Step-Hook pro Loop-Hop, `turn/step-hook.mjs`) | Reconciler: 1× `requeue`, 2. Ablauf sichtbar `blocked` (Exit `blockedBeforeStart`, `job-exit.mjs`). Kein Hintergrund-Renewer → ein einzelner Provider-Call ohne Hop erneuert nicht (Provider-Timeout `requestTimeoutMs=120000` in `config.json` liegt in derselben Größenordnung — collides gedanklich, im Turn-Layer nicht geprüft). |
| Delegations-Wartezeit | Default **0 = deaktiviert** (`manager/wake.mjs` `delegationWaitTimeoutMs`; `config.json` 0) | Nur wenn > 0 gesetzt: wartender Manager wird `blocked` (Exit 96, `contract_error`), Kinder laufen weiter, Parent wird geweckt (`heartbeat-steps.mjs` `expireWaitTimeout`). Default: **unendlich** warten. |
| Manager-Runden | `maxDelegationRounds` (Code-Default 3, `config.json` 10, Klemme 10) | `loop.mjs`: aktive Kinder + Rundenlimit erreicht → `block_rounds`. |
| Missions-Stall | `missionStageStallMs` (Default 20 min, mind. 60 s; `mission/report.mjs` `reportStall`) | **Nur Bericht** (Watchdog-Report + Trace, gedrosselt über `stall_at`). Kein Kill, kein Block, keine Eskalation — „die Entscheidung bleibt beim Nutzer". |
| Stufen-Retry | `config.stageRetries` Default 2 (Klemme 0–5; `mission/stage-retry.mjs`) | Neueinordnung derselben Stufe mit Retry-Note; Zähler wird aus dem globalen Event-Strom (`mission.stage_retry`) gezählt, nicht aus einer Spalte. Danach `blockMission` + Eskalation. |
| Release-Vorbereitung | 3 Versuche, persistiert (`missions.release_attempts`, `advance.mjs`) | Danach `blockMission` an `push`; nach manuellem Resume frischer Rahmen. |
| Kontext-Overflow (Exit 93) | `pool.mjs` `recoverOrFail` via `context-recovery.mjs` | Kontext halbieren + Job einmal `requeue`; kein Budget mehr → `failed/93`. Der einzige automatische Job-Retry. Generische Fehler → terminal `failed` (Exit-Mapping `job-exit.mjs`: 3 Kapazität, 93, 94 Route erschöpft, 95 ungültiger Contract, 99 sonst). |
| Restart-Resume | max. 3 Versuche (`restart.mjs` `RESUME_MAX_ATTEMPTS`) | Zähler aus `recoveries`-Ledger (überlebt Restart). Danach `blocked` mit Grund. |

**Eskalation** (`escalations.mjs`): einziger Schreiber `escalate()`,
persistiert, idempotent pro offenem Fall (Mission+Ursache oder Job+Ursache),
Pflicht: `cause`, `owner`, `nextAction` (Validierung in
`domain/escalation.mjs`), Evidence auf 2000 Zeichen gekappt, Event
`escalation.open` in derselben Tx. Auslöser: `blockMission` (Severity high +
Board-Post nur beim ersten Fall) und Queue-Guard-Blocks. `resolveEscalation`
ist CAS `open→resolved` (Route vorhanden). **Aber:** Eskalation ist
Buchhaltung + Benachrichtigung, kein Scheduler-Mechanismus — kein automatischer
Remediation-Pfad hängt an offenen Fällen (nächster Schritt ist Freitext für
den Owner). Der Stall-Watchdog eskaliert gar nicht.

**Deadlock / hängende Zustände:**
- Workspace-Lock & Job-Lease: Lease-Ablauf + Reconciler-Sweeps
  (`recovery.mjs`: abgelaufene Leases, verwaiste laufende Kinder terminaler
  Parents → `blocked`, stale `job_waits`, stale Workspace-Locks; bounded auf
  20 Aktionen/Beat, jede Aktion mit `recoveries`-Zeile). `queued`-Waisen
  bleiben Sache des Pump-Guards (bewusst, keine Doppelwahrheit).
- **Zyklus in `jobs.depends_on`:** weder Erkennung noch Timeout — ewiges
  `wait` ohne Trace/Eskalation (Pfad ist ohnehin unbeschrieben, s. §4).
  Plan-Ebene validiert Zyklen dagegen strikt.
- **Fehlender Vorgänger (Job-Level):** ebenfalls ewiges `wait`, unsichtbar.
- **Wartender Manager + hängende Kinder:** Default ohne Timeout (§6 oben);
  nicht die Mission, nur der Manager wartet — Sichtbarkeit nur über seinen
  Status und ggf. Stall-Berichte der Stufe.
- **Mission-Lock:** hängt eine Lock-Funktion, stallt der komplette
  Missions-Advance; kein Lock-Timeout, kein Heartbeat über dieselbe Kette
  hinweg (Beat selbst läuft weiter, Missionen frieren ein).
- Heartbeat selbst ist gegen Fehler gehärtet (fängt alles, tracet, nächster
  Beat läuft), Pump-Fehler ebenfalls (`queue.pump_error`) — Liveness ja,
  aber Fehler bleiben Trace-Zeilen ohne Eskalation.

## 7. Restart / Recovery (zwei Ebenen)

**A) `reconcile()` im Heartbeat** (`orchestrator/recovery.mjs`, Limit 20):
die vier Sweeps aus §6, idempotent über `recoveries`
(`kind/ref_id/action`); Reparatur läuft weiter, auch wenn die Protokollzeile
schon existiert. **Store-Vorbehalt:** `reconcile()` wird in `tick.mjs` ohne
`withWorkspace`/`mapStores` aufgerufen; per `db/stores.mjs` (AsyncLocalStorage,
Fallback globaler Store) liest der Sweep damit nur den **globalen** Store.
Workspace-Store-Jobs sind für Lease-/Orphan-/Wait-/Lock-Sweeps im Takt
offenbar unsichtbar (der Pump und der Restart dagegen fächern explizit per
Store aus). Gleiches gilt für `advanceMissions()`, das in `tick.mjs` ebenfalls
kontextlos `SELECT * FROM missions` liest — ob Missionszeilen zusätzlich im
Global-Store gespiegelt werden, ist DB-Slice-Frage; die Scheduling-Auffälligkeit
bleibt: keine Store-Fan-out an den beiden zentralen Sweep-Stellen.
*Verifikationsbedarf im DB-Slice; nicht als bewiesener Bug formuliert.*

**B) `resumeAfterRestart()`** (`orchestrator/restart.mjs`, beim Init vor dem
ersten Pump/`startHeartbeat`, `init.mjs`):
- DB-Sperre in `meta` (TTL 120 s, Owner `pid:…`) gegen zwei startende Daemons;
  unlesbarer Lock-Wert gilt als frei.
- Laufende Jobs: requeue (Phase aus `started_at`/`provider`/`model` abgeleitet:
  `setup` vs `exchange`) oder Block mit benanntem Grund in dieser Reihenfolge:
  `cancel_requested` → `approvals_unlesbar` → `parent_missing` →
  `parent_terminal` (*jeder* terminale Parent, strenger als der Pump-Guard, der
  nur Fehlschläge zählt) → Mission fehlt/nicht `running`/Revision alt →
  Workspace fehlt → `resume_limit_reached` (3, Ledger-Zähler).
- Wartende Jobs: kein `job_waits`-Eintrag → Block; lebende Kinder → stehen
  lassen (Wake-Pfad zuständig); sonst `resume` (`waiting→queued`), Limit wie oben.
- Laufende Missionen: Stufenrow/Job fehlt oder Zustand unbekannt → `blockMission`
  (CAS + Eskalation); sonst dem Advance überlassen.
- Aufräumen: offene `runs` → `crash`, `agent_status.state='working'` → `idle`.
- Jede Aktion mit Recovery-Zeile; danach Event `daemon.recover`.

**Shutdown** (`orchestrator/lifecycle.mjs`): Flag + Timer aus, bis zu 30 s
auf `work.active == 0` warten (600 × 50 ms), danach Trace/`endRun`/Routing-
Flush/DB-Close — hart nach 30 s auch unter laufender Arbeit (Folgen trägt
dann der Restart-Resume).

## 8. Erweiterbarkeit: wo ein neuer Trigger/Rolle andocken muss

Bereits sauber modular: Scheduler-Regeln (`scheduler.mjs`) sind reine
DB-Leser/Formeln getrennt vom Pump (`pool.mjs` startet nur), `queue-guard.mjs`
ist das einzige Start-Gate, `transition()` der einzige State-Schreiber für
Jobs, `loop.mjs` eine reine Entscheidungstabelle ohne DB/Zeit, `tick.mjs` ein
dünner Taktgeber. Neue Worker-Rolle = Rollendatei + Zeile in
`domain/hierarchy.mjs` (eine Tabelle) ggf. `STAGE_ROLES`; neue Job-Art =
Eintrag in `JOB_KINDS` (`job-queue.mjs`).

Monster-/Konventionsstellen:
- `mission/advance.mjs` (`advanceMissionsInner`, ~270 Zeilen): Replan,
  Legacy-Adoption, Stall, Falsifizierung, Gate, Retry, Plan-Ableitung,
  Release-Intent in einer Funktion. Neue Stufenlogik (neues Gate, neue
  Pflichtstufe) landet hier oder in `stages.mjs` (feste Liste +
  Prefix-Routing der Schritte). Kein Registry-Mechanismus für Stufen-Hooks.
- `tick.mjs` `heartbeatSync`: neuer periodischer oder event-getriggerter Sweep =
  neue Zeile + Hook-Verdrahtung (`heartbeatHooks`). Es gibt kein
  Trigger-/Predicate-Register; „Ereignis, Abhängigkeit, Datenverfügbarkeit,
  Ressource, Eskalation" sind fünf verteilte Konventionen an fünf Stellen
  (Pump, Advance, Wake, Reconciler, Escalate), kein gemeinsames
  Bereitschaftsmodell.
- Priorität/Quoten/Timeouts sind Code-Konstanten bzw. Einzel-Configwerte,
  nicht pro Rolle/Job deklarierbar.

## 9. Lücken gegen die Abnahmekriterien (Scheduling-Anteil)

1. **Kein einheitliches Bereitschaftsmodell.** Startfreigabe = sequentielle
   Einzelprüfungen an Pump (Revision/Parent/Lock), Dispatch (Parent/Session/
   Acceptance), Advance (Baum/Gate/Plan/Baseline) — gut gezähmt, aber nicht
   als ein deklarativer Vertrag pro Job abrufbar/prüfbar.
2. **Job-Abhängigkeitspfad tot** (`depends_on` ohne Schreiber, §4). Echte
   DAG-Koordination auf Job-Ebene existiert nur als Parent-Baum + Plan-Schritte.
3. **Veraltete Eingaben:** Missions-Revision ist hart geprüft (Enqueue +
   Guard + Restart). Darüber hinaus gibt es keine gepinnten Datenstände
   (Artefakt-/Kontext-Revisionen) am Job; laufende Jobs werden bei
   Revisionwechsel nicht per CAS gestoppt.
4. **Deadlocks ohne Sichtbarkeit:** fehlende/zirkuläre Job-Dependencies und
   Standard-Warte-Timeout 0 erzeugen ewiges, eskalationsloses Warten.
   Stall-Watchdog berichtet nur. Mission-Lock ohne Timeout.
5. **Lease-Erneuerung nur an Hops** — lange Einzel-Calls sind der blinde
   Fleck zwischen Claim und erstem Hop (§6).
6. **Zeitmodell:** keine getrennten Zeitpunkte für Ereignis/Datenstand/
   Freigabe; `updated_at` als Missions-CAS-Version; keine Übergangs-Historie
   am Job (nur Zähler + Event-Strom).
7. **Fairness:** keine Aging-/Quotenlogik; Verfügbarkeit nur global
   (Slots/CPU), nicht job-/rollenspezifisch (Modell, Agent).
8. **Store-Fan-out-Vorbehalt** bei `reconcile()`/`advanceMissions()` im
   Takt (§7A) — zu verifizieren im DB-Slice.
9. **Eskalation ohne Wiedereinbindung in den Scheduler:** offene Fälle
   ändern keine Bereitschaft; der nächste Schritt ist Owner-Freitext.

## 10. Abhängigkeiten (Kurzkarte)

- `tick.mjs` → `pool.mjs` (Pump), `heartbeat.mjs` (Manager/Outbox),
  `mission.advanceMissions`, `recovery.reconcile`, `release.advanceReleases`.
- `pool.mjs` → `scheduler.mjs` (Kandidaten/Deps/Lock/Kapazität),
  `queue-guard.mjs` (Start-Gate/Block/Eskalation), `recovery.mjs` (Lease),
  `domain/transitions.mjs` (einziger State-Schreiber), `turn/run.mjs` (lazy).
- `job-queue.mjs` → Hooks (`pump`, `runId`, `dynamicRoles`) vom Orchestrator
  verdrahtet (`orchestrator.mjs`), sonst kein Zyklus.
- `mission/advance.mjs` → `schedule.mjs` (enqueueStage), `gate.mjs`
  (treeState/stageGate), `plan.mjs` (nextStage), `markers.mjs` (CAS + Eskalation),
  `lock.mjs` (Serialisierung).
- `events/handlers.mjs` → `manager/wake.mjs` → `loop.mjs` (reine Entscheidung).
- `init.mjs` → `restart.mjs` (Resume), dann erst Heartbeat + Pump.
