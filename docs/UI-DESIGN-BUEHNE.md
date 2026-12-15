# Design der Bühne (Chat wird Spiel)

Stand: 2026-12-14. Diese Datei ist die Design-Wahrheit der Oberfläche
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
driftet, und keine Kamera, die ohne Anlass schwenkt. Der Status-Poll ist ein
Ereignis: jeder neue Stand schickt einen Tick durch den Graphen (Ring,
Kantenlauf) — Polling ohne Änderung löst keinen Tick aus. Danach steht das Bild ruhig. Schleifen laufen nur, solange ein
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
| Fusion | Vorgang läuft, Ergebnis da | 260 ms nach erfolgreicher Runtime-Antwort | `ease-in-out` |
| Knoten im Graph | Zustand oder Position ändert sich | ereignisgebunden | gedämpfte Feder (0,16 / 0,78) |
| Tab/Antwort | Klick hat gewirkt | < 100 ms | sofort |
| Figur spricht (Talking) | Nachricht wirklich gesendet/empfangen | ≤ Dauer des UI-Ereignisses (Chat→Bühne max. 780 ms) | Eintritt, einmalig |
| Positionswechsel (Walking) | echte Bühnenpositionsänderung | Dauer der Scheduler-Animation | gedämpfte Feder |
| Auftrag zugewiesen (job.assigned) | Agent erhält Arbeit | Übergang zur Arbeitsposition (Feder) | gedämpfte Feder |
| Skill aktiviert/gelernt | Skill-Einsatz aus Telemetrie | kurz, einmalig (≤ 900 ms wie Partikel) | `ease-out` |
| Level-Up (skill.upgraded) | Stufe aus Runtime gestiegen | 620 ms, einmalig | `ease-out` |
| Beziehung bestätigt | Relationsänderung aus Runtime | dezente Kantenaktualisierung, kein Flash | ruhig |

Regeln: Tap-Antwort unter 100 ms (gemessen 65 ms), nichts Blockierendes über
400 ms, Versatz 60–90 ms statt alles gleichzeitig, Austritt schneller als
Eintritt, reduzierende Bewegung ersetzt Bewegung durch kurze Blende.
Die Zeilen „Figur arbeitet/wartet/blockiert/fertig/Fehler“ sind die
Reaktionen auf `job.started`/`job.waiting`/`job.blocked`/
`job.completed`/`job.failed` aus 10.4; fehlt ein Event, entfällt seine
Zeile ersatzlos.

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
- Dauerhafte Effektflächen nur statisch und nicht ablenkend (z. B. ruhige
  Vignette); Scanlines/Halftone liegen nie permanent über Status oder
  Text — sie gelten nur ereignisgebunden oder gar nicht. Das Verbot
  der Dauerdekoration in der Leitlinie geht dieser Liste vor.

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
- Der Canvas-Graph ist eine rein visuelle Ergänzung: Alle Graphzustände
  stehen zusätzlich als DOM-Statusliste bzw. `aria-live`-Region mit
  Text bereit (Screenreader-Alternative); der Canvas trägt keine
  exklusive Information.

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
- [x] ERFÜLLT: Jenova ohne freigegebenes Produktionsbild zeigt neutrales
  Glyph statt Proto-Gesicht oder geliehener Figur; übrige Kernfiguren
  nutzen freigegebene Assets (Status `keep` in `ASSET-SOURCES.json`).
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
| 10.1 Bild-Fallback-Regel | Animationsvertrag + Asset-Regeln (kein fremdes Gesicht, Jenova-Glyph) |
| 2.1–2.4 Kern 1 Atomisierung | Kern 1 |
| 3.1–3.3 Executable Skills | Kern 2 |
| 4.1–4.4 Project Intelligence | Project Intelligence und automatisches Testsystem |
| 5.1–5.3 Habit Skills | Adaptive Habit Skills und individuelles Nutzerlernen |
| 6.1–6.5 Kern 3 Gacha/Progression | Kern 3 (ab 6.5 Wortlaut klären) |
| 10.2–10.12 Animation | Animationsvertrag 10.3–10.12 + Bewegungs-Tabelle oben |
| Visual Truth Loop | Querschnitt (Abnahmeform) + Übergabe-Abschnitt |

