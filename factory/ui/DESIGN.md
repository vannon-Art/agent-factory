# UI-Design — Ist-Stand

Stand: 2026-12-16. Diese Datei beschreibt die tatsächlich ausgelieferte
Oberfläche in `factory/web/neu/`, nicht den entfernten Leitstand. Die einzige
Oberfläche mountet `factory/web/main.jsx` → `NeuApp.jsx`; `factory/ui/l4-boot.js`
lädt `/ui-dist/l4-app.js` (im Dev-Server die Quellen). Verbindliche
Modulgrenzen: [`docs/UI-ARCHITECTURE.md`](../../docs/UI-ARCHITECTURE.md),
Runtime-Schnittstelle: [`docs/BUREAU-CONTRACT.md`](../../docs/BUREAU-CONTRACT.md).

## Grundsätze

- **Ein Scheduler.** `factory/ui/scheduler.js` ist die einzige Quelle für
  Ereignisklassen, Choreografien, Prioritäten, Posen, Effekte und
  Idle-Bewegung. `scheduler-engine.js` führt den Zustand. Komponenten timern
  keine Ereignisse selbst.
- **Nur echte Ereignisse.** Jede Animation braucht einen Runtime-Beleg aus
  `events.mjs`. Erfundene Kommentare, XP, Pings oder Relationen gibt es nicht.
- **Status nie nur Farbe.** Jede Figur trägt Symbol, Wort und Farbe; der
  Zustand ist auch als Text in Legende, Auftragsleiste und `aria-label` da.
- **Asset-Fallback statt Platzhalter.** Zustandsbilder und Effekt-PNGs kommen
  aus dem zentralen Cache (`assets.js`). Fehlt ein Bild oder fehlt die
  Bindung, fällt die Bühne auf Büste/Porträt bzw. CSS-Fallback zurück.
  Prototyp-Bilder werden nur nach dokumentierter Eigentümer-Entscheidung
  gezeigt (Jenova, siehe `ASSET-CREDITS.md`).
- **Reduced Motion und Low Power** ändern nur die Darstellung. Zustände,
  Texte und Bedienbarkeit bleiben vollständig.

## Datenweg

```
/api/status, /api/progression, Job-Akten, Chat-Zeilen
        │
        ▼
api.js (SSE, gebündelter Tick, req) ──► NeuApp.jsx (messages, jobs, level, settings)
        │
        ▼
events.mjs (createFeed, deriveEvents, messageEvents, fusionEvent, agentStates)
        │  nur echte Änderungen, stabile IDs, Baseline schweigt
        ▼
use-stage-scheduler.js ──► scheduler.ingest / reconcile / setEnvironment
        │                         │
        │                         ▼
        │               scheduler.js + scheduler-engine.js
        │                         │ Snapshot (version, active)
        ▼                         ▼
Ton/Haptik             use-scheduler.js (useSyncExternalStore)
                                  │
                  ┌───────────────┼────────────────┐
                  ▼               ▼                ▼
            Scene.jsx        StageCanvas.jsx    Fusion.jsx
          FxLayer/StageBubbles  stage-runtime.mjs  pushFusion
                                  │
                                  ▼
                        stage-draw.mjs (Canvas 2D)
```

