# Leitstand-UI: visuelle Prüfung und zwei Layout-Fixes (20.12.2026)

**Stand:** 20.12.2026
**Art:** UI-Audit
**Bezug:** lokaler Leitstand (Daemon `factory/api/main.mjs` plus Vite-Preview) im leeren Betriebszustand, ohne Jobs, Missionen oder Threads; Gemessen in 1440×900, 1024×659 und 390×844.
**Belege:** Codeanker `factory/app/App.jsx`, `factory/app/GameStage.jsx`, `factory/app/chat-rail.css`, `factory/app/mobile.css`, `factory/app/theme.css`, `factory/app/stage-deck.css`, `factory/app/TopBar.jsx`; Pflichttests `tests/ui/layout-density.test.mjs`; Mutanten in `tests/mutation/layout.json`.
**Status:** erledigt — Fixes im Arbeitsstand 20.12.2026, Nachprüfung im Preview-Browser bestanden.

## 1. Befunde der ersten Prüfung

### 1.1 Eingeklappte Kommando-Leiste zeigte abgeschnittenen Chat-Inhalt

- **Vorher:** Bei 1024 und 1440 px war die Spalte `.chat-rail.is-collapsed` 46 px breit, aber `.chat-view` blieb mit `display: flex` und 177 px Breite bei x = −48 geöffnet; in jedem Tab außer Kommando waren Textfetzen sichtbar. Mobil (390 px) ergab `.workbench.is-chat-collapsed` die Spalten `46px minmax(0, 1fr)`: die Fachansicht schrumpfte auf 300 px, und die Gilde-Ansicht lief mit `scrollWidth` 402 px gegen `innerWidth` 390 px über.
- **Ursache:** `ChatView` wurde in `App.jsx` auch im eingeklappten Zustand gerendert, und die Desktop-Regel `.workbench.is-chat-collapsed` schlug die mobile Stapel-Regel `grid-template-columns: 1fr`.
- **Fix:** `.chat-rail.is-collapsed .chat-view { display: none; }` blendet die Chat-Ansicht eingeklappt aus; unter 900 px setzt `.workbench.is-chat-collapsed` auf eine Spalte zurück, die Statusleiste wird zur horizontalen Zeile über der Ansicht.
- **Nachher:** 1024 und 1440 px: Leiste 46 px, `.chat-view` mit `display: none`, Fachansicht 918 px bzw. 1334 px. 390 px: Leiste 360×38 px über der Ansicht, Fachansicht 360 px (Gilde ohne horizontalen Überlauf), kein Seiten-Überlauf (380/380 px).

### 1.2 KPI-Leiste über 1180 px angeschnitten

- **Vorher:** Bei 1440 px bekam `.kpi-strip` 344–367 px sichtbare Breite bei 375–381 px Bedarf; „GESCHEITERT“ und „MISSIONEN AKTIV“ wurden beschnitten. Bei 1280 px waren es 207 px bei 375 px Bedarf. Mobil (390 px) kürzte `.kpi-label` das Label „MISSIONEN AKTIV“ per Ellipse auf 73 px.
- **Ursache:** Die Kopfzeile hielt drei Spalten (`auto minmax(0, 1fr) auto`) bis 1180 px herunter; Statusleiste und Marke ließen der KPI-Leiste zu wenig Platz, die Restbreite verschwand im horizontalen Scrollbereich.
- **Fix:** Die Kopfzeile bricht unter 1480 px auf Marke plus KPIs oben und die Statusleiste in der zweiten Zeile um (`theme.css`); die Grenze für das Zwei-Spalten-Monitorraster bleibt bei 1180 px. Mobil (`mobile.css`) umbrechen KPI-Labels mit `white-space: normal`, statt zu kürzen.
- **Nachher:** 1024 px: KPI-Leiste 725 px, alle Labels vollständig. 1440 px: Kopfzeile 101 px hoch, KPI-Leiste 1141 px, alle vier KPIs vollständig sichtbar. 390 px: „MISSIONEN AKTIV“ steht zweizeilig in der Zelle (73/73 px), kein Überlauf. 1600 px: wieder einzeilige Kopfzeile (61 px), KPI-Leiste 527 px.

### 1.3 Pausenlager in der angedockten Bühne angeschnitten

- **Vorher:** Die angedockte Bühne (`.game-stage.is-docked`, `max-height: min(48vh, 400px)`, `overflow: auto`) stapelte Kopf, Graph, Pausenlager und Blase untereinander; der Inhalt war 562 px hoch. Bei 1024 px (Dock 360 px, Ende bei y = 611) lag das Pausenlager bei y = 623–723 und war 0 px sichtbar; bei 1440 px (Dock 400 px, Ende bei y = 822) waren nur 27 px von 100 px sichtbar. Die Blase darunter war ganz verdeckt.
- **Ursache:** Der Dock kappte den einspaltigen Inhalt am unteren Rand; das Pausenlager stand unter dem 220-px-Graph und dem Kopfbereich.
- **Fix:** `GameStage.jsx` kapselt Graph sowie Pausenlager/Blase in `.stage-body`/`.stage-side` (außerhalb des Docks `display: contents`, also unverändert). Im Dock werden beide Spalten (`minmax(0, 1fr) minmax(260px, 320px)`): Graph links, Pausenlager und Blase rechts untereinander; die Canvas-Höhe ist `clamp(160px, 24vh, 220px)`, die Oberabstände von Pausenlager und Blase entfallen im Dock.
- **Nachher:** 1024 px: Dock 360 px, Graph 550 px breit mit 160-px-Canvas, Pausenlager 130/130 px und Blase vollständig sichtbar, `scrollHeight` = `clientHeight` (357 px, kein Überlauf). 1440 px: Dock 396 px, Graph 966 px breit mit 216-px-Canvas, Pausenlager 130/130 px und Blase vollständig sichtbar, kein Überlauf (393/393 px). 390 px: Dock bleibt in Tab-Ansichten ausgeblendet, kein Seiten-Überlauf.

## 2. Weitere Beobachtungen (bewusst offen)

- Gemischte Umlautschreibweise (Auftraege/Gefaehrten vs. Geöffnet/ÄNDERUNGEN) bleibt Projektkonvention.
- Zustände mit echten Daten (Chats, Missionen, Beute, Pipeline, aktive Läufe) wurden nicht ausgelöst und daher nicht visuell geprüft.
