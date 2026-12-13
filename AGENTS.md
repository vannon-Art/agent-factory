# AGENTS.md — Factory_PreRelease (Arbeitsregeln)

## Git und Release — wichtig
- `git init` in diesem Ordner ist **nur lokal**: ein lokaler Snapshot zur
  Sicherung des Arbeitsstands. Es wird **kein Remote eingerichtet, nichts
  gepusht und nichts veröffentlicht** — ohne gesonderte, ausdrückliche
  Freigabe des Users.
- Ein späteres Release ist **historienfrei** geplant: ein einzelner
  Root-Commit auf einem leeren Repository unter `vannon-Art`, Tag
  `rc-0.0.1-alpha`. Die lokale Snapshot-Historie geht dort bewusst **nicht**
  mit. Release-Schritte (neues Repo, Push, Tag) nur nach gesonderter Freigabe.

## Workstreams (parallel)
- Es gibt zwei Workstreams: **Runtime** (Phase 3/Härtung) und **UI**
  (Phase 4 „Büro 2.0“). Dieser Ordner wird von beiden parallel bearbeitet.
- Der UI-Workstream fasst **nur** UI-Dateien an (`factory/web/`,
  `factory/ui/` inkl. `factory/ui/scheduler.js` = UI-Animationsscheduler).
  Runtime-Dateien (`factory/lib/`, `factory/server/`, `factory/shared/`)
  gehören dem Runtime-Agenten.
- Vor jeder Änderung an einer Datei, die der andere Workstream geändert
  haben könnte: **SHA-256 der Arbeitskopie prüfen und Datei erneut lesen**.
  Keine stillen Überschreibungen, keine gleichzeitigen Schreibzugriffe auf
  dieselbe Datei.

## Phase 4 / Gate 3
- Status: `BLOCKED – PHASE 4 IMPLEMENTATION`, bis ein vollständiger
  Gate-3-Nachweis im Workspace liegt (Befehl, Exit 0, vollständiger Lauf
  ohne Timeout, Zähler PASS/FAIL/skip/not_run, Zeitstempel).
- Bis dahin erlaubt: Rekonstruktion, Asset-Abruf/-Prüfung nach Sichtung der
  Kontaktbögen, Zuordnungen/Konzepte, Schnittstellen dokumentieren,
  Konflikte kartieren. Keine produktive Phase-4-Implementierung vorher.

## Assets
- Einzige Quelle: `https://github.com/vannon-Art/factory-assets`,
  Referenz-Commit `497a76c8a045113669d58f8278d0b2d52ccfbae1`.
- Nur Manifest-Einträge mit Status `keep` sind Produktionskandidaten.
  `prototype`/`regenerate`/`superseded`/`drop` und Nicht-Manifest-Einträge
  nicht verwenden.
- `MANIFEST.json` nie handeditieren (generiert). Neue Assets nach der
  `AGENTS.md` des Stores registrieren.
- Attribution: Vannon (vannon-Art), CC BY 4.0.
- Fehlendes Asset = neutrale Darstellung. Nichts erfinden: keine Agenten,
  Jobs, XP, Drops oder Character-Locks, die es in den echten Daten nicht gibt
  (Jenova hat aktuell keinen Character-Lock im Store).

## UI-Wahrheit
- Genau eine Stage-Registry (`factory/web/ui/panels.jsx`), genau eine neue
  Stage `bureau`. Bestehende Ansichten (swarm, router, Guild Hall,
  Missionen, Releases, Approvals, Trace, Sessions, Agentenakten, Vorgänge)
  bleiben erhalten.
- Nur echte Runtime-Daten über die bestehenden Endpunkte
  (`/api/status`, `/api/jobs/:id`, `/api/board`, `/api/forum`, `/api/events`,
  `/api/trace`, `/api/progression`, `/api/guild`, `/api/relation`,
  `/api/skills/activations`, `/api/routing`). Chat, Board und Forum getrennt.
- Animationen nur über den zentralen Scheduler (`factory/ui/scheduler.js`);
  `RoomStage.jsx` darüber wiederverwenden, keine zweite Animationslogik.
- Fan-out nur über Subagents: max. 4 gleichzeitig, enge Aufträge, knappe
  Rückgabe ohne lange Ergebnisse im Hauptkontext.
