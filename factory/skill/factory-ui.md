# Factory-UI: Ereignis-Projektion der Live-RPG-Buehne

Bauen und pruefen der Agent-Factory-Oberflaeche unter `factory/app/`.
Die UI ist eine Projektion aus Snapshot und Ereignisstrom der Runtime;
sie erfindet keine Quest-, Missions-, XP- oder Beute-Werte.

## Schichten (real im Baum)

1. Quellen: `GET /api/snapshot` (Basis: Jobs, Deliverables mit `applied`,
   `appliedAt`, `appliedTo`, Fortschritt, `apply: { ready }`, `lastSeq` und
   `missions`) und `GET /api/events/stream?after=<lastSeq>` (SSE mit Replay,
   Live-Teil und Ping alle 15 s). Weitere echte Endpunkte: `POST /api/jobs`,
   `GET /api/jobs/:id`, `GET /api/jobs/:id/deliverable`, `GET /api/deliverables`,
   `POST /api/deliverables/:id/apply`, `GET /api/skills`, `GET /api/agents`,
   `GET /api/missions`, `POST /api/missions`, `GET /api/missions/:id`.
   Die Missionsendpunkte und `snapshot.missions` existieren; Missionen laufen
   in der Runtime (`submitMission`). Die UI hat den Tab **Missionen**
   (`factory/app/MissionsView.jsx`): Sie zeigt die Missionsliste aus
   `snapshot.missions` mit Zustand, Stufe (`Stufe X/7 · stage`) und echten
   Job-Referenzen, startet Missionen ueber `POST /api/missions` (`{ goal }`,
   String, getrimmt, 1–4000 Zeichen) und meldet Fehler/Auth ehrlich
   (400/401/409/413/500/Netzwerk, kein Erfolgstext bei Fehler). `job.assigned`
   loest ueber die separate Konstante `MISSION_REFRESH_EVENTS` in
   `needsSnapshotRefresh` einen Snapshot-Abgleich aus; nach erfolgreichem POST
   laedt die App einmal den Snapshot. Kein Polling, keine erfundenen
   Missionen/XP/Prozente. Die Browser-Abnahme ist real belegt: `npm run
   e2e:browser` faehrt den echten lokalen Server mit Token-Wand, gebautem
   Bundle und Fake-LLM in Headless-Chromium (Playwright) und prueft
   Missionsliste, Start, `job.assigned`-Refresh ohne Reload,
   Reload-Persistenz, Fehlerfaelle (ungueltige Eingabe, 401, 409; 409 mit
   injiziertem `mission_exists` im E2E-Setup) sowie Beute/Anwenden. Die
   Mission wird dabei nur bis `Stufe 2/7` durchgespielt, nicht ueber alle
   sieben Stufen. Das ist ein Testdaten-Nachweis, kein echter Provider-Lauf
   und keine Owner-/Mandantentrennung.
2. Datenschicht (ohne DOM testbar): `factory/app/client/store.mjs` ist der
   reine Reducer (`applySnapshot`, `applyEvent`, `setConnected`,
   `needsSnapshotRefresh`, `listMissions`), `client/sse.mjs` der SSE-Parser,
   `client/api.mjs` der HTTP-Client (Token als `Authorization: Bearer`; der
   Server akzeptiert zusaetzlich `x-factory-token`, Query-Token nie) und
   `client/missions.mjs` die reine Missionslogik (`MISSION_GOAL_MAX = 4000`,
   `validateMissionGoal`, `startMission`, `missionErrorMessage`,
   `missionStateLabel`, `missionStageLabel`, `missionJobRefs`,
   `missionCardModel`). `store.mjs` uebernimmt `snapshot.missions` normalisiert
   (`missions: []`, `listMissions`-Kopie, `MISSION_REFRESH_EVENTS =
   new Set(['job.assigned'])`; die bestehende `SNAPSHOT_REFRESH_EVENTS`-Zeile
   bleibt unveraendert). `api.mjs` ergaenzt `createMission(input)` (String oder
   `{ goal }`) -> `POST /api/missions`, Body `{ goal }`, 2xx ohne echte
   Mission-ID -> `invalid_response` (Status 201).
