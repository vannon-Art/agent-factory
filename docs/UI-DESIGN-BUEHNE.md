# Design der Bühne (Chat wird Spiel)

Stand: 2026-12-16. Diese Datei ist die Design-Wahrheit der Oberfläche
`factory/web/neu/`. Tokens stehen in `factory/web/neu/tokens.css`; Komponenten
lesen nur diese Werte.

## Begriffe

- **Bühne:** die zentrale Agenten-Szene im Chat (Graph, Figuren, Licht);
  sie stellt Runtime-Zustände dar und erzeugt keine eigenen Zustände.
- **Inspektor:** die geöffnete Charakterkarte zu einer konkreten
  Agenteninstanz (Details, Skills, Beziehungen, Verlauf, Evidenz).
- **Büro 2.0:** die Hauptoberfläche als Ganzes — Kopfzeile, Agenten-Leiste,
  Bühne, Inspektor, Aktivitäts-Feed und Auftragsleiste.

## Leitlinie

Chat ist der Eingang, die Bühne ist der Zustand. Jede Bewegung zeigt einen
echten Runtime-Zustand oder ein echtes Ereignis. Kann eine Animation diese
Frage nicht beantworten (welches Ereignis war das?), wird sie entfernt.

**Keine Dauerdekoration.** Es gibt keinen Staub, der nur der Optik wegen
driftet, und keine Kamera, die ohne Anlass schwenkt. Die Status-Aktualisierung
(SSE, gebündelt) ist ein Ereignis: jeder neue Stand schickt einen Tick durch
den Graphen (Ring, Kantenlauf) — eine Aktualisierung ohne Änderung löst keinen
Tick aus. Danach steht das Bild ruhig. Schleifen laufen nur, solange ein
echter Zustand sie trägt (`laeuft`, `wartet`, `blockiert`). `prefers-reduced-motion`
schaltet Tick und Schleifen ab; die Information bleibt vollständig.

## Farben (Tokens, Kontrast gemessen)

| Token | Wert | Nutzung | Kontrast auf `--stage-void` |
|---|---|---|---|
| `--stage-void` | `#0B0E1A` | Bühnenhintergrund | — |
| `--stage-floor` | `#141A2E` | Kartenfläche unten | — |
| `--stage-panel` | `#1C2440` | Karte/Panel | — |
| `--stage-line` | `#2C3760` | Rahmen, Trenner | 1,7:1 (nur Fläche) |
| `--ink-primary` | `#F2F4FF` | Haupttext | 17,5:1 |
| `--ink-secondary` | `#A8B2D8` | Nebentext | 9,2:1 |
| `--accent-shinon` | `#FF4FA3` | Senden, aktive Szene | 6,3:1 |
| `--accent-violet` | `#8B5CF6` | Fusion, Level | 4,5:1 |
| `--accent-cyan` | `#22D3EE` | Arbeit, Fokus | 10,6:1 |
| `--state-waiting` | `#94A3B8` | wartend | 7,5:1 |
| `--state-blocked` | `#F59E0B` | blockiert | 9,0:1 |
| `--state-done` | `#34D399` | fertig | 10,0:1 |
| `--state-failed` | `#F87171` | Fehler | 7,0:1 |
| `--gold-xp` | `#FBBF24` | XP, Level | 11,5:1 |

Regel: Farbe trägt nie allein die Bedeutung. Jeder Zustand hat Symbol
(`✓ ✕ ! ⏳ ⚙ ·`) **und** Wort ("fertig", "blockiert", "wartet", "arbeitet",
"ruht") **und** Farbe. Kontraste sind mit der WCAG-Formel (relative Luminanz) auf `#0B0E1A`
gerechnet; Text auf Akzentfläche: `#14060F` auf `--accent-shinon` ergibt 6,5:1.
Auf Kartenflächen gemessen: `--ink-primary` auf `--stage-panel` 13,9:1,
`--ink-secondary` dort 7,3:1 (auf `--stage-floor` 15,7:1 bzw. 8,2:1).
Alle Textwerte liegen über 4,5:1, alle Zustandsflächen über 3:1.

## Typografie

- Display (`Cinzel`) nur für Marke und Boot-Titel — dort trägt sie die Bühne.
- Überschriften und Bedienung in Sans (`Jakarta`): keine Dokument-Serifenschrift
  für Bedienung (Befund an der alten Oberfläche).
- Zahlen und Zustandswörter in `Mono` (tabellarisch, springen nicht).
- Fließtext mobil 16 px (verhindert Auto-Zoom), Nebentext ≥ 13 px,
  Zeilenhöhe 1,45.

## Abstände, Radien, Schatten

- Abstandsskala: 4, 8, 12, 16, 24, 32, 48 px (Grid-`gap` und `padding`).
- Radien: 10 px klein, 12–14 px Karte, 999 px Chip/Avatar.
- Schatten: eine Stufe `--shadow-stage`, weich und farbig, Licht von
  unten (Bühnen-Scheinwerfer), Schattenwurf nach oben.

## Bewegungs-Tabelle (Ist-Stand, aus dem Scheduler)

Die maßgebliche Quelle ist `factory/ui/scheduler.js`; die Engine
(`scheduler-engine.js`) führt den Lebenszyklus. Was hier nicht als Auslöser
steht, animiert nicht.

