# Interne Hooks

## Die Grenze liegt im Daemon

`factory/lib/hooks.mjs` ist die Wahrheit. `factory/lib/tools.mjs` ruft vor jedem
Modellwerkzeug `preToolUse()` und danach `postToolUse()`; ein Deny wirft
`hook_denied`, ein Guard-Fehler ist ebenfalls ein Deny (fail-closed). Es gibt
keine `.agents_factory`-Abhaengigkeit. Die Werkzeugnamen des Guards werden im
Test gegen die tatsaechlich ausgelieferten `toolDefsFor()`-Schemata geprueft,
damit beide Seiten nicht auseinanderlaufen.

Geprueft wird:

- **Rolle → Werkzeug:** Schreiben und Workspace-Shell (`shell`) nur `editor`,
  `run_test` nur `test-agent`, Delegation/Freigabe nur Managerrollen.
  Analyserollen bleiben read-only. Ein manipuliertes Tool-Schema nuetzt
  nichts, weil der Guard im Ausfuehrungspfad sitzt.
- **Pfad:** `factory/.env`, jede `.env`-Variante, `factory/secrets`,
  `factory/data`, `factory/state`, `factory/test/.tmp`, `.git` und der
  read-only Workspace `W` sind gesperrt. `..`, absolute Pfade und Symlinks
  werden gegen den Workspace-Root aufgeloest; geprueft wird der aufgeloeste
  relative Pfad, nicht die rohe Eingabe. Beim Schreiben wird das Blatt per
  `lstat` geprueft: ein Blatt-Symlink (auch dangling) ist kein Schreibziel.
  `search_code` ist bewusst pfadlos; sein Walker ueberspringt geschuetzte
  Pfade selbst.
- **Runtime-Schutz:** Agenten duerfen den Werkzeug-/Freigabekern lesen, aber
  nicht schreiben: `factory/lib/hooks.mjs`, `paths.mjs`, `tools.mjs`,
  `factory-tool.mjs`, `shell-*.mjs`, `self-repair.mjs`, `orchestrator.mjs`,
  `llm.mjs`, `dispatch.mjs`, `db.mjs`,
  `release-service.mjs`, `domain/hierarchy.mjs`, `domain/contract.mjs`,
  `server.mjs`, `mcp.mjs`, `factory/hooks`, `factory/ui`, `factory/roles`,
  `factory/jobs`, `factory/contracts`, `factory/providers`, `skill`,
  `factory/config.json`, `package.json`, `package-lock.json`, `.github` und
  `.githooks`. Der Mensch im optionalen
  IDE-Adapter meldet sich als Rolle `host` **mit** `hostAdapter: true` und
  bleibt vom Runtime-Schutz ausgenommen; eine Daemon-Rolle `host` ist
  reserviert und kann nicht schreiben.
- **Freigaben:** nur `test` und `test-exec`; `test-exec` ausschliesslich fuer
  `test-agent`. Der Enqueue filtert fremde Scopes, `releaseJob()` weist sie ab.
- **Rechte des Auftrags:** der Guard `rechte-preflight` liest bei jedem Aufruf
  `mission_rights` der Mission des Jobs (Job → `jobs.mission_id`). Ein
  Werkzeug braucht eine erlaubte Zeile fuer seine Klasse; `write`, `test` und
  `artifact` brauchen zusaetzlich einen Pfad im erlaubten Bereich. Offen,
  gesperrt und widerrufen sind Deny. Ohne Rechteblock bleibt das bisherige
  Verhalten, und der Trace schreibt einmal je Auftrag `hook.rights_absent`.
  Ein Recht hebt keine andere Grenze auf: Rolle, Pfadgrenze und `edit` kommen
  vorher. Die Rangfolge (`revoked` vor `granted`) steht in
  `lib/mission/tool-rights.mjs` und gilt fuer Guard und Prompt gleich.

Evidenz: `hook.deny`, `hook.violation` und `hook.rights_absent` stehen im normalen Trace
(`GET /api/trace`). Der Adapter schreibt zusaetzlich
`factory/state/hooks.jsonl`; der Ordner ist Laufzeitdaten und gitignored.

## Optionaler IDE-Adapter

