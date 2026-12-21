# E2E-Mission „Kaffeeroesterei“ live beobachtet — Auswertung 21.12.2026

**Stand:** 21.12.2026, 05:44 UTC (Mission 05:28:07–05:41:50 UTC, Nachläufer bis 05:42:53 UTC)
**Art:** Lauf-Auswertung (Live-Beobachtung im Leitstand)
**Bezug:** Branch `sammel`, Stand `1a29c39`; Daemon `npm start` auf `http://127.0.0.1:7717`; Workspace `default`; Mission `mission-mxwu3bcr-977894` („Baue eine kleine Single-File-HTML-Seite index.html fuer eine Kaffeeroesterei mit Titel, Oeffnungszeiten und Kontaktformular. Kurz und sauber.“), gestartet ueber die UI (agent-browser: Tab Missionen → Neue Mission → Mission starten). Beobachtet mit einem Poller alle 4 s (`/api/snapshot`, `/api/jobs`, `/api/missions`, `/api/evolution`) zusaetzlich zur Ereignisliste (175 Ereignisse, seq 1–175 in Workspace `default`).
**Belege:** Job-Datensätze mit `result.provider`/`usage`/`attempts`, Ereignisse `job.assigned/started/tick/completed/failed/waiting`, `delivery.created`, `evolution.routine.queued/completed/failed`; Datei `index.html` (1.934 B) im Workspace `default`; dichter Beobachter-Log unter `.freebuff/context/e2e/timeline.jsonl` (gitignored).
**Status:** erledigt (Beobachtung abgeschlossen) — Mission endete `failed` in Stufe 4/7 `harden`; Befunde 1–5 blockieren Zuverlässigkeit und sind offen.

## 1. Ergebnis in einem Satz

Die Mission ist im UI gestartet und in 13 min 43 s bis Stufe 4/7 gelaufen, dann aber an einem einzigen Provider-Fehler (HTTP 402 auf inpherio, nicht rotierbar) gescheitert; **66 % der Wandzeit (547 s von 829 s) stand die gesamte Job-Warteschlange still, weil die Evolution-Routine im Tick-Pfad lief** (320 s hing eine Routine auf nvidia, 227 s fraß der Routine-Backlog aus anderen Workspaces). Die eigentliche Modellzeit aller zehn Jobs betrug zusammen nur rund 282 s.

## 2. Zeitlinie

