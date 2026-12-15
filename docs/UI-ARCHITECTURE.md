# UI-Architektur

Stand: 2026-12-15. Diese Datei ist die verbindliche Modulgrenze für die
Weboberfläche. Sie beschreibt, was zusammengehört, was getrennt bleibt und
welche Varianten austauschbar sind.

Die frühere Bureau-Oberfläche (`factory/web/ui/panels.jsx`, Stage `bureau`,
`RoomStage.jsx`, `StageIsland.jsx`, `BureauWorkspace.jsx`,
`factory/ui/l4-scene.js`, `agent-visuals.js`, `store.js`) ist entfernt. Es
gibt genau eine Oberfläche: `factory/web/main.jsx` mountet `NeuApp.jsx`
(`factory/web/neu/`). Wer hier eine der alten Dateien sucht, arbeitet am
falschen Baum.

## Grundregel

Eine Datei hat **eine** Verantwortung. Darstellung, Zustand, Interaktion,
Animation und Datenaufbereitung liegen in getrennten Modulen. Es gibt keine
magische Zeilenzahl; mehrere tausend Zeilen in einer Komponente sind aber ein
Fehler, kein Stolz.

Die Richtung der Abhängigkeiten ist fest:

```
Runtime / Status  ->  Adapter (api.js)  ->  Szene (stage-graph.mjs, reine Daten)
                                            |
                         Komposition (NeuApp.jsx, Scene.jsx)
                              |                |
                       Darstellung        Interaktion
                       (StageCanvas)      (Klick, Auswahl)
```

Keine Darstellung liest Runtime-Interna. Keine Animation ändert ein
fachliches Ereignis. Kein Modul importiert ein Geschwister, nur um dessen
inneren Zustand zu ändern.

## Boot-Kette

`factory/ui/l4-boot.js` ist der einzige Einstieg unter `/`. Er lädt
`/ui-dist/l4-app.js` (gebaut aus `factory/web/main.jsx`) und mountet
`mountL4App` in `#app-shell`. Im Vite-Dev-Server lädt der Boot die Quellen
statt des Bundles (Alias in `vite.config.js`). Es gibt keinen zweiten
Leitstand zum Ausweichen: schlägt der Boot fehl, zeigt er den Fehler in der
Shell.

## Ebenen und ihre Orte

| Ebene | Ort | Verantwortung | Darf nicht |
|---|---|---|---|
| Datenadapter | `factory/web/neu/api.js` | Polling je Quelle (`/api/status`, `/api/board`, `/api/forum`, `/api/progression`, `/api/agents`, `/api/escalations`, `/api/health`), `req()` mit Fehlerform `{ error, code, feld? }` | rendern, Werte erfinden |
| Szene (reine Daten) | `factory/web/neu/stage-graph.mjs` | 2,5D-Graph: Knoten (Figuren, Aufträge, Gilden), Kanten (Abhängigkeit, Delegation), deterministische Positionen und Physik | DOM, React |
| Zeichen-Schicht | `factory/web/neu/stage-draw.mjs`, `stage-backdrop.mjs` | Canvas-Operationen: Kanten, Knoten, Pakete, Partikel, Raumplatte | Zustand ändern, Daten laden |
| Bühne (Canvas) | `factory/web/neu/StageCanvas.jsx` | Drei Ebenen (Raumplatte, Graph, Vordergrund), Parallax, Kamera-Feder | Runtime schreiben |
| Bühne (Komposition) | `factory/web/neu/Scene.jsx` | Figuren aus echtem Status, Zustands-Symbol und -Wort, Ereignis-Funke aus dem Scheduler | Jobs laden, Status ändern |
| Ereignisse | `factory/web/neu/events.mjs` | Ereignis-Katalog: nur echte Zustandswechsel bekommen eine Animation (`start`, `done`, `blocked`, `failed`, `level`, `vote`, `approve`, `veto`, `fusion`, `ping`) | Dauer-Timer, erfundene Ereignisse |
| Animation | `factory/ui/scheduler.js` | Ereignisklassen, Choreografien, Prioritäten, Schritt-Dauern (reduziert/kompakt/überlastet) | Daten verändern, zweite Engine |
| Bewegung | `factory/web/neu/motion.js` | `prefers-reduced-motion` und Leistungsgrenze (fps-Messung) | Zustand ändern |
| Zustand (lokal) | `factory/web/neu/use-session.mjs`, `settings.mjs`, `chat-model.mjs` | Sitzung (localStorage), Einstellungen, Chat-Nachrichtenmodell | fachliche Wahrheit erfinden |
| Ansichten | `factory/web/neu/Chat.jsx`, `Queue.jsx`, `Missions.jsx`, `Figures.jsx`, `Fusion.jsx`, `Forum.jsx` | je eine Ansicht der Registry | Runtime-Interna lesen |
| Komposition | `factory/web/neu/NeuApp.jsx`, `AppHeader.jsx` | Shell: Registry-Navigation, Verdrahtung der Ansichten, Kopfzeile, Technik-Schrank | Fachlogik enthalten |
| Registry | `factory/web/neu/registry.mjs` | `VIEWS` (chat/quests/missions/figures/fusion/forum) als reine Daten: id, Label, Reihenfolge, `pane` | React, DOM |
| Cast | `factory/ui/cast.js` | die eine Cast-Wahrheit: Rolle → Name, Ton, Akzent, Porträt, Perspektive (`CORE`: Shinon/Vannon/Lhytaria/Lillith/Jenova) | zweite Namensliste |
| Porträts | `factory/web/neu/portraits.js` | Büste und Ganzkörper je Rolle und Zustand; Allowlisten spiegeln die Store-Dateien | Bilder erfinden, fremde Gesichter leihen |

