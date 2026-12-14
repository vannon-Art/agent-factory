# Leitstand

**Eine Gestaltungsphilosophie für Instrumente, die man im Dunkeln liest.**

Der Leitstand ist kein Dashboard. Ein Dashboard erklärt; ein Leitstand **zeigt**.
Seine Fläche ist ein ruhiger, dunkler Raum, in dem jede Information eine feste
Adresse hat: links das Register der Vorgänge, in der Mitte die Bühne, rechts die
laufende Arbeit, unten der Strom der Ereignisse. Nichts schwebt, nichts zentriert
sich dekorativ. Die Ordnung ist die Botschaft — wer sie einmal gesehen hat,
findet jede Zahl beim nächsten Blick ohne Suche wieder.

Farbe ist sparsam und bedeutet etwas. Ein warmes, fast papierenes Weiß trägt die
Schrift; Haarlinien von der Stärke eines Atemzugs trennen die Zonen. Ein einziges
Signal — ein saures Limonengrün — markiert ausschließlich Lebendiges: den
laufenden Job, den offenen Ping, den frischen Eintrag. Gelb bleibt der Warnung
vorbehalten, Rot dem Abbruch. Alles andere ist Stille. Wer eine Farbe hinzufügt,
muss eine andere entfernen; die Palette ist ein Kontingent, kein Werkzeugkasten.

Die Typografie arbeitet in drei Stimmen: Plus Jakarta Sans trägt Fließtext,
Labels und die Namensschilder der Bühne; JetBrains Mono trägt die Daten —
Kennungen, Zähler, Pfade, Zeiten; Cinzel trägt die Marke, Panel-Titel und die
großen Zahlen, die man aus drei Metern lesen soll. Mikro-Beschriftungen sind
winzig, in Versalien, weit gesperrt; sie flüstern, damit die Zahlen sprechen
können. Jede Zeile sitzt auf einem gemeinsamen Grundraster.

Bewegung entsteht aus Ereignissen, nicht aus Dekoration. Ein neuer Eintrag
gleitet nicht ein, er **erscheint** und verglüht in wenigen Sekunden von
Signalgrün zu Papierweiß. Ein Puls am Statuspunkt ist der einzige erlaubte
Herzschlag. Jede Animation dauert höchstens einen Augenblick und endet von
selbst; nichts blinkt um Aufmerksamkeit. `prefers-reduced-motion` schaltet jede
Bewegung ab, ohne eine Information zu entfernen.

Die Interaktion ist direkt und ohne Zeremonie. Tastatur zuerst: Ziffern springen
zwischen den Zonen, ein Schrägstrich setzt den Cursor in den Auftrag, Escape
schließt, was offen ist. Ein Klick auf einen Vorgang öffnet seine Akte, ohne die
Seite zu verlassen. Jede Aktion antwortet sofort und sichtbar.

## Bauweise (Stand 08.12.2026)

Diese Datei beschreibt den gebauten Stand, nicht eine Absicht. Der frühere
zweite Leitstand (Vanilla `app.js` + `index.html` + eigener SVG-Renderer) ist
entfernt; es gibt **einen** Einstieg und **eine** Bühne.

### Ein Einstieg

- `/` liefert `factory/ui/l4.html`; `/klassik` und `/index.html` sind ein `302`
  auf `/`. Der Daemon liefert UI-Dateien flach unter `/ui/<name>.<ext>` aus.
- `l4-boot.js` hält den gemeinsamen Kern: Store, SSE-Events, Scheduler,
  Leistungsprofil. Es mountet `factory/ui-dist/l4-app.js`.

### Registry statt Panel-Verdrahtung

Die Shell (`factory/web/App.jsx`) kennt keine Panels. Sie fragt die Registry:

| Baustein | Datei | Aufgabe |
|---|---|---|
| Vertrag | `factory/web/ui/registry.js` | Bereiche `topbar`, `sidebar`, `rail`, `monitor`, `stage`, `overlay`; Reihenfolge, doppelte IDs verboten |
| Komposition | `factory/web/ui/panels.jsx` | die eine Stelle, an der Register, Monitor, Bühne und Overlays eingetragen sind |
| Rahmen | `factory/web/StageIsland.jsx` | Kopf, HUD, Bühnen-Text; mountet die aktive Bühnenansicht aus der Registry |
| Gilden-Halle | `factory/web/GuildHall.jsx`, `factory/ui/guild-hall.css` | eigenes Fenster, Schattenrisse mit Posewechsel, Akte daneben |
| Effekte | `factory/web/ui/stage/SkillFx.jsx`, `factory/ui/skill-fx.css` | Skill-Effekte Stufe 1/2 und Fusion auf der Bühne |

Ein Panel tauschen heißt: einen Eintrag ändern. `npm run test:ui:modules` prüft
den Vertrag (25 Prüfungen), nicht die Optik.