| Zeit (UTC) | Ereignis | Werte |
|---|---|---|
| 05:28:07 | Mission in der UI gestartet | `mission-mxwu3bcr-977894`, Stufe 0 `plan` |
| 05:28:08 | `job.assigned`/`job.started` plan | orchestrator, 2 Skills (`output-contract`, `output-guard`), `provider.resolved` nvidia |
| 05:29:55 | plan `complete` (Exit 0) | nvidia/nemotron-3.5-super-vl-120b, 8.687 Tokens, 107,4 s, 1 Schritt; Delegation legt Editor + Crosscheck an, Mission geht auf 1/7 `plan-review` (crosscheck agnes) |
| 05:29:55 | Routine queued | `run-mxwu5mjx-f0311e`; bleibt in der DB **`queued`** (Phase 1 laeuft auf nvidia, Laufzeit > 5 min) |
| 05:29:55–05:35:15 | **Stillstand 320 s** | kein `job.started`; alle 3 queued Jobs warten; Beobachter meldet einen Poll-Fehler (Daemon-Neustart) |
| 05:35:13 | Daemon neu gestartet mit `FACTORY_ROUTINE_PROVIDER=agnes` | Queue laeuft sofort wieder an (Wecker) |
| 05:35:15 | 3 Jobs starten parallel | delegierter Editor (nvidia), delegierter Crosscheck (nvidia), plan-review (agnes) |
| 05:35:21 | plan-review `complete` | agnes/agnes-3.0-flash, 19.479 Tokens, 5,8 s; Mission auf 2/7 `implement` |
| 05:35:38 | delegierter Crosscheck `failed` | Exit 95 `contract_invalid`: „Begruendung fehlt fuer index.html (changeReasons)“, nvidia, 2 Schritte, 0 Tokens; Reparatur-Orchestrator (Gen 2) eingereiht |
| 05:35:40 | delegierter Editor `partial` | Exit 96, 21.954 Tokens, 4 Schritte, nvidia; **einzige Lieferung** `dlv-8088da174e53` (`partial`, 1 Datei `index.html`); Fortsetzung Editor Gen 2 eingereiht |
| 05:35:55–05:36:27 | Routine-Läufe | agnes; teils doppelte Statusmeldungen: `routine.failed` → `block.generated` → `routine.completed` (und umgekehrt) |
| 05:36:27–05:40:14 | **Stillstand 227 s** | Routine-Backlog aus Workspace `23` und `AutoCheese` (je ~25–35 s) laeuft seriell im Tick ab, bevor Default-Jobs starten |
| 05:40:14–05:40:49 | `implement` Editor `complete` | openrouter/nemotron:free, 20.070 Tokens, 35 s, 4 Schritte; Mission auf 3/7 `adversarial-review` |
| 05:40:57–05:41:15 | `adversarial-review` evil-twin `complete` | packet/deepseek-v4.1-flash, 32.109 Tokens, 18 s; Mission auf 4/7 `harden` |
| 05:40:28–05:42:20 | Reparatur-Orchestrator Gen 2 `partial` | nvidia, 21.793 Tokens, 111 s, 3 Schritte; reicht eine Nachpruefung (crosscheck Gen 3) ein |
| 05:41:31–05:41:50 | `harden` test-agent `failed` | Exit 90 `provider_unavailable`, 18.307 Tokens, 8 Schritte, 19 s; Versuche: Z.ai 3× HTTP 429 (alle drei Keys), danach inpherio 401 `key_rejected` (1 Key), 402 `provider_unavailable` („Free models need two-factor sign-in“) — Abbruch |
| 05:41:50 | Mission `failed` | Stufe 4/7 `harden` (`mission-mxwu3bcr-977894` updated 05:41:50.984 UTC) |
| 05:42:27–05:42:45 | Crosscheck-Nachpruefung Gen 3 `complete` | nvidia, 14.734 Tokens, 18 s — **laeuft trotz gescheiterter Mission weiter** (Waise) |
| 05:42:53 | letzter Routine-Lauf `completed` | Beobachtung beendet |

## 3. Jobs der Mission

| Job | Rolle | Stufe | Zustand | Exit | Gen | Provider | Tokens | Dauer | Schritte | Lieferung |
|---|---|---|---|---|---|---|---|---|---|---|
| `job-mxwu3bfz-3-16e784` | orchestrator | plan | complete | 0 | 1 | nvidia | 8.687 | 107,4 s | 1 | — |
| `job-mxwu5mj0-7-938612` | crosscheck | plan-review | complete | 0 | 1 | agnes | 19.479 | 5,8 s | 2 | — |
| `job-mxwucm2b-1-a3f9bd` | editor | implement | complete | 0 | 1 | openrouter | 20.070 | 35,1 s | 4 | — |
| `job-mxwujmpn-4-3fb6b6` | evil-twin | adversarial-review | complete | 0 | 1 | packet | 32.109 | 18,4 s | 4 | — |
| `job-mxwuk7an-5-3724cf` | test-agent | harden | **failed** | 90 | 1 | inpherio (nach zai×3) | 18.307 | 19,1 s | 8 | — |
| `job-mxwu5mfm-5-29ea10` | editor (delegiert) | — | partial | 96 | 1 | nvidia | 21.954 | 25,1 s | 4 | `partial`, 1 Datei |
| `job-mxwu5mh5-6-3ae85f` | crosscheck (delegiert) | — | failed | 95 | 1 | nvidia | — | — | 2 | — |
| `job-mxwucyvw-2-bfd2aa` | orchestrator (Reparatur) | — | partial | 96 | 2 | nvidia | 21.793 | 111,3 s | 3 | — |
| `job-mxwud0w6-3-13f0f4` | editor (Fortsetzung) | — | complete | 0 | 2 | nvidia | 14.874 | 31,3 s | 3 | — |
| `job-mxwulkze-6-7cce96` | crosscheck (Nachpruefung) | — | complete | 0 | 3 | nvidia | 14.734 | 18,2 s | 3 | — |