## Ansichten-Registry

Neue Ansichten werden in `factory/web/neu/registry.mjs` registriert
(`VIEWS`: id, Label, Reihenfolge, `pane` — `split` = Bühne links + Panel
rechts, `full` = volle Breite) und in `NeuApp.jsx` verdrahtet. Die Registry
ist reine Daten, kein React, kein DOM — testbar ohne Browser. Es gibt keine
zweite Stage-Registry und keine `bureau`-Stage.

## Agenten-Modul

Der Agent ist die kleinste austauschbare Einheit. Jeder Agent ist ein eigener
Knoten; Rollen werden nicht zu Sammelknoten zusammengefasst.

**Cast-Vertrag** (`factory/ui/cast.js`):

- `nameFor(role)` — Personenname; Alias-Rollen (`legacy-shinon` & Co.) lösen
  auf dieselbe Person auf.
- `portraitSrc(role)`, `poolIdFor(role)` — Büste und Pool je Rolle.
- `CORE` — die fünf Kernfiguren (Shinon, Vannon, Lhytaria, Lillith, Jenova).

Die Bühne zeigt für jede Rolle eine Büste oder das neutrale Glyph; die
Zustandsposen der vier Kernfiguren mit Lock (Shinon, Vannon, Lhytaria,
Lillith) bleiben für Charakterblätter und Avatar. Jenova hat keinen
Character-Lock im Store und bleibt beim neutralen Glyph mit Fragezeichen im
Ring (`cast.js`) — in der Oberfläche kein Prototyp-Porträt, kein geliehenes Gesicht. Eine zweite
Instanz derselben Rolle bekommt nicht dasselbe Gesicht (Pool in `cast.js`).

**Bausteine:**

- `factory/web/neu/AppHeader.jsx` — Kopfzeile der Shell (Marke, Lage,
  Navigation, Aktionen); aus `NeuApp.jsx` ausgelagert, damit die Shell unter
  der 400-Zeilen-Grenze bleibt und nur Daten von `NeuApp` rendert.
- `factory/web/neu/AgentCard.jsx` — die eine Karte je Figur, geöffnet aus
  Graph, Chat, Gilde, Sammlung oder Figurenansicht. Die Bildergalerie liegt
  in `factory/web/neu/AgentGallery.jsx` (Wischen, Vorladen, Platzhalter).
- `factory/web/neu/Figures.jsx` — Figurenansicht (Sammlung).
- `factory/web/neu/portraits.js` — Bildvorrat: Büste (rund) und Ganzkörper
  (Cutout), je einmal geladen und wiederverwendet.

## Weitere Module

- `factory/web/neu/Chat.jsx` — Chat-Eingang: genau ein Eingabeweg (das
  Chatfeld). Alles andere ist Anzeige oder Technik hinter einem Knopf.
- `factory/web/neu/Queue.jsx` — Quests-Ansicht (Warteschlange).
- `factory/web/neu/Missions.jsx` — Missionsbaum.
- `factory/web/neu/Fusion.jsx` — Skill-Fusion und Progression.
- `factory/web/neu/Forum.jsx` — Forum (getrennt von Chat und Board).
- `factory/web/neu/Tech.jsx` — Technik-Schrank: Status, Health, Board,
  Forum, Agenten, Eskalationen als Diagnose.
