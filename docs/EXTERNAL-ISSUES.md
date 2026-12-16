# Echte Fremd-Issues und Debug-Option

Diese Betriebsnotiz beschreibt, wie die Factory echte GitHub-Issues fremder
Repositories durch die Mission-Pipeline fuehrt und wie Patch und Ergebnis
belegt werden. Der Treiber ist `factory/tools/issue-run.mjs`, die
wiederverwendbare Logik liegt in `factory/lib/github/issue-evidence.mjs`, die
Fallvorlagen in `factory/tools/issue-cases.json`.

## Debug-Option

`FACTORY_DEBUG=1` oder `node factory/server.mjs --debug-ui` schaltet die
Debug-Ansicht, den Snapshot und die Debug-Routen frei
(`factory/server/routes/debug.mjs`, `factory/lib/debug/`). Der Handler haengt
im Haupt-Router auf dem Daemon-Port (Trace `debug.listen` mit
`via: daemon-port` in `factory/server.mjs`) — es gibt keinen zweiten
Listener; `FACTORY_DEBUG_PORT` liest nur der isolierte Test-Listener in
`factory/server/debug.mjs`. Ohne die Option antwortet jeder
`/api/debug/*`-Pfad mit 404; Schreibrouten verlangen den Header
`x-factory-debug: 1`. Die regulaere Daemon-API bleibt dieselbe;
`POST /api/missions` startet die Mission.

## Treiber

- `node factory/tools/issue-run.mjs prepare --case all` liest die Fallvorlagen,
  prueft Issue-Status und Default-Branch ueber die GitHub-API, klont oder
  aktualisiert das fremde Repo unter `factory/test/.task-runs/external/`, stellt
  den Basiscommit fest und legt das Manifest unter
  `factory/test/.task-runs/external/cases/` ab. Geschlossene Issues bleiben als
  `usable: false` sichtbar und gelten nicht als lauffaehiger Fall.
- `node factory/tools/issue-run.mjs probe --case <name>` startet den echten
  Daemon mit `FACTORY_DEBUG=1` und `FACTORY_WORKERS=0`, legt Session und
  Mission ueber `POST /api/missions` an und prueft nur den Startweg ohne
  Modellaufruf. Der Probe erzeugt keinen Patch und zaehlt nicht als
  Missionserfolg.
- `node factory/tools/issue-run.mjs run --case <name>` braucht einen
  Provider-Schluessel in der Prozessumgebung oder `factory/.env` (fuer `nvidia`
  `NVIDIA_API_KEY` oder `NVIDIA_NIM_API_KEY`). Der Treiber startet den Daemon
  mit `FACTORY_DEBUG=1` in einem frischen Datenverzeichnis, bindet den Workspace
  read-write, startet die Mission ueber `POST /api/missions` und beobachtet sie
  nur bis zum terminalen Zustand. Danach extrahiert er den Workspace-Diff samt
  neuen Dateien ueber einen temporaeren Git-Index als `.patch`, schreibt das
  Ergebnis-JSON mit `patchSha256`, `changedFiles`, Trace-/Job-Daten und Testlauf
  und prueft den Patch auf einem frischen Klon am Basiscommit mit dem
  Testbefehl des Falls. Exit 0 verlangt Mission `complete`, einen echten Patch
  und einen gruenen Test; ein Lauf ohne Patch zaehlt nicht als Erfolg.
- `node factory/tools/issue-run.mjs verify --case <name> --patch <datei> --base <sha>`
  wendet einen vorhandenen Patch auf einen frischen Klon an und fuehrt den
  Testbefehl aus. `extract --workspace <klon> --base <sha>` sichert den Diff
  eines Workspace gegen einen Basiscommit.

## Faelle und Belege

Die Fallvorlagen fuer die offenen Fremd-Issues stehen in
`factory/tools/issue-cases.json`. Fuer `cartiq-crawler-12` wird eine lokale
Python-Umgebung erwartet und vom Treiber als `.venv` in den Workspace verlinkt
(nicht Teil des Patches):

```sh
python3 -m venv factory/test/.task-runs/venvs/cartiq
factory/test/.task-runs/venvs/cartiq/bin/python -m pip install pytest pytest-asyncio \
  "sqlalchemy[asyncio]>=2" aiosqlite fastapi pydantic python-dotenv "aiohttp>=3.11,<4"
```

Der Stand der Issue-Pruefung, die Gegenpruefung der vorhandenen Belege und der
Startweg-Probe stehen in den datierten JSON-Dateien unter
`docs/evidence/factory-issues/`:

- `prepare-2026-12-15.json`: Live-Pruefung von `hermes-skills#42` und
  `cartiq-crawler-12` (beide offen) mit Default-Branch und Basiscommit.
- `probe-hermes-skills-42-2026-12-15.json`: echte Mission ueber
  `POST /api/missions` mit Debug-Option, `FACTORY_WORKERS=0`, ohne
  Modellaufruf und ohne Patch.
- `verify-hermes-skills-42-2026-12-15.json` und
  `verify-cartiq-crawler-12-2026-12-15.json`: vorhandene Patches wurden auf
  frischen Klonen am jeweiligen Basiscommit angewendet und die Testbefehle
  liefen gruen.

`wakusei-81` ist unter `docs/evidence/factory-issues/` ein historischer Beleg;
das Issue ist inzwischen geschlossen und taugt nicht mehr als frischer Fall.

Ein echter Mission-Lauf gegen die Modell-API ist mit Stand 2026-12-15 noch
nicht gelaufen, weil `NVIDIA_API_KEY` in dieser Umgebung nicht gesetzt ist.
Ein Patch-Erfolg wird erst gemeldet, wenn `run` einen echten Lauf bis terminal
durchfuehrt und Patch sowie Ergebnis-JSON vorliegen.
