# 03 — Datenweitergabe, Verträge, Events, Provenienz (Ist-Zustand)

> Historische Bestandsaufnahme (datierter Snapshot). Pfade, Zahlen und Befunde sind Momentaufnahmen und werden nicht als Gegenwartsdoku gepflegt; die Systemübersicht steht in [docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md).

Slice 3 der Bestandsaufnahme. Nur tatsächlicher Code in `factory/`, keine README-Aussagen.
Legende Envelope-Matrix: ● vorhanden · ◐ teilweise/abgeleitet · ○ fehlt.

## 1. Der reale Fluss Orchestrator → Agent → Reviewer

1. **Eingang/Klassifikation.** `lib/intake.mjs` entscheidet `chat | quick | mission`
   (Regeln rein in `lib/intake/classify.mjs`). Chat = Direktantwort ohne Job
   (`answerDirect`, Trace `intake.answered` nur mit `ms/model/provider/zeichen` — ohne
   `sessionId`). Quick/Mission = Job(s) über die Queue.
2. **Job-Anlage (Übergabe an den Agenten).** Nutzerjobs direkt, Manager-Kinder nur über
   `lib/dispatch.mjs` (`dispatchJobs`, Tools `dispatch_job(s)` in `lib/tools.mjs:152`).
   Der Job bekommt `parent_id, session_id, mission_id, revision` vom Parent geerbt
   (`dispatch.mjs:214-222`), `replaces_job_id` nur nach Validierung (direktes Kind,
   gleiche Rolle, fehlgeschlagen oder blockiert; `dispatch.mjs:90-108`), `dedupe_key`
   aus SHA1(parent+role+task+acceptance+context+replaces) (`dispatch.mjs:161-170`).
   Vor dem Insert: Hierarchie, Stufen-Rollen, Pflicht-`acceptance` (außer Reparatur erbt),
   Parent aktiv/nicht abgebrochen/gleiche Session (`dispatch.mjs:72-143`).
   Die Queue prüft die Missionsrevision hart: `stale_revision` bei veraltetem Stand
   (`lib/job-queue.mjs:186-194`, `lib/orchestrator/queue-guard.mjs:21-23`).
3. **Prompt-Zusammenbau.** `lib/orchestrator/turn/context.mjs` + `lib/board-context.mjs`:
   `task`, `acceptance` (ggf. per DB-Lookup nachgeladen, board-context `acceptanceOf`),
   `job.context` als Volltext-Kopie, Workspace-Satz, `approvals` (JSON-Array auf dem Job),
   `boardDigest()` (Status aller Agenten, max. 20; offene Threads max. 8 mit je 3 Kommentaren),
   ggf. Job-Thread (letzte 6 Kommentare), Session-Digest (score-gerankt, Budget, Drop-Marker
   mit IDs), Skill-Injektion, Persona. Mid-turn: `freshBoardNotes` (Kommentare mit
   `created_at > job.startedAt`, Rollen-/Mention-Filter) und `freshApprovalNote`
   (neue Strings im `approvals`-Array) — beide gegen In-Memory-`seen`-Sets pro Turn.
   Budget-Trim (`trimContext`) kürzt nur die Prompt-Kopie, markiert `trimmed=1` + Trace,
   Original bleibt in der DB (turn/context.mjs `trimTurnContext`).
4. **Antwort + Contract.** `lib/orchestrator/turn/exchange.mjs`: `extractContractResult`
   (`lib/domain/contract.mjs`) parst den `CONTRACT:`-Block, dann **mutiert die Runtime**:
   Reviewer bekommen `independence`-Nachweis injiziert (`review-independence.mjs`),
   `normalizeContract` mappt Status/board.state/stageText in-place. Danach
   `validateContract` (Schema-Version 1|2 muss zum Katalog passen, Rolle, Status,
   summary/evidence/board-Pflichten, verdict/findings für Prüferrollen, Plan-Schritte
   inkl. `depends_on` + Zyklusfreiheit, `requiredByRole.minLength`, Fremdprüfungsnachweis).
   Normalisierungen werden als Feldliste getraced (`job.contract_normalized`),
   der **Roh-Contract des Modells wird nicht gespeichert** — gespeichert wird das mutierte Objekt.
