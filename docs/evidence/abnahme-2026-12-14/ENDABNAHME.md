# Historische Endabnahme (Dezember 2026)

Die handgepflegte Zusammenfassung mit Zählern, Laufzeiten, Prozess-IDs und Commit-Hashes wurde entfernt. Die datierten Belege liegen als JSON-Berichte und Screenshots im selben Ordner (`docs/evidence/abnahme-2026-12-14/`); sie sind Momentaufnahmen und keine aktuelle Zusage.

Aktuelle Messungen erzeugt `node factory/tools/ui-mockup-demo.mjs` (`npm run test:mockup`); die CI lädt den Bericht im Job `ui` als Artefakt `mockup-bericht` hoch. Die ausführbaren Prüfungen sind `npm run test:ui` und `npm run test:full`; die Systemübersicht steht in `docs/ARCHITECTURE.md`.
