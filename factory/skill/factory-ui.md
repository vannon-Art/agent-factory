# Factory-UI: Ereignis-Projektion der Live-RPG-Buehne

Bauen und pruefen der Agent-Factory-Oberflaeche unter `factory/app/`.
Die UI ist eine Projektion aus Snapshot und Ereignisstrom der Runtime;
sie erfindet keine Quest-, XP- oder Beute-Werte.

## Schichten (real im Baum)

1. Quellen: `GET /api/snapshot` (Basis: Jobs, Deliverables mit `applied`,
   `appliedAt`, `appliedTo`, Fortschritt, `apply: { ready }`, `lastSeq` und
   `missions`) und `GET /api/events/stream?after=<lastSeq>` (SSE mit Replay,
   Live-Teil und Ping alle 15 s). Weitere echte Endpunkte: `POST /api/jobs`,
   `GET /api/jobs/:id`, `GET /api/jobs/:id/deliverable`, `GET /api/deliverables`,
   `POST /api/deliverables/:id/apply`, `GET /api/skills`, `GET /api/agents`,
   `GET /api/missions`, `POST /api/missions`, `GET /api/missions/:id`.
   Die Missionsendpunkte und `snapshot.missions` existieren; Missionen laufen
   in der Runtime (`submitMission`). In `factory/app/` gibt es weiterhin
   keinen Missionsbereich, keinen Startknopf und keinen Missions-Refresh
   (`job.assigned` fehlt in `SNAPSHOT_REFRESH_EVENTS`); die Missions-UI ist
   der naechste Slice und darf nicht vorgetaeuscht werden.
2. Datenschicht (ohne DOM testbar): `factory/app/client/store.mjs` ist der
   reine Reducer (`applySnapshot`, `applyEvent`, `setConnected`,
   `needsSnapshotRefresh`), `client/sse.mjs` der SSE-Parser und
   `client/api.mjs` der HTTP-Client, der das Token als
   `Authorization: Bearer` sendet (der Server akzeptiert zusaetzlich
   `x-factory-token`; Query-Token nie).
3. Darstellung: `factory/app/App.jsx` (Tabs Quests, Figuren, Beute;
   SSE-Lebenszyklus), `views.jsx` (`QuestsView`, `FiguresView`, `LootView`),
   `cast.mjs` (fuenf Figuren auf echte Rollen), `style.css`, `main.jsx`,
   `index.html`.
4. Eingabe: `POST /api/jobs` fuer neue Quests, `POST /api/deliverables/:id/apply`
   fuer die Anwendung einer Lieferung in das getrennte Zielverzeichnis. Kein
   optimistischer Erfolg: die Anzeige folgt der Antwort, dem Ereignisstrom und
   dem anschliessenden Snapshot-Abgleich.

## Build und Dev-Betrieb

- `vite.config.js` hat als Root `factory/app`, baut nach `factory/ui-dist/`
  (gitignored) und proxyt im Dev-Betrieb `/api` auf `FACTORY_DEV_API`
  (Default `http://127.0.0.1:7717`, `changeOrigin: false`).
- `npm run build:ui` baut das Bundle; der Daemon liefert es auf `/` aus.
- `npm run dev:ui` startet den Vite-Dev-Server gegen den laufenden Daemon.
- Der Live-Strom nutzt bewusst `fetch` statt `EventSource`, damit der
  Token-Header mitgeht. Die UI liest das Token aus `?token=` oder
  `localStorage`; die API akzeptiert nie einen Query-Token.

## Reducer-Regeln (eine Wahrheit)

- Jedes Ereignis zaehlt nur mit der naechsten Sequenznummer (`lastSeq + 1`).
  Duplikate (`seq <= lastSeq`) aendern nichts, Luecken setzen
  `needsResync` und loesen einen frischen Snapshot aus; unbekannte Ereignisse
  werden gezaehlt (`skipped`), nicht geraten.
- Job-Zustaende kommen aus `payload.state` des Ereignisses, mit Fallback:
  `job.assigned` → `queued`, `job.started` → `running`,
  `job.completed` → `complete`, `job.waiting` → `partial`,
  `job.blocked` → `blocked`, `job.failed` → `failed`. `completed` oder
  `waiting` sind keine echten Zustandswerte der Runtime.
- `delivery.created` und `delivery.applied` pflegen die Beute-Huellen;
  `delivery.applied` setzt `applied`, `appliedAt` und `appliedTo` aus dem
  Payload (`target` als Rueckfall). Weil die Ereignisse nur einen Teil der
  Details tragen, stoesst `needsSnapshotRefresh` (u.a. fuer `delivery.created`,
  `delivery.applied`, `job.completed`, `job.waiting`, `job.blocked`,
  `job.failed`) einen Snapshot-Abgleich an. So erscheinen Bericht, Tests,
  Risiken, Patch, Dateien und das persistierte `applied` ohne Seitenreload.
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
  `factory/targets/default`, gitignored); der Agenten-Workspace wird beim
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

## Beweis (ehrlich)

```bash
node tests/run.mjs --scope ui   # Reducer, API-Client, SSE-Parser in Node
npm run build:ui                # Bundle-Syntax und Build, kein visueller Beweis
```

Die Node-Tests decken Reducer, Client und Parser ohne DOM ab; das Anwenden
auf ein getrenntes Ziel ist in API- und Runtime-Tests belegt. Ein
Browser-Klicklauf (Tabs, Anwenden-Knopf, SSE im DOM) ist weiterhin nicht
automatisiert; `build:ui` allein ist kein Beleg fuer gerenderte Ansichten.
Wer die Oberflaeche abnimmt, oeffnet sie im Browser, prueft die Zustaende
gegen die echte Runtime und benennt Abweichungen.

## Verbote

Zweite Wahrheit oder paralleles UI-System; Polling als Ersatz fuer SSE;
Fake-Daten, Fake-Prozente, Fake-XP, Fake-Drops; erfundene Gacha- oder
Fusions-Mechaniken ohne Runtime-Quelle; Freigabe-Tore, die Arbeit
blockieren; tote Knoepfe ohne Fehleranzeige.
