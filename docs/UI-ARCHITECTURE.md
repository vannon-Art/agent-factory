# UI-Architektur

Stand: 2026-12-13. Diese Datei ist die verbindliche Modulgrenze für die
Weboberfläche. Sie beschreibt, was zusammengehört, was getrennt bleibt und
welche Varianten austauschbar sind.

## Grundregel

Eine Datei hat **eine** Verantwortung. Darstellung, Zustand, Interaktion,
Animation und Datenaufbereitung liegen in getrennten Modulen. Es gibt keine
magische Zeilenzahl; mehrere tausend Zeilen in einer Komponente sind aber ein
Fehler, kein Stolz.

Die Richtung der Abhängigkeiten ist fest:

```
Runtime / Status  ->  Adapter (l4-scene)  ->  Szene (reine Daten)
                                             |
                         Komposition (StageIsland, SwarmStage)
                              |                |
                       Darstellung        Interaktion
                       (AgentFace)        (Knoepfe, Pager)
```

Keine Darstellung liest Runtime-Interna. Keine Animation ändert ein
fachliches Ereignis. Kein Modul importiert ein Geschwister, nur um dessen
inneren Zustand zu ändern.

## Ebenen und ihre Orte

| Ebene | Ort | Verantwortung | Darf nicht |
|---|---|---|---|
| Datenadapter | `factory/ui/l4-scene.js` | Status, Jobs, Pings in eine Szenenbeschreibung übersetzen: Knoten, Kanten, Seiten, Health | rendern, DOM anfassen |
| Darstellungs-Vertrag | `factory/ui/agent-visuals.js` | Rolle + Pool + Variante -> Name, Akzent, Gesicht, Zeichen | React, DOM, Szenenlogik |
| UI-Zustand | `factory/ui/store.js`, `factory/web/StageIsland.jsx` | Auswahl, Filter, Seite, Fokus; Abonnements | fachliche Wahrheit erfinden |
| Präsentation | `factory/web/ui/stage/*` | Szene, Figuren, Plaketten, Pager zeichnen | Jobs laden, Status ändern |
| Animation | `factory/ui/stage-room.css`, `SkillFx.jsx` | Übergänge, Puls, Wipe, Partikel | Daten verändern |
| Interaktion | Komponenten mit `onClick`/`onKey` | Klick, Tastatur, Zeigerfang | globale Zustände direkt schreiben |
| Komposition | `StageIsland.jsx`, `panels.jsx`, `BureauWorkspace.jsx` | Module zu einer Ansicht zusammensetzen | Fachlogik enthalten |
| Szenenmodell | `bureau-layout.js` | Räume, Plätze, Möbel, Wege; neue Rollen über Fallback | Runtime lesen, rendern |
| Bewegung | `bureau-motion.js`, `useBureauMotion.js` | Wegpunkte, Sampling, Dauer; Position je Frame | Zustand ändern |
| Canvas 2D | `bureau-canvas.js`, `BureauCanvas.jsx` | Boden, Perspektive, Licht, Schatten | Figuren, Klicks |
| WebGL | `bureau-webgl.js`, `BureauWebGL.jsx` | Regen, Dunst, Vignette; Fallback ohne WebGL | Daten, Layout |

## Agenten-Modul

Der Agent ist die kleinste austauschbare Einheit. Jeder Agent ist ein eigener
Knoten; Rollen werden nicht zu Sammelknoten zusammengefasst.

**Vertrag** (`factory/ui/agent-visuals.js`):

```js
resolveAgentVisual(role, poolId = null, variant = 'auto')
// -> { role, name, glyph, accent, variant, pool, face, icon }
```

Varianten:

| Variante | Verhalten | Zweck |
|---|---|---|
| `auto` | Zustandsbild -> eigenes Porträt -> Rollenzeichen | Standard auf der Bühne |
| `portrait` | eigenes Porträt -> Rollenzeichen | ruhige Ansicht ohne Posen |
| `icon` | nur Rollenzeichen | hohe Dichte, kleine Flächen |

Die Büro-Bühne nutzt die Variante `auto` (Pose -> Porträt -> Zeichen).
Die Leistungsvariante erzwingt das Zeichen, damit keine großen Posen geladen
werden. Ein fremdes Porträt ist kein Ersatz. Nur der eigene Pool einer Rolle
darf ein Gesicht tragen. Eine zweite Instanz derselben Rolle bekommt ihr
Zeichen. `factory/ui/asset-presence.js` nennt die 30 importierten Porträts.
Die Bühne zeigt für jede Rolle eine Büste; die 36 Zustandsposen der vier
Kernfiguren bleiben für Avatar und Datenbestand.

**Bausteine:**

- `factory/web/ui/agent/AgentFace.jsx` — Bildkette und Zustandspunkt. Kennt
  keine Position, keinen Klick, keine Szene.
- `factory/web/ui/agent/AgentPager.jsx` — Seitenwechsel, rein über Props.
- `factory/web/AgentIcon.jsx` — SVG-Zeichen, 34 Rollen plus Fallback.
- `factory/ui/agent-icons.js` — die Zeichendaten, ohne React.

**Seiten:** Die Bühne zeigt neun Agenten pro Seite. `l4-scene.js` schneidet
nicht still ab, sondern liefert `agentTotal`, `agentPage`, `agentPages` und
`agentPageSize`. Jeder Agent ist über eine Seite erreichbar. Ruhende Agenten
bleiben als `idle` im Graph.

## Weitere Module

- `RoomStage.jsx` — Raum, Requisiten, Wipe. Keine Figuren, keine Daten.
- `bureau-projection.js` — reine Projektion für Büro 2.0: Agenten, Plätze,
  neun Zustände, Ziel und Weg. Kein React, kein DOM, deterministisch.
