# Discovery-Screenshots (Baseline `5e6951a`)

Alle Bilder sind unbearbeitete Viewport-Aufnahmen eines echten Chromium-Browsers gegen die laufende Preview-URL `http://127.0.0.1:3000/` (Vite-Dev-Server mit Proxy auf den aktiven Daemon `http://127.0.0.1:7717`, Token `e1-preview-token` als Preview-Token, kein Provider-Key). Aufgenommen am 18.12.2026 von den UI-Agenten D und E im sauberen Checkout von `5e6951a`; keine Mock-Daten, keine Retusche.

Die Daten stammen aus dem lokalen Preview-Seed des Default-Workspace (3 Jobs, 1 Mission, 1 Thread, 19 Events, 2 Prompt-/2 Skill-Blöcke, echte Zeilen aus SQLite und `events.jsonl`). Der Seed enthält in `job-crosscheck-fail.result.loopGuard.reason` ein WIP-Feld (`too_many_steps`), das nicht zu `5e6951a` gehört und von der Baseline-UI nicht angezeigt wird; es wurde nicht bewertet.

| Datei | Original (gitignored `.freebuff/context/`) | Größe | Inhalt |
|---|---|---|---|
| `01-leitstand-1440.png` | `phase1-ui-d-before-1440.png` | 1440×900 | Initialer Leitstand: TopBar-KPIs, 5 Tabs, Bühne mit 5 Figuren, Ereignisstrom mit 19 Events inkl. roher `evolution.*`-Typen |
| `02-chat-1440.png` | `phase1-ui-d-after-1440.png` | 1440×900 | Thread geöffnet, 2 echte Nachrichten, Bühnenblase spricht mit Lhytaria |
| `03-figur-akte-1440.png` | `phase1-ui-d-after-detail-1440.png` | 1440×900 | StageDetail Lhytaria: Job, Provider, Key-Slot-Name, letzte Nachricht, Skill Lv 2 · 30 XP |
| `04-missionen-1440.png` | `phase1-ui-d-after-missions-1440.png` | 1440×900 | Mission 3/7 `implement`, echte Job-Chips `job-editor-done`, `job-queued` |
| `05-figuren-1440.png` | `phase1-ui-d-after-figures-1440.png` | 1440×900 | 5 Figuren-Karten, Lhytaria 30 XP, übrige ehrlich 0 XP |
| `06-mobil-390.png` | `phase1-ui-e-before-390.png` | 390×844 | Mobiler Initialzustand: überlappende/abgeschnittene KPI-Labels, keine Tabs im ersten Viewport |
| `07-mobil-chat-390.png` | `phase1-ui-e-after-chat-390.png` | 390×844 | Mobiler Chat nach Scroll: 2 echte Nachrichten + Composer, KPI-Überlauf bleibt sichtbar |

Der vollständige Screenshot-Satz (26 Dateien) liegt gitignored unter `.freebuff/context/phase1-ui-{d,e}-*.png`; die Einzelnoten, Messwerte und Findings stehen in `.freebuff/context/phase1-ui-{d,e}-report.md` und zusammengefasst in [`docs/discovery/PHASE1_BERICHT.md`](../../discovery/PHASE1_BERICHT.md).

**Aufnahmeregel:** Exakte 1440×900-/390×844-Bilder mit Chromium gegen dieselbe laufende Preview-URL, weil das Panel-Screenshot-Werkzeug im Browser 592×963 lieferte und `.freebuff`-Pfade nicht direkt speicherte. Der Preview-Browser wurde parallel für DOM-, Konsolen- und Netzwerkbelege genutzt. Die Bilder zeigen absichtlich auch die Schwächen (KPI-Überlauf, untere Tab-Navigation, fehlender Graph, rohe Event-Typen); die Discovery-Bewertung ist in [`BACKLOG.md`](../../discovery/BACKLOG.md) dokumentiert.