3. Darstellung: `factory/app/App.jsx` (Tabs Quests, **Missionen**, Figuren,
   Beute; SSE-Lebenszyklus), `MissionsView.jsx` (Missionsformular, Liste,
   Fehler-/Erfolgsfeedback), `views.jsx` (`QuestsView`, `FiguresView`,
   `LootView`), `cast.mjs` (fuenf Figuren auf echte Rollen), `style.css`,
   `main.jsx`, `index.html`.
4. Eingabe: `POST /api/jobs` fuer neue Quests, `POST /api/missions` fuer neue
   Missionen, `POST /api/deliverables/:id/apply` fuer die Anwendung einer
   Lieferung in das getrennte Zielverzeichnis. Kein optimistischer Erfolg:
   die Anzeige folgt der Antwort, dem Ereignisstrom und dem anschliessenden
   Snapshot-Abgleich. Eine 201-Antwort ohne echte Mission-ID ist ein Fehler;
   Fehler (400 `bad_request`, 401 `unauthorized`, 409 `mission_exists`, 413,
   500, Netzwerk, ungueltige Antwort) erscheinen als sichtbare Meldung mit
   Code und/oder Status (je nach Fehler; `invalid_response` ohne Status),
   die Eingabe bleibt stehen.

## Build und Dev-Betrieb

- `vite.config.js` hat als Root `factory/app`, baut nach `factory/ui-dist/`
  (gitignored) und proxyt im Dev-Betrieb `/api` auf `FACTORY_DEV_API`
  (Default `http://127.0.0.1:7717`, `changeOrigin: false`).
- `npm run build:ui` baut das Bundle; der Daemon liefert es auf `/` aus.
- `npm run dev:ui` startet den Vite-Dev-Server gegen den laufenden Daemon.
- Der Live-Strom nutzt bewusst `fetch` statt `EventSource`, damit der
  Token-Header mitgeht. Die UI liest das Token aus `?token=` oder
  `localStorage`; die API akzeptiert nie einen Query-Token. Die URL wird
  derzeit nicht bereinigt (`?token=` bleibt offen).
- `npm run e2e:browser` startet die drei echten Browser-Abnahmen
  (`devtools/e2e/missions-browser.mjs`, `missions-errors-browser.mjs`,
  `beute-browser.mjs`) gegen je einen lokalen Server auf Port 0 mit Token
  und Fake-LLM; `devtools/e2e/chromium-env.mjs` ergaenzt lokale
  Chromium-Bibliotheken nur, wenn sie entpackt bereitliegen, sonst gilt die
  normale Playwright-Umgebung. Chromium und Systemlibs sind Umgebungs-Cache,
  nicht Teil des Repos (`npx playwright install chromium`, ggf. Systemlibs);
  ohne Browser schlagen die Skripte ehrlich fehl (kein Skip, kein `|| true`).
  Sieben echte P0-3-Screenshots liegen gitignored unter
  `.freebuff/context/browser-*.png`.

## Reducer-Regeln (eine Wahrheit)

- Jedes Ereignis zaehlt nur mit der naechsten Sequenznummer (`lastSeq + 1`).
  Duplikate (`seq <= lastSeq`) aendern nichts, Luecken setzen
  `needsResync` und loesen einen frischen Snapshot aus; unbekannte Ereignisse
  werden gezaehlt (`skipped`), nicht geraten.
- Job-Zustaende kommen aus `payload.state` des Ereignisses, mit Fallback:
  `job.assigned` → `queued`, `job.started` → `running`,
  `job.completed` → `complete`, `job.waiting` → `partial`,
  `job.blocked` → `blocked`, `job.failed` → `failed`. `completed` oder
  `waiting` sind keine echten Zustandswerte der Runtime; das tote Label
  `completed` samt `.state-completed` ist entfernt. Der Ereigniskatalog
  (`factory/core/events.mjs`) hat 13 echte Typen; tote Typen
  (`message.delivered`, `message.answered`, `skill.fused`) sind entfernt
  (`tests/ui/cleanup.test.mjs` bewacht die UI-Reste).
