# Desktop-UI — Umsetzungsplan (6 Aufträge)

Stand: 2026-12-14. Diese Datei ist der Plan, nicht die Abnahme. Die Abnahme
steht in `docs/DESKTOP-UI-ABNAHME.md` und entsteht nur aus Messungen.

## 0. Ausgangslage (gemessen, nicht behauptet)

Die aktive Oberfläche ist `factory/web/neu/` (React 19, Vite 8, Build nach
`factory/ui-dist/l4-app.js`, Einstieg `factory/web/main.jsx` → `NeuApp`).
Sie hat bereits: Chat als einziger Eingang, Canvas-2,5D-Bühne mit Kamera,
Federphysik, Drag/Pin per Pointer, Legende als Textfassung, Charakter-Karte
mit Direkt-Chat, Queue mit Text-/Prioritäts-Edit und Schloss für laufende
Einträge, Fusion mit Delta vor dem Auslösen, Forum, Technik-Schrank,
Boot-Screen, `prefers-reduced-motion`, Leistungsgrenze (FPS-Messung).

Die Runtime liefert alles Nötige über `/api/*` (Polling + SSE `/api/events`):
`status`, `jobs`, `missions`, `battles` (approve/veto/reopen), `board`,
`forum`, `progression` (XP/Level/Skills/Fusion), `guild`, `relation`,
`routing`, `providers`, `config`, `escalations`, `trace`, `skills/activations`.

## 1. Die 6 Aufträge → Module

| # | Auftrag (Kern) | Modul | Datenquelle (einzige Wahrheit) |
|---|---|---|---|
| 1 | Chat-Eingang, Verwandlung Chat↔Bühne, Rückfragen als Chips, Freigabe/Veto als Karten | `NeuApp.jsx`, `Chat.jsx`, `Scene.jsx` | `POST /api/jobs`, `POST /api/jobs/:id/message`, `…/cancel` |
| 2 | Anime-Style, Farbgebung mit benannten Werten + belegten Kontrasten, Design-Tokens | `tokens.css` (erweitert), `neu.css`, `stage.css` | Kontrast-Messung im Test |
| 3 | High-End-Animation: Federphysik, Versatz, Tap < 100 ms, Mobile-Boot ohne Leerbildschirm | `motion.js`, `StageCanvas.jsx`, Boot in `NeuApp.jsx` | FPS-/Tap-Messung im Browser |
| 4 | 2,5D-Graph zentral: antippen, ziehen, pinnen, Pan/Zoom/Fokus; DOM für Bedienung, Canvas für Bühne, Shader nur Effekt mit Fallback | `StageCanvas.jsx`, `stage-graph.mjs` | `status.jobs/agents` |
| 5 | Kampf an echte Ereignisse, Sprites mit Zuständen, Progression nur mit Evidenz, Sammeln mit deterministischer Seltenheit | `events.mjs` (neu), `Missions.jsx` (neu), `AgentCard.jsx` | `missions`, `battles`, `progression`, `skills/activations` |
| 6 | Jede Runtime-Funktion erreichbar, ehrliche Daten, Queue-Wirkung, Fusion-Delta, Abnahme mit Belegen | `Queue.jsx`, `Fusion.jsx`, `Tech.jsx`, `Settings.jsx` (neu), `factory/tools/ui-abnahme.mjs` | alle `/api/*` oben |

Querschnitt (alle Aufträge): Ereignis-Katalog (`events.mjs`) — jedes
Runtime-Ereignis bekommt genau eine Animation; Sound-Katalog (`sound.mjs`,
neu) — nur nach Geste, Mute in Einstellungen, jede Sound-Info auch sichtbar;
Onboarding (`Onboarding.jsx`, neu) — Figuren stellen sich vor, erste Quest
geführt < 60 s, überspringbar/wiederholbar; Einstellungen (`Settings.jsx`,
neu) — Motion, Sound, Haptik, Reduktion.

## 2. North-Star-Screen (zuerst, vor Code)

Desktop 1440×900, drei Zonen, eine Hauptaktion je Szene:

```
┌ Kopf: Marke · live · Lage (Arbeit/wartend/blockiert) · Technik · Einstellungen ┐
├ Bühne (Canvas, 2,5D-Graph) ───────────────┬ Chat (ein Feld, Chips, Karten) ───┤
│  Figuren · Aufträge · Gilden · Missionen  │  Nachrichten mit Beleg-Fußzeile   │
│  Legende = Textfassung (44 px)            │  Freigabe/Veto als Karten         │
├ Quest-Streifen (laufend/wartend/blockiert)┤  Composer (ein Eingabeweg)        │
├ Navigation: Chat · Quests · Missionen · Figuren · Fusion · Forum ─────────────┤
└───────────────────────────────────────────────────────────────────────────────┘
```

