# Phase 4 „Büro 2.0“ — Vorbereitung (UI-Workstream)

Stand: 2026-12-13 · Status: **BLOCKED – PHASE 4 IMPLEMENTATION**
(Gate-3-Sperre: produktive Phase-4-Änderungen erst nach vollständigem
Gate-3-Nachweis im Workspace. Erlaubt bis dahin: Rekonstruktion,
Asset-Prüfung, Konzepte, Schnittstellen, Konfliktkarte.)

## Git (GitLab Pre-Release)
- Gemeinsames Repo ist das private GitLab-Projekt
  `solo-group3550250/factory-prerelease`; `main` ist der gemeinsame Stand.
  Der fruehere lokale Snapshot (`3acf907`) ist nur noch Historie.
- Aenderungen gehen auf einen Themenbranch und durch einen Merge Request.
  Kein Force-Push, keine Arbeits-Commits direkt auf `main`.
- `.freebuff/` ist bewusst nicht im Repo. Ausgeschlossen per `.gitignore`:
  `node_modules/`, `factory/.env` (außer `.env.example`),
  `factory/data/`, `factory/state/`, `factory/secrets/`.
- Oeffentliches Release bleibt historienfrei: einzelner Root-Commit auf
  leerem `vannon-Art`-Repo, Tag `rc-0.0.1-alpha` — nur nach gesonderter
  Freigabe. Siehe `AGENTS.md`.

## SHA-256-Baselines der UI-Eigentümer-/Konfliktdateien (2026-12-13)
Vor Änderungen gegen diese Werte prüfen; bei Abweichung Datei neu lesen
(paralleler Runtime-Agent).

| Datei | SHA-256 |
|---|---|
| `factory/web/ui/panels.jsx` | `87bc8c3e92376a7e9e6eef73f45dca1c3a02dd45d9c916b8fb101b0fbcc193aa` |
| `factory/web/App.jsx` | `ae91aea90a6dd0b816468f5c5761e3be6978c8bae1cfdb3f8e9e9f6898b34c74` |
| `factory/web/StageIsland.jsx` | `332410b682e795802fc9b2ba974cf53f63a62364f6bf2ffea9242188629f0a17` |
| `factory/ui/scheduler.js` | `b274cb6d41a06df92aedca7c7641a848e1feb2d84dda7c1bb42be7df914f22c3` |
| `factory/web/ui/assets.js` | `6a28c6f69f7f4e82039ebca28dc4bfee86ccc688535a997ee896e2d182ff5669` |
| `factory/ui/cast.js` | `d6d3f980cffd67a60e0af9d29eb65feb2722120d2ca44fd28ae1552c64d576f5` |
| `factory/ui/avatar-manifest.js` | `156acdc0ee57ee80e7978dfa9919092870cda2bf26f5bd6d924f0bdc214d2a22` |
| `factory/ui/events-client.js` | `35cee06bc45943406e54001e85d799cb5951c0cff4a0d170cc3dd7043464078c` |
| `factory/ui/progression.js` | `2d84054ba7195ee9f8442fb3c89684a0cd73a703891dbea866f7edad890f7e3c` |
| `factory/web/ui/stage/RoomStage.jsx` | `084ef965ce193a21d3ddd63e854e64c39e85ef3cb4b128aae7ad5e54e43b538c` |
| `factory/web/ui/stage/SkillFx.jsx` | `95ce8a04605002e4fd4441dda30e70d2ce17b8954a9d51443270d4bbc81ad2be` |
| `factory/web/ui/stage/SwarmStage.jsx` | `c059bb92567df4cf70813b018e61b00da0661662c5cbb54c23c506d4751c9f42` |
| `factory/web/GuildHall.jsx` | `a83aee465f91d2c1118394777287214ed99fe8078040977e7ea41d26f7febcfb` |
| `factory/web/GuildPanel.jsx` | `d2f06baabc5bab0304ce27e3d923b18d3ec9c3943b560b6511df907bcaa31645` |

## Befunde (4 Subagent-Slices, read-only, 2026-12-13)

