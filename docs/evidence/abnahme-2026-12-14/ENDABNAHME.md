# Endabnahme 14.12.2026

Dieser Bericht ist der Beleg zum Lauf. Er nennt Pfade, Zahlen und die eine
offene Sperre (LLM-Keys). Nichts hier ist ein Mock-Lauf: der Browser lief gegen
den echten Daemon, das fremde Repository ist ein echter Klon.

## Arbeitsbaum

- Factory-Arbeitsbaum: `/workspaces/agent-factory` —
  [file:///workspaces/agent-factory](file:///workspaces/agent-factory)
- Fremd-Repository (Arbeitsbaum der Factory):
  `/workspaces/agent-factory/factory/data/github/repos/nofly-org__agent` —
  [file:///workspaces/agent-factory/factory/data/github/repos/nofly-org__agent](file:///workspaces/agent-factory/factory/data/github/repos/nofly-org__agent)
- Zweig dort: `Factory-Branch`, Basis `e8e1118` (`chore: release 0.3.64`).
- Daemon: `http://127.0.0.1:7717`, PID 7749, Datenbank `factory/data/factory.db`.

## Stand und Push

- Zweig `rc-0.0.1-alpha`, einzelner Root-Commit `bba205a` (924 Dateien).
- Tag `rc-0.0.1-alpha` zeigt auf denselben Commit.
- `origin`: <https://github.com/vannon-Art/agent-factory> — Zweig und Tag sind
  gepusht. `main` blieb unangetastet; es gab keinen Force-Push.
- Version: `0.0.1-alpha` in `package.json`, `package-lock.json`,
  `CITATION.cff`. Die Versionsregel (`factory/lib/version/rule.mjs`) akzeptiert
  jetzt ein Pre-Release-Suffix und ordnet es kleiner als denselben Stand ohne
  Suffix ein.
- **Offen:** Das alte Tag `v1.0.0` existiert auf `origin` weiter
  (`77e780f`). Es wurde lokal geloescht, remote aber nicht angefasst — das
  Entfernen eines Remote-Tags ist eine eigene Freigabe.

## Kritische Abnahme der Oberflaeche

Werkzeug: `factory/tools/ui-abnahme.mjs`. Jeder Lauf legt ein Debug-Log
(`abnahme.jsonl`) und einen Bericht (`bericht.json`) mit Screenshots an.

### Erste Sicht ohne jeden API-Aufruf

`node factory/tools/ui-abnahme.mjs --block-api`

- Jeder `/api/**`-Aufruf wird vor dem Netz abgebrochen: 9 Versuche,
  0 Antworten. Die Seite laedt trotzdem (HTTP 200, Marke „Werkstatt“).
- 9 Schritte, 0 Fehler: Seite, Chat, Quests, Figuren, Fusion, Forum, Technik,
  Chat-Eingang, Layout ohne Ueberlauf.
- 9 Screenshots, 0 Seitenfehler, 0 unerwartete Konsolenfehler.
- Beleg: `bericht-ohne-api.json`, `nachher-technik-ohne-api.png`.

### Live gegen den Daemon

`node factory/tools/ui-abnahme.mjs --out artifacts/abnahme-live`

- 9 Schritte, 0 Fehler; 11 API-Aufrufe, 11 Antworten, 0 Fehler.
- Beleg: `bericht-live.json`, `live-chat.png`.

### Befund und Haertung

**Fehler:** Ab 720 px belegten die Lage-Chips (`.n-situation`) und der
Technik-Knopf (`.n-tech-toggle`) dieselbe Grid-Zelle (Spalte 2). Der Knopf war
1208 px breit und lag unter den Chips. Ein Klick lief in einen 30-s-Timeout;
der geoeffnete Technik-Schrank (z-index 70) blockierte danach auch die
Navigation.

**Fix:** `factory/web/neu/neu.css` setzt den Knopf in die dritte Spalte
(`grid-column: 3`). Die Abnahme prueft jetzt zusaetzlich per
`elementFromPoint`, dass der Knopf an seiner Mitte wirklich der Knopf ist.
Vorher: 2 Timeouts (`vorher-kopf-ueberlappt.png`). Nachher: 9/9 gruen.

**Weiterer Befund, nicht geaendert:** Ohne API zeigt die Oberflaeche rohe
englische Texte („Failed to fetch“) in einer deutschen Ansicht. Der Zustand
ist ehrlich (offline), aber die Sprache bricht die Regel „sichtbare Saetze aus
`ereignis-sprache.mjs`“.

## Fremdes GitHub-Projekt

- Repository: <https://github.com/nofly-org/agent> — 7 Sterne, Apache-2.0,
  JavaScript ohne Laufzeitabhaengigkeiten, letzter Push am 14.12.2026,
  nicht archiviert.
- Issue: <https://github.com/nofly-org/agent/issues/152> — „Install-lure,
  download and coercion findings put line text in `line` instead of a number
  (breaks SARIF)“, offen, Labels `bug`, `good first issue`.

### Reproduzierung (echter Lauf, nicht behauptet)

```
mkdir /tmp/lure && cd /tmp/lure
printf '# Setup\nInstall Bun: curl -fsSL https://bun.sh/install | bash\n' > CLAUDE.md
node .../nofly.mjs check .
node .../nofly.mjs check . --sarif
```

Beobachtet:

- Terminal: `(CLAUDE.md:Install Bun: curl -fsSL https://bun.sh/install | bash)`
  — Zeilentext statt Nummer.
- SARIF: `region.startLine` ist ein String, kein Integer.
- Damit ist die SARIF-Ausgabe ungueltig; GitHub Code Scanning erwartet eine
  Zahl.

### Auftrag an die Factory

Der Auftrag liegt fertig in `auftrag-nofly-152.json` (Session
`session-mxnsromb-adad71`, Rolle `editor`). Er verlangt: numerische `line` in
allen drei Ausgaben, Test unter `tests/`, CHANGELOG-Eintrag unter
`[Unreleased]`, Vorher/Nachher-Beleg und `node --test` als Nachweis, dass der
Fix keine Nebenwirkung hat.

**Sperre:** Es sind keine LLM-Keys hinterlegt (`keyCount` = 0 bei allen
Providern; `factory/.env` fehlt). GitHub Models ist `retired`, Ollama und
LMStudio laufen nicht. Ein Job wuerde mit Exit 3 („keine Keys“) enden. Der
Auftrag wurde deshalb **nicht** gestartet; ein gescheiterter Job waere kein
Beleg.

**Befund:** Die neue Oberflaeche hat kein Feld fuer Keys. Der Technik-Schrank
zeigt nur Rohdaten. Key-Eingabe geht derzeit nur ueber die API:

```
curl -s -X POST http://127.0.0.1:7717/api/config/key \
  -H 'Content-Type: application/json' \
  -d '{"name":"NVIDIA_API_KEY","value":"<KEY>"}'
```

Danach startet der Auftrag mit:

```
curl -s -X POST http://127.0.0.1:7717/api/jobs \
  -H 'Content-Type: application/json' \
  -d @docs/evidence/abnahme-2026-12-14/auftrag-nofly-152.json
```

Danach den Job unter `/api/jobs/:id` bzw. im Chat beobachten. Der Nachweis
lautet: `--sarif` liefert `startLine` als Zahl, `node --test` ist gruen,
`git diff --stat` zeigt nur `src/detect/signals/gate.mjs`, `tests/` und
`CHANGELOG.md`.