### Bühne: PNG-first

Die Bühne ist kein Diagramm mit Bildern darin, sondern ein Raum mit Figuren
davor.

| Ebene | Datei | Rolle |
|---|---|---|
| Raum | `room-<situation>.png` (1280×720), `room-<situation>-stage.png` (1060×560) | dasselbe Büro in sechs Lichtern; die Bühnenfassung wird ohne Cover-Crop gezeigt |
| Requisiten | `prop-<name>.png`, 5 verwendet | eigene Ebenen, dürfen sich bewegen |
| Figuren | `agent-<pool>.png`, `agent-<pool>-cut.png`, `state-<kern>-<state>-cut.png` | Gesicht, Freisteller, Zustandsfassung |
| Kanten | SVG in `SwarmStage.jsx` | Owner, Forum-Paare, Delegationen |

- **Pfadwahrheit.** `factory/web/ui/assets.js` ist die einzige Stelle, die
  Dateinamen baut. Kein JSX kennt ein Verzeichnis.
- **Situation.** Uhr (Nacht 20–5, Morgen 5–10, Mittag 10–16, Dämmerung 16–20)
  und Sturm, wenn innerhalb von 90 s ein Job mit `exit ≠ 0` endet. Kein Zufall:
  derselbe Lauf ergibt dieselbe Bühne.
- **Wipe.** Ein Situationswechsel läuft als gefederter Keil in 1150 ms über den
  Raum, kein Vollflächen-Fade. Ohne Bewegung (Systemeinstellung) entfällt er.
- **Fallback.** Fehlt die Bühnenschnitt-Datei, wird die 16:9-Fassung geladen;
  fehlt auch die, bleibt die Fläche leer statt falsch.
- **Zustand.** Ring und Statuswort tragen ihn. Nur die fünf Kernfiguren haben
  Zustandsbilder; alle anderen Rollen zeigen ihr Produktionsporträt — ein
  ehrliches Bild statt eines falschen Gesichts.

### Bühne als Ort

Links steht der Eigentümer (Orchestrator) als schmale Plakette, verbunden mit
jedem Agenten. In der Mitte die Traube: höchstens sechs Figuren, jede mit
Gesicht, Ring in der Identitätsfarbe der Rolle und einem Namensschild aus Name
und **Statuswort** — schmiedet, wägt ab, harrt, gescheitert, gestärkt, ruht. Wer
auf die Bühne darf, entscheidet die Arbeit, nicht die Registry. Rechts Daemon und
Provider mit Last und Modell. Ein Klick öffnet die Akte der Instanz.

### Fokus: die Bühne ist das Bild

Der Leitstand hat zwei Zustände. Im **Normalzustand** stehen Register und
Monitor offen; sie sind Zusatzinfo. Im **Fokus** (`F` oder der Knopf im
Bühnenkopf, `Esc` verlässt) treten beide aus dem Raster, die Bühne nimmt die
Breite, und die Kopfzeile behält nur, was den Lauf erklärt: Marke, Wartend,
Im Werk, Rufe, Verbindung, Freigaben. Talentzahlen und Mitgliederliste
verschwinden — sie beantworten keine Frage, die man im Fokus stellt.

Der Übergang ist 260 ms lang und wird bei `prefers-reduced-motion`
abgeschaltet; niemand verliert Information, nur Platz. Die Bühne selbst bleibt
in beiden Zuständen dieselbe Komposition.

### Arena: ein Schnitt, keine Gummifläche

Die Bühnenschnitte sind 1060 × 560. Figuren, Kanten und Plaketten liegen in
Prozenten dieser Fläche. Ohne Begrenzung ergibt das auf einem 1400 px breiten
Panel ein leeres Wohnzimmer mit Briefmarken: dieselben Prozentwerte, doppelt so
viel Fläche. Deshalb sitzt alles Sichtbare in `.pn-arena`, einem Kasten mit dem
Verhältnis der Fassung, zentriert und auf die Panelgröße begrenzt. Der Raum
liegt zusätzlich unscharf dahinter (`.pn-stage-bleed`), damit links und rechts
kein schwarzer Balken entsteht.

Plaketten werden geklemmt (6–94 % horizontal, 14–86 % vertikal). Wer eine neue
Plakette an den Rand setzt, sieht sie nicht halb abgeschnitten, sondern an der
Kante. Auf der Bühne steht der Atem (RPM), nicht der Modellname; der gehört in
Kopfzeile und Titel, wo Platz ist.

### Lärm: was zuerst zurücktritt

Die Bühne ist das Bild. Was neben ihr steht, muss sich rechtfertigen.

