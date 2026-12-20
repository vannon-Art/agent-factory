# Fünf Laufzeit-Lücken geschlossen: typisierte Delegation, Phase-2-Wächter, Wirkungsbeleg, eine Zählquelle, Startbeweis

**Stand:** 20.12.2026
**Art:** Bau-Slice
**Bezug:** Basis `sammel` @ `b485c8c`; Workspace `/workspace/chats/9070ad33cfaebaf70c91db72`; Veröffentlichung als ein Commit unter `VANNON091118` auf `sammel`.
**Belege:** `factory/core/roles.mjs`, `factory/core/projection.mjs`, `factory/runtime/blocker-delegation.mjs`, `factory/runtime/role-guard.mjs`, `factory/runtime/reproduction.mjs`, `factory/runtime/start-proof.mjs`, `factory/runtime/turn-finish.mjs`, `factory/runtime/turn.mjs`, `factory/runtime/repair-plan.mjs`, `factory/core/contract.mjs`, `tests/runtime/blocker-delegation.test.mjs`, `tests/runtime/phase2-wiring.test.mjs`, `tests/runtime/reproduction-proof.test.mjs`, `tests/runtime/start-proof.test.mjs`, `tests/core/projection.test.mjs`, `npm run gate`, `npm run docs:write`, `npm run build:ui`.
**Status:** erledigt für die Mechanik (gebaut, getestet, Gate grün); Live-Start des PixiJS-Artefakts bleibt `UNVERIFIED` (Codespace abgelaufen, Artefakt nicht im Repo).

## 1. Bestandsmechaniken geprüft und benutzt

- `factory/core/contract.mjs` — `validateContract`, `validatePlan`/`checkPlan`, `checkDelegation`: Ergebnisvertrag, Exit 95/96/99-Wahrheit, `plan` um `tests`/`verdict` erweitert, `plan_required_for_delegation` ergänzt; bestehende Fehltexte (`role mismatch`, `status ungueltig`, `summary fehlt`, `evidence muss ein Array sein`) unverändert.
- `factory/runtime/turn.mjs` — `CONTRACT_RULES`, `buildMessages`, `normalizeContract`, `normalizeContractRole`: Turn-Ablauf beibehalten; Abschluss/Evidenz/XP/Deliverable nach `turn-finish.mjs` extrahiert; kaputtes JSON endet nach dem ersten `extractContract`-Fehlschlag terminal.
- `factory/core/review-independence.mjs` — `independenceProofFor` unverändert im Turn für Prüfrollen.
- `factory/evolution/routine.mjs` — `extractJson`, `parsePhase2`: `role_invalid` wird aus Normalizerfehlern typisiert durchgereicht.
- `factory/evolution/blocks.mjs` — `normalizePromptBlockDraft`, `normalizeSkillBlockDraft`, `normalizeIntentDraft`: Rollen gegen `ROLE_WHITELIST`; syntaktisch falsche Rollen bleiben `prompt_block_invalid`.
- `factory/skills/blocks.mjs` — `composeLearnedSkills`: gelernte Rollen gegen Whitelist, Guard-Skills erhalten `one_of`-Validator für `role`.
- `factory/runtime/run-control.mjs`, `factory/runtime/loop-guard.mjs` — `detectRepeatedFailure`, `stopLoop`, Kettenbudget unverändert; Loop-Guard stoppt weiter gleiche `partial`-Offenlisten und identische Fehlersignaturen.
- `factory/runtime/service.mjs` — `runNext`, `applyRepair`, `enqueueContinuation`: `CONTINUABLE_EXITS` nur noch `{96}`; Reparaturjobs mit Marker lösen keine Auto-Delegation aus.
- `factory/runtime/repair-plan.mjs` — `repairDecision`, `applyRepair`, `nextRepairStep`, `recheckGoalText`: Editor-Reparatur ruft ausschließlich `delegateBlockerToEditor`; `nextRepairStep` stoppt bei Exit 95/`contract_invalid`/`role_invalid`/`delegation_invalid`.
- `factory/runtime/evidence.mjs` — `verifyGateClaims`, `evidencePatch`: Evidenzprüfung unverändert, mit Wirkungsbeleg/Startbeweis im Abschluss verdrahtet.
- `factory/api/routes.mjs` — `graphFor`, `/api/snapshot`, `/api/graph`: liefern projizierten Graphen mit `projection`.
- `factory/app/App.jsx`, `factory/app/StageGraph.jsx`, `factory/app/client/stage-states.mjs`, `factory/app/client/store.mjs`, `factory/app/client/leitstand.mjs`, `factory/app/client/game-story.mjs`: UI nutzt `projectGraph`/`verifyProjection`, `role.rejected`-Label und -Beat, Zoom-Prozent mit `Basis 1`.

