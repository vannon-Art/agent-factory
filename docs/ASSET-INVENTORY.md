# Asset-Inventar „Büro 2.0“

Stand: 2026-12-13, aktualisiert 2026-12-15 · Quelle: `vannon-Art/factory-assets` @
`497a76c8a045113669d58f8278d0b2d52ccfbae1` · Lizenz: CC BY 4.0,
Nennung „Vannon (vannon-Art)“.

Hinweis 2026-12-15: Jenova zeigt in der UI inzwischen das neutrale Glyph mit
Fragezeichen im Ring; die Proto-Datei wird von der UI nicht mehr angefordert.
Die README nutzt für ihre Illustration das beste vorhandene Jenova-Bild
(`proto/proto-cast-jenova-stylefill.png`, 512×512, Status `prototype`).
Zusätzlich enthält die README sechs generierte Szenenillustrationen, die an
den Store-Büsten abgeglichen und in `docs/assets/readme/SOURCES.md`
dokumentiert sind; sie sind nicht Teil des Stores. Die Prüfungen und Befunde
unten beschreiben den Stand vom 13.12.2026.

## Wie geprüft wurde

- 85 Dateien aus dem Store geladen und **angesehen**, nicht nur das Manifest
  gelesen. Kontaktbögen mit Schachbrett-Hintergrund liegen in
  `docs/assets/contact-sheets/` (Shinon, Vannon, Lhytaria, Lillith, Gear,
  Keying-Probe).
- Das Schachbrett zeigt Transparenz: Figuren-Cutouts sind bereits
  freigestellt, Requisiten teilweise nicht.
- Grüne Ecken programmatisch geprüft, Keying auf vier Dateien getestet und
  das Ergebnis visuell kontrolliert.
- Maschinenlesbarer Importplan: `docs/bureau-asset-plan.json`
  (36 Zustandsbilder, 8 Requisiten, 7 FX, 4 Hintergründe, alle mit SHA-256).

## Familien im Store

| Familie | Dateien | `keep` | Nutzung |
|---|---:|---:|---|
| `backgrounds` | 51 | 48 | 3 landscape (832×624), 45 hochkant; 3 × `regenerate` |
| `cutouts` | 412 | 249 | 4 Kernfiguren vollständig, Jenova **0** |
| `props` | 15 | 15 | 3 freigestellt, **12 auf Grün** |
| `fx` | 16 | 16 | transparent, direkt nutzbar |
| `extras` | 8 | 6 | Beiwerk (Tier, Passantin); 2 × `regenerate` |
| `proto` | 127 | 0 | alle `prototype`; 30 Charakter-Porträts als Template-Satz genutzt und so markiert (Stand 13.12.2026; aktuell 25 Pipeline-Porträts) |
| `references` | 170 | — | Referenz, kein Produktionsbild |

Nur `keep` ist Produktionskandidat. `regenerate`, `superseded` und `drop`
fliegen raus. Die vier Kernfiguren mit Lock tragen freigegebene Büsten
(`*-close-neutral`, bei Shinon `close-neutral-red`) und zusätzlich ihre
Zustandsposen. Die 25 weiteren Pipeline-Rollen nutzen
`proto/proto-cast-agent-<rolle>-cut.png` und stehen im Manifest ehrlich als
`store-prototype`. Sie sind kein `keep` und dürfen nicht als freigegeben
gelten, bis der Store sie hochstuft. Jenova hat keinen Character-Lock; die UI
zeigt für sie das neutrale Glyph aus `cast.js` (kein Prototyp-Porträt).

Die alten Template-Porträts der fünf Kernrollen sind ersetzt: Sie zeigten
andere Gesichter als die freigegebenen Cutouts (Shinons Porträt war eine
Elfe, Vannons ein bärtiger Mann). Für die Bühne zählt dieselbe Identität in
Bild und Name.

## Kanonischer Cast: 9 Zustände

Alle vier Figuren mit Lock haben für jeden der neun Zustände ein `keep`-Bild.
Das sind keine Wunschbilder, sondern die vorhandenen Posen:

