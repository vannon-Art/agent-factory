# Changelog

Änderungen an Factory_PreRelease werden hier nach nachvollziehbaren Repository-Ständen dokumentiert. Ein Eintrag ist keine Release-Freigabe. Ein grüner CI-Lauf ersetzt weder ein Tag noch die ausdrücklich vorgesehene Release-Abnahme.

## Unreleased

- README, Beitragsregeln und Zitiermetadaten ergänzt.
- Root-Dokumente dem GitLab-CI-Bereich `docs` zugeordnet; der Scope-Runner prüft diese Zuordnung als Regressionstest.
- Den wiederholt scheiternden dynamischen Child-Pipeline-Bridge-Trigger durch einen normalen diff-basierten Scope-Job ersetzt.
- Den `.npm/`-Runner-Cache als ignorierten Laufzeitordner markiert und den Scope-Scanner gegen Git-ignorierte Dateien abgesichert.
- Git-Arbeitsregeln auf den tatsächlichen privaten GitLab-Workflow mit Themenbranches und Merge Requests aktualisiert.

## 0.0.19 — Entwicklungsstand vom 14.12.2026

Dies ist der Paketstand aus `package.json`, **kein bestätigter öffentlicher Release**.

- Runtime mit Node.js-`node:sqlite`, SQLite-Persistenz, HTTP-API und MCP-Einstieg.
- Provider- und Modellrouting, Missions-/Job-Lifecycle, Contracts, Patch- und Release-Prüfungen.
- Büro-Bühne in der React-Oberfläche mit Gilde, Büro und Routing als getrennte Ansichten.
- GitLab-Gate auf `main`: Pipeline #16 meldete 658/658 Prüfungen im Standard-Pool und 162/162 im separierten Block erfolgreich. Optionale Heavy-Kommandos mit `|| true` sind davon ausdrücklich nicht umfasst.

Ältere Änderungen werden nicht rückwirkend als veröffentlichte Versionen rekonstruiert. Für neue Einträge gilt: Änderung, Datum und Beleg gehören zusammen.