- Unter 760 px Bühnenbreite (Container Query auf `.pn-arena`) verschwinden die
  Namensschilder. Die Figur, die gezeigt oder gewählt ist, bekommt ihres
  zurück — absolut positioniert unter dem Gesicht, ohne Layoutsprung.
- Zeigen oder Fokus dimmt die anderen Figuren auf 45 %, Kabel auf 32 %,
  Plaketten auf 55 %. Läuft ein Job, dunkelt der Raum in 900 ms ab; die Figuren
  behalten das Licht. Dimmen ist Kontext, kein Filter über allem.
- Unter 1220 px treten die vier Zustell-Zähler und der Zustandshinweis aus dem
  Bühnenkopf. Sie sind Zusatzinfo; wer sie braucht, öffnet den Verlauf.

### Gilden-Halle: der Riss an der Wand

Die Gilde ist kein Listenabschnitt. Sie ist ein eigener Raum (Knopf „Halle“ im
Bühnenkopf, `Esc` schließt) mit vier Schattenrissen an einer beleuchteten Wand
und einer Akte daneben.

| Ebene | Datei | Rolle |
|---|---|---|
| Figur A | `guild-<figur>-a.png` | Ruhepose, Freisteller, nur als Maske benutzt |
| Figur B | `guild-<figur>-b.png` | Handlungspose, dieselbe Maske, wechselt beim Zeigen |
| Porträt | `guild-<figur>-photo.png` | Farbe und Gesicht, nur in der Akte |

- **Maske statt Bild.** Die Silhouette ist `background` + `mask-image`. Ruhe
  füllt sie mit `#070504` (beinahe Schwarz), Auswahl mit dem Farbverlauf der
  Identität. Dasselbe Motiv trägt beides; es gibt kein zweites Farbschema.
- **Posewechsel.** Zwei deckungsgleiche Ebenen, Pose B liegt über Pose A und
  blendet in 380 ms ein. Der Körper wächst dabei 4 % und hebt sich 5 px — die
  Bewegung ist die Bestätigung, nicht die Dekoration.
- **Fläche.** `.gh-sil` hat das Seitenverhältnis des Motivs (520 : 687). Sonst
  läge der Verlauf auf einer 800 px hohen Spalte, von der man die unteren
  280 px sieht.
- **Kein erfundener Cast.** Nur die vier Perspektiven mit eigenem Motiv stehen
  an der Wand. Jenova und alle Modell-Identitäten stehen im Register „Weiteres
  Team“ — eine fünfte Figur mit geliehenem Schattenriss wäre eine Lüge im Bild.
- **Cache.** Bilder werden eine Stunde aus dem Cache bedient. `GUILD_ASSET_VERSION`
  in `assets.js` ist der Hebel: neue Pose, neue Version, sonst zeigt der Browser
  die alte Form.

### Fähigkeits-Effekte: zwei Stufen und eine Fusion

Die Effekte liegen in einer eigenen SVG-Ebene (`.pn-fx`) unter den Figuren und
über den Kabeln. Sie kommen ausschließlich aus `animationSpec` der Aktivierung —
keine Form, keine Farbe und keine Dauer wird im Client erfunden.

| Stufe | Was man sieht | Quelle |
|---|---|---|
| 1 | die Form des Skills (`auraShape`) als Ring am Anker der Figur | `animationSpec` |
| 2 | dazu Partikel auf einer Umlaufbahn und ein zweiter Ring | `particleCount`, `trailStyle` |
| Fusion | Farbe A + Form B, doppelte Partikel, Gravitationsring nach innen | `isSecretPower`, `primaryColor`, `secondaryColor` |

Der Anker ist die Figur, nicht das Panel: der Effekt sitzt auf ihrem Gesicht und
wandert mit ihr in 28 Mikroschritten. Ohne frische Aktivierung (28 s) bleibt die
Bühne ruhig; `prefers-reduced-motion` und die Qualitätsstufe `not` schalten jede
Bewegung ab, ohne den Ring zu entfernen.

### Fläche und Tokens

| Token | Wert | Rolle |
|---|---|---|
| `--void` / `--wall` / `--wood` | `#0d0805` / `#160e09` / `#231710` | Grund, Raum, Holz |
| `--paper` | `#f6f0e7` | Schrift und Papier |
| `--dim` / `--faint` | `#b4a593` / `#968776` | Sekundär, Tertiär (≥ 4,5:1) |
| `--signal` | `#dcff4a` | ausschließlich Lebendiges |
| `--warn` / `--bad` | `#ffbe55` / `#ff6961` | Warnung, Abbruch |
| `--mint`, `--lavender`, `--peach`, `--sky`, `--sakura`, `--butter` | Identität | nie Status |

`theme-base.css` führt Tokens und Flächen, `theme-l4.css` die Shell,
`stage-room.css` die PNG-Bühne. Schriften liegen lokal als WOFF2
(`fonts.css`); fehlt eine Datei, greifen System-Fallbacks, das Layout bleibt.