- `delivery.created` und `delivery.applied` pflegen die Beute-Huellen;
  `delivery.applied` setzt `applied`, `appliedAt` und `appliedTo` aus dem
  Payload (`target` als Rueckfall). Weil die Ereignisse nur einen Teil der
  Details tragen, stoesst `needsSnapshotRefresh` (u.a. fuer `delivery.created`,
  `delivery.applied`, `job.completed`, `job.waiting`, `job.blocked`,
  `job.failed`) einen Snapshot-Abgleich an. So erscheinen Bericht, Tests,
  Risiken, Patch, Dateien und das persistierte `applied` ohne Seitenreload.
- `applySnapshot` uebernimmt `snapshot.missions` vollstaendig und
  normalisiert: gueltige String-ID (getrimmt), Duplikate nach Trim verworfen
  (erster gewinnt), `goal`/`stage`/`state` getrimmt, `stageIndex` Integer >= 0
  sonst `null`, `jobIds` nur nichtleere Strings, `createdAt`/`updatedAt`
  Integer sonst `null`, `state`-Fallback `unbekannt`; fehlendes/falsches
  `missions` ergibt `[]`. `listMissions(state)` liefert eine Kopie.
- `job.assigned` steht in `MISSION_REFRESH_EVENTS` und loest zusammen mit den
  bestehenden Typen `needsSnapshotRefresh` aus. Der bestehende SSE-Pfad laedt
  danach einmal den Snapshot; nach erfolgreichem POST ruft `App.jsx` einmal
  `refreshSnapshot()`. Kein Polling, keine Timer.
- `applyReady` kommt aus `snapshot.apply.ready` (Default `true`, solange der
  Snapshot das Feld nicht liefert). Der Snapshot uebernimmt `applied`,
  `appliedAt` und `appliedTo` je Deliverable; nach einem Resync oder Reload
  bleibt eine angewendete Beute deaktiviert.
- `skill.learned`, `skill.upgraded` und `progression.level_up` aktualisieren
  die Figuren aus echten XP-/Level-Werten. Rollen-Level in der UI:
  `1 + floor(Gesamt-XP / 100)`; Skill-Level aus den gespeicherten Werten.
- Es gibt kein Polling und keine Timer-Abfrage. Der einzige regulaere
  Netzverkehr sind Snapshot, SSE und die vom Nutzer ausgeloesten Aktionen.

## Ehrlichkeits-Regeln (pruefbar)

- Keine erfundenen Agenten, Jobs, XP, Drops oder Prozente. Was der Snapshot
  nicht liefert, ist leer oder heisst „unbekannt“.
- Beute zeigt nur Felder der echten Lieferung (`factory/delivery`):
  `summary`, `files`, `patch`, `report.tests` (Name, Status, Evidence),
  `risks`, `nextActions`, `status` sowie die persistierten Anwendungsfelder
  `applied`, `appliedAt`, `appliedTo`. Der Status `complete` verlangt
  serverseitig Patch und bestandenen Test.
- Erfahrung nur aus geprueften Ergebnissen (`factory/skills/progression.mjs`):
  `complete` 10 XP, `complete_with_warnings` 6, `partial` 2, sonst 0.
- Der Anwenden-Knopf ruft den echten Endpunkt und zeigt die echte Antwort
  oder den Fehler. Die strikte Anwendung prueft den Kontext gegen das
  getrennte Zielverzeichnis (`FACTORY_APPLY_DIR`, Default
  `.factory/targets/default`, gitignored); der Agenten-Workspace wird beim
  Anwenden nie veraendert. Fehlercodes: `deliverable_missing` (404),
  `already_applied`, `apply_target_missing`, `apply_target_invalid` (Ziel
  gleich/verschachtelt mit dem Workspace) und `apply_failed` (Kontext- oder
  Schreibfehler) jeweils mit 409. Ein Ziel in/ausserhalb des Workspace wird
  abgelehnt; der Pfad kommt nur aus Konfiguration/Umgebung, nie aus dem
  Request.
- `applied`, `appliedAt` und `appliedTo` werden serverseitig im
  Job-Deliverable persistiert und ueber Snapshot, `/api/deliverables` und
  `/api/jobs/:id/deliverable` geliefert; `delivery.applied` enthaelt
  `deliveryId`, `appliedAt` und `target`. Bei `applied === true` oder
  `applyReady === false` ist der Knopf deaktiviert und zeigt „Angewendet“
  bzw. „Ziel fehlt“; Ziel und Zeit stehen dezent an der Beute.