- `factory/web/neu/Settings.jsx` — Einstellungen (Bewegung, Ton, Vibration).
- `factory/web/neu/Onboarding.jsx` — Erststart-Einführung.
- `factory/web/neu/Boot.jsx` — Boot-Screen: Kernfiguren und Daemon-Status,
  bis die App bereit ist.
- `factory/web/neu/VnLeiste.jsx` — Visual-Novel-Leiste der Bühne.
- `factory/web/neu/sound.mjs`, `recorder.mjs`, `use-recorder.mjs` —
  Ereignis-Ton und Aufnahme der UI-Probe.
- `factory/web/neu/dialogues.mjs`, `character-lore.mjs` — Dialog- und
  Figuren-Texte (reine Daten).

### Rendering-Schichten

Jede Schicht hat eine Aufgabe. Keine Schicht macht die Arbeit der anderen.

| Schicht | Aufgabe | Darf nicht |
|---|---|---|
| React | Auswahl, Ansicht, Fokus, Abonnements | Pixel zeichnen, Runtime schreiben |
| DOM | bedienbare Figuren, Panels, Labels, Navigation | Boden oder Atmosphäre zeichnen |
| CSS | Layout, Typografie, Tiefe, Zustandsfarben | Agenten erfinden |
| Canvas 2D | Raumplatte, Graph, Kanten, Partikel, Vignette | Figuren-Klicks als Datenquelle, Runtime schreiben |

### Ansichten-Varianten

| Ansicht | `pane` | Inhalt |
|---|---|---|
| `chat` | `split` | Bühne links, Chat-Panel rechts |
| `quests` | `full` | Warteschlange der Aufträge |
| `missions` | `full` | Missionsbaum |
| `figures` | `full` | Figuren und Sammlung |
| `fusion` | `full` | Fusion und Progression |
| `forum` | `full` | Forum |

Alle Ansichten lesen dieselbe Runtime über `api.js`. Eine Ansicht ändert
keine Runtime und keine fachliche Wahrheit.

## Bekannte Monolithen

Diese Dateien sind noch nicht zerlegt. Sie bleiben vorerst stehen, weil
laufende Arbeit und fremde Änderungen sie berühren; jede Zerlegung braucht
einen eigenen Schnitt und eigene Prüfung. Die Grenze (400 Zeilen) und der
Bestand stehen in `factory/test/loc-limit.mjs` und
`factory/test/loc-baseline.json` (Ratchet: eine gelistete Datei darf weder
wachsen noch schrumpfen ohne `--write`).

| Datei | Zeilen (Baseline) | Nächster sinnvoller Schnitt |
|---|---:|---|
| `factory/lib/mission/battle.mjs` | 1022 | Battle-Schritte je Verantwortung |
| `factory/lib/identities.mjs` | 982 | Identitäts-Ableitung je Quelle |
| `factory/lib/mission.mjs` | 711 | Missions-Lebenszyklus je Phase |
| `factory/ui/cast.js` | 458 | Cast-Daten je Pool-Gruppe |

Das sind Kandidaten, keine Ausrede. Neue Arbeit darf sie nicht weiter
aufblähen; wer sie anfasst, schneidet den berührten Teil heraus.

Der Eintrag `factory/ui/cast.js` wurde von 439 auf 458 nachgezogen, weil
Commit `c2b59a6` das neutrale Jenova-Glyph ergänzt hat. Der Grund ist
fachlich belegt: Jenova hat keinen Character-Lock und kein freigegebenes
Produktionsporträt (AGENTS.md, Abschnitt Assets); das Glyph verhindert ein
geliehenes Gesicht. Die Datei bleibt ohne Imports, weil `portraits.mjs` sie
als Browser-Modul über eine Data-URL lädt; die Daten bleiben in einer
Cast-Quelle. `portraits` und `cast-consistency` prüfen die Regel.

## Qualitäts-Gates

Ein Modul ist fertig, wenn:

- seine Verantwortung in einem Satz steht,
- seine Ein- und Ausgaben im Kopf der Datei dokumentiert sind,
- es ohne den Rest der Oberfläche geprüft werden kann,
- es keine unnötigen zyklischen Importe hat,
- seine Variante über den Vertrag austauschbar ist,
- die bestehende Darstellung mit echten Daten weiterläuft.

Geprüft wird mit `node factory/test/ui-scheduler.mjs` (Animations-Scheduler),
`node factory/test/ui-runtime-contract.mjs` (Runtime-Vertrag gegen die
echten Route-Zweige), `node factory/test/portraits.mjs` (Cast und Porträts)
und `npm run build:ui`.