| Modul | Aufgabe |
|---|---|
| `factory/ui/scheduler.js` | Reine Daten: 28 `EVENT_CLASSES`, `CHOREOGRAPHIES` (Schrittlisten), `PRIORITIES`, `EVENT_BEHAVIOUR`, `STATE_POSE`, `CHAT_TO_STAGE_MS`, `IDLE_MOTION`, `UNDELIVERED_EVENTS`; reine Helfer `stepTiming`, `priorityForClass`, `classForKind`, `choreographyFor`; `createUiScheduler` reicht Klassen/Verhalten an die Engine. |
| `factory/ui/scheduler-engine.js` | Zustandsbehafteter Kern: Dedup (`seen`, max. 512 IDs), `lastAt` je Ziel gegen veraltete Ereignisse, aktive/abgeschlossene Records (max. 1024), Timer, Abbruch (`superseded`, `state_change`, `state_changed`, `state_missing`, `replaced`, `reduced_motion`, `manual`, `cleared`, `disposed`), `reconcile`, `setEnvironment`, `visualFor`, `getRecord`, `getSnapshot`, `getStats` (Zähler `played`, `coalesced`, `dropped`), `cancel`, `cancelTarget`, `clear`, `subscribe`, `dispose`. Verändert nie Runtime-Daten oder übergebene Ereignisse. |
| `factory/web/neu/events.mjs` | Ereignis-Katalog: `createFeed`, `deriveEvents`, `messageEvents`, `fusionEvent`, `agentStates`, `visualGroup`, `fusedId`; Kompatibilitätsfunktionen `jobEvents`, `battleEvents`, `levelEvent`; re-exportiert `UNDELIVERED_EVENTS`. |
| `factory/web/neu/use-scheduler.js` | Legt den Scheduler einmal an, setzt Umgebung (`reduced`, `lowPower`), abonniert den Snapshot über `useSyncExternalStore`. |
| `factory/web/neu/use-stage-scheduler.js` | Speist aus Status/Progression/Level/Nachrichten ein, ruft `reconcile(agentStates(status))`, spielt Ton/Vibration nur für akzeptierte Ereignisse, liefert `pushFusion`. |
| `factory/web/neu/assets.js` | Zentraler Bild-Cache: `stateAsset(role, pose)` für die vier Kern-Personas über `avatarPersonaFor` und für Jenova über `poolIdFor(role) === 'jenova'` (`work` → `active`), `fxAsset(kind)`, `imageReady`, `assetFailed`. |
| `factory/web/neu/portraits.js` | Bildvorrat: `portraitCache` (Büsten), `emotionCache` (emotionale Büsten der vier Kern-Personas, sonst Porträt), `figureCache` (Ganzkörper-Cuts; Jenova über `JENOVA_POSE` an `state-jenova-*-cut.png`). Keine erfundenen Bilder. |
| `factory/web/neu/FxLayer.jsx` | Effekt-PNGs (`fx-sparks.png`, `fx-neon-bloom.png`) nur für aktive Records mit `fx`; CSS-Punkte-Fallback bei Ladefehler; bei Reduced/Low Power aus. |
| `factory/web/neu/StageBubbles.jsx` | DOM-Sprechblasen aus aktiven Records mit `bubble` und Text; höchstens zwei, sortiert nach Priorität und Alter. |
| `factory/web/neu/stage-runtime.mjs` | Canvas-Brücke: liest Snapshot nur bei neuer Version, spawnt Partikel/Pakete einmal je Ereignis-ID (`spawns`, max. 64), liefert `visualsFor(graph)` je Figur. |
| `factory/web/neu/stage-graph.mjs` | 2,5D-Graph: Figuren (Kappe 8), letzte 5 Aufträge, Gilden je Team; Kanten `assignment` und `delegation`; deterministische Positionen; `syncTargets` hält bestehende Knoten am Ist-Ort und setzt die neue Layoutposition als Ziel (bei `snap` sofort). |
| `factory/web/neu/stage-draw.mjs` | Zeichnet Kanten (Delegation gestrichelt), Knoten mit Zustandsbild, Pakete, Partikel; liest Posen aus `STATE_POSE` und Scheduler-`visual`, Reaktionen (Done-Pop, Failed-Flackern, Glow) nur aus `progress < 1`; keine Canvas-Sprechblasen mehr. |
| `factory/web/neu/Scene.jsx` | Komposition der Bühne, Legende, Auswahl (inkl. synchronisierter externer Job-Auswahl aus `NeuApp`), Quest-Streifen, `VnLeiste`, `FxLayer`, `StageBubbles`, `StageCanvas`; Scanlines/Bloom nur aus aktiven `skill.fused`- bzw. `skill.upgraded`/`progression.level_up`-Records. |
| `factory/web/neu/StageCanvas.jsx` | Canvas 2D: Raumplatte, Parallax, Kamera-Feder; meldet Klicks an `Scene` (Auswahl besitzt `Scene`); RAF nur sichtbar; keine Ereignis-Timer. |
| `factory/web/neu/VnLeiste.jsx` | Visual-Novel-Leiste; eigene Lese-Rotation (`readingMs`/`durationMs`) ist **keine** Scheduler-Choreografie und stoppt bei Reduced Motion. |
| `factory/web/neu/Fusion.jsx` | Fusion ruft die API; erst die erfolgreiche Antwort erzeugt `skill.fused` über `onFused`/`pushFusion`. Kein 260-ms-Komponenten-Timer mehr. |

## Scheduler-Vertrag

### Klassen und Choreografien

