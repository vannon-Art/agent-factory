# Vollständiger Testlauf vom 2026-12-14

Diese Datei hält einen echten Lauf fest: Befehl, Exit-Code, Zähler, Dauer und
Zeitstempel. Kein Auszug, keine Behauptung.

| Feld | Wert |
|---|---|
| Befehl | `npm run test:full` |
| Exit-Code | `0` |
| Abschlusszeile | `GATE    pass` |
| Zähler | `PASS=985 FAIL=0 missing=0 required=985 not_run=0` |
| Status | `run=complete` |
| Dauer | 49,2 s |
| Zeitstempel | 2026-12-14T06:04Z |
| Umgebung | Linux, Node v24.22.1, npm 11.19.1 |
| Basis | `ab22c85` (`main`, Version 0.0.26) |

Der Lauf lief auf dem unveränderten Stand von `ab22c85`. Es war keine
Arbeitskopie-Änderung im Baum, die das Ergebnis beeinflussen konnte.

## Roher Lauf

Der vollständige Log liegt als `factory/test/.testlauf-full.log` im Workspace.
Er ist nicht versioniert, weil `.gitignore` `*.log` ausschließt.

Wiederholen:

```bash
npm run test:full > /tmp/testlauf.log 2>&1; echo "exit=$?"
grep -E '^SUMMARY|^GATE' /tmp/testlauf.log
```

## Was der Lauf abdeckt

`npm run test:full` fährt die Standardlinie: Gate-Probe, Modell-Gesundheit,
L4-Ableitungen, UI-Struktur, Panel-Logik, Cast-Konsistenz und den
Gesamtlauf inklusive des seriellen separated-Blocks (Mission, Delegation,
Progression, Release lokal).

## Was der Lauf nicht abdeckt

- `npm run test:deep` (104 Teile, inklusive Live-E2E) ist ein eigener Befehl
  und war nicht Teil dieses Laufs.
- Die Live-E2E-Kette mit echtem Modellaufruf war nicht Teil dieses Laufs.
- Die Browser-Suiten (`npm run test:ui`) laufen separat mit Chromium.

Der Lauf sagt damit: die Standardlinie ist grün. Er sagt nicht: jede
Live-Kette ist grün.
