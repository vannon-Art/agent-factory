# Bühnen-Vertrag (ehemals Büro 2.0)

Stand: 2026-12-16. UI-only. Keine Runtime-Änderung, keine neue Datenquelle.
Der Name bleibt aus historischen Gründen (Links, Agenten-Anweisungen); die
Bureau-Oberfläche selbst ist entfernt. Dieser Vertrag beschreibt den Eingang
der heutigen Bühne (`factory/web/neu/Scene.jsx` + `StageCanvas.jsx`), den
Scheduler (`factory/ui/scheduler.js` + `scheduler-engine.js`), die
Ereignisklassen, Baseline, Reduced Motion sowie Sichtbarkeits- und
Performance-Regeln.

## Eingang

Die Bühne liest dieselben Quellen wie der Rest der Oberfläche, über
`factory/web/neu/api.js`:

| Feld | Nutzung | Fehlt es |
|---|---|---|
| `status.agents[]` | jede Figur: `role`, Team, Zustand | Bühne bleibt leer, sagt es |
| `status.jobs[]` | Arbeit, Warten, Abschluss, Fehler je Rolle | Figur ruht (`idle`) |
| `status.missions.current` | laufender Auftrag | kein Fokus |
| `status.blockedMissions/Jobs` | Health, nicht Figur | keine Erfindung |
| `progression.recentImpulses[]` | `learned`/`upgraded`/`fused`-Impulse | keine Skill-Animation |
| `progression.recentActivations[]` | Skill-Aktivierungen | keine Aktivierungsanimation |
| `progression.swarm.avgLevel` | Level-Anstieg | unbekannt, nicht 0 |
| Job-Akte (`details`, `summary`) | echte Chat-Zeile, Platzhalter-Ersetzung | Platzhalter wird nicht gesprochen |
| Chat-Zeilen aus `messages` | nur `done-`/`bad-`/`imp-` mit Rolle | keine Blase |
| `board.threads` | offene Threads (Forum-Ansicht), VN-Quelle | kein Gespräch |
| `health` | Daemon-Verbindung und Port | Boot-Screen sagt es |
| `/api/relation?actorId=…` | nur Charakter-Karte auf Klick (Text) | „unbekannt“; **kein** Ereignis |

Was die API nicht liefert, bleibt `null` und wird als „unbekannt“ angezeigt.
Es gibt keine erfundenen Werte, Figuren, Pings oder Beziehungen. Auf der
Bühne steht, wer durch einen echten Job oder Agenten getragen wird
(`Scene.jsx`: laufende und wartende Aufträge zuerst, dann zuletzt fertige,
dann ruhende; Schlüssel ist der Personenname). `status.pings` liefert die API
nicht; es gibt keinen daraus abgeleiteten Gesprächszustand.

Verbindungszustände (`NeuApp.jsx`): `live` (Status geladen), `offline`
(Health-Fehler), `stumm` (noch keine Status-Antwort). Unbekannt bleibt als
Text sichtbar.

## Scheduler und Ereignisklassen

Der UI-Scheduler ist alleiniger Besitzer der Bühnenchoreografie:

- `factory/ui/scheduler.js` — reine Daten und reine Funktionen:
  `EVENT_CLASSES` (28 Klassen), `CHOREOGRAPHIES` (Schrittlisten),
  `PRIORITIES`, `EVENT_BEHAVIOUR`, `STATE_POSE`, `IDLE_MOTION`,
  `CHAT_TO_STAGE_MS = 1500`, `UNDELIVERED_EVENTS`, `stepTiming`,
  `priorityForClass`, `classForKind`, `choreographyFor`, `createUiScheduler`.
