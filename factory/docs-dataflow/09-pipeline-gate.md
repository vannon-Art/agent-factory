# 09 — Mechanische Pipeline und Commit-Gate

Stand: 2026-12-14.

## Entscheidung

Die Pipeline heilt sich nicht selbst. Der Job `autofix` und die Stage `heal`
sind entfernt. Es gibt keinen automatischen Patch-Commit, keinen MR aus einem
fehlgeschlagenen Trace und keine KI-Stufe, die auf einen Push wartet.

Die CI bleibt mechanisch:

| Stage | Inhalt |
| --- | --- |
| `plan` | Diff lesen, Bereiche und Child-Pipeline bilden |
| `test` | Bereichs-Jobs aus dem Plan |
| `gate` | Pool ohne separierten Block (`test:native`) |
| `separated` | Progression, ReleaseLocal, Mission, Delegation, poolKeys |
| `heavy` | Benchmarks, Performance, Scheduler, RPM |
| `version` | Patch-Bump auf `main`, mechanisch |
| `release` | Pre-Release beim Tag `rc-*` |

## Commit statt Warten

Der naechste Commit traegt den Befund, nicht die Pipeline nach dem Push.
`.githooks/pre-commit` ruft `factory/tools/commit-gate.mjs --normalize` auf.

Das Gate liest die offene Eskalation aus dem globalen Store und aus jedem
Workspace-Store (`stores/<id>/factory.db`):

- **normalisieren**: fehlender Owner wird `orchestrator`, ungueltige Severity
  wird `normal`, `cause` wird getrimmt. Fehlende Evidenz oder naechste Aktion
  wird nicht erfunden.
- **blockieren**: jede offene Eskalation blockiert den Commit mit
  `BLOCK to resolve`, Store, ID, Cause und naechster Aktion.
- **aufloesen**: nur ausdruecklich mit
  `node factory/tools/commit-gate.mjs --resolve <id> --note "Grund"`.
  Ohne Notiz oder bei unvollstaendigem Fall bleibt der Commit blockiert.

Der Scan importiert die Runtime nicht; er oeffnet die DB-Dateien direkt und
legt keine an. Ein ausdruecklich gesetzter `FACTORY_DB`/`FACTORY_DATA_DIR`,
der ins Leere zeigt, sowie eine vorhandene DB ohne `escalations`-Tabelle
blockieren mit Exit 2, statt still gruen zu melden.

Der Pre-Push-Hook prueft dasselbe Gate noch einmal und faehrt danach die
schnellen Bereichstests. Beides passiert vor dem Push; nach dem Push wartet
niemand auf einen Reparatur-Job.

## Befehle

```bash
npm run gate:commit                  # pruefen
npm run gate:commit:normalize        # Metadaten normalisieren, dann pruefen
node factory/tools/commit-gate.mjs --resolve <id> --note "Grund"
node factory/test/commit-gate.mjs    # Abnahme
```

## Grenzen

- Das Gate liest die lokalen DBs. Die CI sieht sie nicht; dort laeuft die
  mechanische Testlinie.
- Es repariert keinen Code. Es blockiert, bis der Fall normalisiert und mit
  Notiz geloest ist.
- Eine fehlende DB oder fehlende Tabelle gilt als "keine Eskalation".
- Der Pre-Commit laeuft absichtlich ohne Tests: fremde UI-Aenderungen im
  Worktree sollen keinen Commit blockieren. Die Tests liegen am Pre-Push.