5. **Ergebnis → Parent.** Terminaler Kind-Job → `interaction`: Parent geht in `waiting`,
   `job.end`-Event → Outbox-Dispatcher → `wakeParent` (CAS). Der Parent bekommt den
   **Handoff-Envelope v2** (`lib/orchestrator/manager/handoff.mjs`): je Kind
   `jobId, role, state, status, exit, contractVersion, resultRef:"job:<id>", evidence,
   result` (max. 1600 Zeichen), `clipped`, `verdict`, `findings` (max. 8, je ≤240 Zeichen),
   `blocking` (aus `blockingFindings`), `inPrompt`; dazu `version:2, parentId, omitted[]`.
   Gerendert wird daraus `resumeNote` mit unverändertem Auftrag/Scope+Revision/Abnahme
   **vor** dem Bericht (handoff.mjs `resumeNote`, turn/budget.mjs:91-121).
   Nur terminale Kinder (`delegationHandoff` filtert queued/running/waiting).
   Volltext nur per `read_job_result` (Tools, Baum-Guard max. 32 Hops, offset/limit —
   aber ohne Zeitstempel/Contract/Hash in der Antwort).
6. **Reviewer.** Es gibt **kein** Feld `reviewedJobId/reviewedRevision/resultHash` am
   Reviewer-Job. Was der Prüfer sieht, entscheidet der Parent als Freitext in
   `task/context/acceptance`; der Handoff-Envelope geht an den Parent, nicht automatisch
   an den Reviewer. Die **Fremdprüfung** wird runtime-seitig aus Job-Zeilen abgeleitet
   (`submissionRoutesFor`: Parent + Nicht-Reviewer-Geschwister + frühere Missionsjobs,
   `review-independence.mjs:35-75`), der Router bevorzugt unabhängige Routen
   (`pickIndependentRoute`), der Nachweis (reviewer/submitter × Modell/Provider,
   `diverse`, `note`, `decidedBy:"runtime"`) wird in den Contract injiziert und von
   `validateContract` erzwungen (Widerspruch `diverse:true` + eigenes Modell = Fehler).
7. **Auswertung.** `lib/job-ledger.mjs` ist reine Leseseite über alle Stores:
   Erfolg = Exit 0 + terminal + kein `blockingFindings`; Reparatur ersetzt Vorgänger
   nur bei gleichem Provider/Modell (sonst bleibt der Fehlversuch stehen).

## 2. Envelope-Matrix je Übergabeobjekt

