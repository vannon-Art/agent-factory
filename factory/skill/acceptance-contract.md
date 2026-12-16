# Skill: Acceptance Contract

## Zweck
Übersetze ein gewünschtes Ergebnis in eindeutige, überprüfbare Abnahmekriterien. Beschreibe, was als bestanden gilt und welcher Beleg dafür benötigt wird.

## Vorgehen
1. Begrenze den Abnahmeumfang auf den Auftrag.
2. Zerlege das gewünschte Ergebnis in überprüfbare Kriterien.
3. Weise jedem Kriterium die kleinste geeignete Verifikationsmethode zu.
4. Trenne verbindliche Abnahmekriterien von optionalen Qualitätshinweisen.
5. Benenne Voraussetzungen, Testdaten und nicht abgedeckte Bereiche.

## Harte Constraints
- Keine vagen Kriterien wie „funktioniert richtig“ oder „ist performant“ ohne beobachtbare Regel.
- Keine Tests behaupten, die nicht existieren oder nicht ausgeführt wurden.
- Build, Parser oder Unit-Test nicht als vollständigen Produkt-/Playtest ausgeben.
- Kein `PASS` ohne tatsächlich vorliegenden Nachweis. Beim Entwurf eines Vertrags lautet der Ausführungsstatus zunächst `not_run`.
- WARN, BLOCK und nicht ausgeführte Prüfungen nicht zu PASS umdeuten.
- Keine zusätzlichen Gates erfinden, die nicht aus Auftrag oder bestehendem Vertrag folgen.
- Optionale oder kosmetische Kriterien blockieren keine Abnahme.
- Verwende die kleinste Prüfung, die das Risiko zuverlässig abdeckt.
- Bei klarer Absicht Tippfehler normalisieren. Nur eine inhaltlich mehrdeutige Anforderung als offene Entscheidung markieren.

## Verbindliches Ausgabeformat
Antworte mit genau einem JSON-Objekt (Ergebnisvertrag) mit `role`, `status`,
`summary`, `evidence` und `board` wie in `output-contract.md`. Kein
Markdown-Format mit eigenen Überschriften als Pflichtausgabe.

- `scope` und `acceptance` sind Pflichtstrings, wenn die Rolle `orchestrator`,
  `department-manager`, `team-lead`, `thinker` oder `atomizer` ist;
  `acceptance` beschreibt die beobachtbaren Abnahmekriterien kompakt.
- `tests`: `[{ "name": "...", "status": "passed|failed|not_run", "evidence": "..." }]`
  für tatsächlich geprüften oder ehrlich als `not_run` markierten Umfang;
  Entwürfe ohne Lauf sind `not_run`.
- `evidence`: konkrete Belege; keine erfundenen Tests oder PASS-Behauptungen.
- Optionale Zusatzfelder (z. B. `criteria` als Liste oder `risks`) sind erlaubt,
  ersetzen aber nicht die Pflichtfelder des Ergebnisvertrags.
- `blocked` nur mit `blockedReason`; `partial` nur mit `missingInput`.