## 2. Änderungen (Datei/Funktion)

- `factory/core/roles.mjs`: `ROLE_WHITELIST` exakt `orchestrator, editor, crosscheck, evil-twin, gate, test-agent, harden, basher, preflight, runner`; `RUNTIME_SYSTEM_ROLES` für deklarierte Bestandsrollen.
- `factory/runtime/blocker-delegation.mjs`: `validateBlockerDelegation`, `createBlockerDelegation` (wirft `RuntimeError('delegation_invalid', {exit:95, errors})`), `delegateBlockerToEditor` (einzige Editor-Job-Anlage), `delegationGoalText`, `gateBlockerFor`, `reviewBlockerFor`.
- `factory/runtime/role-guard.mjs`: `GUARD_SKILL_IDS`, `selectedGuardInfo`, `contractRoleProblem`; `factory/runtime/turn.mjs` sendet `role.rejected` und beendet mit `role_invalid` (Exit 95) sowie `anomaly.type=role_violation`.
- `factory/runtime/reproduction.mjs`: `validateReproduction` prüft `errorType`, Vorher-Fehler, Nachher grün oder typisiert abgelehnt, `passed:true`, `regressionTest` unter `tests/` und Existenz im Workspace.
- `factory/runtime/start-proof.mjs`: `isRunnableProgram`, `validateStartProof`; `read_file`/`node --check`/`syntax` erzeugen `not_a_run_proof`.
- `factory/runtime/turn-finish.mjs`: `finishWithContract` prüft Reproduktion (Reparaturmarker), grüne Nachprüfungsprotokolle (Gate-Nachprüfung), Startbeweis (lauffähige geänderte Dateien), setzt `verification: VERIFIED|UNVERIFIED` an der Lieferung und Findings `reproduction_proof_missing`/`start_proof_missing`.
- `factory/core/projection.mjs`: `PROJECTION_STATES` (`active, review, waiting, blocked, failed, done, idle`), `jobStatesFromEvents`, `projectGraph`, `verifyProjection`, `percentWithDenominator`.
- `factory/core/contract.mjs`: `checkPlan` verlangt nicht-leeres `tests` und `verdict`; `plan_required_for_delegation` bei erfolgreicher Orchestrator-Delegation ohne Plan.
- `factory/core/events.mjs`: `role.rejected` mit Pflichtfeldern `jobId, expectedRole, actualRole, code`.
- `tests/runtime/mission-retry.test.mjs`, `tests/runtime/service.test.mjs`, `tests/runtime/repair-chat.test.mjs`, `tests/runtime/provider-pool.test.mjs`, `tests/runtime/loops.test.mjs`, `tests/runtime/effort.test.mjs`, `tests/api/integration.test.mjs`: Erwartungen an terminales Exit 95 und an retrybare Providerfehler angepasst.
- `tests/runtime/evidence.test.mjs`, `tests/runtime/orchestrator.test.mjs`, `tests/runtime/chat-prior.test.mjs`, `tests/runtime/repair-review.test.mjs`, `tests/core/contract-delegation.test.mjs`, `tests/ui/stage-states.test.mjs`, `tests/core/events.test.mjs`, `tests/ui/leitstand.test.mjs`: Fixtures um Plan/Reproduktion/24. Eventtyp/kanonische Zustände ergänzt.

## 3. Neue Pflichtfälle und Ausgabe