### Asset-Store (remote verifiziert)
- `vannon-Art/factory-assets` @ `497a76c8a045113669d58f8278d0b2d52ccfbae1`
  vorhanden; `AGENTS.md`, `MANIFEST.json`, `locks/style.json`,
  `locks/characters.json`, `LICENSING.md`, `docs/AI-NOTICE.md` gesehen.
- Manifest-Vertrag: `requiredSlots: 6240`, Slot
  `<character>-<pose>-<framing>-<emotion>-<angle>`, Einträge mit
  `path/family/bytes/sha256/width/height/hasAlpha/status/supersededBy`.
  Charaktere: vannon, lillith, shinon, lhytaria, vex, morrow.
  Posen u. a.: stand, desk, lean, walk, arms-crossed, command, sit, guard,
  hero, challenge.
- Store-Regeln stützen „nur `keep`“: Duplikat-Gewinner = `keep`, übrige
  `superseded`; `MANIFEST.json` generiert, nie handeditieren;
  `assets:check` muss `0 violation(s)` zeigen.
- **Jenova fehlt in Manifest-Vertrag und Character-Lock → kein Character-Lock.**
  UI muss für Jenova neutral bleiben, bis der Asset-Eigentümer freigibt.
- Nicht verifiziert: Gesamtzahl der `keep`-Einträge; Status `prototype` im
  gelesenen Ausschnitt nicht gesehen.
- **Kontaktbögen wurden in dieser Session nicht visuell geprüft** — das steht
  noch aus, bevor irgendein Asset importiert wird.
- Lokal: keine PNGs in `factory/ui/` → `npm run assets:check` wäre rot
  (gewünschter Zustand des Quellpakets laut `INVENTAR.md`).

### UI-Ist (Registry, Cast, Bühne)
- Einzige Registry `factory/web/ui/panels.jsx`: Stages nur `swarm` („Gilde“)
  und `router` („Routing“). **`bureau` fehlt komplett.**
- Chat-Rail `chat` hat aktuell Label „Büro“ (Z. 55–56) statt der geforderten
  sichtbaren Beschriftung „Chat“. `App.jsx` (Bottom-Nav/Shortcuts) hardcodiert
  „Büro“ ebenfalls.
- `RoomStage.jsx` = nur Hintergrund-Ebene (Raumbild + Props, keine eigene
  Animation). `SwarmStage.jsx` projiziert über `cast.js`, Fallback
  `stateCutForPool(...) || portrait`.
- Cast-Wahrheit ist `factory/ui/cast.js` (`CORE`: Shinon/Vannon/Lhytaria/
  Lillith/Jenova) — keine zweite Namensliste einführen.

### Scheduler / Zustände / Skill-Events
- `factory/ui/scheduler.js`: 18 `EVENT_CLASSES` inkl.
  `progression.level_up`. **`skill.activated/learned/upgraded/fused` haben
  keine Klasse, keine Choreografie und keinen `classifyRuntimeEvent`-Zweig**
  → fallen auf `status.change` zurück. Die Runtime-Events existieren
  (Producer: `lib/orchestrator/turn/context.mjs:130`,
  `settle.mjs:106–116`, `outjob.mjs:109–111`).
- `STAGE_STATES` (`factory/web/ui/assets.js:77`) hat 6 Werte:
  `idle, active, review, waiting, failed, done`. Gegen die 9 geforderten
  Zustände fehlen: **Work, Walk, Talk, Cheer** (`active` ≠ `work`).
- `CORE_STATE_AGENTS` enthält Jenova; `GUILD_FIGURES` schließt sie aus.
  `avatar-manifest.js`: nur Shinon hat Zustandsbilder.

### Tests / Gate
- **Gate 3: kein Nachweis im Workspace** (Suche `Gate 3|gate3` = 0 Treffer
  in `factory/`, `INVENTAR.md`, `package.json`). Vorhanden: Gate 0/0.5
  (`baseline-gate.mjs`), Gate 1 (`verify.mjs`; 763 PASS laut `INVENTAR.md`,
  in dieser Session nicht erneut verifiziert).
