# Live-Findings aus dem Leitstand — Auswertung 21.12.2026

**Stand:** 21.12.2026, 05:05 UTC
**Art:** Live-Befunde (Nutzerbeobachtung im laufenden Leitstand, gesichtet und gegen den Baum geprüft)
**Bezug:** Branch `sammel`, Stand `e286598` (Daemon `npm start` auf `http://127.0.0.1:7717`); Codeanker in `factory/app/*.jsx`, `factory/app/client/*.mjs`, `factory/api/routes.mjs`, `factory/evolution/service.mjs`, `factory/providers/index.json`, `factory/keys.example`.
**Belege:** Codeanker je Befund unten; keine erfundenen Messwerte, keine Provider-Nachbefragung.
**Status:** in Arbeit — Slice 1 „Arbeit sichtbar machen“ baut Pool-/Verbrauchssicht und Routine-Klarstellung (2.4.3, 2.5.5, 2.5.6); Slice 2 „Layout und Bühne“ bringt Titel/Favicon, Sticky-Abstände, Erklaerkarte und begrenzte Subpanels (2.3.1, 2.3.2, 2.3.4, 2.3.5); Slice 3 „Hauptbildschirm“ macht Chat und Graph zur festen Fläche, Fachansichten zur Schublade (2.3.6) und beendet den Dauer-Status „gescheitert“ durch abgelöste Fehlschläge (2.1.1); Slice 4 „Chat-Klarheit“ zeigt die Verstanden-Zeile und markiert überholte Fehler (2.2.1/2.2.3 teilweise). Fix zum Werkstatt-Klick: der Trim des letzten Slice hatte `Empty` aus `EvolutionView.jsx` entfernt (ReferenceError erst beim Öffnen der Werkstatt); `Empty` liegt jetzt in `EvolutionRunCard.jsx`, `ui.layout.jsx_components_resolve` prüft alle JSX-Komponenten statisch, Screenshot-Beleg unter `.freebuff/context/shots/` (nicht committet) ohne Konsolenfehler. Offen: 2.1.2–2.1.4, 2.2.2 (Chat als einzige Arbeitsfläche), 2.3.3 (doppelte Figuren), 2.4.1/2.4.2/2.4.4, 2.5.1–2.5.4, 2.6, 2.7.

## 1. Was der Nutzer im laufenden Leitstand gesehen hat