- `tests/runtime/blocker-delegation.test.mjs`: 5 Fälle; Felder exakt, Schema lehnt fehlend/falsch vor Store ab, 0 Jobs/0 Events bei ungültigem Blocker, gültige Delegation erzeugt Editor-Job mit JSON-Objekt im Goal, Gate-Blocker vollständig.
- `tests/runtime/phase2-wiring.test.mjs`: 6 Fälle; Whitelist exakt, Normalizer/Phase 2 `role_invalid`, Guard-Validatoren in allen drei Skill-IDs, ungültige Rolle und kaputtes JSON erzeugen je 1 Job, 1 LLM-Call, 0 Folgejob, 0 `skill.learned`.
- `tests/runtime/reproduction-proof.test.mjs`: 4 Fälle; Validatorregeln, Reparatur ohne Beleg `partial`/Exit 96 mit `reproduction_proof_missing`, mit Beleg `complete`/Exit 0, Orchestrator-Delegation ohne Plan abgelehnt.
- `tests/runtime/start-proof.test.mjs`: 4 Fälle; Runnable-Erkennung, `read_file`/`node --check` abgelehnt, fehlender Beweis `UNVERIFIED`/`partial`/Exit 96, echter Start `VERIFIED`/`complete`/Exit 0.
- `tests/core/projection.test.mjs`: 6 Fälle; feste Zustände, Event-Log als eine Quelle, Invariante nach jedem Event, unbekannter Zustand ⇒ `failed` + `projection_invalid`, Tamper-Erkennung, Prozent nur mit Nenner.
- Ausgabe gezielt: `node tests/run.mjs --scope runtime/blocker-delegation --scope runtime/phase2-wiring --scope runtime/reproduction-proof --scope runtime/start-proof --scope core/projection --no-cache` → `tests: 5 Dateien, 25 Faelle, 25 bestanden, 0 gescheitert`, `GATE gruen`, Exit 0.

## 4. Vorher-/Nachher-Beleg Exit 95 und `role_invalid`

**Vorher (Quelle Auftrag v2, Live-Screenshots 20.12.2026, Codespace abgelaufen):** Phase-2-Evolution scheiterte wiederholt mit Exit 95/`role_invalid`/kein gültiges JSON; Blocker-Delegation an den Editor war Freitext; Verifikation nur `read_file`/`node --check`; Zählung 26 Knoten gegen 18+3+2=23 und Kopf „Gescheitert 1“ gegen Graph „gescheitert 2“. Die Screenshots sind nicht mehr abrufbar; diese Zeile ist übernommener Auftragsbefund, keine eigene Messung.

**Nachher (Messlauf 20.12.2026, Fake-LLM, frische In-Memory-Stores):**

- `learned-output-guard`: Job `job-7pt-1-33fae0` → `state: failed`, `exit: 95`, `code: role_invalid`, `anomaly: {type: role_violation, severity: high, cause: role_invalid}`, `jsonConstraint: enforced`, `jobs: 1`, `llmCalls: 1`; Event-Log `8: role.rejected {"jobId":"job-7pt-1-33fae0","expectedRole":"editor","actualRole":"student","code":"role_invalid"}`, `9: job.failed`; kein `skill.learned`.
- `hub-repair-delegation`: Job `job-7pt-1-f52ef6` → gleiches Ergebnis, Event `8: role.rejected` mit `actualRole: student`, Event `9: job.failed`, `jobs: 1`, `llmCalls: 1`.
- `learned-output-contract`: Job `job-7pt-1-f480ab` → gleiches Ergebnis, Event `8: role.rejected`, Event `9: job.failed`, `jobs: 1`, `llmCalls: 1`.
- Kaputtes JSON (`learned-output-guard`, Prosa statt Vertrag): Job `job-7pt-1-2e6925` → `failed`, `exit: 95`, `code: contract_invalid`, `anomaly: {type: contract_violation, severity: high, cause: contract_missing_or_invalid_json}`, `jsonConstraint: enforced`, `jobs: 1`, `llmCalls: 1`, `xpEvents: 0`; Event-Log `8: job.failed`.
- Reparatur ohne `reproduction`: Editor-Job `job-7q1-2-0ba38d`, `goalHasTyped: true` (Goal enthält `Delegation (schema-geprueft): {…}`), Ergebnis `partial`, Exit 96, `reproduction.ok: false`, Finding `reproduction_proof_missing`; Jobkette `gate:blocked, editor:partial, gate:queued`. Mit gültigem Vorher/Nachher und `regressionTest: tests/cli-test.mjs`: Editor-Job `job-7q1-2-8d2198`, `complete`, Exit 0, `reproduction.ok: true`.
- Startbeweis: ohne `startProof` Job `job-7pt-1-417bf0` → `partial`, Exit 96, `startProofStatus: UNVERIFIED`, `startProofErrors: [start_proof_missing]`, Lieferung `dlv-701d7c8fa367` mit `status: partial`, `verification: UNVERIFIED`, Event `9: delivery.created`. Mit `started:true, consoleErrors:[], screenshot: evidence/run.png, motion.observed:true`: Job `job-7pt-1-ef2c2e` → `complete`, Exit 0, `VERIFIED`, `startProofErrors: []`, Lieferung `dlv-f34913658a98` mit `status: complete`, `verification: VERIFIED`, Event `9: delivery.created`.
- Delegationsplan: `validateContract` lehnt Orchestrator mit `delegation` ohne `plan` mit `plan_required_for_delegation` ab; im Lauf Job `failed`, Exit 95, `jobs: 1`, `llmCalls: 1`, kein QA-Kindjob (`tests/runtime/reproduction-proof.test.mjs`, Pflichtfall `runtime.reproduction.orchestrator_plan_required_for_delegation`).
- Projektion: 10 Knoten, `projection.sum: 10`, `states: {active:1, review:2, waiting:0, blocked:2, failed:2, done:2, idle:1}`, `header: {queued:0, running:1, blocked:1, failed:1, done:1, idle:0, missionsActive:1, threads:1, total:10, sum:10}`, `verifyProjection: {ok:true, errors:[]}`. Mit Event `5: job.failed` und `payload.state: "total-kaputt"` für `j4`: `invariant.ok: false`, `errorState: {code: projection_invalid, violations: [job:j4, role:editor]}`.

