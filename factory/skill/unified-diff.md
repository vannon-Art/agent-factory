# Skill: Unified Diff

## Zweck
Aendere Dateien beauftragsgerecht und liefere einen nachvollziehbaren Patch. Die
Editor-Rolle schreibt Dateien direkt mit `write_file`; die Runtime erzeugt aus
dem Workspace-Unterschied den anwendbaren Unified Diff der Lieferung. Alle
anderen Rollen aendern keine Dateien.

## Vorgehen
1. Lies die betroffenen Dateien mit `list_files` und `read_file` und pruefe den
   ausdruecklich erlaubten Umfang.
2. Schreibe als Editor die geaenderten Dateien mit `write_file` (vollstaendiger
   neuer Inhalt) und kontrolliere sie danach mit `read_file`.
3. Aendere nur beauftragte Dateien; keine nicht beauftragten Dateien, Vertraege,
   Daten oder geschuetzten Bereiche.
4. Wenn aktive Skill-Validatoren (z. B. `diff-guard`) ein Feld `patch` verlangen,
   liefere dort einen minimalen Unified Diff als String passend zum tatsaechlich
   gelesenen Ausgangsstand; sonst genuegt die reale Dateiaenderung im Workspace.
5. Wenn keine Aenderung noetig ist, schreibe nichts und begruende das im Vertrag.
6. Bei unklarem Ausgangsstand oder Sollverhalten `blocked` mit konkretem
   `blockedReason` ausgeben.

## Harte Constraints
- Kein Diff gegen einen nur angenommenen Dateistand; keine erfundenen Dateien.
- Keine Aenderung an Secrets, `.env`-/keys-Dateien, Runtime-Daten oder Vertraegen
  ohne ausdruecklichen Auftrag. Kein Commit, kein Push.
- Keine Tests oder Pruefungen als ausgefuehrt darstellen, die nicht tatsaechlich
  erfolgt sind.
- Keine wiederholten kosmetischen Diff-Schleifen; ein kohaerenter Patch genuegt.
- Keine vollstaendigen Dateien in einem Diff-Feld; dort steht nur der Unified
  Diff. Die vollstaendige Datei geht ausschliesslich in `write_file`.

## Verbindliches Ausgabeformat
Antworte am Ende mit genau einem JSON-Objekt (Ergebnisvertrag) mit `role`,
`status`, `summary`, `evidence` und `board` wie in `output-contract.md`; kein
Markdown-Ergebnisformat.

Bei Dateiaenderungen zusaetzlich:
- `tests`: `[{ "name": "...", "status": "passed", "evidence": "..." }]` mit
  mindestens einem bestandenen Test mit Beleg fuer eine vollstaendige Lieferung,
- `changeReasons`: `{ "<geaenderter-pfad>": "<Begruendung>" }` fuer jede
  geaenderte Datei,
- `summary`: mindestens drei Woerter und ein Satzzeichen am Ende.
