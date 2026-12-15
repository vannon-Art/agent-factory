# Bühnen-Vertrag (ehemals Büro 2.0)

Stand: 2026-12-15. UI-only. Keine Runtime-Änderung, keine neue Datenquelle.

Der Name bleibt aus historischen Gründen (Links, Agenten-Anweisungen); die
Bureau-Oberfläche selbst ist entfernt. Dieser Vertrag beschreibt den Eingang
der heutigen Bühne (`factory/web/neu/Scene.jsx` + `StageCanvas.jsx`) und die
Verbindungszustände der Oberfläche.

## Eingang

Die Bühne liest dieselben Quellen wie der Rest der Oberfläche, über
`factory/web/neu/api.js`:

| Feld | Nutzung | Fehlt es |
|---|---|---|
| `status.agents[]` | jede Figur: `role`, Zustand | Bühne bleibt leer, sagt es |
| `status.jobs[]` | Arbeit, Warten, Abschluss, Fehler je Rolle | Figur ruht (`idle`) |
| `status.missions.current` | laufender Auftrag | kein Fokus |
| `status.blockedMissions/Jobs` | Health, nicht Figur | keine Erfindung |
| `progression` | Level und XP je Rolle | unbekannt, nicht 0 |
| `board.threads` | offene Threads (Forum-Ansicht) | kein Gespräch |
| `health` | Daemon-Verbindung und Port | Boot-Screen sagt es |

Was die API nicht liefert, bleibt `null` und wird als „unbekannt“ angezeigt —
keine erfundenen Werte, keine erfundenen Figuren. Wer auf der Bühne steht,
steht dort, weil ein echter Job oder ein echter Agent ihn trägt
(`Scene.jsx`: laufende und wartende Aufträge zuerst, dann zuletzt fertige,
dann ruhende Figuren; Schlüssel ist der Personenname, nicht die Rolle).

Verbindungszustände werden angezeigt, nicht erfunden (`NeuApp.jsx`):

| Zustand | Anzeige | Bedeutung |
|---|---|---|
| `live` | `live` | Status geladen, Daemon antwortet |
| `offline` | `offline` | Status-Poll mit Fehler |
| `prüft` | `prüft` | noch keine Antwort (Boot) |

Ein unbekannter Wert bleibt sichtbar als Text. `status.pings` liefert die
API derzeit nicht; ein Gesprächszustand wird nicht aus Pings erfunden.

## Szenenmodell

`stage-graph.mjs` besitzt den 2,5D-Graphen: Knoten sind Figuren, Aufträge
und Gilden; Kanten sind Abhängigkeiten (Auftrag → Figur) und Delegation
(Auftrag → Kindauftrag). Positionen sind deterministisch: derselbe Zustand
ergibt dasselbe Bild, neue Knoten treten an ihrer Zielposition auf, statt bei
jedem Poll zu springen. `stage-draw.mjs` zeichnet Kanten, Knoten, Pakete und
Partikel; `stage-backdrop.mjs` malt die Raumplatte einmal in ein
Offscreen-Canvas. Ohne Bild bleibt der Farbverlauf: neutrale Darstellung
statt erfundener Raum.

## Darstellungsschichten

| Schicht | Datei | Aufgabe |
|---|---|---|
| React | `Scene.jsx`, `StageCanvas.jsx` | Auswahl, Ansicht, Fokus, lokale Ansicht |
| DOM | `Scene.jsx`, `VnLeiste.jsx` | Figuren-Labels, Zustands-Wort und -Symbol, Klicks |
| CSS | `stage.css`, `neu.css`, `tokens.css` | Layout, Tiefe, HUD, responsive Komposition |
| Canvas 2D | `stage-draw.mjs`, `stage-backdrop.mjs` | Raumplatte, Graph, Kanten, Partikel, Vignette |

Die Runtime-Daten sind in allen Ansichten dieselben. `chat` (split) und die
Vollansichten ändern nur Dichte und Fläche, nicht die Wahrheit.

## Zustände

Jede Figur trägt Text und Symbol; Farbe ist nie das einzige Merkmal
(`Scene.jsx`):

| Gruppe | Symbol | Wort | Signal |
|---|---|---|---|
| `laeuft` | ⚙ | arbeitet | Job läuft (`running`/`claimed`) |
| `wartet` | ⏳ | wartet | Job wartet |
| `blockiert` | ! | blockiert | Job blockiert |
| `fehler` | ✕ | gescheitert | Job fehlgeschlagen |
| `fertig` | ✓ | fertig mit Beleg | Job abgeschlossen |
| `idle` | · | ruht | kein Job dieser Rolle |

Keine Pose wird erfunden. Fehlt ein Zustandsbild, fällt die Figur auf ihre
Büste zurück, dann auf ihr Rollenzeichen. Bewegung entsteht nur aus echten
Ereignissen (`events.mjs`: Zustandswechsel von Jobs, Level, Fusion) über den
zentralen Scheduler (`factory/ui/scheduler.js`) — nie aus einem Dauer-Timer.

## Assets

Die Bühne nutzt dieselben Store-Assets wie der Rest der Oberfläche. Fehlende
Figuren bleiben beim Rollenzeichen.

- Die vier Kernfiguren mit Lock (Shinon, Vannon, Lhytaria, Lillith) tragen
  freigegebene Store-Büsten (`*-close-neutral`, bei Shinon
  `close-neutral-red`), Status `keep`.
- Dieselben vier Figuren haben zusätzlich ihre freigegebenen Zustandsposen
  (Status `keep`); die Bühne wählt die Pose nach echtem Zustand, nicht nach
  Zufall.
- Die übrigen 25 Rollen tragen Store-Prototyp-Porträts
  (`store-prototype`) — dokumentierte Ausnahme, siehe `AGENTS.md` „Assets“.
- Jenova: kein Store-Lock und kein freigegebenes Bild. Die Bühne zeigt das
  neutrale Glyph mit Fragezeichen im Ring aus `cast.js` — in der Oberfläche
  kein Prototyp-Porträt, kein geliehenes Gesicht. Das Etikett „Lock fehlt“ bleibt
  sichtbar; die Freigabe bleibt offen.
- Raumplatte: lokal generiertes Cutaway-Panorama, Status `generated-local`,
  kein Store-`keep`.

## Grenzen

- Die 25 Rollen-Porträts sind Prototypen, nicht `keep`. Vor einem
  produktiven Release muss der Store sie freigeben. Jenova bleibt bis zu
  einem Character-Lock beim neutralen Glyph.
- Keine eigenen Tagesbilder; die Situationen sind Farbableitungen.
- Keine Runtime-Änderung, kein neuer Endpunkt, keine DB-Schreibung.
