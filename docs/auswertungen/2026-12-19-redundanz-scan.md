# Redundanz-Scan und Lücken-Aufarbeitung

**Stand:** 19.12.2026
**Art:** Testlinien-Audit / Redundanz-Scan (Werkzeug- und Dokumentenhygiene)
**Bezug:** `sammel` @ `1c3571d` (Vorgängerstand), Workspace `default`, kein Produktlauf
**Belege:** `.freebuff/context/exempt-scan.mjs` (Skript, gitignored), `package.json`, `devtools/test-coverage-exempt.json`, `docs/discovery/BACKLOG.md`, `README.md`
**Status:** abgeschlossen — Altlasten entfernt, Befunde dokumentiert, kein Produktverhalten geändert

## Befunde und Umgang

1. **`sharp` als Deklarations-Altlast.** `package.json` deklarierte `sharp ^0.35.6`, der Baum referenziert es nirgends (`grep` über `factory/`, `devtools/`, `tests/` ohne Treffer). Entfernt per `npm uninstall sharp`; Lockfile im selben Commit.
2. **`flow:*`-Ablauf als Altlast.** `devtools/flow/git-flow.mjs` und die vier Skripte `flow:fetch/start/close/status` waren laut AGENTS.md Altlast ohne Aufrufer; der Migrationsregister führt die Datei nicht (er bildet das Original-Repo ab), das Nachrichten-Gate prüft Merge-Bodies unabhängig davon. Skripte und Ordner gelöscht; AGENTS.md-Zeile auf „entfernt“ gestellt.
3. **Ausnahmen-Backlog ist dicht.** Alle 63 Einträge in `devtools/test-coverage-exempt.json` wurden transitiv gegen den Importgraphen der 139 Testdateien geprüft: 0 Einträge sind überflüssig (keine Datei wird inzwischen von einem Test importiert). Kein Eingriff nötig; das Skript liegt als Beleg.
4. **Kommentar-Marker sauber.** `TODO`/`FIXME`/`HACK`/`XXX` im Produkt- und Werkzeugbaum: 0 Treffer (Build-Bundle `factory/ui-dist` ausgenommen, es ist generiert).
5. **Duplizierte Kleinhelfer als dokumentierter Befund.** Der Ausdruck `typeof value === 'string' ? value.trim()` steht in 53 Modulen unter `factory/` (je eine lokale `clean`-Zeile). Eine Vollkonsolidierung in einen geteilten Helfer wäre ein eigener Slice: sie berührt Dutzende Dateien und riskiert `find`-Treffer in Mutationsmanifesten; sie ist hier bewusst nicht angetastet, sondern als Folgearbeit benannt.
6. **Dokumentierte Lücke P1-09 aktualisiert.** Die GitHub-Anbindung ist als Lese-/Branch-Pipeline gebaut (`factory/api/github.mjs`, `/github`, `/branch-pipeline`, `GitHubPanel.jsx`); der datierte BACKLOG-IST-Hinweis und README nennen das jetzt ehrlich: gebaut ist der Connector, offen bleiben Release-Service, Approvals und echtes Push.
7. **Offene Pflichtbereiche unverändert groß.** M1–M8 (Runtime-Kern, Delegation/Recovery, Evidenz-Durchsetzung, Lern-Ledger, RPM/TPM/MCP, Release, UI-Ausbau, Production-Readiness) stehen wie in AGENTS.md beschrieben aus; sie sind Meilensteine, keine Redundanzen, und bleiben beim Backlog.

## Grenzen

Der Scan deckt Quelltext, Skripte, Ausnahmenliste und datierte Doku ab; kein Laufzeit-Profiling und keine Duplikatsuche auf Byteebene über generated Code hinaus. Die 53er-Duplikation ist gezählt, nicht beseitigt.