### Typografie

| Token | Wert | Rolle |
|---|---|---|
| `--fs-micro` | 9,5 px | nur SVG: Rollenzeile, Sprechblasen-Kopf |
| `--fs-label` | 10 px | kleinste HTML-Information: Etikett, Badge |
| `--fs-data` | 11 px | Datenzeilen, Metadaten |
| `--fs-body` | 12,5 px | Fließtext, Eingaben |
| `--fs-lead` | 15 px | Zwischenschritt, Panel-Untertitel |
| `--fs-title` | 17 px | Panel- und Thread-Titel |
| `--fs-display` | 26 px | Kennzahlen, Aktenkopf |

Unter 900 px steht die Signatur als eigene Zeile unter der Marke; Eingabefelder
stehen dort auf 16 px, damit iOS nicht hineinzoomt. Unter 900 px wird `main`
eine Spalte, die Bühne behält ihre Fläche, das Dock klebt unten.

### Nicht verhandelbar

- Keine erfundenen Daten, kein Demo-Modus, keine Attrappen: was leer ist, sagt leer.
- Keine Fremdschriften zur Laufzeit; der Leitstand läuft offline.
- Limone bleibt ein Kontingent: eine neue Signalfarbe verlangt, eine andere zu entfernen.
- Kein zweiter Renderer für dieselbe Szene. Wer die Bühne ändert, ändert
  `stage/` und `assets.js` — nicht eine parallele Kopie.

### Lebendiger Leitstand (09.12.2026)

Phase 1 hat die Fläche beruhigt, nicht neu gebaut. Was jetzt gilt:

- **Eine warme Kante.** Alle Panels tragen dieselbe Haarlinie; die früheren
  Farbakzente pro Ansicht (Mint, Lavendel, Sakura, Sky, Pfirsich) sind weg.
  Identitätsfarben bleiben an Avataren, Ringen und Figuren, Statusfarben an
  Badges.
- **Auswahl ist Papier, nicht Limone.** `rail-tab.on` und `chip.on` tragen eine
  Papierfläche mit warmer Kante; die aktive Registerkarte zusätzlich eine
  2-px-Limonenmarke. Limone bleibt dem Lebendigen vorbehalten.
- **Forum-Rhythmus.** Karten atmen (12/11 px), der letzte Kommentar ist eine
  eingelassene Notizkarte mit warmer linker Kante, Hover hebt 1 px mit zwei
  Schattenebenen. Die Rollenpillen im zugeklappten Team-Status entfallen; die
  Namen stehen vollständig in der aufgeklappten Liste.
- **Tiefe.** Raum, Requisiten, Kabel und Rückwand verschieben sich gegenläufig
  um 2–8 px zur Zeigerlage (700 ms). Die Figuren bleiben stehen. Aus bei
  `prefers-reduced-motion` und `qualityTier === 'not'`.
- **Kennzahlen.** Unter 1100 px sind sie ein horizontaler Scrollstreifen, keine
  überlappenden Etiketten.
- **Mission.** `.mission-grid` behält seine Höhe; der Body scrollt, statt Stufen
  und Berichte übereinanderzulegen.

Offen: variable Kartenhöhen in `VirtualList`, mehr Platz für das Forum
(Rail-Komposition).

### Farbvarianten (Experiment, 12.12.2026)

Die Fläche ist ab jetzt in Token-Sätzen gebaut, nicht in Einzelwerten. Fünf
Richtungen stehen zur Abnahme: `warm` (Ist), `tinte`, `kante`, `flach`,
`signal`. Geschaltet wird per `?variante=<name>`; das Attribut setzt
`l4.html`, die Blöcke stehen in `theme-variants.css`, die Basis in
`theme-base.css`. Kein Block kopiert einen Selektor, jeder setzt nur Tokens:
Fläche, Kante, Schatten, Radius, Gewicht, Akzent.

- **Neu:** `--panel-top/-bottom`, `--sidebar-*`, `--stage-*`, `--bg-*`,
  `--on-signal`, `--on-paper`, `--edge-w`, `--shadow-card`, `--stage-surface`
  und `--stage-ink` (Plaketten auf dem Bühnenbild bleiben dunkel, weil sie auf
  einem Foto liegen).
- **Akzente** laufen jetzt über `color-mix` auf `--signal`, `--warn`, `--bad`,
  `--mint`, `--sky`, `--ink-warm` statt über 256 Literale.
- **Grenze:** die zehn Cast-Akzente stehen weiter als Literale in
  `cast.js`. Auf Papier (`tinte`) fallen sie unter 2.5:1; das ist ein eigener
  Auftrag, keine Farbwahl.
- **Standard bleibt `warm`**, bis der Eigentümer abnimmt.