| Element | Was die Bewegung sagt | Dauer | Kurve/Feder |
|---|---|---|---|
| Chatnachricht erscheint | neue Nachricht ist da | 240 ms | Eintritt `cubic-bezier(.22,1,.36,1)` (Chat-CSS) |
| Chat → Bühne (Lichtvorhang) | Arbeit hat begonnen (`isStage && !reduced`, CSS `.n-scene.enter`) | 780 ms | Eintritt, einmalig, kein Scheduler-Record |
| Status-Aktualisierung (SSE) | **keine Animation**; ein Tick-Ring entsteht nur bei echtem neuem Scheduler-Ereignis | – | – |
| Figur arbeitet | laufender Zustand (`job.started`, `while-state`) | solange `laeuft` | Work-Pose; Canvas-Bob 2,4 Hz, 4 px (nicht bei Reduced/Low Power) |
| Figur wartet | wartender Zustand (`job.waiting`, `while-state`) | solange `wartet` | Waiting-Pose; ruhige Bewegung, kein Timer-Ende |
| Figur blockiert | `job.blocked` (einmalig), danach Failed-Pose bis Zustandswechsel | 380 ms | `ease-in-out`, einmalig |
| Figur fertig | `job.completed` (einmalig), danach Idle-Pose | 620 ms | `ease-out`, einmalig |
| Figur Fehler | `job.failed` (einmalig), Failed-Pose bleibt bei Runtime-`failed` | 420 ms | `ease-in-out`, einmalig |
| Partikel/FX | nur bestätigte Ereignisse: Done, Failed, Fusion (`fx-sparks.png`), Upgrade/Level-Up (`fx-neon-bloom.png`) | Record-Dauer | `ease-out`, einmalig; CSS-Punkte als Fallback |
| Fusion | erfolgreiche Runtime-Antwort → `skill.fused` (eine ID mit Progression-Impuls), kein 260-ms-Timer | 560 ms | einmalig, Sparks/Neon |
| Knoten im Graph | echte Layoutänderung: `syncTargets` hält Ist-Position und fährt neue Zielposition an | gedämpfte Feder | bei Reduced sofort (`snap`) |
| Tab/Antwort | Klick hat gewirkt | < 100 ms | sofort |
| Figur spricht (Talking) | echte Nachricht (`done-`/`bad-`/`imp-`, kein Platzhalter) | ≤ 1500 ms (`CHAT_TO_STAGE_MS`) | Blase statisch/Text; höchstens 2 gleichzeitig |
| Positionswechsel (Walking) | nur echter Layoutwechsel, kein eigenes Event, keine Zufallspfade | Feder | gedämpft; Reduced `snap` |
| Auftrag zugewiesen (`job.assigned`) | Agent erhält Arbeit | 480 ms | einmalig, Paket zur Figur |
| Skill aktiviert/gelernt/verbessert | echte Telemetrie: `skill.activated` 480 ms, `skill.learned` 420 ms, `skill.upgraded` 560 ms | siehe Klassen | einmalig; Upgrade mit Neon |
| Level-Up | `swarm.avgLevel` steigt (`progression.level_up`) | 780 ms | einmalig, Neon |
| Beziehung bestätigt | **keine Animation, endgültig**: `relation.confirmed` wird von der Runtime nicht geliefert | – | siehe `UNDELIVERED_EVENTS` in `scheduler.js` |

Regeln: Tap-Antwort unter 100 ms, nichts Blockierendes über 400 ms, Austritt
schneller als Eintritt; Reduced Motion ersetzt Bewegung durch sofortige
Zustandswechsel (Sprechblasen bleiben als Text bis ≤ 1500 ms), Low Power
lässt FX/Partikel weg. Die Zeilen zu `job.started`/`job.waiting`/`job.blocked`/
`job.completed`/`job.failed` folgen den Klassen aus 10.4; fehlt ein Ereignis,
entfällt seine Zeile ersatzlos.

## Schichten: was zeichnet was, und warum

| Ebene | Technik | Begründung |
|---|---|---|
| Chat, Karten, Karteninhalte, Formulare | DOM | Text muss lesbar, markierbar, per Tastatur und Screenreader bedienbar sein; Eingabefelder brauchen native Fokus-/Tastaturbehandlung |
| Graph-Bühne (Knoten, Kanten, Licht, Tick, Partikel) | Canvas 2D | viele bewegte Objekte pro Frame, Tiefensortierung, Parallax und Kamera; DOM würde bei jedem Frame Layout kosten |
| Figuren | vorgeladene `Image`-Objekte im Canvas | eine Zustandspose pro Rolle (`state-<figur>-<zustand>-cut.png`), kein Nachladen im Frame |
| Raumplatte | Anime-Hintergrund aus dem Store, einmal ins Offscreen-Canvas gemalt | ein Bild pro Frame kostete messbar Bildrate (37 → 53 fps nach dem Umbau); dieselbe Kunstrichtung wie die Figuren, kein 3D-Wechsel |
| Atmosphäre/Shader | derzeit keine WebGL-Schicht | noch kein Effekt mit Datenbezug, der Canvas übersteigt; ein Shader ohne Ereignis wäre Dekoration |

## Artstyle

Eine Richtung: 2D-Anime. Figuren-Cutouts, Zustandsposen und Hintergrund stammen
aus demselben Store und derselben Zellschattierung. Die isometrischen
3D-Platten (`bureau-office-plate.png`, `room-*`) bleiben außen vor — sie gehören
zur alten Bureau-Szene und werden hier nicht als Bühne verwendet. Fehlt ein
Anime-Bild, bleibt die Fläche neutral statt auf einen fremden Stil zu wechseln.

