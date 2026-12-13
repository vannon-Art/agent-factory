# Asset-Inventar „Büro 2.0“

Stand: 2026-12-13 · Quelle: `vannon-Art/factory-assets` @
`497a76c8a045113669d58f8278d0b2d52ccfbae1` · Lizenz: CC BY 4.0,
Nennung „Vannon (vannon-Art)“.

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
| `proto` | 127 | 0 | **alle `prototype` — nicht verwenden** |
| `references` | 170 | — | Referenz, kein Produktionsbild |

Nur `keep` ist Produktionskandidat. `regenerate`, `superseded`, `drop` und
`prototype` fliegen raus.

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
morrow). Ohne generiertes Bild bleibt nur eine neutrale Silhouette.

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

## Was fehlt

1. **Jenova komplett.** Kein Lock, kein Cutout, kein Porträt. Lösung:
   Porträt im Lock-Stil generieren, im UI sichtbar „Lock fehlt“ markieren,
   Silhouette als Fallback.
2. **Keine 16:9-Raumplatte.** Der Store hat nur Außenansichten in 4:3
   (832×624) und Innenräume hochkant (832×1248). Für das Büro-Panorama
   braucht es eine generierte Platte (1060×560).
3. **Innenräume nur nachts.** Die Außenkulissen haben 7 Tages- und
   Dämmerungsvarianten (`keep`), die Innenräume nicht. Für Morgen/Mittag/
   Dämmerung/Sturm wird eine Platte mit sharp farblich abgeleitet, nicht
   sechsmal neu generiert.
4. **26 von 30 Pool-Gesichtern fehlen.** Der Store hat nur die vier
   Kernfiguren plus Vex und Morrow. Keine erfundenen Gesichter; die UI zeigt
   Initialen.
5. **Keine dedizierten `talk`/`review`/`cheer`-Posen.** Die Tabelle oben
   nutzt ehrliche Stellvertreter (lean, desk-wary, hero). Keine neuen
   Zustände behaupten.
6. **Keine `state-*-cut.png`-Dateien.** Sie werden beim Import aus den Posen
   erzeugt und nach dem Schema `state-<figur>-<zustand>-cut.png` benannt.

## Import-Empfehlung

- 36 Zustandsbilder + 4 Porträts + 4 Brustbilder + 8 Requisiten (6 davon
  keyen) + 7 FX + 4 Hintergründe.
- Höhe beim Import auf 1000 px begrenzen, Alpha erhalten, SHA-256 gegen
  `docs/bureau-asset-plan.json` prüfen.
- Beim Import `factory/ui/ASSET-SOURCES.json` schreiben (Quelle, Commit,
  Hash, Lizenz) und `factory/ui/ASSET-CREDITS.md` mit der Nennung.
- `proto/` und alles außer `keep` bleibt draußen.
- Sechs Bühnenplatten `room-<situation>-stage.png` entstehen als
  Farbableitung aus der generierten `bureau-office-plate.png`.
- `sharp` ist bereits als devDependency deklariert (`^0.35.6`); der Import
  läuft als Entwicklerwerkzeug, nicht zur Laufzeit.