`EVENT_CLASSES` umfasst 28 Klassen (Contract). Der aktuelle Scheduler-Engine-
Lebenszyklus nutzt je Klasse die **erste Stufe** der Choreografie als Dauer
für Einmal-Records; die mehrstufigen Schrittlisten sind Vertragsdaten und
werden derzeit nicht als Timeline abgespielt. `stepTiming` liefert Dauer und
Verzögerung einer Stufe für reduzierte/kompakte/überlastete Darstellung.

Prioritäten: `critical` 5, `completed` 4, `communication` 3, `status` 2,
`ambient` 1. Zugeordnet: `job.failed`, `job.blocked`, `capability.denied` →
critical; `job.completed`, `progression.level_up`, `skill.fused` → completed;
`message.*`, `agent.message.received`, `job.accepted`, `job.delegated`,
`job.assigned`, `job.started`, `job.waiting` → communication;
`ambient.decor` → ambient; alles andere (u. a. `skill.activated`,
`skill.learned`, `skill.upgraded`) → status.

### Tatsächlich gelieferte Ereignisse

Nur diese Klassen haben in `events.mjs` einen Erzeuger. Dauer ist die Dauer
des Einmal-Records; `while-state` hat keine feste Dauer und lebt, solange der
Runtime-Zustand gilt.

| Klasse | Auslöser | motion / repeat | Dauer | Pose | whenState | FX | Bubble |
|---|---|---|---|---|---|---:|---|
| `job.assigned` | Job-Zustand wechselt auf `queued` (auch neuer Job nach Baseline) | assigned / once | 480 ms | – | – | – | – |
| `job.started` | Zustand `claimed` oder `running` | work / while-state | Zustand | work | `laeuft` | – | – |
| `job.waiting` | Zustand `waiting` | waiting / while-state | Zustand | waiting | `wartet` | – | – |
| `job.blocked` | Zustand `blocked` | blocked / once | 380 ms | failed | `blockiert` | – | – |
| `job.completed` | Zustand `complete` oder `done` | done / once | 620 ms | done | `fertig` | sparks `#6ef7c8` | – |
| `job.failed` | Zustand `failed` | failed / once | 420 ms | failed | `fehler` | sparks `#ff6961` | – |
| `agent.message.received` | echte Chat-Zeile mit Prefix `done-`/`bad-`/`imp-`, Rolle, nicht `mine`, kein Platzhalter | talk / once | 1500 ms | talk | – | – | Text |
| `skill.activated` | neuer Eintrag in `recentActivations` (nach Baseline) | skill / once | 480 ms | – | – | – | – |
| `skill.learned` | Progression-Impuls `action: learned` | learn / once | 420 ms | done | – | – | – |
| `skill.upgraded` | Progression-Impuls `action: upgraded` | upgrade / once | 560 ms | done | – | neon `#ffd166` | – |
| `skill.fused` | erfolgreiche Fusion (API-Antwort `ok !== false` mit Skill) oder Impuls `action: fused`; beide teilen dieselbe ID | fused / once | 560 ms | done | – | sparks `#c29bff` | – |
| `progression.level_up` | `swarm.avgLevel` steigt (nur Zahl, Baseline schweigt) | level / once | 780 ms | done | – | neon `#ffd166` | – |

`STATE_POSE`: `laeuft → work`, `wartet → waiting`, `blockiert/fehler → failed`,
`fertig/idle/sonstig/abgebrochen → idle`.

### Bewusste, endgültige Entscheidung: `relation.confirmed`

`relation.confirmed` bleibt **ohne Animation, endgültig**. Die Runtime liefert
das Ereignis nicht an die Oberfläche: der Status enthält keinen
Relationseintrag, und die Bühne ruft `/api/relation` nicht ab. Eine Animation
wäre erfunden.
Die Klasse steht als Vertrag in `EVENT_CLASSES`, `UNDELIVERED_EVENTS` in
`factory/ui/scheduler.js` ist die einzige Referenz. `scheduler-engine.js`
lehnt sie in `ingest` immer ab (`undelivered`), `events.mjs` erzeugt sie nie
und re-exportiert nur die Liste. Die Agenten-Karte zeigt belegte
Beziehungsdaten aus `/api/relation` auf Klick als Text; das ist kein Ereignis
und keine Animation.

### Weitere Contract-Klassen ohne Erzeuger

