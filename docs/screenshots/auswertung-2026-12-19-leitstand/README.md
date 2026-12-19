# Screenshots UI-Audit Leitstand (19.12.2026)

Unbearbeitete Viewport-Aufnahmen von `agent-browser` (headless Chrome) gegen `http://localhost:3000/` (Vite mit Proxy auf den Seed-Daemon `http://127.0.0.1:7799`, `FACTORY_HOME=.factory/ux-visual-run`).

**Daten:** Seed des Workspaces `Default` — 8 Jobs, 3 Missionen, 3 Threads, 37 Events, 21 Graph-Knoten, 17 Kanten, 7 Figuren auf der Bühne. Keine Retusche, keine Mock-Werte.
**Bezug:** Befunde in [`docs/auswertungen/2026-12-19-ui-leitstand.md`](../../auswertungen/2026-12-19-ui-leitstand.md).

| Datei | Viewport | Zustand |
|---|---|---|
| `1440x900-main.png` | 1440×900 | Chat-Tab, leerer Zustand (identisch zu `1440x900-chat.png`) |
| `1440x900-chat.png` | 1440×900 | derselbe Screen wie `main` (Byte-Diff 0.0) |
| `1440x900-chat-thread.png` | 1440×900 | Thread geöffnet, zwei Nachrichten |
| `1440x900-quests.png` | 1440×900 | Quests-Tab |
| `1440x900-missions.png` | 1440×900 | Missionen-Tab |
| `1440x900-figures.png` | 1440×900 | Figuren-Tab |
| `1440x900-beute.png` | 1440×900 | Beute-Tab |
| `1440x900-evolution.png` | 1440×900 | Evolution-Tab |
| `1440x900-role-detail.png` | 1440×900 | Rollen-Akte (Lillith) als Overlay |
| `1440x900-empty.png` | 1440×900 | Workspace `leer` (0 Jobs/Missionen/Threads) |
| `1440x900-workspace-manager.png` | 1440×900 | Workspace-Manager-Popover offen |
| `1280x800-chat-thread.png` | 1280×800 | Chat mit offenem Thread, kleinere Breite |
| `768x1024-chat.png` | 768×1024 | Tablet, Chat |
| `390x844-chat.png` | 390×844 | Mobil, Chat |

**Aufnahmeregel:** exakte Viewport-Größen, ein Lauf pro Zustand; die Serie zeigt absichtlich auch die Schwächen (Überlappungen, Leerboxen, abgeschnittene Labels). Die lokale Arbeitskopie weiterer Läufe liegt in `.freepi/screenshots/` und gehört nicht ins Repo.
