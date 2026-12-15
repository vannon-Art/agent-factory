# Design der Bühne (Chat wird Spiel)

Stand: 2026-12-14. Diese Datei ist die Design-Wahrheit der Oberfläche
`factory/web/neu/`. Tokens stehen in `factory/web/neu/tokens.css`; Komponenten
lesen nur diese Werte.

## Leitlinie

Chat ist der Eingang, die Bühne ist der Zustand. Jede Bewegung zeigt einen
echten Runtime-Zustand oder ein echtes Ereignis. Kann eine Animation diese
Frage nicht beantworten (welches Ereignis war das?), wird sie entfernt.

**Keine Dauerdekoration.** Es gibt keinen Staub, der nur der Optik wegen
driftet, und keine Kamera, die ohne Anlass schwenkt. Der Status-Poll ist ein
Ereignis: jeder neue Stand schickt einen Tick durch den Graphen (Ring,
Kantenlauf). Danach steht das Bild ruhig. Schleifen laufen nur, solange ein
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
- Schatten: eine Stufe `--shadow-stage`, weich und farbig, Richtung oben.

## Bewegungs-Tabelle (vor dem Code festgelegt)

| Element | Was die Bewegung sagt | Dauer | Kurve/Feder |
|---|---|---|---|
| Chatnachricht erscheint | neue Nachricht ist da | 240 ms | Eintritt `cubic-bezier(.22,1,.36,1)` |
| Chat → Bühne (Lichtvorhang) | Arbeit hat begonnen | 780 ms | Eintritt, einmalig |
| Boot-Figur tritt ins Licht | Figur ist geladen | 620 ms | Eintritt, Versatz 90 ms |
| Status-Poll | der Stand ist frisch | 1 200 ms | lineare Spur, einmal |
| Figur arbeitet | jemand arbeitet gerade (Zustand) | 2 200 ms Loop | `ease-in-out` |
| Figur wartet | wartet auf Antwort (Zustand) | 3 400 ms Loop | `ease-in-out` |
| Figur blockiert | braucht eine Entscheidung (Zustand) | 1 800 ms Loop | `ease-in-out` |
| Figur fertig | Abschluss ist eingetreten | 620 ms | `ease-out`, einmalig |
| Figur Fehler | Fehlschlag ist eingetreten | 420 ms | `ease-in-out`, einmalig |
| Partikel | ein echtes Ereignis (Start, Erfolg, Blockade) | 900 ms | `ease-out`, einmalig |
| Fusion | Vorgang läuft, Ergebnis da | 260 ms nach Antwort | `ease-in-out` |
| Knoten im Graph | Zustand oder Position ändert sich | Feder (0,16 / 0,78) | gedämpfte Feder |
| Tab/Antwort | Klick hat gewirkt | < 100 ms | sofort |

Regeln: Tap-Antwort unter 100 ms (gemessen 65 ms), nichts Blockierendes über
400 ms, Versatz 60–90 ms statt alles gleichzeitig, Austritt schneller als
Eintritt, reduzierende Bewegung ersetzt Bewegung durch kurze Blende.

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
- Kein zweiter Eingabeweg neben dem Chat.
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
  Rückkehr zum Idle-Bild. Keine Wiederholung durch Polling,
  Re-Rendering oder erneutes Öffnen des Inspektors. Bei einem neuen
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
| relation.confirmed | Beziehung wird sichtbar aktualisiert |

Nicht vorhandene Events werden nicht durch UI-Heuristiken ersetzt.
Fehlt ein Event, gibt es auch keine dazugehörige Animation.

### 10.5 Graph- und Netzwerkbewegung

- Stabile Knotenpositionen, solange sich die Szenenstruktur nicht ändert.
- Positionsänderungen werden gedämpft interpoliert; keine dauernde
  Neuberechnung mit sichtbarem Zittern.
- Kanten ausschließlich aus echten Parent-/Child-, Delegations- oder
  bestätigten Relations-Daten. Aktive Delegationen erhalten eine dezente
  Richtungsanimation; abgeschlossene Verbindungen bleiben nach den
  Filterregeln sichtbar oder werden ausgeblendet.