| Objekt (Code) | Identität | Quelle | Ziel | Projekt/Mission | Typ | Schema-Ver. | Revision | Zeit | Herkunft/Refs | Abhängigk. | Validierung | Integrität | Rechte | Status |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Job-Zeile (`lib/db/ddl/core.mjs:37`, `job-queue.mjs`, `dispatch.mjs`) | ● `id`, `dedupe_key` | ◐ `parent_id/run_id/trigger/source_job_id` | ◐ `role`+`target_agent_key` | ● `mission_id`+`revision`, `session_id`, `workspace` | ◐ `job_kind` | ○ | ● | ● created/started/finished | ● `parent/replaces/thread` | ◐ Spalte `depends_on` existiert, Dispatch setzt sie **nicht** (nur Plan-Schritte/atomizer); Scheduler liest sie (`scheduler.mjs:49`) | ◐ erst nach Lauf (`contract_error/exit`) | ○ kein Payload-Hash | ◐ `approvals[]`, abgeleitet aus Rolle/Stufe | ● `state/state_version` |
| Handoff v2 (`manager/handoff.mjs`) | ● `jobId` je Eintrag | ○ kein Agent/Modell | ◐ `parentId` (Bundle) | ○ **kein missionId/revision/session** | ○ | ● `version:2` (+`contractVersion`) | ○ | ○ **keine Zeitstempel** | ● `resultRef`, `evidence[]` | ○ | ◐ `blocking` abgeleitet | ○ | ○ | ● `state/status/exit`, `clipped`, `omitted` |
| Contract-JSON (`contracts/output.json`, `domain/contract.mjs`) | ○ keine eigene ID (Bindung = Job-Zeile) | ◐ `role`; Fremdprüfung nur bei Reviewern | ○ | ○ | ● `role/status` | ● `version` 1/2 gegen Katalog geprüft | ○ (Feld `revision` wird von `session/notes.mjs` optional gelesen, Contracts liefern es i. d. R. nicht → Notiz-Revision meist `null`) | ○ | ◐ `evidence` = `datei:zeile`-Referenzen, Existenz/Zeile/Realpath geprüft (`evidenceProblem`) | ◐ `plan.steps[].depends_on` validiert (existiert, kein Zyklus, Stufe) | ● `validateContract` + `contract_error` am Job | ○ | ○ | ● `status`, `board.state` |
| Event/Outbox (`lib/events/emit.mjs`, DDL `db/ddl/events.mjs:6`) | ● `seq`, `dedupe_key` | ◐ nur wenn Producer Felder mitschreibt | ○ | ◐ `correlation_id` = `mission:…/job:…` (Komposition, emit.mjs `correlationFor`) | ● `type` | ○ kein Feld pro Event (`EVENT_SCHEMA_VERSION=1` nur im SSE-`ready`-Frame, `lib/trace.mjs`) | ◐ nur in `data.revision`, wenn gesetzt | ● `at`; Lease `next_at` als **Epoch-ms** (Mischformate!) | ◐ `data` Freitext-JSON | ◐ `correlation_id`-Kette | ○ keine Payload-Validierung; korruptes JSON → `{}` (dispatcher `parseData`) | ◐ SHA1(20hex) nur als Dedupe-Identität, nie zur Prüfung beim Lesen | ○ | ● `status/attempts/handler/next_at`, Retention 50000 nur für done/ignored |
| Inbox (`lib/inbox.mjs`, DDL core:121) | ● `id=msg_…`, `dedupe_key` | ● `source` (≤40 Z.) | ● `job_id` | ◐ nur über Job-Join | ◐ `kind` klassifiziert | ○ | ◐ `impactFor` markiert `superseded_by/at` am Job | ● `created_at/consumed_at` | ◐ `job_id` | ○ | ● `inboxProblem` vor Insert | ◐ SHA1-Dedupe, kein gespeicherter Hash | ○ | ◐ `consumed_at` leer = offen |
| Session-Notiz (`lib/session/notes.mjs`, DDL core) | ● `id` | ● `source` (Default Rolle) | ● `session_id` | ◐ `revision`-Spalte | ○ | ○ | ◐ s. o., meist null | ● `created_at` | ● `job_id`, Evidence-Snippet am Textende | ○ | ○ | ○ | ◐ `trust`, `weight` | ◐ `archived_at` = verdrängt |
| Session-Nachricht (`lib/session/messages.mjs`) | ● `id` | ◐ `role` | ● `session_id` | ○ | ○ | ○ | ○ | ● `created_at` | ◐ `meta`-JSON frei | ○ | ○ nur Länge | ○ | ○ | ○ |
| Kompression (`lib/context-compression.mjs`, DDL core) | ● `id` | ◐ `agent_id/role` indirekt | ● `session_id` | ○ | ● `level/method` | ○ | ○ | ● `created_at` | ● `detail.droppedTexts` **Volltext** aller Verdichteten, Digest, Evidence | ○ | ◐ Substanzprüfung (`hasSubstance`) | ○ | ○ | ● `status`, before/after Bytes |
| Board: Thread/Kommentar/Receipt + `agent_status` (DDL core/events) | ● IDs | ● `author/role` | ◐ `mentions[]`, Receipts je Rolle | ◐ `session_id` am Thread; **Kommentare ohne Job/Mission/Revision** | ● `status` | ○ | ○ | ● `created_at`, Receipt-4-Zeiten | ● `thread_id` | ○ | ○ | ○ | ○ | ● Thread-Status; `agent_status` mutabler Ist-Stand (`updated_at` existiert, `boardDigest` druckt ihn **nicht**) |
| Artefakt (`lib/mission/artifact.mjs`) | ◐ Dateiname aus `jobId+slug` | ◐ Header: Job/Rolle | ○ | ○ | ◐ `.md` | ○ | ○ | ◐ Header `Stand:` ISO | ○ nur Pfadrückgabe | ○ | ◐ max. 200k, Titel/Inhalt Pflicht | ○ **kein Hash** | ◐ Pfad-Guard (tmp-Baum) | ○ temporär, kein DB-Eintrag, wird nie automatisch gelöscht |
| Routing-/Capability-Traces (`lib/llm/setup.mjs`, `attempts.mjs`, `keys.mjs`) | ◐ `jobId` in `data` | ● `von/nach`, `provider/modell` | ○ | ◐ `correlationId` session‖job | ● Ereignistyp | ◐ `contractVersion` in `capability.resolved` | ○ | ● Event-`at` | ◐ `grund` (z. B. `contract_advance` statt Fake-`no_key`) | ○ | ○ | ○ | ◐ `tools[]` der Capability-Auflösung | ● versuch/max/Status |
| Rechte/Freigaben (`write-guard.mjs`, DDL core: `permission_requests/tool_grants/contract_requests`, `mission/rights.mjs`) | ● IDs | ● `decided_by/source` | ◐ `session/workspace/tool/command_key` | ◐ `mission_id` bei Rights | ● `tool/action/scope` | ○ | ○ | ● created/decided/expires | ● `command_exact`, Belege am Antrag | ○ | ● Statusmaschine pending→entschieden | ○ | ● **ist** das Rechteobjekt | ● `status`, `uses/max_uses` |

