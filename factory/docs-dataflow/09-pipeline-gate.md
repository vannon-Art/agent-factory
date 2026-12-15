# 09 — Mechanische Pipeline und Commit-Gate

Stand: 2026-12-15.

## Entscheidung

Die Pipeline heilt sich nicht selbst. `autofix` und `heal` sind entfernt. Es gibt keinen automatischen Patch-Commit, keinen Merge Request aus einem fehlgeschlagenen Trace und keine KI-Stufe, die auf einen Push wartet.

Die GitHub-CI (`.github/workflows/ci.yml`) arbeitet mechanisch; die Jobs stehen in [`08-ci-github.md`](08-ci-github.md). Es gibt **keinen automatischen Versionsbump**: Die Version ist in `factory/release.json` eingefroren, `version:check` verhindert einen Rückschritt auf `main` bzw. verlangt auf einem Release-Zweig einen Anstieg. Ein Release öffnet `npm run release:thaw` ausdrücklich und friert danach wieder ein.

## Commit-Gate bleibt

Der nächste Commit trägt den Befund, nicht die Pipeline nach dem Push. Das Commit-Gate bleibt vor dem Commit und vor dem Push aktiv.

`.githooks/pre-commit` ruft `factory/tools/commit-gate.mjs --normalize` auf. `.githooks/pre-push` ruft `commit-gate.mjs` noch einmal auf, bevor Nachrichten-Gate, Sammelzweig-Regel und Syntaxprüfung laufen.

Das Gate liest offene Eskalationen aus dem globalen Store und aus jedem Workspace-Store (`stores/<id>/factory.db`):

- **normalisieren:** fehlender Owner wird `orchestrator`, ungültige Severity wird `normal`, `cause` wird getrimmt. Fehlende Evidenz oder nächste Aktion wird nicht erfunden.
- **blockieren:** jede offene Eskalation blockiert den Commit mit `BLOCK to resolve`, Store, ID, Cause und nächster Aktion.
- **auflösen:** nur ausdrücklich mit `node factory/tools/commit-gate.mjs --resolve <id> --note "Grund"`. Ohne Notiz oder bei unvollständigem Fall bleibt der Commit blockiert.

Der Scan importiert die Runtime nicht; er öffnet die DB-Dateien direkt und legt keine an. Ein ausdrücklich gesetzter `FACTORY_DB`/`FACTORY_DATA_DIR`, der ins Leere zeigt, sowie eine vorhandene DB ohne `escalations`-Tabelle blockieren mit Exit 2, statt still grün zu melden. Fehlen lokale DB-Dateien, gibt es nichts zu blockieren.

## Nachrichten-Gate und Pre-Push

- **Pre-Commit:** nur Eskalations-Gate (`commit-gate --normalize`), absichtlich ohne Tests. Fremde UI-Änderungen im Worktree sollen keinen Commit blockieren.
- **Commit-Msg:** `message-gate.mjs --file <datei>` prüft Kopf-Satz, ausführlichen Rumpf und verbietet Agenten-Trailer. Es gilt auch für Merge-Commits; der Merge-Body ist das Dev-Tagebuch.
- **Pre-Push:** Commit-Gate, Nachrichten-Gate über den Push-Bereich, Sammelzweig-Regel für `main` und `node --check` der geänderten `.mjs`/`.js`-Dateien. Die echten Suiten laufen in der CI, nicht im Pre-Push.
- **Hooks installieren:** `npm run hooks:install` setzt `core.hooksPath` auf `.githooks`.

## Befehle

```bash
npm run gate:commit                  # Eskalations-Gate prüfen
npm run gate:commit:normalize        # Metadaten normalisieren, dann prüfen
node factory/tools/commit-gate.mjs --resolve <id> --note "Grund"
npm run gate:message -- --range origin/main..HEAD
node factory/test/commit-gate.mjs    # Abnahme
```

## Grenzen

- Das Gate liest die lokalen DBs. Die CI sieht sie nicht; dort läuft die mechanische Testlinie.
- Es repariert keinen Code. Es blockiert, bis der Fall normalisiert und mit Notiz gelöst ist.
- Pre-Commit prüft keine Tests; die Tests liegen in der CI und lokal bei `npm test` / `npm run test:full`.
