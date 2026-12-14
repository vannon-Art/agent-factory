# Changelog

Änderungen an Factory_PreRelease werden hier nach nachvollziehbaren Repository-Ständen dokumentiert. Ein Eintrag ist keine Release-Freigabe. Ein grüner CI-Lauf ersetzt weder ein Tag noch die ausdrücklich vorgesehene Release-Abnahme.

## 0.0.22 — Entwicklungsstand vom 14.12.2026

- Bundle-URL trägt jetzt einen Versions-Token aus der Datei-mtime: `/ui/l4-boot.js?v=<mtime>` und `/ui-dist/l4-app.js?v=<mtime>`. Ein neuer Build ändert den Token, der Cache-Schlüssel ändert sich mit, ein alter Stand wird nicht mehr ausgeliefert. Der Daemon liest die Datei weiter frisch von der Platte.

## 0.0.21 — Entwicklungsstand vom 14.12.2026

- Platzraster auf vier Tiefenreihen; die Bühne schiebt Figuren auseinander, bis keine eine andere deckt. Sitzschilder weichen einander aus, auf schmalen Bühnen tragen nur arbeitende oder neue Figuren eines.
- Regie aus echten Zeitstempeln (Auftrag, Aufteilung, Arbeit, Ergebnis, Eskalation) im Banner; Klasse, Stufe und Erfahrungsanteil stehen an jedem Platz aus `/api/progression`.
- Router: drei Pakete liefen nach `idx % 2`, keine der fünf Kanten war live. Pakete reisen jetzt nur mit echten `routing.*`-Ereignissen; unter Job-Last sind 5/5 Kanten live, 0 Deko-Pakete.
- Last unter Event-Sturm: 39,7 → 59,8 fps. Ursache war nicht die Bühne (Zeichenzeit 0,5 ms je Frame), sondern `backdrop-filter` über dem Canvas (32,1 fps mit, 60,3 ohne). Kopfzeile auf der Bühne ist deckend; Events werden gebündelt, der Einschlag-Effekt läuft nicht mehr auf jedem Event.

## 0.0.20 — Entwicklungsstand vom 14.12.2026

- Evidenz-Gate im Job-Pfad: `evidenceProblem` lief nur im Missions-Gate; ein normaler Job kam mit `mission.mjs:99999` als `complete` durch. Der Turn prüft jetzt jeden Beleg, der eine Datei mit Zeile behauptet (freie Sätze bleiben Evidenz), gegen den Arbeitsbaum und schreibt `job.evidence_gate`.
- Kontext-Tiering wirksam: `optimization.prompt.budgetTokens` stand auf 0, `selectPromptParts` setzt dann `Infinity`. Ohne Konfiguration leitet die Runtime das Budget aus dem Modellfenster ab (Viertel der Eingabe, 2000–16000) und meldet Budget, Verbrauch und verworfene Blöcke im `prompt_build`-Event.
- UI-Boot repariert: `weighting.mjs` hing über `store.mjs` an `node:path/url/fs` und wird als `/ui/weights.js` in den Browser geladen. Dort fehlt `fileURLToPath`, der Leitstand blieb mit `(0 , ui.fileURLToPath) is not a function` stehen. Die Profilwerte kommen jetzt direkt aus `config.json`.
- CI: die Baum-Suiten aus `main` übernommen (`ALWAYS_SUITES` laufen in jedem Bereichslauf).
- Version im Merge-Pfad: `version:bump` (brauchte ein nie gesetztes `CI_PUSH_TOKEN`, sprang still raus) ersetzt durch lokalen `npm run version:bump` plus `version:check` in der Pipeline. Beleg: dieses Paket steht auf 0.0.20.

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