- `factory/ui/scheduler-engine.js` — zustandsbehafteter Kern: `ingest`,
  `reconcile`, `setEnvironment`, `visualFor`, `getRecord`, `getSnapshot`,
  `getStats` (Zähler `played`, `coalesced`, `dropped`), `cancel`,
  `cancelTarget`, `clear`, `subscribe`, `dispose`. Dedup über stabile
  Ereignis-IDs (`seen`, max. 512), `lastAt` je Ziel gegen veraltete
  Ereignisse, Record-Abbruch (`superseded`, `state_change`, `state_changed`,
  `state_missing`, `replaced`, `reduced_motion`, `manual`, `cleared`,
  `disposed`), Timer für Einmal-Records.
  Die Engine akzeptiert nur bekannte Klassen bzw. bei fehlendem `class` die
  Abbildung über `classForKind`; ein erfundenes `class` wird abgelehnt.
- `use-scheduler.js` legt den Scheduler einmal an und liefert den Snapshot
  über `useSyncExternalStore`; React rendert nur bei neuer Version.
- `use-stage-scheduler.js` speist Status/Progression/Level/Nachrichten in
  `events.mjs`, ruft `ingest` und `reconcile(agentStates(status))`, spielt
  Ton/Vibration nur für akzeptierte Ereignisse und stellt `pushFusion` bereit.
  Komponenten timern keine Ereignisse selbst.

Die Choreografien sind die eine Quelle für Schritte; der aktuelle
Engine-Lebenszyklus nimmt je Klasse die Dauer der **ersten** Stufe als
Ereignisdauer. Mehrstufige Listen werden derzeit nicht als Timeline
abgespielt. `stepTiming` liefert Dauer/Verzögerung einer Stufe (reduziert,
kompakt, überlastet).

### Was die Runtime tatsächlich als Ereignis liefert

Nur die folgenden Klassen haben in `events.mjs` einen Erzeuger und laufen
von selbst. `while-state` hat keine feste Dauer und endet mit dem echten
Runtime-Zustand.

| Klasse | Auslöser | motion / repeat | Dauer | Pose | whenState | FX | Bubble |
|---|---|---|---|---|---:|---|
| `job.assigned` | Job-Zustand wechselt auf `queued` (nach Baseline) | assigned / once | 480 ms | – | – | – | – |
| `job.started` | Job-Zustand `claimed` oder `running` | work / while-state | Zustand | work | `laeuft` | – | – |
| `job.waiting` | Job-Zustand `waiting` | waiting / while-state | Zustand | waiting | `wartet` | – | – |
| `job.blocked` | Job-Zustand `blocked` | blocked / once | 380 ms | failed | `blockiert` | – | – |
| `job.completed` | Job-Zustand `complete` oder `done` | done / once | 620 ms | done | `fertig` | sparks `#6ef7c8` | – |
| `job.failed` | Job-Zustand `failed` | failed / once | 420 ms | failed | `fehler` | sparks `#ff6961` | – |
| `agent.message.received` | Chat-Zeile `done-`/`bad-`/`imp-`, Rolle, nicht `mine`, kein Platzhalter | talk / once | 1500 ms | talk | – | – | Text |
| `skill.activated` | neuer Eintrag in `recentActivations` | skill / once | 480 ms | – | – | – | – |
| `skill.learned` | Impuls `action: learned` | learn / once | 420 ms | done | – | – | – |
| `skill.upgraded` | Impuls `action: upgraded` | upgrade / once | 560 ms | done | – | neon `#ffd166` | – |
| `skill.fused` | erfolgreiche Fusion (API `ok !== false` + Skill) oder Impuls `action: fused`; gemeinsame ID | fused / once | 560 ms | done | – | sparks `#c29bff` | – |
| `progression.level_up` | `swarm.avgLevel` steigt | level / once | 780 ms | done | – | neon `#ffd166` | – |

Prioritäten: 5 critical (`job.failed`, `job.blocked`, `capability.denied`),
4 completed (`job.completed`, `progression.level_up`, `skill.fused`),
3 communication (`message.*`, `agent.message.received`, `job.accepted`,
`job.delegated`, `job.assigned`, `job.started`, `job.waiting`), 2 status
(Standard, u. a. `skill.activated`/`learned`/`upgraded`), 1 ambient
(`ambient.decor`).