## 5. Gate-Messwerte (20.12.2026)

- `npm run docs:write` → Exit 0; Katalog `152 Dateien, 1293 Faelle, 1026 Mutanten`; `docs/FEHLERINDEX.md` unverändert mit `31 Codes`.
- `npm run build:ui` → Exit 0; `125 modules transformed`, Build-Zeit `222ms`.
- `npm run gate` → Exit 0: `test:changed` `132 Dateien, 1069 Faelle, 1069 bestanden, 0 gescheitert` (93 aus Cache, 39 ausgeführt); Migration `1035 Pfade, 0 open`; LOC `203 Produktdateien, 199 Werkzeug-/Testdateien, 0 Verletzungen`; Katalog `152 Dateien, 1293 Faelle, 1026 Mutanten`; Fehlerindex `31 Codes`; Doku-Zahlen `37 Dateien geprüft, 0 handgepflegte Zahlen`.
- Mutationsmanifest-Review: 15 veraltete Fundstellen bereinigt; 40 neue Mutanten in `blocker-delegation.json` (6), `role-guard.json` (8), `reproduction.json` (9), `start-proof.json` (9), `projection.json` (8); zwei obsolete Mutanten ersetzt (`runtime.repair.chat_terminal_json_continues`, `mission_retry.contract_invalid_exit_wrong`), ein redundanter Provider-Failover-Mutant entfernt (`runtime.pool.provider_failover_disabled` deckt den Pfad ab). Stand: 1026 Mutanten, 0 tote oder mehrdeutige Fundstellen; alle geänderten Gruppen im Mutation-Gate getötet.

## 6. Offen / UNVERIFIED

- **UNVERIFIED:** Echter Start des im Live-Lauf erzeugten PixiJS-Schach-Auto-Battlers (Konsole fehlerfrei, Screenshot/Aufnahme, Kampf/Progression in Bewegung). Der Codespace ist abgelaufen, das Artefakt liegt nicht im Repo; belegt ist nur die Mechanik über `tests/runtime/start-proof.test.mjs` mit Fake-LLM.
- **UNVERIFIED:** Live-LLM-Lauf mit echten Provider-Keys gegen die neue Guard-/Reproduktionsverdrahtung; alle Messläufe nutzen `TEST_PROVIDER`/`scriptedLlm`.
- **UNVERIFIED:** Sichtprüfung der UI-Änderungen (Kopfzeile/Notice/Prozent/Basis 1) im Browser; nur Vite-Build und Client-Tests liefen, kein Screenshot.
- **Nicht im Auftrag / offen gelassen:** Install-von-null, Einzelagent-Benchmark, Stop/Recovery unter Last, CI #15.