Summe: 10 Jobs, 6 complete, 2 partial, 2 failed, rund 172.000 Tokens. Verteilung nach Anbieter: nvidia 5 Jobs / 82.042 Tokens, packet 1 / 32.109, openrouter 1 / 20.070, agnes 1 / 19.479, zai + inpherio (derselbe Job) 1 / 18.307.

## 4. Befunde

### 4.1 P0 — Die Evolution-Routine blockiert die Job-Warteschlange

`factory/runtime/service.mjs` ruft `evolutionHub.drain(ctxs)` sowohl am Ende jedes `runNext` (Zeile ~232) als auch am Ende von `tick` (Zeile ~249) auf und wartet darauf. Der Tick-Wecker (`createDaemonTicker`) laeuft „ein Lauf zur Zeit“ (`running`-Flag), also steht die komplette Job-Auslieferung, solange eine Routine laeuft. Gemessen: **320 s** Stillstand, weil `run-mxwu5mjx-f0311e` in Phase 1 auf nvidia hing (Status in der DB blieb `queued`, `updated_at` unveraendert 05:29:55; kein Fehler, kein Timeout-Ereignis im Fenster). Nach dem Neustart mit `FACTORY_ROUTINE_PROVIDER=agnes` lief dieselbe Routine in ~20 s durch. Zweiter Block derselben Ursache: Routine-Backlog aus `23` und `AutoCheese` (rund 15 queued Läufe) hielt die Default-Queue **227 s** auf. Zusammen 547 s von 829 s (66 %) Wandzeit ohne Job-Fortschritt.

### 4.2 P0 — Routine-Status luegt waehrend Phase 1

Ein laufender Routine-Lauf steht in `routine_runs` bis nach der ersten Modellantwort auf `queued` (`runRoutine` schreibt `running` erst nach `parsePhase1`). Ein haengender Lauf ist damit von einem wartenden nicht unterscheidbar; der Stale-Recovery-Griff (60 min) greift erst spaet.

### 4.3 P1 — HTTP 402 beendet die Rotation und die Mission

Der `harden`-Job probierte nacheinander die drei Z.ai-Keys (alle 429, sauber rotiert) und zwei inpherio-Keys (401 `key_rejected`, dann 402 `provider_unavailable` „Free models need two-factor sign-in“). 402 zaehlt in `isRetryableProviderError` nicht als rotierbar (nur 429, ≥ 500 oder statuslos) → der Lauf brach ab und die Mission fiel auf `failed`. Die restlichen Pool-Routen (nvidia, agnes, openrouter, packet, groq …) wurden nie probiert. Zusaetzlich hat die Mission fuer `provider_unavailable` mit Status keinen Retry (`missionRetryDecision` wiederholt nur `exit 90` mit `responseKind: empty|invalid_json`), also kostet ein einziger 402 die ganze Mission.

### 4.4 P1 — Waisenarbeit nach dem Missionsende

Die Reparatur-Kette des delegierten Crosschecks lief nach dem Missionsausfall weiter: die Nachpruefung `job-mxwulkze-6-7cce96` startete 05:42:27 (36 s nach `mission failed`) und wurde 05:42:45 fertig. Ihr Ergebnis kann die gescheiterte Mission nicht mehr retten, verbraucht aber 14.734 Tokens.