`factory/hooks/freebuff-hooks.mjs` uebersetzt Freebuff-/Claude-Werkzeugnamen
(`run_terminal_command`, `write_file`, `str_replace`, `Bash`, `Edit`, …) auf
die internen Klassen und ruft dieselben Guards. Exit 2 blockiert; ein
unlesbarer Payload oder ein Adapterfehler blockiert ebenfalls. Der Adapter
prueft Schreibzugriffe und Veroeffentlichungsbefehle, nicht Lesevorgaenge:
`read_files` mit mehreren Pfaden laesst sich nicht auf einen Pfad reduzieren,
und der Daemon prueft seine eigenen Lesevorgaenge ohnehin.

`git commit`, `git push`, `git merge` und `gh pr create|merge` blockiert der
Adapter ohne `FACTORY_RELEASE_APPROVED=1`, auch als `git -c … push` oder
`sh -c "git push"`. Das bleibt eine Token-Heuristik und damit eine Host-Bremse,
keine Release-Freigabe: die echte Grenze ist der Daemon-Pfad, die echte
Freigabe bleibt der Release-Service.

`factory/hooks/freebuff-hooks.json` ist eine portable Vorlage. Sie nutzt
`$CLAUDE_PROJECT_DIR`; Freebuff ersetzt den Pfad durch den absoluten
Projektpfad oder setzt `FACTORY_PROJECT_DIR`. Die Datei wird nicht automatisch
installiert.

## Test

```bash
npm run test:hooks
```

Der Test laeuft in `npm test`. Er deckt Rollenmatrix,
Pfadgrenzen (inkl. `./`, absolute Pfade, Blatt- und dangling Symlinks),
Runtime-/UI-Schutz, `search_code`, Freigabe-Scopes, die Einreichbarkeit aller
Job-Templates, die Werkzeugmatrix und den Adapter-Exitcode ab.

## Grenzen

- Ohne installierten Adapter schuetzt nur der Daemon-Pfad. Der Adapter ist
  Komfort fuer den Host, keine zweite Sicherheitsgrenze.
- Die Workspace-Shell `shell` gehoert zum Editor: Der Editor hat Schreibrecht
  im schreibbaren Workspace, nur die Analyserollen sind read-only. Die Shell
  laeuft mit `cwd` im Workspace, sanitisierter Umgebung (keine Secrets,
  isoliertes HOME), Ausgabe- und Zeitlimit und folgt der Rechteklasse
  `write`. Sie blockiert Veroeffentlichungsbefehle (`git commit`, `git push`,
  `git merge`, `gh pr create|merge`) und in der Editor-Shell alle
  Git-Befehle, weil `.git` ein geschuetzter Pfad ist. `shell-guard.mjs` prueft
  zusaetzlich die von der Shell gebildeten Woerter: `PROTECTED_PATHS` sind nie
  lesbar oder schreibbar, Schreibziele in `WRITE_PROTECTED_PATHS` (inkl.
  Redirektionen, `sed -i`, `cp/mv/rm`, Symlinks und Wildcards) werden
  abgelehnt, normale Dateiaenderungen im Workspace bleiben erlaubt. Die
  Pruefung ist statisch und kein Container; ein Programm, das selbst Dateien
  oeffnet, kann sie umgehen, deshalb liegen Secrets ausserhalb des Workspace.
- Einheitliche Factory-Shell (`factory/lib/shell-runtime.mjs`) fuer Editor und
  Terminal-Freigaben: bash ist auf Linux und Windows bevorzugt (inkl. Git
  Bash); Fallback sind `/bin/sh` auf Unix, PowerShell und zuletzt `cmd.exe`
  auf Windows. `FACTORY_SHELL` ueberschreibt die Auswahl. Jedes Ergebnis nennt
  die gefundene Shell und ihre Version (`shellVersion`). Git-Veroeffentlichung
  laeuft ausschliesslich im Release-Service mit Snapshot- und Pfadpruefung.
- Wer Dateisystemrechte am Host hat, kann die Guard-Dateien weiterhin direkt
  aendern. Der Schutz richtet sich gegen Modellwerkzeuge, nicht gegen den
  Betreiber.