Hinweis zu `lib/routing/*`: Dort liegt **keine Übergabe-Provenienz** (metrics, model-health,
timeline, window, keystore). Nachtrag 13.12. (`05-delta-routing-calibration.md`):
`routing_key_events` schreibt seit der übernommenen Kalibrierung eine Messhistorie je Key
(Zeitpunkt, rpm, brake/safe/margin, Status) — das ist Mess-Provenienz, keine
Datenübergabe. Beide Aussagen nicht vermischen. Provenienz entsteht in `lib/llm/*.mjs` als Trace-Events
plus `jobs.provider/model/key_id` plus `review-independence.mjs`; Belegtest
`factory/test/route-provenance.mjs` (prüft `routing.fallback.grund`,
`routing.contract_retry` ohne Fake-Advance, Digest-Zahlen im Trace).

## 3. Was gut ist (wiederverwenden, nicht neu bauen)

- **Deterministische Identität statt Zeitstempel:** Events bilden `dedupe_key` aus
  kanonisierten Identitätsfeldern (inkl. Text-Digest), Replay ist idempotent
  (`lib/events/emit.mjs`). Inbox/Dispatch nutzen dasselbe SHA1-Muster.
- **Outbox mit Lease:** `new→processing(30s)→done/retry(Backoff, max 5)/failed`,
  abgelaufene Lease wird wieder `new`, Typen ohne Handler werden `ignored`,
  Retention löscht keine offenen Zeilen (dispatcher.mjs, emit.mjs `pruneEvents`).
- **Dispatcher-Korrektheit:** Claim per UPDATE-CAS, Dedupe gegen bereits `done`,
  Handler-Reihenfolge = Registrierung (`job.end` + Forum), Handler-Wirkung im
  Store des Jobs (`eventWorkspaceId`), `wakeParent` ist CAS auf `waiting`.
- **Handoff-Disziplin:** nur terminale Kinder, gekürzte Kopie + `resultRef` +
  `omitted`-Liste mit ehrlichem Marker, `verdict/findings/blocking` erreichen den
  Parent strukturiert statt als Prosa (handoff.mjs). Volltext per Baum-geschütztem
  `read_job_result`, Notiz-Volltext per Session-geschütztem `read_session_note`
  (Session kommt aus dem Caller-Job, nicht aus Argumenten — `tools.mjs`).
- **Contract als einziger Validierungsort:** Katalog (`output.json`) treibt
  Pflichtfelder/`minLength`/Plan-Felder; `blockingFindings` ist die eine Leseregel
  für `block` (Gate, Handoff, Ledger, Reparatur lesen dieselbe Funktion).
  Evidence wird gegen reale Datei+Zeile+Realpath geprüft, nicht nur geparst.
- **Revisions-Wache an der Queue:** veraltete Mission-Revision wird beim Enqueue
  abgewiesen (`stale_revision`), Scope-Wechsel markiert Jobs persistent
  `superseded_by/at` (inbox.mjs `impactFor`) statt nur abzuleiten.
- **Fail-closed Schreiben:** `lib/write-guard.mjs` verlangt Fabrik-Arbeitsbaum aus
  dem Auftragskontext (nicht aus Modell/PWD), löst Symlinks real auf, protokolliert
  Ablehnungen in `write_denials`.