### 4.5 P1 — Delegation doppelt die Stufenarbeit

Der Plan-Job legt ueber `enqueueDelegation` eigene Editor-/Crosscheck-Jobs ohne `missionId` an, waehrend die Missionsstufen `implement` (Editor) und `adversarial-review` (evil-twin) dieselbe Arbeit erneut starten. In diesem Lauf: drei Editor-Jobs (21.954 + 20.070 + 14.874 Tokens), zwei Crosschecks plus eine Nachpruefung, ein Reparatur-Orchestrator (21.793 Tokens) — rund die Haelfte der Tokens ging in Doppelarbeit und Reparaturen von Delegationsfehlern (fehlende `changeReasons`).

### 4.6 P2 — Die einzige Lieferung stammt aus einem partial-Job

`dlv-8088da174e53` (`partial`, 1 Datei `index.html`, 1.934 B im Workspace) kam vom delegierten Editor (Exit 96). Der `implement`-Editor der Mission schloss mit `complete` ab, erzeugte aber keine neue Lieferung (`deliverable` leer), weil die Datei zu dem Zeitpunkt schon im Workspace lag. Fuer den Nutzer sichtbar ist damit ein partial-Beute-Stueck, kein fertiger Abschluss.

### 4.7 P2 — Routine meldet denselben Lauf als failed und completed

Bei `run-mxwucyxh-ed01b7` und `run-mxwud0x9-4d28a1` folgen in der Ereignisliste `evolution.routine.failed` und `evolution.routine.completed` (mit `block.generated` dazwischen) auf denselben Lauf; der Endstatus schwankt. Die UI zeigt dadurch fuer einen Lauf zwei widersprüchliche Zustaende.

## 5. Was trug

- **UI-Start:** Mission ueber „Neue Mission“ im Leitstand angelegt; sie erschien sofort mit `2/7 · Planpruefung`, wie erwartet.
- **Wecker:** Nach beiden Daemon-Neustarts zog die Queue innerhalb von Sekunden an (plan 05:28:08 direkt nach Anlage; drei Jobs 05:35:15 exakt nach Neustart).
- **Key-Router:** Jeder Key eine Route; Z.ai rotierte ueber drei Keys (alle 429), Plan-Review lief auf agnes, implement auf openrouter, Review auf packet — Provider- und Key-Rotation ueber Grenzen hinweg funktioniert; keine Key-Werte in Ereignissen oder Ergebnissen.
- **Stufenkette:** plan → plan-review → implement → adversarial-review lief korrekt durch (4 Stufen), jede Stufe mit eigenem Job und Provider.
- **Reparaturkette:** Fehlender `changeReasons` im delegierten Crosscheck erzeugte einen echten Reparatur-Orchestrator (Gen 2) und eine Nachpruefung (Gen 3), mechanisch sauber.

## 6. Nächste Schritte (Reihenfolge)

1. **Routine aus dem Tick-Pfad loesen:** `evolutionHub.drain` nicht in `runNext`/`tick` awaiten (eigener Hintergrund-Lauf oder Timer), und Phase-1-Status sofort auf `running` setzen; Routine-Fehler duerfen die Job-Queue nie blockieren.
2. **Rotation bei 402/401/403 des Anbieters weiterfuehren:** bezahlpflichtige/2FA-gesperrte Routen als nicht nutzbar ueberspringen und den naechsten Pool-Anbieter probieren; `missionRetryDecision` auch fuer statusbehaftetes `provider_unavailable` wiederholen lassen.
3. **Mission beendet ihre Waisen:** bei `failed` keine Reparatur-/Nachpruef-Kette mehr starten (oder sie sauber abbrechen).
4. **Delegation und Stufen entdoppeln:** entweder die Stufenarbeit ueber Delegation erledigen oder die Plan-Delegation nur als Hinweis fuehren, nicht als zusaetzliche Jobs.