- `bureau-layout.js` — Szenenmodell: sieben Räume, sechzehn Plätze, Kernplätze,
  Fallback für neue Rollen, Wegpunkte. Keine Runtime.
- `bureau-motion.js` — Pfadlänge, Sampling, Dauer. Keine React-Hooks.
- `bureau-canvas.js` — Boden, Perspektive, Lichtinseln, Schatten als 2D-Canvas.
- `bureau-webgl.js` — Regen/Dunst als WebGL-Shader; ohne WebGL bleibt die
  Bühne vollständig nutzbar.
- `bureau-views.js` — vier austauschbare Kompositionsvarianten.
- `bureau-steps.js` — Scheduler-Schritt -> Darstellungsklasse; keine zweite
  Animations-Engine.
- `BureauWorkspace.jsx` — Komposition: Variante, Auswahl, Kontext, Bewegung.
  Hält nur lokale Ansicht; keine Runtime-Änderung.
- `BureauStage.jsx` — DOM-Bühne: Räume, Möbel, Figuren, Labels, Canvas/WebGL.
- `BureauContext.jsx` — kontextuelles Panel für Auswahl und Lage.
- `factory/web/drawers/*` — je Akte ein eigenes Modul: Job, Agent, Thread,
  Performance, Job-Tabelle. Gemeinsamer Kopf und Skill-Vorschau liegen in
  `drawers/common.jsx`.
- `DrawerHost.jsx` — nur Rahmen, Fokusfalle, Rückweg und Scroll. Es kennt
  keine Akteninhalte und keine Fachlogik.
- `BureauCanvas.jsx` / `BureauWebGL.jsx` — dünne React-Hüllen um die reinen
  Zeichenmodule; sie kennen keine Fachlogik.
- `AgentSprite.jsx` — Ganzkörperpose oder Rollenzeichen, mit Fallback auf
  `idle`. Keine geliehenen Gesichter.
- `bureau.css` — Layout, Tiefe, HUD, mobile Einzelzone. Keine Datenlogik.

### Rendering-Schichten

Jede Schicht hat eine Aufgabe. Keine Schicht macht die Arbeit der anderen.

| Schicht | Aufgabe | Darf nicht |
|---|---|---|
| React | Auswahl, Variante, Fokus, Abonnements | Pixel zeichnen, Runtime schreiben |
| DOM | bedienbare Figuren, Räume, Panels, Labels | Boden oder Atmosphäre zeichnen |
| CSS | Layout, Typografie, Tiefe, Zustandsfarben | Agenten erfinden |
| Canvas 2D | Boden, Perspektive, Licht, Schatten | Figuren oder Klicks |
| WebGL | Regen, Dunst, Vignette | Daten oder Layout |

### Büro-Varianten

| Variante | Bühne | Kontext | Effekte |
|---|---|---|---|
| `full` | Räume, Möbel, Figuren | bei Auswahl | Canvas + WebGL |
| `focus` | Figur und Platz gross | bei Auswahl | Canvas + WebGL |
| `compact` | kleine Figuren, keine Möbel | immer | Canvas, kein WebGL |
| `performance` | Zeichen statt Posen, keine Möbel | bei Auswahl | keine |

Alle Varianten lesen dieselbe `projectBureau`-Szene. Eine Variante ändert
keine Runtime und keine fachliche Wahrheit.
- `SwarmStage.jsx` — Komposition der Bühne: Verbindungen, Figuren, Plaketten,
  Pager. Ruft den Adapter `buildScene` auf; die Aufbereitung bleibt dort.
- `OwnerPlate.jsx` — der Besitzer mit derselben Bildkette wie die Knoten.
- `useStageDepth.js` — Zeiger-Tiefe, ein Frame pro Bewegung, kein Store.
- `AgentPager.jsx` / `AgentFace.jsx` — reine Darstellung über Props.
- `assets.js` — die einzige Stelle, die Asset-Pfade und Situationen kennt.
- `panels.jsx` — die einzige Registry der Panels und Stage-Ansichten.
- `cast.js` — die einzige Cast-Wahrheit: Rollen, Namen, Akzente, Pools.

## Bekannte Monolithen

Diese Dateien sind noch nicht zerlegt. Sie bleiben vorerst stehen, weil
laufende Arbeit und fremde Änderungen sie berühren; jede Zerlegung braucht
einen eigenen Schnitt und eigene Prüfung.

| Datei | Zeilen | Nächster sinnvoller Schnitt |
|---|---:|---|
| `factory/ui/theme-base.css` | 4606 | Tokens, Grundtypen, Komponenten-Stile in drei Dateien; kein Verhaltenswechsel |
| `factory/ui/store.js` | 1745 | Store-Kern, Selektoren, Polling in getrennte Module |
| `factory/web/OrchestratorChatPanel.jsx` | 793 | Chat-Liste, Composer, Anhänge, Scroll-Logik |
| `factory/ui/theme-l4.css` | 1515 | Panel-Stile je Bereich |

Das sind Kandidaten, keine Ausrede. Neue Arbeit darf sie nicht weiter
aufblähen; wer sie anfasst, schneidet den berührten Teil heraus.

## Qualitäts-Gates

Ein Modul ist fertig, wenn:

- seine Verantwortung in einem Satz steht,
- seine Ein- und Ausgaben im Kopf der Datei dokumentiert sind,
- es ohne den Rest der Oberfläche geprüft werden kann,
- es keine unnötigen zyklischen Importe hat,
- seine Variante über den Vertrag austauschbar ist,
- die bestehende Darstellung mit echten Daten weiterläuft.

Geprüft wird mit `node factory/test/agent-icons.mjs`,
`node factory/test/ui-modules.mjs` und `npm run build:ui`.