- Keine Kanten allein zur optischen Verdichtung. Bei vielen Agenten
  Gruppierung und Detailansichten statt Überlastung.

### 10.6 Chat- und Sprechblasen

- Sprechblasen gehören immer zu einer konkreten Agenteninstanz; Inhalt
  stammt aus echten Nachrichten oder freigegebenen Runtime-Ereignissen.
  Keine erfundenen Kommentare, Gedanken oder Social-Aktivitäten.
- Bei mehreren gleichzeitigen Nachrichten wird priorisiert,
  Überlagerungen werden vermieden. Eine Nachricht erscheint nicht
  mehrfach nur weil sie erneut per Polling geliefert wird. Nach Ablauf
  bleibt sie im Aktivitäts-Feed nachvollziehbar. Auf Mobilgeräten
  verdeckt die Sprechblase weder ausgewählten Agenten noch Auftragsleiste.

### 10.7 Effekte und Übergänge

Die Effekt-Assets `fx-dust-motes.png`, `fx-sparks.png`,
`fx-scanlines.png`, `fx-neon-bloom.png`, `fx-rain-fine.png`,
`fx-fog-vignette.png` und `fx-halftone-dots.png` sind rein visuell:
- Effekte dürfen keine nicht existierenden Runtime-Zustände darstellen.
- Sparks nur bei tatsächlichem Ereignis (z. B. bestätigte Fusion),
  Neon-Bloom nur als begrenzte Hervorhebung.
- Dust/Fog beeinträchtigen die Lesbarkeit nicht; Scanlines/Halftone
  liegen nicht permanent über Statusinformationen.
- Keine Effekte pro Renderframe neu erzeugen oder laden.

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

- `prefers-reduced-motion` wird berücksichtigt; Positionsanimationen und
  Partikel werden deaktiviert oder durch unmittelbare Zustandswechsel
  ersetzt. Statusinformationen bleiben vollständig sichtbar.
- Kein Status wird ausschließlich durch Bewegung, Farbe oder Effekt
  vermittelt. Fokusführung und Tastaturbedienung funktionieren auch bei
  geöffnetem Inspektor. Animierte Elemente blockieren keine Eingaben.

### 10.10 Performance

- Keine Animation löst unnötige React-Renders aus. Vorhandene Canvas-
  und Physics-Implementierungen werden weiterverwendet, sofern sie die
  Anforderungen erfüllen. PNGs werden zentral geladen und wiederverwendet.
- Offscreen- und nicht sichtbare Animationen werden gedrosselt oder
  pausiert. Bei geringer Hardwareleistung wird die Effektqualität
  reduziert, ohne Runtime-Funktionalität zu verlieren. Animationen
  lösen keine zusätzlichen API-Abfragen pro Frame aus und blockieren
  keine Runtime-Worker.

### 10.11 Scheduler-Verantwortung

Der UI-Scheduler ist alleiniger Besitzer der Bühnenchoreografie:
Die Runtime liefert Ereignisse und Zustände, der Scheduler übersetzt
sie in visuelle Sequenzen, Komponenten stellen den aktuellen visuellen
Zustand dar. Komponenten erzeugen keine konkurrierenden eigenen
Animationstimer. Keine zweite Scheduler-Implementierung; bestehende
Scheduler-Verträge und Eigentumsregeln bleiben erhalten.

### 10.12 Abnahmekriterien für Animationen

Eine Animation gilt erst als fertig, wenn: ihr Auslöser nachweisbar ist,
das richtige Asset verwendet wird, die definierte Dauer eingehalten
wird, sie nicht durch Polling oder Re-Rendering dupliziert wird, sie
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
  bleibt die lokale Importreferenz. Jenovas `proto/`-Assets sind nicht
  freigegeben (neutrales Glyph, kein geliehenes Gesicht).
- Stand bei Übergabe: `sammel` enthält die Slices 1–13 (UI-Slice mit
  Kopfzeile/Leiste/Inspector-Tabs/Feed/Auftragsleiste, Mobile-Optimierungen
  und Inspektor-Anreicherung, Jenova-Glyph, Motion-Kurven, Skills-Live mit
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