`job.accepted`, `job.delegated`, `message.delivered`, `message.seen`,
`message.answered`, `mission.stage`, `routing.fallback`, `release.gate`,
`stage.timing`, `capability.resolved`, `capability.denied`,
`handoff.prepared`, `validation`, `status.change`, `ambient.decor` sind
definierte Klassen mit Choreografie/Priorität, haben aber in `events.mjs`
derzeit keinen Erzeuger und laufen daher nie von selbst. Ein erfundenes
`class` wird von der Engine abgelehnt; nur wenn kein `class` gesetzt ist,
bildet `classForKind` lokale Kinds (`start`, `done`, …) ab.

## Was Animation auslöst — und was bewusst nicht

**Löst aus:**

- Zustandswechsel in `status.jobs[]` nach dem ersten vollständigen Snapshot:
  `queued → job.assigned`, `claimed/running → job.started`,
  `waiting → job.waiting`, `blocked → job.blocked`,
  `complete/done → job.completed`, `failed → job.failed`.
- Neue Progression-Einträge nach Baseline: `learned`/`upgraded`/`fused`
  (Impulse), `recentActivations` (Skill-Aktivierung), steigendes Level.
- Erfolgreiche Fusion aus der direkten API-Antwort (einmal, auch wenn der
  Progression-Impuls später dieselbe ID liefert).
- Echte Chat-Zeilen mit Prefix `done-`/`bad-`/`imp-`, Rolle, nicht `mine`,
  Text nicht der Platzhalter „Fertig. Zusammenfassung liegt nicht vor.“
- Echter Layoutwechsel bestehender Figuren: gedämpfte Feder (kein eigenes
  Walk-Event).
- Reale Ton-/Haptikausgabe nur für akzeptierte Scheduler-Ereignisse.

**Löst bewusst nicht aus:**

- Erster Snapshot nach dem Laden/Reload (Jobs, Progression, Level,
  Nachrichten) — Baseline-Schweigen.
- Unveränderte Status-/Daten-Ticks (SSE-Nachladen), Re-Render, erneutes
  Öffnen einer Ansicht, erneutes Laden bereits gesehener IDs.
- `cancelled`, `complete_with_errors`, `retired` — weder Done noch Failed;
  `cancelled` ist in `visualGroup` `abgebrochen`, `complete_with_errors`
  `sonstig`.
- Progression-Impuls `xp` oder andere unbekannte Aktionen.
- Chat-Zeilen `ask-`, `accept-`, `start-`, lokale UI-Zeilen, Zeilen ohne
  Rolle, leere Texte und Platzhalter ohne Zusammenfassung. `ask-` ist keine
  Nachricht; der Wartestatus steht als Zustand in der Leiste.
- Pings: `status.pings` liefert die API nicht; es gibt keinen Ping-Zustand.
- `relation.confirmed` (siehe oben, endgültig) und alle Contract-Klassen
  ohne Erzeuger.
- Zufällige Spaziergänge oder Dauer-Dekor-Ereignisse.
- Die VN-Lese-Rotation ist ein Lesetimer der Leiste, kein Scheduler-Ereignis.

## Baseline-Schweigen nach Reload

`createFeed()` startet mit `{ jobs: null, progression: null, messages: null,
level: null }` in einem Ref pro Seitenaufruf (nicht in `localStorage`).

1. **Jobs:** Der erste nicht-null Status setzt `feed.jobs` als Map
   `id → Zustand` und liefert keine Ereignisse. `NeuApp` reicht `jobs` erst
   weiter, wenn Status `s` geladen ist; `null` seedet keine Baseline.
2. **Progression:** Der erste Snapshot von `recentImpulses` und
   `recentActivations` wird nur gemerkt. `NeuApp` reicht Nachrichten erst
   weiter, wenn Status **und** Progression (oder Progression-Fehler) da sind,
   damit ein früher Teil-Snapshot alte Impulse nicht später zu Blasen macht.
3. **Level:** Der erste endliche Wert aus `swarm.avgLevel` wird gemerkt; erst
   ein größerer Wert erzeugt `progression.level_up`.
4. **Nachrichten:** Der erste `messageEvents`-Aufruf merkt echte Texte in
   `feed.messages`; Platzhalter werden **nicht** gemerkt, damit die echte
   Zusammenfassung nach Laden der Job-Akte genau einmal erscheint, während
   ein Reload mit vorhandenem echtem Text still bleibt.
5. **Scheduler:** `seen` (max. 512 IDs) verhindert jede zweite Animation
   derselben ID, auch nach erneutem `ingest`. `lastAt` je Ziel verwirft
   veraltete Ereignisse. `reconcile(agentStates(status))` bricht laufende
   Records ab, deren `whenState` nicht mehr zur Runtime passt.