Ein Nutzerlauf im geöffneten Leitstand (Workspace `AutoCheese`, Missionen vom 20./21.12.) zeigte fünf wiederkehrende Muster: alte Fehlermeldungen bleiben stehen, der Graph erzählt je Tab etwas anderes, der Chat ist eine Spur statt einer Arbeitsfläche, Fehlschläge sind als Wort allgegenwärtig aber ohne Ort/Zeit/Grund, und Einstellungen/Kosten/Prozesse sind in der App nicht sichtbar oder steuerbar. Dazu die Evolution-Ansicht: 5 Routine-Läufe, 0 Prompt-Bausteine, 0 Skill-Bausteine, 0 Intents, veraltete Anbieterzahl („6 Anbieter") und Modellname mit doppeltem Anbieterpräfix (`nvidia/nvidia/…`).

## 2. Befunde

### 2.1 Status- und Fehlerwahrheit (P0)

- **2.1.1 Alte Fehler wirken wie Gegenwart.** `client/lage.mjs` wählte `latest(job => state === 'failed')` über alle Jobs; ein alter Fehlschlag blieb als aktuelle Lage stehen, auch wenn danach neue Läufe starten. Befund des Nutzers: „Fehlermeldungen sind persistent, neue Läufe zeigen alten Status". **Teilweise erledigt:** `currentBlockers` in `client/lage.mjs` zählt nur nicht abgelöste Blocker (kein `replacesJobId` zeigt darauf, keine spätere bestandene Runde derselben Rolle/Mission); Zähler, Ton und Todos der Lage kommen daraus. Die `RootCauseCard` war bereits abgelöst- und erfolgsbewusst (`root-cause.mjs`). Offen: TopBar-KPI zählt weiter alle historischen Jobzustände, und alte Chat-Fehlermeldungen bleiben als Verlauf im Thread stehen.
- **2.1.2 „ÜBERALL GESCHEITERT", nirgends wo/wann/warum.** Fehlschläge stehen als Wort in Karten, Chips, Bannern; der Grund steht im Rohergebnis (`result.error`, `result.code`, `provider.attempts`), aber nicht in der Ansicht. Es fehlt eine ruhige, dauerhafte Diagnosefläche je Vorfall (Rolle, Zeitpunkt, Code, Providerwechsel, Wiederholung). Befund: „warum was gescheitert ist ist ein Suchspiel".
- **2.1.3 Retry sieht aus wie ein echter Block.** Ein Lauf, der nur wiederholt wird (Retry-Generation, Routine-Retry), trägt denselben Zustand und dieselbe Darstellung wie ein harter Block; der Nutzer kann dem Status nicht mehr trauen. Befund: „Block der nur ein Retry startet sieht genauso aus wie ein echter Block".
- **2.1.4 Graph ist über Tabs inkonsistent.** Der Graph wird in `App.jsx` pro Render aus `state.graph` plus `jobs/events` projiziert und an `StageColumn` gereicht; Tab-Ansichten zeigen unterschiedliche Knoten/Kanten zum selben Zeitpunkt (Threads/Missionen nur in einigen Tabs, Filter je Ansicht). Befund: „Graph ist inkonsistent über tabs hinweg".

### 2.2 Chat als Arbeitsfläche (P0)

- **2.2.1 Chat ist eine Trace-Verschachtelung, kein Agenten-Chat.** `ChatView.jsx` zeigt Ereignis-/Antwortspuren; Rollenidentität (Shinon/Orchestrator, Vannon) ist nicht als Gegenüber erlebbar. Befund: „Der Chat ist immer noch nur eine Trace-Verschachtelung und kein User-Agent-Chat".
- **2.2.2 Funktionen sind gesplittet statt im Chat.** Mission, Thread, Aufträge liegen als getrennte Tabs/Ansichten neben dem Chat; der Nutzer will **den Chat als Arbeitsfläche**: dort mit einer Figur (Shinon, Vannon, …) in ihrer Stimme schreiben, intern mit Runtime-Tools, um Jobs/Missionen zu starten. Befund: „DER CHAT IST DIE ARBEITSFLÄCHE, keine Funktionssplittung und -verteilung".
- **2.2.3 Eingriff mitten im Lauf fehlt.** **Teilweise erledigt (Verstanden-Zeile):** unter jeder Nutzernachricht mit Antwort zeigt `understandingFor` in `client/chat.mjs` „<Figur> hat verstanden: «…»“ aus echten Thread-Daten; ein alter Fehlschlag, nach dem der Thread weitergelaufen ist, trägt statt „Fehler“ das Badge „ueberholt“ (`supersededErrorIds`, `ChatMessage.jsx`). Offen bleiben echte Eingriffe (Cancel/Stopp) mitten im Lauf. Ursprünglicher Befund: Es gibt keinen Cancel/Stopp-Pfad für einen laufenden Job in der API (`factory/api/routes.mjs` kennt kein `cancel`/`stop`); ein Eingriff mitten in Mission/Auftrag ist nicht vorgesehen, und eine Rückmeldung „Auftrag verstanden als …" vor dem Start fehlt. Befund: „wie kann ich mid task/mission eingreifen ohne Systemkonflikt" / „wie kann ich sicher sein dass meine Aufgabe richtig verstanden wird".

### 2.3 Layout, Viewport und Bühne (P1)

- **2.3.1 Viewport-Skalierung quetscht und überschreibt.** Befund: „der viewport ist buggy, Skalierungen funktionieren nicht richtig, eine Bildschirmanpassung quetscht/überschreibt und skaliert in Formate die nicht menschlich und nicht logisch sind". **Teilweise erledigt:** Sticky-Abstände kommen aus `--top-h` (`theme.css`: 56 px, unter 1480 px 86 px, unter 760 px 0), `.side-rail` und `.chat-rail` folgen der Kopfzeile statt fester Pixelwerte, die Chat-Höhe nutzt `100dvh` mit `100vh`-Rückfall. Ein visueller Browser-Gegencheck (Screenshots) war an diesem Tag nicht möglich (Headless fehlgeschlagen); offen bleibt die Prüfung bei starkem Zoom und auf realen Mobilgeräten.
- **2.3.2 Meldungen stapeln und verdrängen den Graphen.** Befund: „warum stapeln sich alle Meldungen statt ausgeblendet zu werden und den Platz im Graph für die Gamification-Visualisierung zu nutzen". **Teilweise erledigt:** die Subpanel-Inhalte scrollen begrenzt (`stage-deck.css`, `.inspector-panel` max-height `min(340px, 38vh)`), die neue Erklaerkarte startet eingeklappt (`<details>`), sodass sie keine Zeile dauerhaft belegt.
- **2.3.3 Figuren erscheinen doppelt**; der Nutzer weiß nicht, welche Figur welche Rolle/Identität hat (Darstellung vs. interner Chat-Agent). Befund: „warum erscheinen manche Charaktere doppelt".
- **2.3.4 Namen/Favicon.** Kein Browser-Icon, Name „Factory-Live-RPG" statt eines erklärenden Namens. Befund: „warum Factory-Live-RPG? warum kein Browser-Icon?". **Erledigt:** `index.html` trägt Titel „Agent Factory · Leitstand", ein Inline-SVG-Favicon und `theme-color`; die Kopfzeile heisst „Leitstand · echte Laeufe" statt „Live-Abenteuer".
- **2.3.5 Erklärbarkeit der Mechanik.** Nirgends steht, wie die Factory funktioniert und welchen Einfluss eine Aktion hat; „Wahrheit" als Etikett in der UI ist keine Antwort, wenn die UI danach wieder etwas anderes behauptet. Befund: „woher weiß der Nutzer wie die Factory funktioniert". **Teilweise erledigt:** die Erklaerkarte „So arbeitet die Factory" (`HelpPanel.jsx`, `client/help.mjs`) erklärt Chat, Auftraege, Missionen, Lieferung/Anwenden, Zustaende und Werkstatt/Pool in einem Ort; sie ist eingeklappt und belegt keinen dauerhaften Platz.

### 2.4 Wer arbeitet, womit, wohin (P1)

- **2.4.1 Patch-Anwendung: alles oder nichts?** Die Runtime schreibt Patches als Deliverable (`job.deliverable.patch`, je Lauf ein vollständiges Diff gegen die Baseline); `applyDeliverable` wendet ein Deliverable als Ganzes an, `applyUnifiedDiff` prüft den Kontext. Der Nutzer fragt zu Recht: was passiert, wenn er Patch 1 und 4 anwendet und 2 und 3 „vergisst"? Befund: kein sichtbarer Abhängigkeits-/Reihenfolge-Hinweis zwischen Lieferungen.
- **2.4.2 Leerer Ordner mit Bauauftrag.** Nicht erklärt: was bei leerem Workspace passiert (Planungskette aus Perspektiven, dann Vertrag, dann Dateien) und woran der Nutzer den Fortschritt erkennt.
- **2.4.3 Modell-/Key-Übersicht fehlt.** Keine Ansicht „welches Modell wurde wann/wofür genutzt", kein Key-Verbrauch (Tokens/Aufrufe je Key), keine Wartezeit-Messung „wie viel Zeit warte ich, während nichts passiert". `/api/pool` liefert Zähler, die UI zeigt sie nicht. **Teilweise erledigt:** `/api/pool` liefert jetzt `usage` je Anbieter/Modell (Jobs, bestanden/gescheitert, Tokens, Laufzeit) aus echten Job-Ergebnissen, und die Werkstatt zeigt Pool-Zähler samt Verbrauch (`PoolPanel.jsx`, `client/pool.mjs`). Offen: Key-Verbrauch je einzelnem Key und Wartezeit-Erfassung.
- **2.4.4 Sequenz → Ergebnis nicht nachvollziehbar.** Der Nutzer kann in der App nicht nachvollziehen, welche Ereignis-/Jobsequenz zu welchem Ergebnis führte. Der Evil Twin erklärt im Graph/Board seine Befunde nicht (`result.findings` bleibt Rohtext).

### 2.5 Einstellungen, Keys, Modelllisten, Werkstatt (P1)

- **2.5.1 Keine Einstellungen/Keys in der App.** Es gibt keine UI/API zum Eintragen von Keys oder Einstellungen (`factory/api/routes.mjs` führt `/api/health`, `/api/snapshot`, `/api/graph`, `/api/jobs`, `/api/missions`, `/api/threads`, `/api/deliverables`, `/api/skills`, `/api/agents`, `/api/events`, `/api/evolution`, `/api/hub`, `/api/effort`, `/api/contracts`, `/api/pool` — kein `settings`/`keys`). Befund: „warum kann ich keine Einstellungen in-app vornehmen und keine Keys eintragen?".
- **2.5.2 keys.example unvollständig?** Geprüft: `factory/keys.example` führt inzwischen Endpunkte und 12 Anbieter (Stand `e286598`, `factory/providers/index.json`); der Eindruck „3× NVIDIA, 2× Agnes, keine Endpunkte" stammt aus dem älteren Stand vor `9ae3892`. **Überholt** — Vorlage bleibt zu prüfen (echte Vorlage gegen Live-UI).
- **2.5.3 Nur 2 Modelle je Anbieter, kein Live-Abruf.** `factory/providers/index.json` führt je Anbieter eine kurze, statische Modellliste (z. B. `nvidia` 2, `agnes` 2; `hanzo` 9). Es gibt keinen Live-Abruf (`/models`) und keine Anzeige weiterer beim Anbieter verfügbarer Modelle. Befund: „warum darf ich nur 2 Modelle nutzen, ist da hardcode? warum nicht live API abfragen".
- **2.5.4 Keys nicht parallel/budgetiert.** Der Key-Router (`factory/routing/router.mjs`) gibt jedem Key eigenes RPM-/TPM-Fenster; ob parallele Läufe alle Keys ausnutzen (`config.workers`), wird nicht angezeigt, und ein Budget „anhand der echten Key-Anzahl" wird nirgends erklärt oder gesetzt (`rpmLimit` je Anbieter statisch).
- **2.5.5 Werkstatt-Modellwahl: nur Routine?** `evolution/service.mjs` `setModel` speichert `evolution.provider` — die Werkstatt wählt das **Routine-Modell**, nicht den globalen Pool. Befund des Nutzers: „wenn ich in der Werkstatt ein Modell speichere, ist es dann aus dem globalen Pool?" — Antwort heute: nein, nur für die Routine. **Erledigt (Klartext in der UI):** die Werkstatt schreibt es an die Modellwahl und nennt den globalen Projekt-Pool als eigene Sicht daneben.
- **2.5.6 Modellname doppelt präfixiert.** In der Live-Ausgabe erscheint `nvidia/nvidia/nemotron-3.5-super-vl-120b-a12b` (Provider-ID + bereits qualifizierte Modell-ID). Befund aus dem Screenshot-Text. **Erledigt:** `modelLabel` in `client/pool.mjs` vermeidet das doppelte Präfix in Modellwahl, Laufkarten und Verbrauchszeilen.

### 2.6 Prozesse und Hardware (P2)

- **2.6.1 Prozesse nicht sichtbar/beendbar.** Es gibt keine API zum Auflisten/Beenden der Factory-Prozesse; in der UI nicht steuerbar. Der `node`-Kindprozess ist generisch (`node`), nicht namentlich erkennbar. Befund: „wieso kann ich nicht alle Prozesse sicher beenden über die Weboberfläche, wieso hat der Prozess nur ein node child statt namentlich erkennbar zu sein".
- **2.6.2 Keine Lastanzeige.** Keine Anzeige, wie viel Hardware/CPU die Factory belegt.

- **2.3.6 Hauptbildschirm statt Tab-Verschachtelung (Slice 3).** Befund: „GRAPH UND CHAT ZUM MAIN BILDSCHIRM MACHEN, KEINE 100 TABS PANEL-VERSCHACHTELUNGEN". **Erledigt:** Fachansichten (`Auftraege`, `Missionen`, `Gilde`, `Gefaehrten`, `Beute`, `Werkstatt`, `Projekte`) liegen in `PaneDrawer.jsx` und legen sich als Schublade mit Hintergrund und Knopf „Zur Buehne“ ueber die Buehne, statt sie zu ersetzen; `App.jsx` reicht der `StageColumn` keine Fachansicht mehr als Kind, Chat und Graph bleiben immer gemountet. Die Spuren unter der Buehne (Chronik/Kontext/Ereignisse/Verlauf) starten eingeklappt in `<details class="stage-spuren">`. Offen: manueller Klick-Durchlauf im Browser (Headless war an diesem Tag nicht arbeitsfaehig: `capture_screenshot` lieferte kein PNG, agent-browser-Daemon antwortete nicht).

### 2.7 Doku- und UX-Wahrheit (P2)

- **2.7.1 Warum überall „gescheitert"?** Der Zustandstext wird in mehreren Komponenten unabhängig gesetzt (LageBar, BattleHud, Chips, HUD); kein gemeinsamer Status-Vertrag mit Ursache, Zeit und nächster Handlung.
- **2.7.2 Keine menschennahe Sprache für Fehlschläge.** `humanStatusText` ersetzt Codes, aber die eigentliche Ursache (Provider-Timeout, Vertragsfehler, Key fehlt) erscheint nicht als Satz mit Handlungsvorschlag.

## 3. Was bereits erledigt ist (gegen den Baum geprüft)

- **Workspace-Erinnerung:** `d5ff919` „Das zuletzt geoeffnete Projekt bleibt jetzt erinnert" — `factory/app/client/workspace-restore.mjs` + `use-workspace-restore.mjs` speichern die Workspace-ID und prüfen sie beim Laden gegen die echte Liste. Der Befund ist damit im Kern gebaut; zu prüfen bleibt die Abdeckung über Neustarts (Reload ✓, Daemon-Neustart = Browser-Reload).
- **Keys-Vorlage und Anbieterzahl:** `9ae3892` brachte 12 Anbieter in `factory/providers/index.json`, Endpunkt-Overrides und die schlichte `.env`-Vorlage mit allen `*_BASE_URL`-Zeilen; die Live-Ausgabe „6 Anbieter" ist ein älterer Stand.

## 4. Vorgeschlagene Slice-Reihenfolge

1. **Status-Wahrheit (2.1):** alte Fehler nicht mehr als Gegenwart, Retry ≠ Block, ein Statusvertrag mit Ursache/Zeit/Handlung, Graph-Konsistenz über Tabs.
2. **Chat als Arbeitsfläche (2.2):** Persona-Chat mit Runtime-Tools, Verständnis-Rückmeldung vor Start, Eingriff/Cancel.
3. **Sichtbarkeit von Arbeit (2.4/2.5):** Modell-/Key-/Zeitverbrauch, Pool-Sicht in der UI, Live-Modellliste, Werkstatt-Modell = global oder klar Routine.
4. **Layout/Bühne (2.3/2.7):** Viewport, Meldungsstapel, doppelte Figuren, Erklärkarten, Favicon/Name.
5. **Prozesse/Hardware (2.6):** Prozessliste mit Namen und sicherem Beenden in der UI.