- **Digest-Verlust ist sichtbar:** Drop-Marker mit Notiz-IDs + `read_session_note`,
  Trace-Payloads `session.context/session.digest` mit notes/dropped/droppedHigh.
- **Chat-Entscheidungen sind eindeutig:** `decideChatIntents` wählt Rechte vor
  Katalog vor Freigaben und verweigert die Entscheidung bei >1 Mission
  (`lib/chat/decisions.mjs`); Intent-Erkennung ist rein musterhaft (chat/intent.mjs).

## 4. Lücken (konkret)

**Envelope/Vertrag**
1. Kein einheitlicher Envelope-Typ: Job, Handoff, Contract, Event, Inbox, Notiz sind
   fünf verschiedene Formen. Pflichtfelder (Quelle, Ziel, Mission, Schema-Version,
   Revision, Zeit, Herkunft, Abhängigkeiten, Validierung, Integrität, Rechte, Status)
   sind je Objekt anders oder gar nicht gesetzt (Matrix §2).
2. Contract trägt keine Bindung an Job/Mission/Revision/Zeit/Hash; die Bindung ist
   implizit die DB-Zeile. Wer den Contract-JSON-Text exportiert, verliert den Bezug.
3. Handoff-Einträge ohne `missionId/revision/sessionId`, ohne Zeitstempel, ohne
   Quelle (Agent/Modell/Provider) — der Parent kann Frische und Herkunft aus dem
   Envelope allein nicht prüfen; `read_job_result` liefert ebenfalls keine Zeiten.
4. Reviewer-Auftrag ohne maschinenlesbaren Bezug zum geprüften Stand
   (kein `reviewedJobId`/`reviewedRevision`/`resultHash`). Die Abhängigkeit lebt
   als Freitext in `context`. `jobs.depends_on` wird vom Scheduler gelesen, vom
   Dispatch-Pfad aber nie geschrieben — Job-Abhängigkeiten sind de facto
   „Parent terminal“ (Handoff-Filter), keine deklarierten Kanten.
5. `factory/contracts/stage-*.contract.md` werden von keinem Code gelesen
   (nur `output.json` ist verdrahtet) — Beispiel-Entwürfe, die zur zweiten Wahrheit
   werden können; die eigentliche Stufenwahrheit steht in `mission/stages.mjs`.

**Integrität/Versionierung**
6. Alle Hashes sind SHA1 auf 20 Hexzeichen (80 Bit) und dienen nur als
   Dedupe-Identität. Es gibt **keinen gespeicherten Payload-Hash** für Contract,
   Result, Handoff oder Artefakt und keine Prüfung beim Lesen. Vertauschte oder
   veränderte Inhalte fallen nicht auf, solange IDs gleich bleiben.
7. Normalisierung/Injektion mutieren den Contract in-place; der Modell-Rohtext
   wird nicht versioniert aufbewahrt. Nur die Feldliste der Änderungen wird
   getraced (`job.contract_normalized`). „Auf welchem Datenstand beruhte die
   Entscheidung?“ ist für den Contract selbst nicht rekonstruierbar.
8. Schema-Versionen existieren an drei Stellen ohne gemeinsame Registry:
   Contract `version` (1|2, mismatch = harter Fehler, keine Migration/Adapter),
   Handoff `HANDOFF_VERSION=2` (wird beim Bauen gesetzt, beim Rendern/Lessen
   **nie geprüft**), Event-Schema nur im SSE-Ready-Frame. Ein neuerer Producer
   + älterer Consumer ist ungeregelt.
9. Session-Notiz `revision` kommt aus `contract.revision` — ein Feld, das der
   Contract-Katalog nicht kennt; in der Praxis bleibt sie `null`. Damit ist die
   Notiz an keinen Auftragsstand gebunden (trotz Spalte).

**Impliziter globaler Zustand**
10. Events werden immer im globalen Store geschrieben (`withGlobal`), der Live-Bus
    ist ein Prozess-`EventEmitter` (`lib/events/bus.mjs`): Mehrprozess-Live-Verlust
    ist nur über Replay heilbar. `trace()` schluckt DB-Fehler nach einmaligem
    stderr (Betrieb läuft weiter, Spur fehlt still).