### Bewusste, endgültige Entscheidung: `relation.confirmed`

`relation.confirmed` bleibt **ohne Animation, endgültig**. Die Runtime liefert
das Ereignis nicht an die Oberfläche: der Status enthält keinen
Relationseintrag, und die Bühne ruft `/api/relation` nicht ab. Eine Animation
wäre erfunden. Die Klasse steht
als Vertrag in `EVENT_CLASSES`; `UNDELIVERED_EVENTS` in
`factory/ui/scheduler.js` ist die einzige Referenz. Der Scheduler lehnt sie in
`ingest` immer ab, `events.mjs` erzeugt sie nie und re-exportiert nur die
Liste. Die Charakter-Karte zeigt belegte Beziehungen auf Klick als Text; das
ist kein Ereignis.

### Weitere Contract-Klassen ohne Erzeuger

`job.accepted`, `job.delegated`, `message.delivered`, `message.seen`,
`message.answered`, `mission.stage`, `routing.fallback`, `release.gate`,
`stage.timing`, `capability.resolved`, `capability.denied`,
`handoff.prepared`, `validation`, `status.change`, `ambient.decor` haben
Choreografie und Priorität, aber keinen Erzeuger in `events.mjs`. Sie laufen
nie von selbst; die Oberfläche erfindet dafür keine Auslöser.

### Was bewusst nicht animiert wird

- Erster Snapshot nach Laden/Reload (Baseline) für Jobs, Progression, Level
  und Nachrichten.
- Unveränderte Status-/Daten-Ticks (SSE-Nachladen), Re-Render,
  Ansichtswechsel, erneute gesehene IDs.
- `cancelled` (Gruppe `abgebrochen`), `complete_with_errors` (Gruppe
  `sonstig`), `retired`: kein Done, kein Failed.
- Progression-Impuls `xp` und unbekannte Aktionen.
- Chat-Zeilen `ask-`, `accept-`, `start-`, lokale UI-Zeilen, Zeilen ohne
  Rolle, leere Texte; Platzhalter „Fertig. Zusammenfassung liegt nicht vor.“
  wird weder gesprochen noch als Baseline-Merkung gesetzt.
- Pings (`status.pings` fehlt), erfundene Kommentare/Gedanken/XP.
- `relation.confirmed` und alle Contract-Klassen ohne Erzeuger.
- Zufällige Spaziergänge; nur echte Layoutwechsel bewegen Figuren gedämpft.
- VN-Lese-Rotation: eigener Lesetimer der Leiste (`readingMs`/`durationMs`),
  keine Scheduler-Choreografie; bei Reduced Motion aus.

## Baseline-Schweigen nach Reload

`createFeed()` startet mit `{ jobs: null, progression: null, messages: null,
level: null }` in einem Ref pro Seitenaufruf, nicht persistent.

- **Jobs:** erster nicht-null Status setzt `feed.jobs` (Map id → Zustand) ohne
  Ereignisse; `null` seedet nichts. `NeuApp` übergibt `jobs` nur mit
  geladenem Status.
- **Progression:** erster Snapshot von `recentImpulses`/`recentActivations`
  wird nur gemerkt. Nachrichten werden erst übergeben, wenn Status und
  Progression (oder Progression-Fehler) geladen sind, damit kein Teil-Snapshot
  alte Impulse später als Blasen abspielt.
- **Level:** erster endlicher `avgLevel` wird gemerkt; erst ein Anstieg zählt.
- **Nachrichten:** erster `messageEvents`-Aufruf merkt echte Texte;
  Platzhalter werden nicht gemerkt, damit die echte Zusammenfassung nach
  Laden der Job-Akte genau einmal erscheint und ein Reload mit echtem Text
  still bleibt.