- Brauchbare bestehende Suiten: `ui-modules`, `portraits`,
  `cast-consistency`, `projection`, `l4-selectors`, `ui-scheduler`,
  `events-pipeline`, `forum-posts` (Paging), `responsive-ui` (Chromium,
  900×844 statt 768×1024), `ui-klick` (erwartet noch „Büro“).
- Lücken für Phase 4: `bureau`-Registry/„Chat“-Label-Test, 9-Zustände-Test,
  `skill.*`-Choreografien im Scheduler, SkillFx-UI-Test, Jenova-neutral,
  Büro-Projektion aus echten Daten, Verbindungszustände
  Live/Stale/Reconnecting/Offline/Replay/Truncated/Missing im UI,
  768×1024-Probe, Live-E2E-Kette + Screenshot/Video-Abnahme.

## Schnittstellen-Anforderungen an den Runtime-Workstream
Keine Runtime-Änderung durch UI; nur benötigte, stabile Daten:

1. **Skill-Events bleiben wie sie sind** und tragen `agentId`/`role`, `jobId`,
   Skill-Id und Level-Delta: `skill.activated`, `skill.learned`,
   `skill.upgraded`, `skill.fused`, `progression.level_up`
   (Producer s. o.). UI ergänzt dann Klassen/Choreografien im Scheduler —
   keine neuen Runtime-Events erfinden, keine Zufalls-Events.
2. **Büro-Projektion braucht je Agent aus echten Daten**: stabile Identität
   (`agentId` → `cast.js`), aktueller Job/Status, und ableitbare Hinweise für
   Zustände Walk (Positions-/Handoff-Wechsel), Talk (aktive Nachricht im
   Thread), Cheer (Jobabschluss mit Erfolg), Review (prüfender Agent).
   Fehlt eine Quelle, bleibt der Zustand neutral (Idle) — die UI erfindet
   nichts.
3. **Verbindungszustände** für Chat/Büro aus dem bestehenden
   `events-client.js` ableiten (Live/Stale/Reconnecting/Offline/Replay/
   Truncated/Missing); Runtime liefert dafür keine neuen Endpunkte.
4. Endpunkte bleiben Wahrheit: `/api/status`, `/api/jobs/:id`, `/api/board`,
   `/api/forum`, `/api/events`, `/api/trace`, `/api/progression`, `/api/guild`,
   `/api/relation`, `/api/skills/activations`, `/api/routing`.
   Chat-/Board-/Forum-Kanäle getrennt halten.
5. Jenova: ohne Character-Lock aus dem Asset-Store keine Jenova-Bilder
   erzeugen oder ausleihen (neutraler Avatar/Initialen).

## Konfliktkarte (Dateien vor Änderung per SHA-256 prüfen)
- UI-seitig kritisch: `panels.jsx`, `App.jsx`, `StageIsland.jsx`,
  `scheduler.js`, `assets.js`, `cast.js`, `store.js`, `l4-boot.js`.
- Runtime-seitig (nicht durch UI anfassen): Skill-Producer in
  `factory/lib/orchestrator/turn/{context,settle,outjob}.mjs`,
  `factory/shared/ereignis-sprache.mjs`, `factory/lib/identities.mjs`.

## Nächste Schritte nach Gate 3
1. Gate-3-Nachweis prüfen (Befehl, Exit 0, voller Lauf, Zähler, Zeitstempel).
2. Asset-Store separat abrufen, Kontaktbögen **visuell** prüfen,
   `keep`-Importliste mit SHA-256 erstellen, erst dann importieren +
   `npm run assets:check`.
3. UI umsetzen: Stage `bureau` in der einen Registry, Chat-Label „Chat“,
   9 Zustände + `skill.*`-Klassen im zentralen Scheduler, Zonen nur aus
   echten Daten, neutrale Fallbacks, responsive 768×1024 / 390×844.
4. Tests + Abnahme: `npm run build:ui`, zuständige Suiten, Screenshots/Video,
   Live-E2E CEO → Shinon → Verteilung → Lead Developer → Runner → Ergebnis →
   Review → ggf. Lernimpuls → sichtbare Reaktion in Büro und Chat.
