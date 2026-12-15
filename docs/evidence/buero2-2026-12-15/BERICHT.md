# Visuelle Abnahme Bühne/Animationen (Stand 2026-12-15, Basis `sammel`)

Rohdaten: [`bericht.json`](bericht.json). Screenshots in diesem Ordner.
Ausführung: echter Daemon (`factory/server.mjs`) mit lokalem Stub-Provider
(`artifacts/stub-valid.mjs`, kein Netz, kein Key), frische temporäre DB,
Playwright-Chromium headless. Der Onboarding-Dialog wurde per
`localStorage.factory.ui.onboarding.done=1` übersprungen (nicht Teil der
Animation). Der Browser lief mit `--disable-frame-rate-limit`,
`--disable-gpu-vsync`, `--enable-gpu-rasterization`, weil die VM headless nur
37–41 fps liefert und der echte `usePerformanceGuard` (40 Frames, <45 fps)
sonst korrekt in Low Power schaltet und Ereignis-FX unterdrückt, obwohl der
Code funktioniert; ein Lauf ohne diese Flags zeigte genau dieses Low-Power-
Verhalten (keine FX, `is-low-power`). Keine Seite meldete Konsolen- oder
Page-Fehler (`errors: []`).

## Lauf 1: Desktop 1440×900, Done + Blase + Reload

- Echter Job `editor` (Lhytaria) über `POST /api/jobs`, realer Status:
  `running` → `complete` (exit 0).
- `01-arbeit-laeuft.png`: Lhytaria mit Zustandsbild/Arbeitspose, Legende
  `⚙ Lhytaria arbeitet`, Auftragsknoten mit Auftragstext, VN-Leiste.
- Beim Poll auf `complete`: `deriveEvents` → `job.completed` (Done 620 ms) und
  `messageEvents` (`done-…`) → `agent.message.received` (Textblase ≤1500 ms).
- `02-done-fx-sparks.png`: sichtbarer Funke/Multipartikel-Effekt
  (`/ui/fx-sparks.png`, naturalWidth 1024, berechnete Animation 0.62 s) über
  der Bühne, Lhytaria mit Done-Ring/Pose, Legende `✓ Lhytaria fertig`,
  Sprechblase „Lhytaria Fertig: Stub-Report …“ (DOM-Fakt). Chat-Feed zeigt
  denselben Bericht mit „Belege: 2 · Vertrag complete“.
- `03-done-sprechblase.png` / `04-nach-done-fx.png`: FX wieder weg, Textblase
  bleibt zunächst; danach verschwindet sie.
- DOM-Messung (25-ms-Sampling): FX an → aus = 610 ms (Nominal 620 ms),
  Blase an → aus = 1578 ms (Nominal 1500 ms).
- 5,6 s weitere Polls: `fxCount: 0`, `bubbleCount: 0` (kein Replay).
- `06-nach-neuladen-kein-replay.png`: Reload mit demselben echten Jobstand;
  Legende bleibt `✓ Lhytaria fertig`, `fxCount: 0`, `bubbleCount: 0` — kein
  erneutes Abspielen, keine Blase.

## Lauf 2: Reduced Motion, 390×844, `prefers-reduced-motion: reduce`

- Echter Job `editor`; beim Done im DOM erfasst: `fxNodes: 0`,
  `fxLayerDisplay: "kein Layer"`, Textblase mit echtem Stub-Report vorhanden
  (`bubbles: [...]`), kein Bewegungs-FX.
- `07-reduced-motion-mobil.png` / `07b-reduced-motion-buehne.png`: Mobil-
  ansicht mit Legende `✓ Lhytaria fertig`, kein FX; die 1500-ms-Textblase war
  beim Screenshot bereits abgelaufen (DOM-Fakt oben belegt sie, im Bild ist
  sie nicht mehr zu sehen). Kein Fehler.

## Lauf 3: echter Fehlerpfad, 1440×900

- Zweiter Daemon mit toter Provider-URL (`127.0.0.1:9`), Job endet real mit
  `failed`, exit 90, Fehler „Provider nicht erreichbar (netz)“.
- `08-failed-fx-420ms.png`: `/ui/fx-sparks.png` mit berechneter Animation
  0.42 s, Lhytaria-Reaktion, Legende `✕ Lhytaria Fehler`; DOM-Messung FX
  an → aus = 436 ms bei 25-ms-Sampling (Nominal 420 ms).
- Blase „Lhytaria Gescheitert: Provider nicht erreichbar (netz)“ erfasst;
  `09-failed-zustand-bleibt.png`: nach Ende des FX bleibt die Legende auf
  `✕ Lhytaria Fehler`, der Fehler steht im Chat/VN; der Job bleibt `failed`.

## Visuell gesehen vs. nur Unit-Test/DOM

**Visuell in Screenshots gesehen:** Arbeitszustand mit Legende/Text; Done-FX
`fx-sparks.png` samt Done-Pose/Ring; Done-Textblase; Verschwinden von FX und
Blase; ruhiger Zustand nach weiteren Polls; Reload ohne Replay; Reduced-
Motion-Ansicht ohne FX; Failed-FX `fx-sparks.png`; dauerhafter Fehlerzustand
mit Symbol/Wort und Blase. Kein visuelles Urteil über alle Bildschirmgrößen
oder weitere Personas.

**Nur Unit-Test bzw. DOM-Fakt (nicht visuell im Screenshot belegt):**
Reduced-Motion-Textblase (DOM-Fakt erfasst, im Screenshot abgelaufen);
Baseline für Progression/Level/Platzhalter; Dedup/Reconcile/Prioritäten;
Low-Power-Regeln; endgültiger Ausschluss von `relation.confirmed`;
Graph-Feder/snap; Zustandsbild-Bindung der vier Personas und Null-Fallback
für ungebundene Rollen; Fusion/Upgrade/Level-Effekte; State-Wechsel
`blocked`/`waiting`; 2-Blasen-Deckel. Diese stehen in
`factory/test/ui-scheduler.mjs` (134 PASS).