- **Engine:** `seen` verhindert jede zweite Animation derselben ID;
  `lastAt` verwirft veraltete Ereignisse; `reconcile(agentStates(status))`
  bricht Records ab, deren `whenState` nicht mehr zur Runtime passt.
  `agentStates` bevorzugt aktive Arbeit (`laeuft` vor `blockiert`/`wartet`
  vor terminalen Gruppen); `cancelled` ist `abgebrochen`.

## Reduced Motion und Low Power

Reduced Motion ist `effectiveReduced(settings, systemReduced)` (System-
`prefers-reduced-motion` oder Einstellung). Low Power wird gemessen:
`usePerformanceGuard` zählt 40 Frames nach Szenenstart; unter 45 fps wird
`lowPower` einmalig `true`.

| Bereich | Reduced Motion | Low Power |
|---|---|---|
| Laufende Bewegung | Nicht-Bubble-Records werden mit `reduced_motion` abgebrochen; Bubble wird `motion: static`, Text bleibt bis Ablauf (≤ 1500 ms) | FX laufender Records wird entfernt; Dauer/Ablauf bleiben |
| Neue Einmal-Ereignisse | nur `instant` verbucht, kein Record, kein `visualFor`, kein FX, keine Partikel; Zustand sofort aus Runtime | Record wie definiert, aber `fx: null` |
| While-State | Record bleibt `static` bis Runtime-Wechsel, `visualFor` liefert `null`; Zustandsbild aus `STATE_POSE` | wie normal, ohne FX |
| Canvas | Layout `snap` sofort; kein Bob/Atmung/Shake/Tick/Ankunftspuls, keine Partikel/Pakete | DPR-Deckel 1,5; kein Bob/Atmung, keine Partikel/Pakete; Posen/Status bleiben |
| DOM/CSS | `FxLayer` aus, `.n-scene.enter` aus, Scroll `auto`, VN-Rotation steht, CSS `prefers-reduced-motion` schaltet Karten/FX-Bilder ab | `.is-low-power` blendet Dust, Scanlines, Bloom, FX-Bilder aus; `FxLayer` aus |

Status, Symbole, Wörter, Legende, Chat, Fokus und Bedienung bleiben in beiden
Fällen vollständig. Kein Status wird nur durch Bewegung, Farbe oder Effekt
vermittelt.

## Sichtbarkeits- und Performance-Regeln

- **React:** nur Snapshot-Renders bei neuer Scheduler-Version (Ereignis,
  Ablauf, Abbruch, Umgebung), nie pro Frame.
- **Canvas:** RAF pausiert bei `document.hidden` und wenn der Canvas per
  `IntersectionObserver` (Schwelle 0,01) nicht sichtbar ist; `ResizeObserver`
  setzt Größe; DPR-Deckel 2 (Low Power 1,5). Snapshot wird nur bei neuer
  `version` gelesen; `visualsFor` liefert je Figur die aktive Pose.
  Partikel/Pakete entstehen einmal je Ereignis-ID (`spawns`, max. 64), nicht
  pro Daten-Tick oder Frame. Der Tick-Ring nur nach echtem neuem Ereignis.
- **Bilder:** `assets.js` lädt Zustandsbilder und Effekt-PNGs einmal in den
  `Image`-Cache (`decoding = 'async'`), merkt Fehler; `StageCanvas` lädt
  Porträts im Status-Effekt vor. `imageReady` verlangt
  `complete && naturalWidth > 0`.
- **Effekte:** `FxLayer` nur aktive Records mit `fx` (PNG `fx-sparks.png` bei
  Done/Failed/Fusion, `fx-neon-bloom.png` bei Upgrade/Level-Up);
  CSS-Punkte-Fallback bei Bildfehler; `StageBubbles` höchstens zwei Blasen,
  sortiert nach Priorität und Alter. Scanlines/Bloom nur aus aktiven
  `skill.fused`- bzw. `skill.upgraded`/`progression.level_up`-Records;
  Vignette/Dust sind statische, dezente Flächen. Keine permanenten
  Scanlines/Halftone über Status oder Text.