Performance-Regeln im Canvas: Geräte-Pixel-Ratio gedeckelt (2, bei gemessener
Schwäche 1,5), Tiefensortierung, Schatten als Ellipse, Kantenfluss nur bei
laufender Arbeit, Pause bei `visibilitychange`, keine neuen Objekte in der
heißen Schleife außer Partikeln.

## Verbotene Defaults

- Keine ungestylten Listen als Hauptansicht, keine Aufzählungszeichen statt Karten.
- Keine Dokument-Serifenschrift für Bedienung.
- Keine dunklen Miniatur-Screenshots als Beleg.
- Kein Probe-, Test- oder Platzhaltertext in ausgelieferter Oberfläche oder README.
- Keine doppelten Figuren (Schlüssel ist der Personenname, nicht die Rolle).
- Kein zweiter Eingabeweg neben dem Chat. Formulare und Buttons innerhalb
  des Chat-/Inspektorflusses sind kein zweiter Eingabeweg; gemeint ist
  kein separater Eingabekanal neben dem Chat.
- Keine Anzeige ohne Datenbezug: unbekannt ist nicht null, Fehler ist nicht Erfolg, Erfolg ist nicht Blockade.
- Keine Modellnamen, Tokenzahlen oder Rohzustände in der Hauptansicht (nur unter „Technik").

## Skill-Prinzipien als Regeln

| Prinzip | Angewendet |
|---|---|
| frontend-design | Abstandsskala, Typo-Skala, ein primärer Impuls je Ansicht (Senden bzw. „Text speichern"), sichtbarer Fokus |
| canvas-design | Canvas nur für den bewegten Graphen, DOM für Text; DPR-Deckel, statische Ebenen einfach gehalten, Text-Caching |
| game-development | Szenen-Zustand (Boot → Chat → Bühne → Chat), Figuren-Zustände an Runtime gebunden, Frame-Messung statt Gefühl |
| premium-frontend-design | Tiefe über Ebenen, Licht, Schatten; Animation blockiert keine Eingabe; Chat bleibt während der Bühne bedienbar |
| overdrive | Feder für Knoten/Kamera, Szenenwechsel als Vorhang, Graceful Degradation (`is-low-power`) und `prefers-reduced-motion` |

## Ehrlichkeit

- Unbekannt bleibt „unbekannt" (z. B. Belegzahl, Stufe, Kraft).
- Ein Fehlschlag heißt „gescheitert", nicht „fertig".
- Fusion nur mit sichtbarem Unterschied; ohne Unterschied kein Knopf.
- Mock/Stub ist im Betrieb sichtbar: der Abnahmelauf nutzt einen lokalen
  Stub-Provider (kein Key, kein Netz) und meldet das im Bericht.

## Animationsvertrag 10.3–10.12 (normative Fortsetzung)

Diese Fortsetzung ist normativ ergänzt, keine wortgetreue Rekonstruktion
des ursprünglichen, abgeschnittenen Spec-Textes. Sie gilt für jede
Animation der Bühne und des Inspektors.

### 10.3 Agentenbewegungen (Fortsetzung)

- **Done:** Genau eine Abschlussanimation (620 ms). Auslöser ist
  ausschließlich ein neu eingetroffenes `completed`-Ereignis. Danach
  Rückkehr zum Idle-Bild. Keine Wiederholung durch Status-Aktualisierungen
  (SSE), Re-Rendering oder erneutes Öffnen des Inspektors. Bei einem neuen
  Auftrag beginnt die Zustandsanimation erst nach dem entsprechenden
  Runtime-Ereignis.
- **Failed:** Genau eine Fehlerreaktion (420 ms). Danach bleibt der
  Agent im Fehlerzustand, solange die Runtime `failed` meldet. Keine
  wiederholten Schreck- oder Zittern-Animationen. Bei einem Retry wird
  erst nach dem tatsächlichen Statuswechsel erneut animiert.
- **Talking:** Wechsel zum Talk-Bild nur bei tatsächlich empfangener
  oder gesendeter Nachricht. Die Animation dauert höchstens so lange
  wie das zugehörige UI-Ereignis bzw. die Chat-zu-Bühne-Sequenz. Keine
  sprechenden Figuren aufgrund bloßer Hintergrundaktivität.
- **Walking:** Nur bei einem realen Wechsel der Bühnenposition. Start-
  und Zielposition stammen aus dem UI-Scheduler bzw. der tatsächlichen
  Szenenänderung. Keine zufälligen Spaziergänge. Während der Bewegung
  bleibt die Agentenidentität unverändert.

### 10.4 Ereignisgebundene Animationen

Jede Animation benötigt einen eindeutigen Auslöser:

| Ereignis | Visuelle Reaktion |
|---|---|
| job.assigned | Agent erhält Auftrag, einmaliger Übergang zur Arbeitsposition |
| job.started | Wechsel zu Work |
| job.waiting | Wechsel zu Waiting |
| job.blocked | Einmalige Blockade-Reaktion |
| job.completed | Einmalige Done-Animation |
| job.failed | Einmalige Failed-Animation |
| agent.message.received | Chat-zu-Bühne-Animation |
| skill.activated | Kurze Skill-Aktivierungsreaktion |
| skill.learned | Sichtbare Lernreaktion |
| skill.upgraded | Level-Up-Reaktion |
| skill.fused | Fusionseffekt nach erfolgreicher Runtime-Antwort |
| relation.confirmed | **Keine Animation, endgültig**: Runtime liefert das Ereignis nicht; `UNDELIVERED_EVENTS` in `scheduler.js`, Scheduler lehnt es ab. Kein Ersatz. |

Nicht vorhandene Events werden nicht durch UI-Heuristiken ersetzt.
Fehlt ein Event, gibt es auch keine dazugehörige Animation. Tatsächlich von
`events.mjs` erzeugt werden derzeit `job.assigned`, `job.started`,
`job.waiting`, `job.blocked`, `job.completed`, `job.failed`,
`agent.message.received`, `skill.activated`, `skill.learned`,
`skill.upgraded`, `skill.fused` und `progression.level_up`. Die übrigen
Contract-Klassen (u. a. `mission.stage`, `release.gate`, `ambient.decor`)
haben Choreografien, aber keinen Erzeuger und laufen nie von selbst.
`cancelled`, `complete_with_errors`, `retired` und `xp`-Impulse lösen keine
Animation aus. Verbindlicher Ist-Stand:
[`factory/ui/DESIGN.md`](../factory/ui/DESIGN.md) und
[`docs/BUREAU-CONTRACT.md`](BUREAU-CONTRACT.md).

### 10.5 Graph- und Netzwerkbewegung

- Stabile Knotenpositionen, solange sich die Szenenstruktur nicht ändert.
- Positionsänderungen werden gedämpft interpoliert; keine dauernde
  Neuberechnung mit sichtbarem Zittern.
- Kanten ausschließlich aus echten Job-/Parent-Daten: `assignment`
  (Auftrag → Figur) und `delegation` (Elternauftrag → Kindauftrag). Es gibt
  derzeit keine Relationskanten und keine bestätigte Beziehung im Graph.
  Delegationskanten sind gestrichelt; nur bei echtem Datenfluss (arbeitender
  Auftrag) laufen die Striche.
- Keine Kanten allein zur optischen Verdichtung. Die Bühne zeigt bis zu 8
  Figuren (Kappe wie die Legende), die letzten 5 Aufträge und einen
  Gildenknoten je Team; weitere Figuren bleiben über Legende/Ansichten
  erreichbar.

### 10.6 Chat- und Sprechblasen

- Sprechblasen gehören immer zu einer konkreten Agenteninstanz; Inhalt
  stammt aus echten Nachrichten oder freigegebenen Runtime-Ereignissen.
  Keine erfundenen Kommentare, Gedanken oder Social-Aktivitäten.
- Bei mehreren gleichzeitigen Nachrichten wird priorisiert
  (`StageBubbles`: höchstens zwei, sortiert nach Priorität und Alter),
  Überlagerungen werden vermieden. Eine Nachricht erscheint nicht mehrfach,
  nur weil sie bei einer Status-Aktualisierung erneut geliefert wird; stabile
  ID und Baseline verhindern das. Nach Ablauf (≤ 1500 ms) bleibt sie im Chat-Feed
  nachvollziehbar. Auf Mobilgeräten verdeckt die Sprechblase weder
  ausgewählten Agenten noch Auftragsleiste (CSS-Reserve oberhalb der
  VN-Leiste). Platzhalter ohne Zusammenfassung und Prozesszeilen
  (`ask-`/`accept-`/`start-`) werden nicht gesprochen.

### 10.7 Effekte und Übergänge

Die Effekt-Assets liegen in `factory/ui/` und werden über `assets.js`
zentral geladen (`Image`-Cache, `decoding = async`):

- `fx-sparks.png` und `fx-neon-bloom.png` werden über `FxLayer` nur aus
  aktiven Scheduler-Records mit `fx` gezeigt (Done, Failed, Fusion → Sparks;
  Upgrade, Level-Up → Neon). Fehlt das Bild oder scheitert der Ladevorgang,
  zeichnet der zulässige CSS-Punkte-Fallback mit derselben Record-Dauer und
  -Farbe.
- `fx-scanlines.png` erscheint nur als CSS-Fläche bei aktivem
  `skill.fused`-Record; `fx-neon-bloom.png` zusätzlich als Bloom bei aktivem
  `skill.upgraded`/`progression.level_up`, jeweils für die Record-Dauer.
- `fx-fog-vignette.png` und `fx-dust-motes.png` sind statische, dezente
  Flächen (kein Dauerlauf) und keine Zustandsaussage.
- `fx-rain-fine.png` und `fx-halftone-dots.png` sind im Bestand, werden von
  der Bühne aber nicht als Ereignis- oder Dauerfläche verwendet.
- Effekte dürfen keine nicht existierenden Runtime-Zustände darstellen.
  Keine Effekte pro Renderframe neu erzeugen oder laden; dauerhafte
  Effektflächen nur statisch und nicht ablenkend. Scanlines/Halftone liegen
  nie permanent über Status oder Text. Reduced Motion und Low Power schalten
  Ereignis-FX und Partikel aus.

### 10.8 Animation Lifecycle und Deduplizierung

Jede Animation besitzt: stabile Ereignis-ID (oder gleichwertige
Deduplizierungsgrundlage), Agenten-/UI-Objektbezug, Startzeitpunkt,
definierte Dauer, Wiederholungsmodus und Abbruchzustand.
- Ein bereits verarbeitetes Ereignis startet keine zweite Animation.
- Ein neuer Runtime-Zustand bricht eine unpassende laufende Animation ab.
- Veraltete Ereignisse überschreiben keinen neueren Zustand.
- Beim erneuten Laden werden abgeschlossene Einmal-Animationen nicht
  abgespielt. Animationen verändern niemals Runtime-Status.

### 10.9 Reduced Motion und Barrierefreiheit

- `prefers-reduced-motion` und die Einstellung in `Settings.jsx` werden über
  `effectiveReduced` berücksichtigt. Laufende Bewegungen werden abgebrochen
  (`reduced_motion`); neue Einmal-Ereignisse werden nur als sofortiger
  Zustandswechsel verbucht (kein Record, kein FX), `while-state` trägt keine
  Bewegung, Layoutwechsel setzen sofort (`snap`). Sprechblasen bleiben als
  Text bis ≤ 1500 ms sichtbar. Statusinformationen bleiben vollständig
  sichtbar.
- Kein Status wird ausschließlich durch Bewegung, Farbe oder Effekt
  vermittelt. Fokusführung und Tastaturbedienung funktionieren auch bei
  geöffnetem Inspektor. Animierte Elemente blockieren keine Eingaben.
- Der Canvas-Graph ist eine rein visuelle Ergänzung: Alle Graphzustände
  stehen zusätzlich als DOM-Statusliste bzw. `aria-live`-Region mit
  Text bereit (Screenreader-Alternative); der Canvas trägt keine
  exklusive Information.

### 10.10 Performance

- Keine Animation löst unnötige React-Renders aus: `useSyncExternalStore`
  rendert nur bei neuer Scheduler-Version, nicht pro Frame. Vorhandene
  Canvas- und Physics-Implementierungen werden weiterverwendet. PNGs werden
  zentral in `assets.js` geladen und wiederverwendet.
- Der Canvas pausiert bei `document.hidden` und wenn er per
  `IntersectionObserver` nicht sichtbar ist. Der Scheduler-Snapshot wird nur
  bei neuer Version gelesen; Partikel/Pakete entstehen einmal je Ereignis-ID.
  Bei gemessener Schwäche (`usePerformanceGuard`: 40 Frames, unter 45 fps)
  wird Low Power gesetzt: DPR-Deckel 1,5, keine Partikel/Pakete, kein Bob,
  FX aus; Zustand und Bedienung bleiben vollständig. Animationen lösen keine
  zusätzlichen API-Abfragen pro Frame aus und blockieren keine
  Runtime-Worker.

### 10.11 Scheduler-Verantwortung

Der UI-Scheduler ist alleiniger Besitzer der Bühnenchoreografie:
Die Runtime liefert Ereignisse und Zustände, `factory/ui/scheduler.js`
hält Klassen/Choreografien/Verhalten, `scheduler-engine.js` führt den
Lebenszyklus, `use-scheduler.js` und `use-stage-scheduler.js` verbinden ihn
mit React. Komponenten stellen den aktuellen visuellen Zustand dar und
erzeugen keine konkurrierenden eigenen Animationstimer. Die VN-Lese-Rotation
in `VnLeiste.jsx` ist ein Lesetimer der Leiste, keine Scheduler-Choreografie,
und stoppt bei Reduced Motion. Keine zweite Scheduler-Implementierung.

### 10.12 Abnahmekriterien für Animationen

Eine Animation gilt erst als fertig, wenn: ihr Auslöser nachweisbar ist,
das richtige Asset verwendet wird, die definierte Dauer eingehalten
wird, sie nicht durch Status-Aktualisierungen (SSE) oder Re-Rendering dupliziert wird, sie
bei Statuswechsel korrekt abbricht, sie bei fehlendem Asset auf einen
zulässigen Fallback fällt, sie mit Reduced Motion funktioniert und sie
in einem echten Runtime-Szenario visuell geprüft wurde.

## Übergabe an den UI-Arbeitschat (Büro 2.0)

Die eigentliche UI-Implementierung gehört in einen separaten Arbeitschat
mit dem Kontext der Runden 1–5. Dieser Chat vervollständigt nur die
Spezifikation; UI- und Runtime-Arbeit werden nicht vermischt.

- Reihenfolge: Runtime-Härtung → Büro 2.0 als eigenständiger
  UI-Workstream → Integration und Gesamthärtung.
- UI-Workstream ausschließlich `factory/web/`, `factory/ui/`,
  UI-Tests und UI-Dokumentation. Runtime-Änderungen bleiben dem
  getrennten Runtime-Workstream vorbehalten. Gemeinsame Verträge werden
  nicht stillschweigend verändert; vor Änderungen an gemeinsam
  bearbeiteten Dateien SHA-256 prüfen und erneut lesen.
- Asset-Quelle: `vannon-Art/factory-assets` am verbindlichen Commit
  `497a76c8a045113669d58f8278d0b2d52ccfbae1`; `factory/ui/ASSET-SOURCES.json`
  bleibt die lokale Importreferenz der Store-Importe. Ganzkörper-Cuts und
  Jenovas Zustands-Cuts stammen aus dem Schwester-Repo
  `vannon091118/agent-factory` (AGPLv3, Eigentümer-Entscheidung 2026-12-15).
  Jenova hat keinen Store-Lock; die UI zeigt ihr Prototyp-Porträt
  `agent-jenova.png` (Status `prototype`) und ihre Zustands-Cuts, kein
  neutrales Glyph. Herkunft und Status: `factory/ui/ASSET-CREDITS.md`.
- Stand bei Übergabe: `sammel` enthält die Slices 1–13 (UI-Slice mit
  Kopfzeile/Leiste/Inspector-Tabs/Feed/Auftragsleiste, Mobile-Optimierungen
  und Inspektor-Anreicherung, Jenova-Prototyp-Porträt, Motion-Kurven, Skills-Live mit
  Intake-Vorschau und Aktivierungen, SSE-Live-Updates, Job-Details,
  Modell-Pin, Workspace-Menü, Swarm-Teamaufträge, Kopfzeilen-Navigation,
  Missions-Details mit Fortsetzungsweg, Coin-Ledger aus echten XP).
- Verbindliche Prüfweise (Visual Truth Loop): Jede UI-Änderung wird an
  der tatsächlich gerenderten Anwendung geprüft (Preview/Chromium plus
  Vision), inkl. Interaktion, Animation in Eintritt/Bewegung/Ende,
  Typografie, Semantik/UX-Heuristiken und Responsive (1600×1000,
  1365×768, 1024×768, 768×1024, 390×844). Status ausschließlich PASS /
  FAIL / BLOCKED / NOT TESTED; Build-Erfolg ist kein Visual-PASS.
  Fehlende Preview-Möglichkeiten werden dokumentiert und blockieren nur
  die visuelle Abnahme, nicht die Implementierung.
- Offen für die Folgeschritte: Gacha-Zug verdrahten sobald der
  Runtime-Workstream die Zieh-Schnittstelle liefert (Coin-Ledger trägt
  Ausgaben als negative Einträge mit Belegschlüssel bereits vor),
  Mission-Resume-Klick bei einer real blockierten Mission verifizieren,
  Netzwerk-Label in der Kopfzeile gegen die tatsächliche Ansicht ehrlich
  halten.

## Zielkriterien (vollständiger Katalog)

Status-Legende: **[x] steht ausschließlich für ERFÜLLT** · **ERFÜLLT** = auf `sammel` vorhanden und verifiziert ·
**TEILWEISE** = Grundlage vorhanden, Kriterium nicht vollständig erfüllt mit `[ ]` markiert ·
**OFFEN** = noch zu bauen, zuständiger Workstream in Klammern ·
**BLOCKED** = Umgebung/ Voraussetzungen fehlen. Gamification darf
Arbeitsweise real beeinflussen, aber nie eine künstliche Qualitätsgrenze
erzeugen: Kein Kriterium darf Arbeit ohne sachlichen Grund blockieren,
und kein Fortschritt wird erfunden.

### Kern 1: Atomisierung und mechanische Kontrolle

- [ ] Research vor Bearbeitung: relevante Dateien, Funktionen, Exports,
  Variablen/Typen, Importe, Abhängigkeiten, Schnittstellen/Contracts,
  Tests, Doku und bekannte Fehler werden ermittelt; Unbekanntes bleibt
  `unknown`/`unverified`, nie plausible Vermutung als Referenz. (Runtime)
- [ ] Granulare Arbeitspakete mit engem Scope, konkreter Aufgabe,
  benötigtem Kontext, Abhängigkeiten, erwartetem Ergebnis,
  Abnahmekriterien, betroffenen Bereichen, erforderlichen Rechten und
  verfügbaren Belegen. (Runtime)
- [ ] Dynamische Granularität: Einfaches nimmt den kurzen Weg, Komplexes
  wird ausreichend zerlegt; verfügbare Agenten und mechanische Skills
  werden berücksichtigt. Keine Sieben-Schritte-Pflicht für Einzeiler. (Runtime)
- [ ] Mechanische Vorprüfung vor dem Coding: Import existiert, Symbol
  existiert und ist exportiert, Signaturen stimmen, Dateien und
  Abhängigkeiten existieren, keine Contract-Widersprüche, betroffene
  Tests benannt. (Runtime)
- [ ] TEILWEISE: Contracts und Evidenz existieren als Runtime-Eingangstore
  (Job-Contracts, Output-Nachweise, XP nur bei verifiziertem Abschluss).
- [ ] TEILWEISE: Editor-Kette ist ansatzweise vorhanden (Researcher/
  Editor/Reviewer-Rollen, Mission-Stufen plan→review→implement→adversarial
  →harden→final-gate→push); die vollständige Kette Research → Atomisierung
  → mechanische Analyse → Contract → Bearbeitung → mechanische
  Verifikation → unabhängige Prüfung → Abnahme ist offen. (Runtime)

### Kern 2: Executable Skills und Runtime-Automatisierung

- [ ] Gemeinsame Skill-Ausführung: versionierter Blueprint,
  Executor-Registry, Abhängigkeitsgraph, parallel ausführbare Schritte,
  deterministische Ein-/Ausgaben, persistente Run-Zustände,
  Ressourcenbudgets, Deduplizierung, Wiederaufnahme, Ergebnisreferenzen,
  Evidenz und Evaluation. (Runtime)
- [ ] Execution Skills und Habit Skills laufen in derselben Skill-Runtime;
  Unterschied nur in Zweck und Entstehung. (Runtime)
- [ ] Execution-Skills für Testanalyse/-ausführung, Code-/Dependency-
  Parsing, Import-/Exportprüfung, Contract-Prüfung, Evidenzsammlung,
  Kontextaufbereitung, Regressionserkennung und Build-Validierung. (Runtime)
- [ ] Skripte werden nicht unkontrolliert aus dynamischen Dateinamen
  geladen; Plugins nur über registrierte, geprüfte Schnittstellen.
  Berechtigungen stehen außerhalb des Prompts und sind technisch
  kontrollierbar; ein Skill erzeugt nie selbst neue Rechte. (Runtime/Vertrag)
- [ ] TEILWEISE: Deterministische Registry vorhanden
  (`factory/lib/skills/runtime/index.mjs`); `runSkillSet()` führt aber
  noch keine vollständigen Verarbeitungsketten aus.
- [ ] Deterministische Arbeit löst keine Modellanfrage aus; Modell nur bei
  echter semantischer Notwendigkeit. Skill-Outjob wird evidenzbasiert
  zur Kuration ausgelöst statt routinemäßig nach jedem Job. (Runtime)

### Project Intelligence und automatisches Testsystem

- [ ] Projektprofil bei Workspace-Registrierung: Technologien, Struktur,
  Testframeworks und -befehle, Build-Konfiguration, Testdateien,
  Import-/Abhängigkeitsgraphen, dokumentierte Prüfverfahren, CI,
  relevante Historie — weitgehend ohne Modellaufrufe. (Runtime)
- [ ] Projekt-Testparser-Plugin mit einheitlichem Adaptervertrag:
  Framework-Erkennung, Konfigurationsinterpretation, Testabhängigkeiten,
  betroffene Tests, Testgraphen, sichere Ausführungspläne, strukturierte
  Ergebnisse, Erkennung veralteter Prüfpläne. Factory-Testmechanismus
  (`factory/test/scope.mjs`) weiterentwickeln, nicht zur Universalanalyse
  erklären. Beginn: Node.js. (Runtime)
- [ ] Automatische Testausführung nach tatsächlichen Änderungen:
  Unabhängiges parallel, Abhängiges sequenziell, gemeinsame Ressourcen
  geschützt; unbekannte Shell-Konstrukte werden nicht blind zerlegt;
  unvollständige Abhängigkeitsanalyse führt nie zu falscher Freigabe;
  vollständig geprüft vs. nur teilweise geprüft ist sichtbar. (Runtime)
- [ ] Isolation: Jeder Testlauf auf unveränderlichem Snapshot mit Hash,
  getrennt von aktiven Agenten-Workspaces; kein agenteneigenes `sleep`/
  Polling; zentrale Runtime verwaltet Prozesszustände und liefert
  Ergebnisse über Events/Queue/Manager-Wakeup zugestellt mit
  exakten Fehlerstellen, Zeilen, Stacktraces, Exit-Codes,
  Snapshot-Hash und Evidenzreferenzen; vollständige Logs archiviert. (Runtime)

### Adaptive Habit Skills und individuelles Nutzerlernen

- [ ] Lokale Precalibration: erkannte Muster aus Code, Doku und Historie
  als ausdrücklich **unverifizierte** Kandidaten mit Herkunft, Triggern
  und Schwellen; Vermutung wird nie als gemessene Gewohnheit dargestellt. (Runtime)
- [ ] API-gestützte Skillset-Erstellung nur nach ausdrücklicher
  Nutzerfrage mit Kostenwarnung; Umfänge Fast (Doku + aktuelle Historie),
  Deep (+ Quellcodeanalyse, vollständige Historie, Doku/Code-Abgleich),
  Full (+ zugängliche GitHub-Aktivität); Zugriffsgrenze der gewählten
  Stufe wird nie überschritten; API-Budget und genutzte Quellen sichtbar. (Runtime/UI)
- [ ] Persistente Ticker mit Vorkommen, Aufgaben/Sessions, Aktualität,
  Erfolgshäufigkeit, Fehl-/Bestätigungsaktivierungen, Nutzen,
  eingesparter Agentenzeit/API-Aufrufen, Basis- und adaptiver Schwelle,
  Verifikationsstatus. Wiederholung allein verifiziert nicht;
  Fehlaktivierungen senken die Aktivierungswahrscheinlichkeit; kein
  Selbstverstärken durch eigene Ausführungen. (Runtime)
- [ ] Datentrennung: Nutzer-/Projektmuster getrennt von Agenteninstanz-
  Fähigkeiten und deren persönlichen Learnings. (Runtime/Vertrag)
- [ ] TEILWEISE: Telemetrie-Grundlage vorhanden (Skill-Aktivierungen,
  XP-Historie, Relations-Fokus) und in der UI sichtbar; Ticker-Logik,
  Precalibration und Skillset-Erstellung sind offen.

### Kern 3: Gacha, Agenten und echte Progression

- [x] ERFÜLLT: Starterteam (Shinon, Vannon, Lhytaria, Lillith, Jenova) ist
  von Beginn an verfügbar und produktiv einsetzbar — Ziehen ist nie
  Voraussetzung für grundlegende Arbeit.
- [ ] Agentenkarten als Persona-Rohlinge: Bild, Name, Lore, Basisrolle,
  Klassen-/Berechtigungsvorlage, Seltenheit, mögliches Skill-Loadout.
  Rekrutierung erzeugt neue persistente Runtime-Identität; Memory und
  Learnings beginnen unabhängig. (Runtime + UI)
- [ ] Klassen als Berechtigungsvorlagen, technisch durchgesetzt:
  erlaubte Unterrollen, Fach-/Prüfungsscopes, max. direkte Unteragenten,
  Rekursion, Hierarchietiefe, parallele Agenten, Delegationsverhalten.
  Seltenheit und Skills erweitern niemals Rechte. Orchestrierung bleibt
  standardmäßig automatisch, granular konfigurierbar wenn gewünscht. (Runtime)
- [x] ERFÜLLT: XP entstehen nur aus nachweisbaren Job-Ergebnissen
  (bestehende Regeln); 4 XP = 1 Coin über eigenen idempotenten
  Coin-Ledger mit Herkunftsreferenz je Rolle (Replay-sicher über
  Zielstand im Belegschlüssel, keine Mehrfachprägung).
- [ ] Coins zum Ziehen: atomare Abbuchung mit Belegschlüssel, kein
  negativer Kontostand bei Parallel-Zügen, idempotente Requests.
  (Runtime-Zieh-Schnittstelle, dann UI)
- [ ] Seltenheit steuert Start-Skill-Vererbung (fusionierte Skills
  bestehender Agenten als Startausstattung mit definierter
  Wahrscheinlichkeit) — Spezifikation ab 6.5 nur teilweise überliefert;
  vor Umsetzung Wortlaut klären. (Runtime)
- [x] ERFÜLLT: Jenova hat keinen freigegebenen Character-Lock im Store und
  zeigt auf Eigentümer-Entscheidung (2026-12-15) ihr Prototyp-Porträt
  `agent-jenova.png` (Status `prototype`) sowie ihre eigenen Zustands-Cuts
  statt eines neutralen Glyphs; übrige Kernfiguren nutzen freigegebene Assets
  (Status `keep` in `ASSET-SOURCES.json`). Herkunft/Status: `factory/ui/ASSET-CREDITS.md`.
- [ ] TEILWEISE: Tägliche Benchmarks sind Teil des Produktversprechens —
  Benchmark-Runner und API (`/api/debug/benchmark`) sind vorhanden;
  eine tägliche Automatik mit festen Zeitpunkten ist zu prüfen und
  ggf. nachzurüsten.

### Querschnitt: Architektur, Workstreams und Abnahme

- [x] ERFÜLLT: Keine zweite Runtime, keine zweite UI, keine zweite
  Wahrheit für Jobs/Skills/Identitäten/Progression; Runtime bleibt
  Quelle der Wahrheit, UI steuert nur über Schnittstellen.
- [x] ERFÜLLT: Arbeit ausschließlich über `sammel` als Integrationsbasis
  mit Themenzweigen, Merge-Push je Slice, Nachrichten-/Diary-Gates.
- [ ] UI- und Runtime-Workstream getrennt (UI: `factory/web/`,
  `factory/ui/`, UI-Tests/Doku; Runtime: `factory/lib/`, `factory/server/`);
  gemeinsame Verträge in `factory/shared/` nur nach Abstimmung; vor
  Änderungen an parallel bearbeiteten Dateien SHA-256 prüfen und neu
  lesen. Reihenfolge: Runtime-Härtung → Büro 2.0 UI-only → Integration.
- [x] ERFÜLLT: Visual Truth Loop als Abnahmeform — gerenderte Anwendung
  prüfen (Preview/Chromium + Vision), Interaktionen tatsächlich
  ausführen, Animationen in Eintritt/Bewegung/Ende beobachten,
  Typografie/Semantik/Responsive prüfen; Status ausschließlich
  PASS/FAIL/BLOCKED/NOT TESTED.
- [ ] BLOCKED (Umgebung): `npm run assets:check` läuft in dieser
  Windows-Node-Umgebung vorbestehend nicht (ESM-Pfadfehler);
  In-App-Preview-Werkzeuge sind in der WhatsApp-Session nicht verfügbar
  (per Chromium+Vision ersetzt; formale Preview-Abnahme offen).
- [x] ERFÜLLT: Ehrlichkeitsregeln der UI — unbekannt bleibt unbekannt,
  Fehler heißt gescheitert, keine erfundenen Metriken/Aktivitäten/
  Beziehungen, fehlende Werte nie als Null.

### Rückverfolgbarkeit Spec → Kriterien

| Spec-Abschnitt | Katalog-Abschnitt |
|---|---|
| 0 Produktdefinition / Leitplanke | Querschnitt (keine zweite Runtime/Wahrheit, Gamification ohne Qualitätsgrenze) |
| 1 Ausgangspunkt | Querschnitt (sammel, Workstreams, Verträge) |
| 10.1 Bild-Fallback-Regel | Animationsvertrag + Asset-Regeln (kein fremdes Gesicht, Jenova-Prototyp statt Glyph) |
| 2.1–2.4 Kern 1 Atomisierung | Kern 1 |
| 3.1–3.3 Executable Skills | Kern 2 |
| 4.1–4.4 Project Intelligence | Project Intelligence und automatisches Testsystem |
| 5.1–5.3 Habit Skills | Adaptive Habit Skills und individuelles Nutzerlernen |
| 6.1–6.5 Kern 3 Gacha/Progression | Kern 3 (ab 6.5 Wortlaut klären) |
| 10.2–10.12 Animation | Animationsvertrag 10.3–10.12 + Bewegungs-Tabelle oben |
| Visual Truth Loop | Querschnitt (Abnahmeform) + Übergabe-Abschnitt |

