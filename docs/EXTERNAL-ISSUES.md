# Echte Fremd-Issues und Debug-Option

Diese Betriebsnotiz beschreibt, wie die Factory echte GitHub-Issues fremder
Repositories durch die Mission-Pipeline fuehrt und wie Patch und Ergebnis
belegt werden. Der Treiber ist `factory/tools/issue-run.mjs`, die
wiederverwendbare Logik liegt in `factory/lib/github/issue-evidence.mjs`, die
Fallvorlagen in `factory/tools/issue-cases.json`.

## Debug-Option

`FACTORY_DEBUG=1` oder `node factory/server.mjs --debug-ui` startet zusaetzlich
einen Loopback-Listener fuer die Debug-Ansicht, den Snapshot und die
Debug-Routen (`factory/server/debug.mjs`, `factory/server/routes/debug.mjs`,
`factory/lib/debug/`). Ohne die Option lauscht der zweite Listener nicht;
Schreibrouten verlangen den Header `x-factory-debug: 1`. Die regulaere
Daemon-API bleibt dieselbe; `POST /api/missions` startet die Mission.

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

## Betriebsstand der echten Laeufe

Der erste echte Lauf fuer `hermes-skills-42` endete nach 60 Minuten im Timeout
ohne Patch und ist als `hermes-skills-42-r1-timeout.json` aufbewahrt. Die
Ursachen lagen in der Runtime: Der Schreib-Guard erkannte den Arbeitsbaum
nicht, weil die Mission keine `repo_id` hatte; offene Fortsetzungen verloren
beim Enqueue die Abnahme; der Router zaehlte Keys im Cooldown als frei und
wartete zu lange auf derselben Route; in der Planstufe durften Manager die
erlaubten Rollen `thinker` und `atomizer` nicht beauftragen.

Der Treiber bindet deshalb das Ziel-Repository vor dem Missionsstart als
`github_repos` in die globale Daemon-Datenbank ein, schreibt die Bindung als
`debug.repoBinding` in den Laufbericht und nutzt einen Standard-Timeout von
180 Minuten. Der Belegname entsteht automatisch als `<slug>-<attempt>`. Die
Stufenrollen stehen in `factory/lib/mission/stage-roles.mjs`; Dispatch-Guard,
Tool-Schema und Systemprompt filtern danach, sodass Manager in der Planstufe
nur erlaubte Rollen angeboten bekommen und keine abgewiesenen Versuche gegen
`editor` oder `basher` mehr brauchen. Ein Lauf zaehlt weiterhin nur dann als
Erfolg, wenn er terminal mit Mission `complete` endet, einen echten Patch
liefert und der Test auf einem frischen Klon am Basiscommit gruen laeuft.

Die Laeufe r2 bis r31 legten weitere Runtime-Luecken offen, die auf dem
Themenzweig behoben sind: Contract-Normalisierung nimmt Evidence-Objekte,
fehlende Findings, abgebrochene Abschlussklammern und gebraeuchliche
Feldnamen wie `issue`, `befund` oder `verdict: complete` an; blockierende
Pruefberichte gelten als fertiges Ergebnis (Exit 0) statt als Kind-Fehler;
Reparaturen im Plan-Review werden nicht automatisch angestossen; eine
erfolgreiche Ersatzkopie beendet die Fortsetzungskette; gesperrte
Schreibversuche in Planstufen sind kein Phantom-Ergebnis; Plaene, deren
Schritte alle mit `plan:` beginnen, werden der Implementierungsstufe
zugeordnet; der Plan-Review-Manager mit `verdict: block` beendet die Stufe
normal.

Stand `r31` (`hermes-skills-42-r31.json`, `-r31.patch`,
`-r31-verify.json`): Die Mission plante, replante nach Block, bestand die
zweite Plan-Review und erzeugte in der Implementierungsstufe die Datei
`tests/test_backup_verify.py`. Der Lauf endete danach nicht mit `complete`,
sondern blockierte im Team-Meeting an einem Providerfehler (Exit 90). Der
extrahierte Patch wurde auf einem frischen Klon am Basiscommit angewendet:
`python3 -m unittest discover -s tests -v` lief mit 56 Tests (5 uebersprungen)
und Exit 0. Das ist ein belegter Patch, aber kein Missionserfolg; der
Missionszustand im Beleg bleibt `blocked`. Ein Lauf fuer `cartiq-crawler-12`
ist gestartet und wird nach demselben Massstab geprueft.