- **Keine neuen Datenquellen:** Animationen lösen keine API-Abfragen aus.

## Szenenmodell

`stage-graph.mjs` besitzt den 2,5D-Graphen, rein datenbasiert und
deterministisch:

- Figuren: bis zu 8 (Kappe wie die Legende), Schlüssel ist der Personenname;
  Aufträge: die letzten 5 als Quest-Knoten; Gilden: ein Knoten je Team mit
  Rollenzahl. Derselbe Zustand ergibt dasselbe Bild.
- Kanten: `assignment` (Auftrag → Figur) und `delegation` (Elternauftrag →
  Kindauftrag) nur aus echten Job-/Parent-Daten. Es gibt keine erfundenen
  Kanten und derzeit keine Relationskanten. Fluss nur, wenn der Auftrag
  arbeitet; Delegationskanten sind gestrichelt, laufende Striche nur bei
  echtem Fluss.
- `syncTargets`: bestehende Knoten behalten ihre Ist-Position als Start und
  bekommen die neue Layoutposition als Ziel; die Feder interpoliert gedämpft.
  Ohne Layoutänderung sind Start und Ziel gleich (kein Zittern). Bei Reduced
  Motion wird sofort gesetzt (`snap`). Einen eigenen Walking-Event oder
  Zufallspfad gibt es nicht.

`stage-draw.mjs` zeichnet Kanten, Knoten mit Zustandsbild, Pakete, Partikel
und Vordergrund; `stage-backdrop.mjs` malt die Raumplatte einmal ins
Offscreen-Canvas. Ohne Bild bleibt der Farbverlauf.

## Darstellungsschichten

| Schicht | Dateien | Aufgabe |
|---|---|---|
| Datenadapter | `api.js` | SSE-getrieben (`/api/events`): Mount-Ladung + gebündelter Tick je 800 ms mit Nachlauf (kein Intervall-Polling), GET-Dedup gleicher Pfade, `req()` mit `{ error, code, feld? }`; nichts erfinden |
| Ereignisse | `events.mjs` | echte Ableitung, Feed/Baseline, stabile IDs, `agentStates`, `fusionEvent`, `UNDELIVERED_EVENTS` (Re-Export) |
| Scheduler-Daten | `scheduler.js` | Klassen, Choreografien, Prioritäten, Verhalten, Posen, Idle-Motion, `relation.confirmed`-Entscheidung |
| Scheduler-Zustand | `scheduler-engine.js` | Dedup, Lebenszyklus, Abbruch, Reduced/Low Power, Snapshot/Timer |
| Hooks | `use-scheduler.js`, `use-stage-scheduler.js` | Snapshot-Abo, Einspeisung, Ton/Haptik, Fusion |
| Bühne (Komposition) | `Scene.jsx`, `NeuApp.jsx` | Figuren und Auswahl (inkl. synchronisierter externer Job-Auswahl), Legende, Quest-Streifen, VN, Fusion |
| Bühne (Canvas) | `StageCanvas.jsx`, `stage-graph.mjs`, `stage-draw.mjs`, `stage-runtime.mjs`, `stage-backdrop.mjs` | Kamera, Graph, Zeichnen, Klickmeldung an `Scene`, Scheduler-Brücke |
| DOM-Effekte | `FxLayer.jsx`, `StageBubbles.jsx`, `VnLeiste.jsx` | Effekt-PNGs, Sprechblasen, Dialog |
| Assets | `assets.js`, `portraits.js`, `cast.js` | Zustandsbild-/FX-Cache, Büsten, Persona-Bindung, Jenova-Sonderfall |
| CSS | `stage.css`, `neu.css`, `tokens.css` | Layout, Tiefe, Zustandsfarben, Reduced/Low-Power-Regeln |

