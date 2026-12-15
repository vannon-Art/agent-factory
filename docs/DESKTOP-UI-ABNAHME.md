# Desktop-UI — Abnahme (Mockup-Demo)

Stand: 2026-12-14. Diese Datei nennt nur Gemessenes. Der Plan steht in
`docs/DESKTOP-UI-PLAN.md`; die Demo ist wiederverwendbarer Code, kein Bild.

## So startest du die Demo

```bash
npm run build:ui
node factory/tools/ui-mockup-demo.mjs          # misst + Screenshots
node factory/tools/ui-mockup-demo.mjs --headed # sichtbar im Browser
```

Oder direkt im Browser: `http://127.0.0.1:7717` (Daemon läuft, sonst
`npm start`). Die Demo startet den Daemon bei Bedarf selbst.

## Was gebaut wurde (in `factory/web/neu/`)

| Modul | Inhalt |
|---|---|
| `tokens.css` | Farben, Typo, Abstände, Radien, Schatten, Motion-Dauern/-Kurven als Werte |
| `events.mjs` | Ereignis-Katalog: Job-/Battle-/Level-/Fusion-Wechsel → genau eine Animation |
| `sound.mjs` | Sound-Katalog (WebAudio-Synthese), nur nach Geste, Mute in Einstellungen |
| `settings.mjs` | Motion/Sound/Haptik als gespeicherte Werte |
| `Missions.jsx` | Missionen + Battle mit Stimmen, Freigabe-/Veto-/Reopen-Karten (echte API) |
| `Onboarding.jsx` | Figuren stellen sich vor, erste Quest geführt, überspringbar/wiederholbar |
| `Settings.jsx` | Einstellungen-Panel (Bewegung, Sound, Haptik, Einführung) |
| `NeuApp.jsx` | 6 Ziele (Chat, Quests, Missionen, Figuren, Fusion, Forum), Sound/Haptik am Ereignis |
| `StageCanvas.jsx` / `stage-graph.mjs` | Pinnen per Drag, Label-Kollisionsschutz, Gilden-Knoten im Bild, Quest-Verteilung über die Breite |
| `factory/tools/ui-mockup-demo.mjs` | Demo-Lauf mit Messung → `artifacts/mockup-demo/bericht.json` |

## Messwerte (Demo-Lauf 2026-12-14, Chromium headless)

| Messung | Wert | Ziel |
|---|---|---|
| Start bis App sichtbar | 192–292 ms | kein Leerbildschirm |
| Tap-Antwort (Tab aktiv) | 34–51 ms | < 100 ms |
| Bildrate Canvas-Bühne | 58–60 fps | flüssig, Leistungsgrenze bei < 45 fps |
| Layout-Sprung (CLS) | 0,007–0,037 | klein |
| Horizontales Scrollen (390/768/1440) | keins | keins |
| Kopf-Überlappung | keine | keine |
| Touch-Ziele Navigation | 44 px | ≥ 44 px |

Kontraste der Tokens (WCAG, gemessen im Demo-Lauf):

| Paar | Verhältnis |
|---|---|
| `--ink-primary` auf `--stage-void` | 17,55 |
| `--ink-secondary` auf `--stage-void` | 9,18 |
| `--ink-faint` auf `--stage-void` | 5,38 |
| `--ink-primary` auf `--stage-panel` | 13,93 |
| `--ink-secondary` auf `--stage-panel` | 7,29 |
| `--state-done` auf `--stage-void` | 10,00 |
| `--state-blocked` auf `--stage-void` | 8,95 |
| `--state-failed` auf `--stage-void` | 6,95 |
| `--accent-cyan` auf `--stage-void` | 10,64 |
| `--gold-xp` auf `--stage-void` | 11,52 |

Alle Paare über 4,5:1 (Text) — Farbe trägt nie allein, Symbol + Wort stehen
an jeder Stelle daneben.

## Screenshots (volle Auflösung, `artifacts/mockup-demo/screens/`)

- `01-start.png` — Start/Boot
- `02-onboarding.png` — Einführung (Figuren stellen sich vor)
- `03-quests.png` — Quests nach Tap
- `04-missionen.png` — Missionen/Battle-Ansicht
- `05-chat-buehne.png` — Desktop: Bühne + Chat
- `06-charakter-karte.png` — Charakter-Karte (ehrliche „unbekannt“-Werte)
- `07-einstellungen.png` — Einstellungen
- `08-mobil.png` — Mobil 390×844

## Ehrliche Lücken (nicht als fertig verkauft)

- **Keine Mission im Bestand:** `/api/missions` liefert aktuell `[]`. Die
  Battle-Karten sind gebaut und gegen die echte API verdrahtet, aber ohne
  Mission kein Battle zum Abnehmen. Sobald eine Mission existiert, läuft
  derselbe Code.
- **Keine Kampf-/Erfolgsbilder im Store:** Die Charakter-Karte zeigt dafür
  den ehrlichen Platzhalter („kein Bild im Store“) statt einer Erfindung.
  Jenova hat weiterhin keinen Character-Lock.
- **Gilden-Knoten mobil:** Die Legende liegt jetzt im Bild (Umbruch statt
  horizontalem Scrollen); die Canvas-Gilden-Knoten am unteren Rand werden
  auf schmalen Fenstern teilweise von der Legende überdeckt. Die Legende
  ist die Textfassung und bleibt vollständig erreichbar.
- **Sound ist Synthese:** WebAudio-Töne statt aufgenommener Dateien; jede
  Sound-Info steht auch sichtbar (Symbol + Wort) in der UI.
- **Seltenheit/Sammeln:** Deterministisch aus Skill-Stufe/Kraft ableitbar,
  aber noch keine eigene Album-Ansicht — Figuren/Fusion decken den Bestand
  ab; ein Album ist der nächste Schnitt, kein Fake-Gacha.
- **Aufnahme ohne Schnitt:** Die Demo schreibt Screenshots + `bericht.json`
  + `demo.log`; eine Video-Aufnahme ist nicht Teil dieses Laufs.

## Tests

- `node factory/test/responsive-ui.mjs` — 390/768/1440, Tabs, Touch-Ziele,
  Überlauf, Überlappung, Forum erreichbar. (Der Test überspringt die
  Einführung wie ein Nutzer; ohne Missionen-Tab wäre er rot.)
- `npm run build:ui` — Vite-Build grün.
- `node factory/tools/ui-mockup-demo.mjs` — 11/11 Schritte OK.

## Abnahme-Kriterium

Grün ist kein Fertig-Kriterium. Fertig ist diese Demo, wenn Felix die
Screenshots oben sieht, die Messwerte nachvollziehen kann und die Lücken
als Lücken akzeptiert — oder einen der Punkte als nächsten Schnitt
beauftragt. Der Code bleibt danach im Baum und wird weitergebaut, nicht
weggeworfen.
