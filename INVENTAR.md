# Inventar

`INVENTAR.csv` ist die vollständige Dateiliste des getrackten Baums (Pfad, Bytes, Zeilen, Typ, Kurzzweck). Sie wird nicht von Hand gepflegt: `node factory/tools/inventory.mjs` erzeugt sie aus dem Git-Index; Gate 0 (`npm run test:docs`) prüft Bytes und Zeilen gegen den Index. Nach dem Stagen geänderter Dateien neu erzeugen.

Die frühere Bestands-, Test- und Modultabelle (Stand 13.12.2026) war eine Momentaufnahme des alten Pakets und ist entfernt. Aktuelle Systemübersicht: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md); Betrieb: [`factory/README.md`](factory/README.md); Testkette: `factory/test/suites.mjs`; Assets: [`factory/ui/ASSET-CREDITS.md`](factory/ui/ASSET-CREDITS.md), [`factory/ui/ASSET-SOURCES.json`](factory/ui/ASSET-SOURCES.json).

```bash
git add <geänderte Dateien>
node factory/tools/inventory.mjs
npm run test:docs
```

Das Dateiformat und die Spalten stehen im Werkzeug `factory/tools/inventory.mjs`. Bestehende Bereichs- und Zweckangaben bleiben beim Neuerzeugen erhalten.