Runtime-Daten sind in allen Ansichten dieselben. Die vorhandenen
Kompatibilitätsfunktionen in `events.mjs` (`jobEvents`, `battleEvents`,
`levelEvent`) bleiben für alte Aufrufer; die Bühne nutzt `deriveEvents`,
`messageEvents`, `fusionEvent`.

## Zustände

`Scene.jsx` und `stage-graph.mjs` gruppieren Aufträge über `jobGroup`
(`jobGroupState` aus `status-taxonomy.mjs`). Jede Figur trägt Text, Symbol
und Farbe; Farbe ist nie das einzige Merkmal:

| Gruppe | Symbol | Wort | Runtime-Beleg | Zustandsbild (Canvas) |
|---|---|---|---|---|
| `laeuft` | ⚙ | arbeitet | `running`/`claimed` | `work` (Jenova `active`) |
| `wartet` | ⏳ | wartet | `queued`/`waiting` | `waiting` |
| `blockiert` | ! | blockiert | `blocked` | `failed` (bleibt bis Zustandswechsel) |
| `fehler` | ✕ | Fehler | `failed`, `cancelled`, `complete_with_errors` | `failed` |
| `fertig` | ✓ | fertig | `complete`/`done` | `idle` nach Done |
| `sonstig` | · | ruht | übrige Zustände, u. a. `complete_with_warnings`, `retired` | `idle` |
| `idle` | · | ruht | kein Job/Agent dieser Figur | `idle` |

Der Scheduler (`events.mjs`, `agentStates`) führt `cancelled` dagegen als
`abgebrochen` und `complete_with_errors` als `sonstig`; beide erzeugen keine
Animation. `retired` erzeugt ebenfalls keine. Die Anzeige in Scene und Graph
nutzt `jobGroupState`; deshalb erscheinen `cancelled` und
`complete_with_errors` dort in der Gruppe `fehler` (✕, „Fehler“), nicht als
eigene Gruppe `abgebrochen`.

Die Bühne wählt die Pose so: aktiver Einmal-Record mit `progress < 1` →
`visual.pose`; `while-state` → `visual.pose`; sonst `STATE_POSE[node.state]`.
Danach das Zustandsbild (`stateAsset`: vier Kern-Personas oder Jenova), sonst
die Büste/das Porträt (`emotionCache`). Es wird keine Pose erfunden.

## Assets

Die Bühne nutzt die Store-Assets aus `vannon-Art/factory-assets` @
`497a76c8a045113669d58f8278d0b2d52ccfbae1` (CC BY 4.0) sowie die
Ganzkörper-Cuts `agent-<rolle>-cut.png` und Jenovas Zustands-Cuts
`state-jenova-*-cut.png` aus dem Schwester-Repo `vannon091118/agent-factory`
(AGPLv3, Eigentümer-Entscheidung 2026-12-15). Herkunft und Status stehen in
`factory/ui/ASSET-CREDITS.md`; `factory/ui/ASSET-SOURCES.json` ist die
Referenz der Store-Importe. Fehlende Assets werden nicht nachgebaut; der
zulässige Fallback greift.

- **Zustandsbilder:** `state-<persona>-<pose>-cut.png` sind für die vier
  Kern-Personas gebunden (Shinon, Vannon, Lhytaria, Lillith; 36 Store-Dateien,
  Status `keep`). Die Rollen-Aliasse stehen in `AVATAR_ROLES`
  (`factory/ui/cast.js`): `orchestrator`/`legacy-shinon` → shinon,
  `main`/`legacy-vannon` → vannon, `editor`/`legacy-lhytaria` → lhytaria,
  `evil-twin`/`legacy-lillith` → lillith. Jenova wird separat behandelt:
  Wenn `poolIdFor(role) === 'jenova'` gilt, liefert `stateAsset`
  `/ui/state-jenova-<pose>-cut.png` mit `work` → `active`; vorhanden sind
  `active`, `waiting`, `review`, `failed`, `done` und `idle` (sechs Cuts).
  `portraits.js` nutzt dieselben Cuts in `figureSrc` (`JENOVA_POSE`:
  `laeuft` → `active`, `wartet` → `waiting`, `blockiert` → `review`,
  `fehler` → `failed`, `fertig` → `done`, sonst `idle`). Alle übrigen Rollen
  liefern `avatarPersonaFor === null` und `stateAsset === null`; die Bühne
  zeigt dort Büste/Porträt, kein Zustandsbild, keinen Platzhalter. Fehlt
  eine Jenova-Datei, greift derselbe Fallback.