- Missionskarten zeigen nur echte MissionView-/Job-Daten: Ziel,
  Zustands-Badge, `Stufe X/7 · stage`, Fortschrittsbalken aus `stageIndex`
  (0–6), Anzeige `stageIndex + 1` von 7 (`aria-valuenow` 0–7), und
  Job-Chips aus `jobIds`/`jobs`; unbekannte Jobs bleiben
  `unbekannt`, fehlende Stufe bleibt `Stufe unbekannt`. Keine erfundenen XP,
  Prozente oder Zeitstempel.
- Missionsfehler nennen Code und/oder Status und behaupten nie einen Erfolg; eine
  201-Antwort ohne Mission-ID ist `invalid_response`. Missionen erzeugen keine
  eigenen `mission.*`-Events; der erste Stufen-Job loggt `job.assigned`, der
  Snapshot traegt die MissionView.
- Die Browser-Abnahme nutzt Testdaten (In-Memory-Store, Fake-LLM) in
  Headless-Chromium; sie belegt die gerenderten Ablaeufe, aber keinen echten
  Provider-Key, keine Owner-/Mandantentrennung, keinen manuellen Blick in
  anderen Browsern und keine komplette Mission ueber alle sieben Stufen
  (beobachtet bis `Stufe 2/7`). Der 409-Fall wird im E2E-Setup per injiziertem
  `mission_exists` ausgeloest, weil normale Starts eindeutige IDs erzeugen.
  Der App-Untertitel nennt weiterhin nur „Quests, Figuren, Beute“.

## Beweis (ehrlich)

```bash
node tests/run.mjs --scope ui   # 5 Dateien, 52 Faelle inkl. missions.test.mjs (13), cleanup.test.mjs (2)
npm run build:ui                # 23 Module, Bundle-Syntax
npm run e2e:browser             # 3 echte Chromium-Abnahmen (Fake-LLM, lokaler Server)
```

Die Node-Tests decken Reducer, API-Client, Missionslogik, SSE-Parser und
Cleanup-Regeln ohne DOM ab; `tests/ui/missions.test.mjs` prueft Snapshot-
`missions`, `job.assigned`-Refresh, POST-Body/Token, Validierung 1–4000,
Fehler-/Auth-Meldungen und ungueltige Antworten; `tests/ui/cleanup.test.mjs`
wacht ueber entfernte tote Zustandsreste. Das Anwenden auf ein getrenntes Ziel
ist in API- und Runtime-Tests belegt. `npm run e2e:browser` rendert und klickt
die gebaute Oberflaeche in Headless-Chromium: Missions-UI (41 Checks, u. a.
Start, `job.assigned`-Refresh ohne Reload, Reload-Persistenz), Fehlerfaelle
(ungueltige Eingabe, 401, 409; 3 Fluesse) und Beute/Anwenden (20 Checks inkl.
Zieldatei und Reload) liefen Exit 0 mit 0 unerwarteten Konsole-/Pageerrors;
sieben echte P0-3-Screenshots liegen gitignored unter
`.freebuff/context/browser-*.png`. `build:ui` allein bleibt kein DOM-Beleg.
Offen bleiben echter Provider-Lauf, manueller Blick ausserhalb Headless,
`?token=`-Bereinigung und Owner-/Mandantentrennung; der gesamte Lauf ist mit
Testdaten belegt, nicht mit echten Provider-Keys.

## Verbote

Zweite Wahrheit oder paralleles UI-System; Polling als Ersatz fuer SSE;
Fake-Daten, Fake-Missionen, Fake-Prozente, Fake-XP, Fake-Drops; erfundene
Gacha- oder Fusions-Mechaniken ohne Runtime-Quelle; Freigabe-Tore, die Arbeit
blockieren; tote Knoepfe ohne Fehleranzeige; optimistischer Erfolg bei
Missionsfehlern; zweite Skill-Struktur oder paralleler Missions-Endpunkt;
kein stiller Browser-Skip, kein `|| true` in E2E-Laeufen, kein `build:ui`
als DOM-Beleg und keine Browser-/Screenshot-Behauptung ohne echten Lauf.