| Zustand | Shinon | Vannon | Lhytaria | Lillith |
|---|---|---|---|---|
| idle | `stand-neutral` | `stand-wary` | `stand-neutral` | `stand-neutral` |
| work | `desk-full-neutral-front` | `desk-full-neutral-front` | `desk-full-neutral-front` | `desk-full-neutral-front` |
| walk | `walk-neutral` | `walk-focused-v2` | `walk-full-front-v2` | `walk-neutral` |
| talk | `lean-full-front` | `lean-full-neutral-front` | `lean-full-front` | `lean-full-neutral-front` |
| review | `desk-full-wary-front` | `desk-full-wary-front` | `desk-full-wary-front` | `desk-full-wary-front` |
| cheer | `hero-heroic` | `hero-heroic` | `hero-heroic` | `hero-heroic` |
| waiting | `sit-full-front` | `sit-close-front` | `sit-focused` | `sit-full-front` |
| failed | `stand-afraid` | `stand-afraid` | `stand-afraid` | `stand-afraid` |
| done | `command` | `command-close-front` | `command-full-front` | `command-full-front` |

Dazu je Figur ein Porträt (`close-neutral`, Shinon `close-neutral-red`) und
ein Brustbild (`close-focused`, Lillith `close-amused`).

Importwahrheit ist `docs/bureau-asset-plan.json` mit Quelle, lokalem Namen,
Maßen und SHA-256. Die Tabelle hier ist die lesbare Zusammenfassung.

**Jenova hat null Cutouts und keinen Character-Lock.** Sie steht im
Manifest-Vertrag nicht drin (dort: vannon, lillith, shinon, lhytaria, vex,
morrow). Die Karte und die Bühne zeigen für sie das neutrale Glyph mit
Fragezeichen im Ring aus `cast.js`; die Proto-Datei
`proto/proto-cast-jenova-stylefill.png` wird von der UI nicht mehr angefordert. In
der Oberfläche gibt es für sie weder ein geliehenes Gesicht noch ein
Prototyp-Porträt; die README nutzt das Store-Bild als dokumentierten
Prototyp.

## Green-Screen-Bestand

Das ist der Punkt, den du meinst: Die Requisiten liegen teilweise noch als
Rohbild auf Chroma-Grün.

- **12 von 15 Props** haben grüne Ecken und keine Transparenz:
  alle `opening-*`-Fensterrahmen, `prop-vannon-desk-desk`,
  `prop-workshop-bench`, `prop-workshop-monitors`, `prop-service-door-door`,
  `prop-door-alley-dumpster`, `prop-delivery-robot-robot`,
  `prop-robot-rain-robot`.
- **3 Props sind schon freigestellt**: `badge`, `data-drive`, `door-handle`.
- Die **Figuren-Cutouts sind bereits gekeyt** (die neun gewählten
  Zustandsbilder sind 28–64 % transparent). Nicht noch einmal keyen, sonst
  fressen wir Kanten.

Getestetes Keying (sharp, ohne Zusatzpaket):

```
d = g - max(r, b)
alpha = 0        wenn d > 70
alpha = 255      wenn d < 18
dazwischen linear ausblenden
Entgrünung: g = min(g, max(r, b))
```

Ergebnis auf Schreibtisch, Werkbank, Monitoren und Fensterrahmen:
**0 Grünkanten**, 41–71 % Transparenz, saubere Kanten. Der Fensterrahmen
keyt besonders gut und taugt als Vordergrund-Ebene für Tiefe.

## Agenten im Graph

Jeder Agent ist ein eigener Knoten, auch bei gleicher Rolle. Die Bühne zeigt
neun pro Seite; die Szene liefert `agentTotal`, `agentPage` und `agentPages`
und schneidet nicht still ab. Ruhende Agenten bleiben als `idle` sichtbar.

- **34 kanonische Rollen, 34 eigene Zeichen** (`factory/ui/agent-icons.js`).
  Das sind 30 Pool-Rollen plus die vier Git-Rollen (Scout, Rebaser,
  Conflict-Thinker, Integrator) (Stand 13.12.2026; aktuell 25 Pipeline-Rollen).
- **Alle 30 Pool-Rollen tragen ein Porträt** aus den Store-Templates; die
  fünf Kernrollen tragen stattdessen ihre freigegebenen Cutouts beziehungsweise
  Büsten. Importiert sind 30 Rollenbilder, 36 Zustandsposen (`keep`), 8
  Requisiten und 12 Gildenrisse (Stand 13.12.2026; aktuell 25 Pipeline-Rollen
  mit 25 Prototyp-Porträts). Die Bühne zeigt die Zustandspose der Figur
  (arbeitet, wartet, blockiert, fertig, Fehler) und sonst ihre Ruhepose.
- **Kein geliehenes Gesicht.** Eine zweite Instanz derselben Rolle bekommt
  ihr Zeichen, nicht das Porträt einer anderen Figur.