- **Effekt-PNGs:** `fx-sparks.png` (Done, Failed, Fusion) und
  `fx-neon-bloom.png` (Upgrade, Level-Up) werden über `fxAsset` zentral
  geladen. Unbekannte Effektarten liefern `null`; `FxLayer` fällt bei
  Ladefehler auf CSS-Punkte derselben Dauer zurück. Atmosphäre: statische
  Vignette `fx-fog-vignette.png` und Dust `fx-dust-motes.png`; Scanlines/Bloom
  nur ereignisgebunden über die bestehenden CSS-Flächen.
- **Büsten/Porträts:** die vier Kernfiguren mit Lock tragen freigegebene
  Store-Büsten (`*-close-neutral`, bei Shinon `close-neutral-red`), Status
  `keep`. Die übrigen 25 Rollen tragen Store-Prototyp-Porträts
  (`store-prototype`) — dokumentierte Ausnahme, siehe `AGENTS.md` „Assets“.
- **Jenova:** kein Store-Lock, kein freigegebenes Bild. Die Oberfläche zeigt
  auf Eigentümer-Entscheidung (2026-12-15) ihr Prototyp-Porträt
  `agent-jenova.png` (Store-Prototyp `proto/proto-cast-jenova-stylefill.png`,
  Status `prototype`) und ihre eigenen sechs Zustands-Cuts — kein neutrales
  Glyph und kein „Lock fehlt“-Etikett. Der Status `prototype` bleibt bis zur
  Store-Freigabe dokumentiert.
- **Raumplatte:** lokal generiertes Cutaway-Panorama, Status
  `generated-local`, kein Store-`keep`.

## Grenzen

- Die 25 Rollen-Porträts sind Prototypen, nicht `keep`. Vor einem
  produktiven Release muss der Store sie freigeben. Jenova hat keinen
  Character-Lock; ihr Prototyp-Porträt und ihre Zustands-Cuts werden auf
  Eigentümer-Entscheidung gezeigt (Status `prototype`, siehe
  `ASSET-CREDITS.md`).
- Zustandsbilder: 36 Store-Dateien (Status `keep`) für die vier
  Kern-Personas; Jenovas sechs eigene Cuts sind kein Store-`keep`. Weitere
  Bindungen nur, wenn wirklich passende, freigegebene Bilder vorliegen.
- `relation.confirmed` bleibt endgültig ohne Animation, solange die Runtime
  das Ereignis nicht liefert.
- Keine Runtime-Änderung, kein neuer Endpunkt, keine DB-Schreibung, keine
  Tagesbilder; Situationen sind Farbableitungen.

## Prüfung

`node factory/test/ui-scheduler.mjs` deckt Scheduler-Vertrag, Engine-
Lebenszyklus, Dedup, Baseline, Reduced/Low Power, `relation.confirmed`-
Ausschluss, Ereignis-Katalog, Graph, Assets und die Canvas-Brücke ab. Dazu:
`node factory/test/portraits.mjs`, `ui-bundle-fresh`, `ui-runtime-contract`,
`loc-limit`, `npm run build:ui`. Ein Build ist kein visueller Beleg;
visuelle Abnahme braucht echte Runtime-Daten und Screenshots.
