// health.mjs — Modell-Gesundheit als eigener DDL-Block.
//
// Das Ergebnis echter Aufrufe, nicht der Jobs: ein Job, der auf Route 2 fertig
// wird, schreibt seine Score-Zeile fuer Route 2 — die Route, die vorher mit
// einem Serverfehler gestorben ist, bleibt im Ledger ohne Aussage. Diese Zeile
// ist die fehlende Rueckmeldung (routing/model-health.mjs).
//
// Eigener Block statt eines Anhangs an core.mjs: der Kern ist die Basis des
// Schemas und bleibt unter der Zeilengrenze; eine Tabelle mit eigenem Grund
// bekommt ihre eigene Datei.
export const HEALTH_SQL = `
  CREATE TABLE IF NOT EXISTS model_health (
    provider TEXT NOT NULL,
    model TEXT NOT NULL,
    fails INTEGER NOT NULL DEFAULT 0,
    oks INTEGER NOT NULL DEFAULT 0,
    last_status INTEGER,
    last_error TEXT NOT NULL DEFAULT '',
    park_until INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (provider, model)
  );
`