- **Zustand am Ring:** die sechs Health-Zustände (running, verifying, waiting,
  failed, healthy, idle) färben Punkt und Zeichen. Die neun Posen kommen
  beim Asset-Import dazu.
- Kontaktbogen: `docs/assets/agent-icons.png`. Technik und Varianten:
  `docs/UI-ARCHITECTURE.md`.

## Büro 2.0

Die dritte Bühne (`bureau`) zeigt ein Panorama mit sieben Räumen und den
Agenten als Figuren. Die Platte ist ein lokal generiertes Cutaway-Panorama
(`generated-local`), keine Store-`keep`-Datei. Hinten liegt eine lange
Arbeitsbank vor den Beinen, vorne Lounge und Schmiedebank. Die Figuren sind DOM-Elemente; Boden und Atmosphäre kommen aus
Canvas und WebGL.

- 9 Zustände aus echten Signalen: idle, work, walk, talk, review, cheer,
  waiting, failed, done.
- 7 Zonen: CEO, Office, Workshop, Corridor, Social, Skill Forge, Monitor Wall.
- 30 Figuren mit Porträt-Büste; keine Buchstaben- oder Zeichen-Platzhalter
  auf der Bühne (Stand 13.12.2026; aktuell 25 Pipeline-Rollen). Die neun Zustände animieren die Büste; das Kontextpanel
  zeigt dasselbe Porträt.
- Screenshots: `docs/assets/bureau-1920.png`, `-1366.png`, `-768.png`,
  `-390.png`, `bureau-context.png`.
- Vertrag: `docs/BUREAU-CONTRACT.md`.

## Was fehlt

1. **Jenova ohne Lock.** Kein Cutout, kein Character-Lock. Die UI zeigt das
   neutrale Glyph; eine Freigabe im Lock-Stil fehlt.
2. **Keine registrierte 16:9-Raumplatte.** Der Store hat nur Außenansichten
   in 4:3 und Innenräume hochkant. Genutzt wird `inbox/workshop-desk-wide.jpg`
   (1392×752, unindiziert), auf 1060×560 beschnitten und im Manifest als
   `store-unindexed` markiert. Die sechs Situationen sind Farbableitungen.
3. **Innenräume nur nachts.** Die Außenkulissen haben 7 Tages- und
   Dämmerungsvarianten (`keep`), die Innenräume nicht. Für Morgen/Mittag/
   Dämmerung/Sturm wird eine Platte mit sharp farblich abgeleitet, nicht
   sechsmal neu generiert.
4. **Die Pipeline-Porträts sind Store-`prototype`, nicht `keep`** (Stand
   13.12.2026: 30 Porträts; aktuell 25). Die Bilder sind sichtbar, aber noch
   nicht freigegeben. Das ist der offene Punkt vor einem produktiven Release.
5. **Keine dedizierten `talk`/`review`/`cheer`-Posen.** Die Tabelle oben
   nutzt ehrliche Stellvertreter (lean, desk-wary, hero). Keine neuen
   Zustände behaupten. Die Bühne mappt `blockiert` deshalb auf `review` und
   nicht auf eine erfundene Pose.
6. **36 `state-<figur>-<zustand>-cut.png`-Dateien sind vorhanden.** Sie kommen
   aus dem Import; fehlt eine Pose, fällt die Figur auf `idle` und dann auf
   ihr Rollenzeichen zurück.

## Import-Empfehlung

- 25 Template-Porträts (`store-prototype`; Stand 13.12.2026: 30) + 36
  Zustandsbilder (`keep`) + 4 Brustbilder + 8 Requisiten (6 davon keyen) + 7
  FX + 4 Hintergründe.
- Höhe beim Import auf 1000 px begrenzen, Alpha erhalten, SHA-256 gegen
  `docs/bureau-asset-plan.json` prüfen.
- Beim Import `factory/ui/ASSET-SOURCES.json` schreiben (Quelle, Commit,
  Hash, Lizenz) und `factory/ui/ASSET-CREDITS.md` mit der Nennung.
- `proto/` bleibt draußen, außer dem bewusst markierten Prototyp-Porträt-Satz
  (aktuell 25 Pipeline-Porträts; Stand 13.12.2026: 30). Diese Ausnahme steht
  mit Status und Hash im Manifest.
- Sechs Bühnenplatten `room-<situation>-stage.png` entstehen als
  Farbableitung aus der generierten `bureau-office-plate.png`.
- `sharp` ist bereits als devDependency deklariert (`^0.35.6`); der Import
  läuft als Entwicklerwerkzeug, nicht zur Laufzeit.