## Reduced Motion und Low Power

**Reduced Motion** ist `effectiveReduced(settings, systemReduced)`: System-
`prefers-reduced-motion` oder die Einstellung in `Settings.jsx`.

- Laufende Nicht-Bubble-Records werden mit `reduced_motion` abgebrochen;
  laufende Sprechblasen werden auf `motion: 'static'` gesetzt und bleiben als
  Text bis zu ihrem Ablauf (max. 1500 ms) sichtbar.
- Neue Einmal-Ereignisse werden nur als `instant` verbucht: kein Record, keine
  Dauer, kein `visualFor`, kein FX, keine Partikel. Der Zustand kommt sofort
  aus der Runtime (Legende, Bild, Text).
- `while-state`-Zustände bleiben als Zustand bis zum Runtime-Wechsel, aber
  `visualFor` liefert dafür `null`; die Bühne zeigt das Zustandsbild aus
  `STATE_POSE` ohne Bewegung.
- Canvas: `syncTargets(..., { snap: true })` setzt Layoutwechsel sofort;
  kein Bob, keine Atmung, kein Shake, kein Tick-Ring, kein Ankunftspuls,
  keine Partikel/Pakete. `FxLayer` ist aus; Scanlines/Bloom entstehen nicht,
  weil keine bewegten Einmal-Records aktiv sind.
- DOM: `FxLayer` gibt `null` zurück; `.n-scene.enter` wird nicht gesetzt;
  `window.scrollTo` nutzt `auto`; VN-Lese-Rotation steht; CSS
  `prefers-reduced-motion` schaltet Kartenanimationen und FX-Bilder ab.
- Status, Symbole, Wörter, Legende, Chat und Bedienung bleiben unverändert.

**Low Power** misst `usePerformanceGuard`: 40 Frames nach Szenenstart; unter
45 fps wird `lowPower` einmalig `true`.

- Scheduler: `fx` wird bei neuen Records nicht gesetzt und bei laufenden
  entfernt (`setEnvironment`); Dauer und Ablauf bleiben wie definiert.
- `FxLayer` ist aus; `.is-low-power` blendet Dust, Scanlines, Bloom und
  FX-Bilder aus.
- Canvas: DPR-Deckel 1,5 statt 2; kein Bob/Atmung, keine Partikel/Pakete;
  Posen, Statusbilder, Glow/Pop-Auslöser und Kanten bleiben lesbar.
- Keine zusätzlichen API-Abfragen pro Frame; Funktion und Zustand bleiben
  vollständig.

## Sichtbarkeits- und Performance-Regeln

- **React-Renders nur an Ereignis-/Ablaufgrenzen:** `useSyncExternalStore`
  abonniert den Scheduler-Snapshot; die Engine erhöht `version` nur bei
  `ingest`, Ablauf, Abbruch, Umgebungswechsel, nicht pro Frame.
- **Canvas:** RAF zeichnet nur, wenn `document.hidden` falsch und der Canvas
  per `IntersectionObserver` (Schwelle 0,01) sichtbar ist. `ResizeObserver`
  setzt die Größe. Die Schleife liest den Scheduler-Snapshot nur bei neuer
  `version`; `visualsFor` liefert je Figur die aktive Pose. Partikel/Pakete
  entstehen einmalig je Ereignis-ID (`spawns`, max. 64 Einträge), nie pro
  Daten-Tick oder Frame.
- **Kein Tick pro Daten-Tick:** Der Tick-Ring startet nur, wenn `processScheduler`
  ein neues Ereignis gespawnt hat; nicht sichtbare Änderungen erzeugen keinen
  Tick. Ohne neues Ereignis bleibt das Bild ruhig.
- **Bilder:** `assets.js` lädt jedes Zustandsbild und Effekt-PNG genau einmal
  (`Image`-Cache, `decoding = 'async'`); Fehler werden gemerkt
  (`assetFailed`). `StageCanvas` lädt Porträts im Status-Effekt vor, nicht im
  Frame. `imageReady` prüft `complete && naturalWidth > 0`.
- **DOM-Effekte:** `FxLayer` zeigt nur aktive Records mit `fx`; `StageBubbles`
  höchstens zwei Blasen, sortiert nach Priorität und Startzeit. Statische
  Vignette/Dust sind dezente Flächen; Scanlines/Bloom nur ereignisgebunden
  für die Dauer des Records.