Mobil (390×844): eine Spalte, Bühne oben, Chat darunter, Navigation unten
sticky, kein horizontales Scrollen, Touch-Ziele ≥ 44 px, Eingaben 16 px.

## 3. Motion-Timing-Tabelle (vor Code festgelegt)

| Ereignis | Animation | Dauer | Kurve | Versatz |
|---|---|---|---|---|
| Boot → App | Figuren gestaffelt einblenden | 620 ms | `cubic-bezier(.16,.84,.3,1)` | 90 ms je Figur |
| Tap-Antwort (Button) | `:active`-Skalierung + Fokus-Ring | ≤ 100 ms | sofort | — |
| Chat-Nachricht | Einblenden + 6 px Aufstieg | 240 ms | `ease-out` | — |
| Bühne betreten (Arbeit startet) | Licht-Wipe über die Szene | 780 ms | `cubic-bezier(.2,.8,.2,1)` | — |
| Knoten zieht zum Ziel | Feder (gedämpft) | physikalisch | `stepPhysics` | — |
| Kamera Pan/Zoom | Feder + Dämpfung 0,86 | physikalisch | `StageCanvas` | — |
| Abschluss | Partikel-Wolke + Pop | 900 ms / 620 ms | `ease-out` | 60 ms je Partikel |
| Blockade | Nudge + Amber-Rand | 1,8 s Schleife | `ease-in-out` | — |
| Fehler | Shake | 420 ms | `ease-in-out` | — |
| Level-Aufstieg | Gold-Partikel + XP-Balken | 1,2 s | `ease-out` | — |
| Fusion | Glow-Puls, endet mit API-Ergebnis | 900 ms | `ease-in-out` | — |
| Charakter-Karte | Aufstieg aus der Bühne | 320 ms | `cubic-bezier(.22,1,.36,1)` | — |
| Battle-Vote | Stimme als Karte + Zähler | 300 ms | `ease-out` | 80 ms je Stimme |
| Battle-Freigabe/Veto | Karte kippt, Status folgt API | 400 ms | `ease-out` | — |

Regel: Keine Animation ohne Datenbezug. `prefers-reduced-motion` schaltet
alle Schleifen ab; die Leistungsgrenze (< 45 fps) schaltet Partikel/Filter ab.

## 4. Design-Tokens (Werte statt Adjektive)

`tokens.css` ist die einzige Farbquelle. Neu aufgenommen: Typo-Skala,
Abstände, Radien, Schatten, Motion-Dauern/-Kurven als CSS-Variablen.
Jede Farbe wird im Test gegen ihren Hintergrund gemessen (WCAG-Kontrast);
der Messwert steht in der Abnahme, nicht im Code-Kommentar allein.

## 5. Ereignis-Katalog (eine Animation je Runtime-Ereignis)

`events.mjs` bildet Runtime-Zustandswechsel auf genau eine Szene ab:
`start` (Arbeit beginnt), `done` (fertig mit Beleg), `blocked` (Blockade mit
Diagnose), `failed` (Fehler), `level` (Aufstieg nur bei Evidenz),
`vote` (Battle-Stimme), `approve`/`veto` (Battle-Entscheidung),
`fusion` (Skill-Fusion mit Delta), `ping` (Forum-Ping). Kein Ereignis ohne
echten Zustandswechsel; kein Effekt ohne Ereignis.

## 6. Reihenfolge der Umsetzung

1. Tokens + Kontrast-Messung (Auftrag 2) — Fundament, zuerst.
2. Ereignis-Katalog + Sound-Katalog + Einstellungen (Aufträge 5/6).
3. Missionen/Battle-Ansicht mit Freigabe-/Veto-Karten (Aufträge 1/5/6).
4. Onboarding als geführte erste Quest (Auftrag 5).
5. Graph-Fixes: Label-Kollisionen, Gilden-Knoten im Bild, Pinnen (Auftrag 4).
6. Kopfzeilen-Fix Desktop (Überlappung aus dem Beleg 13-desktop-buehne).
7. Abnahme-Lauf: Screenshots voller Auflösung, FPS, Tap-Latenz,
   Layout-Sprünge (CLS), Kontraste — Bericht in `docs/DESKTOP-UI-ABNAHME.md`.

## 7. Grenzen (bewusst nicht in diesem Schnitt)

- Keine neuen Runtime-Endpunkte; alles über bestehende `/api/*`.
- Keine erfundenen Assets: fehlende Posen bleiben ehrliche Platzhalter
  (siehe `agent-card-model.mjs`, Galerie „Kampf / Erfolg“).
- Kein Zufalls-Gacha: Seltenheit ist deterministisch aus Skill-Stufe/Kraft.
- Shader bleiben Effekt-Schicht (WebGL-Regen im alten Bureau); die neue
  Bühne ist Canvas 2D mit Fallback — kein WebGL-Zwang.
- Sound nur über WebAudio-Synthese (keine Dateien), nur nach Geste.
