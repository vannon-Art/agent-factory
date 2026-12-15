# Gate-Politik: fail closed, Warnung nur mit Etikett

Stand: 2026-12-14. Diese Datei ist die lesbare Fassung von
`factory/shared/gate-policy.mjs`. Code, CI und Oberfläche lesen dieselbe
Liste; es gibt keine zweite Wahrheit.

## Regel

1. **Jede Prüfung blockiert.** Ein roter Lauf ist ein Befund an der Änderung,
   nicht am Gate. Kein `|| true`, kein `continue-on-error` ohne Etikett.
2. **Warnung ist eine Ausnahme.** Sie ist nur für Funktionen erlaubt, die ohne
   Schlüssel, Netz oder Copilot-Features nicht belastbar messbar sind.
3. **Eine Ausnahme ist sichtbar.** Sie steht in der Liste unten, trägt in der
   Oberfläche das Etikett „Experimentell“ (Technik-Schrank) und ist im
   Workflow mit `# experimental: <id>` markiert.
4. **Baseline und Inventar sind Pflicht.** `npm run test:docs` läuft vor der
   vollen Kette. Ein Baseline-Fehler macht den Lauf rot, auch auf `main`.

## Erlaubte Ausnahmen

| ID | Funktion | Warum eine Warnung erlaubt ist | Wo sichtbar |
|---|---|---|---|
| `bench-live` | Live-Benchmark (`bench:metric:live`, `bench:harness`) | Braucht echte Provider-Schlüssel und Netz. Ohne beides ist die Zahl nicht belastbar; `bench:harness` endet ohne Schlüssel bei 0 % und würde den Lauf rot färben, ohne etwas zu messen. | Technik-Schrank, Workflow `experimental` |
| `e2e-live` | Live-Provider-Lauf (`test:e2e:live`) | Prüft echte Modellantworten. Ein Fixture-Lauf ersetzt diesen Nachweis nicht. | Technik-Schrank, `npm run test:e2e:live` |

## Was fail closed ist

Alles andere, insbesondere:

- `test:docs` (Gate 0: Inventar, Pfade, Bytes, Zeilen, DB-Integrität)
- `test:full` (gate-probe, model-health, cast, verify)
- `test:separated`, `test:native`, `test:scope`
- `bench:metric` (Mock), `test:benchmark`, `test:scheduler`
- `test:ui` (responsive), `ui-mockup-demo.mjs` (Messlauf)
- `version:check`

## Wo das geprüft wird

- `.github/workflows/ci.yml` — der Lauf auf `main` und in Pull Requests
  (einzige CI-Wahrheit; die frühere GitLab-Pipeline ist entfernt).
- `factory/test/baseline-gate.mjs` — prüft mechanisch, dass kein `|| true`
  in der CI steht und jede Lockerung in `gate-policy.mjs` registriert ist.