- **Keine neuen Datenquellen:** Animationen lösen keine API-Abfragen aus.
  Der Datenabruf bleibt in `api.js` (Mount-Ladung + gebündelter SSE-Tick mit
  Nachlauf, kein Intervall-Timer).

## Zustandsbilder und Assets

- `avatarPersonaFor(role)` in `factory/ui/cast.js` bindet die vier
  Kern-Personas mit Store-Lock und ihre Rollen-Aliasse:
  `orchestrator`/`legacy-shinon` → shinon, `main`/`legacy-vannon` → vannon,
  `editor`/`legacy-lhytaria` → lhytaria,
  `evil-twin`/`legacy-lillith` → lillith. Für alle anderen Rollen, auch
  Jenova, liefert `avatarPersonaFor` `null`.
- `stateAsset(role, pose)` in `assets.js` behandelt Jenova separat: Wenn
  `poolIdFor(role) === 'jenova'` gilt, kommt
  `/ui/state-jenova-<pose>-cut.png` mit `work` → `active`; vorhanden sind
  `active`, `waiting`, `review`, `failed`, `done` und `idle` (sechs Cuts).
  Sonst gilt die Bindung über `avatarPersonaFor`
  (`state-<persona>-<pose>-cut.png`). Für alle übrigen Rollen liefert
  `stateAsset` `null`; die Bühne zeichnet dort die Büste bzw. das Porträt aus
  `emotionCache`, kein geliehenes oder erfundenes Zustandsbild. Fehlt eine
  Jenova-Pose als Datei, greift derselbe Fallback.
- `portraits.js` nutzt für Karten und Figuren die passenden Bilder: die vier
  Kern-Personas über `emotionCache`/`figureCache` (Posen `review` bei
  `blockiert`, `done` bei `fertig`), Jenova in `figureSrc` über
  `state-jenova-*-cut.png` (`JENOVA_POSE`: `laeuft` → `active`,
  `wartet` → `waiting`, `blockiert` → `review`, `fehler` → `failed`,
  `fertig` → `done`, sonst `idle`), ihr rundes Porträt ist das
  Prototyp-Bild `agent-jenova.png`.
- Zustandsbilder der vier Kern-Personas: 36 Store-Dateien (neun Posen je
  Persona, Status `keep`). Jenovas sechs Zustands-Cuts stammen dagegen aus
  dem Schwester-Repo `vannon091118/agent-factory` (AGPLv3) und wurden am
  2026-12-15 auf Eigentümer-Entscheidung übernommen; sie sind kein
  Store-`keep`. Jenovas Prototyp-Porträt `agent-jenova.png` (Store-Prototyp
  `proto/proto-cast-jenova-stylefill.png`, Status `prototype`, kein
  Character-Lock) wird seit dem 2026-12-15 angezeigt; ein neutrales Glyph
  gibt es im UI-Pfad nicht. Herkunft und Status stehen in
  [`ASSET-CREDITS.md`](ASSET-CREDITS.md); `ASSET-SOURCES.json` ist die
  Referenz der Store-Importe.
- Effekt-PNGs: `fx-sparks.png` (Done, Failed, Fusion) und
  `fx-neon-bloom.png` (Upgrade, Level-Up); fehlende Effektarten liefern
  `null`. `FxLayer` fällt bei einem Bildfehler auf die zulässigen
  CSS-Punkte zurück, mit derselben Record-Dauer und -Farbe. Die Bühne
  zeichnet eine Figur ohne fertiges Bild weiter über den Porträt-Fallback;
  niemals ein leeres Bild.
- Store-Quelle bleibt `factory-assets` @
  `497a76c8a045113669d58f8278d0b2d52ccfbae1`; Details, Status und die
  zusätzlichen Cuts aus dem Schwester-Repo stehen in
  [`docs/BUREAU-CONTRACT.md`](../../docs/BUREAU-CONTRACT.md).

## Prüfung

`node factory/test/ui-scheduler.mjs` prüft Klassen, Choreografien, Timing,
Prioritäten, Engine-Lebenszyklus, Dedup, Baseline, Reduced/Low Power, den
endgültigen Ausschluss von `relation.confirmed`, Ereignis-Katalog, Graph,
Zustandsbild-/FX-Bindung und die Canvas-Brücke. Dazu: `portraits`,
`ui-bundle-fresh`, `ui-runtime-contract`, `loc-limit` und `npm run build:ui`.
Visuelle Abnahme nur mit echtem Runtime-Lauf und Screenshots; ein Build ist
kein visueller Beleg.
