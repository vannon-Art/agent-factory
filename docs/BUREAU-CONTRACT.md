# Bühnen-Vertrag (ehemals Büro 2.0)

Stand: 2026-12-15. UI-only. Keine Runtime-Änderung, keine neue Datenquelle.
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
(Status-Poll mit Fehler), `prüft` (noch keine Antwort). Unbekannt bleibt als
Text sichtbar.

## Scheduler und Ereignisklassen

Der UI-Scheduler ist alleiniger Besitzer der Bühnenchoreografie:

- `factory/ui/scheduler.js` — reine Daten und reine Funktionen:
  `EVENT_CLASSES` (28 Klassen), `CHOREOGRAPHIES` (Schrittlisten),
  `PRIORITIES`, `EVENT_BEHAVIOUR`, `STATE_POSE`, `IDLE_MOTION`,
  `CHAT_TO_STAGE_MS = 1500`, `UNDELIVERED_EVENTS`, `stepTiming`,
  `priorityForClass`, `classForKind`, `choreographyFor`, `createUiScheduler`.
- `factory/ui/scheduler-engine.js` — zustandsbehafteter Kern: `ingest`,
  `reconcile`, `setEnvironment`, `visualFor`, `getRecord`, `cancel`,
  `cancelTarget`, `clear`, `subscribe`, `dispose`. Dedup über stabile
  Ereignis-IDs (`seen`, max. 512), `lastAt` je Ziel gegen veraltete
  Ereignisse, Record-Abbruch (`superseded`, `state_change`, `state_changed`,
  `state_missing`, `replaced`, `reduced_motion`), Timer für Einmal-Records.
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
das Ereignis nicht an die Oberfläche (kein Polling auf `/api/relation`, kein
Relationseintrag im Status). Eine Animation wäre erfunden. Die Klasse steht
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
- Unverändertes Polling, Re-Render, Ansichtswechsel, erneute gesehene IDs.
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
  pro Poll oder Frame. Der Tick-Ring nur nach echtem neuem Ereignis.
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
| Datenadapter | `api.js` | Polling je Quelle, `req()` mit `{ error, code, feld? }`; nichts erfinden |
| Ereignisse | `events.mjs` | echte Ableitung, Feed/Baseline, stabile IDs, `agentStates`, `fusionEvent`, `UNDELIVERED_EVENTS` (Re-Export) |
| Scheduler-Daten | `scheduler.js` | Klassen, Choreografien, Prioritäten, Verhalten, Posen, Idle-Motion, `relation.confirmed`-Entscheidung |
| Scheduler-Zustand | `scheduler-engine.js` | Dedup, Lebenszyklus, Abbruch, Reduced/Low Power, Snapshot/Timer |
| Hooks | `use-scheduler.js`, `use-stage-scheduler.js` | Snapshot-Abo, Einspeisung, Ton/Haptik, Fusion |
| Bühne (Komposition) | `Scene.jsx`, `NeuApp.jsx` | Figuren und Auswahl, Legende, Quest-Streifen, VN, Fusion |
| Bühne (Canvas) | `StageCanvas.jsx`, `stage-graph.mjs`, `stage-draw.mjs`, `stage-runtime.mjs`, `stage-backdrop.mjs` | Kamera, Graph, Zeichnen, Scheduler-Brücke |
| DOM-Effekte | `FxLayer.jsx`, `StageBubbles.jsx`, `VnLeiste.jsx` | Effekt-PNGs, Sprechblasen, Dialog |
| Assets | `assets.js`, `portraits.js`, `cast.js` | Zustandsbild-/FX-Cache, Büsten, Persona-Bindung |
| CSS | `stage.css`, `neu.css`, `tokens.css` | Layout, Tiefe, Zustandsfarben, Reduced/Low-Power-Regeln |

Runtime-Daten sind in allen Ansichten dieselben. Die vorhandenen
Kompatibilitätsfunktionen in `events.mjs` (`jobEvents`, `battleEvents`,
`levelEvent`) bleiben für alte Aufrufer; die Bühne nutzt `deriveEvents`,
`messageEvents`, `fusionEvent`.

## Zustände

Jede Figur trägt Text, Symbol und Farbe; Farbe ist nie das einzige Merkmal
(`Scene.jsx`):

| Gruppe | Symbol | Wort | Runtime-Beleg | Zustandsbild (vier Personas) |
|---|---|---|---|---|
| `laeuft` | ⚙ | arbeitet | `running`/`claimed` | `work` |
| `wartet` | ⏳ | wartet | `queued`/`waiting` → Figur wartet | `waiting` |
| `blockiert` | ! | blockiert | `blocked` | `failed` (bleibt bis Zustandswechsel) |
| `fehler` | ✕ | gescheitert | `failed` | `failed` |
| `fertig` | ✓ | fertig mit Beleg | `complete`/`done` | `idle` nach Done |
| `abgebrochen` | – | – | `cancelled` (keine Fehleranimation) | `idle` |
| `sonstig` | · | ruht | `complete_with_errors` u. a. | `idle` |
| `idle` | · | ruht | kein Job dieser Rolle | `idle` |

Die Bühne wählt die Pose so: aktiver Einmal-Record mit `progress < 1` →
`visual.pose`; `while-state` → `visual.pose`; sonst `STATE_POSE[Runtime-Gruppe]`.
Danach das Zustandsbild der Persona, sonst die Büste/das Porträt
(`emotionCache`). Es wird keine Pose erfunden.

## Assets

Die Bühne nutzt dieselben Store-Assets wie der Rest der Oberfläche. Quelle:
`factory-assets` @ `497a76c8a045113669d58f8278d0b2d52ccfbae1`;
`factory/ui/ASSET-SOURCES.json` ist die lokale Importreferenz. Fehlende
Assets werden nicht nachgebaut; der zulässige Fallback greift.

- **Zustandsbilder:** `state-<persona>-<pose>-cut.png` sind nur für die vier
  freigegebenen Personas gebunden (Shinon, Vannon, Lhytaria, Lillith). Die
  Rollen-Aliasse stehen in `AVATAR_ROLES` (`factory/ui/cast.js`):
  `orchestrator`/`legacy-shinon` → shinon, `main`/`legacy-vannon` → vannon,
  `editor`/`legacy-lhytaria` → lhytaria,
  `evil-twin`/`legacy-lillith` → lillith. Alle anderen Rollen liefern
  `avatarPersonaFor === null`; `stateAsset` gibt `null` zurück. Die Bühne
  zeigt dort Büste/Porträt, kein Zustandsbild, keinen Platzhalter.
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
- **Jenova:** kein Store-Lock und kein freigegebenes Bild. Die Bühne zeigt
  das neutrale Glyph mit Fragezeichen im Ring aus `cast.js` — kein
  Prototyp-Porträt, kein geliehenes Gesicht. Das Etikett „Lock fehlt“ bleibt
  sichtbar; die Freigabe bleibt offen.
- **Raumplatte:** lokal generiertes Cutaway-Panorama, Status
  `generated-local`, kein Store-`keep`.

## Grenzen

- Die 25 Rollen-Porträts sind Prototypen, nicht `keep`. Vor einem
  produktiven Release muss der Store sie freigeben. Jenova bleibt bis zu
  einem Character-Lock beim neutralen Glyph.
- Zustandsbilder existieren nur für die vier freigegebenen Personas; weitere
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