11. In-Memory-Merkregister ohne Persistenz: Session→Store-Cache
    (`lib/session/store-resolve.mjs`), Kontext-Recovery-`recovered`-Set
    (`lib/context-recovery.mjs`, dokumentiert als Prozesslauf-Gedächtnis),
    `seen`-Sets für Board-/Approval-Nachtrag pro Turn, Handler-Registry,
    Katalog-Caches (mtime/size). Nach Neustart gelten andere Annahmen als vor dem Crash.
12. `agent_status` (Board) ist eine mutierbare Kopie aus Contracts; der Prompt
    zeigt weder `updated_at` noch `job_id` — veralteter Board-Stand ist im Prompt
    nicht von frischem zu unterscheiden (Kontextdrift ohne Signal).
13. `approvals` ist ein JSON-Array von Strings ohne IDs/Autor/Zeit; Gleichheit =
    Stringgleichheit. Doppelte Freigabe-Texte sind ein Eintrag.

**Kontext-Duplikation / -Drift**
14. Jeder Job bekommt Vollkopien: `job.context` (bis 20k, abgeschnitten mit Marker —
   das ist ehrlich), Board-Digest aller Agenten + offener Threads, Thread-Tail,
   Session-Notizen (Budget-gekappt, mit Drop-Marker — gut). Relevanzfilter gibt es
   nur für Nachtrag-Kommentare (Rolle/Mentions), nicht für den Basis-Board.
15. Proxy statt Referenz an mehreren Stellen: Session-Notizen sind 900-Zeichen-
   Zusammenfassungen von Contracts (bis 3 Evidence-Einträge) — Verlust ohne
  systematischen Rückverweis auf den Contract-Snapshot; Board-`handoff` ist ein
   Freitext-String, kein Verweis auf einen Handoff-Envelope.
16. Kompression speichert alle verworfenen Texte vollständig (`detail.droppedTexts`)
   — als Buchhaltung beabsichtigt, aber ohne Hash/Version; die Digest-Textform im
   Prompt ist nicht als „dieser Digeststand“ am Job vermerkt (nur Zähler im Trace).

**Fehlerfälle (Szenario-Bezug)**
17. Korruptes Event-JSON: Dispatcher parst zu `{}`; Handler wie `job.end` ohne
    `jobId` melden `skipped` und werden trotzdem als `done` gebucht — ein
    kaputtes Event sieht wie ein zugestelltes aus (dispatcher.mjs `parseData`).
18. Event-Envelope flacht `data` in `{...data, id, t, type}` (bus.mjs): Producer-
    Felder `id/t/type` werden überschrieben — Kollisionen sind stille Überschreibungen.
19. Artefakte sind die schwächste Übergabe: tmp-Datei, kein DB-Beleg, kein Hash,
    kein Missions-/Revisionsbezug, Überschreiben möglich (`overwritten` nur als
    Rückgabewert), Löschen nie automatisch. Falsifizierungs-Belege sind nicht
    auditierbar, sobald der tmp-Baum geräumt ist.
20. Direkte Chat-Antworten (`intake.answered`) und `session_messages` tragen keine
    Job-/Missionsbindung; die Provenienz „welcher Promptstand erzeugte diese Antwort“
    endet an Modell/Provider/Usage in `meta`.

## 5. Fazit für die Architekturarbeit (Slice 3)

Vorhanden und tragfähig: deterministische Dedupe-Identitäten, Outbox mit Lease/CAS,
Handoff-Envelope v2 mit ehrlichem Clipping, Contract-Validierung aus einem Katalog,
Revisions-Wache an der Queue, fail-closed Write-Guard, baum/session-geschützte
Nachlade-Werkzeuge. Fehlend als System: ein gemeinsamer Envelope mit Schema-Version,
Quellen/Ziel, Missions-/Revisionsbindung und Payload-Hash je Übergabe; eine
Registry, die Schema-/Vertrags-/Artefaktversionen getrennt führt; die maschinenlesbare
Kante „dieser Job prüft genau diese Revision dieses Ergebnisses“; und Persistenz der
In-Memory-Merkregister (Recovery/Seen/Approval-Identitäten), damit ein Abbruch
(Szenario E) denselben Zustand vorfindet wie der laufende Prozess.
