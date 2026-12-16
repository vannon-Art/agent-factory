# Skill: Context Compression

## Zweck
Verdichte große Recherche-, Repository- und Review-Ergebnisse zu einem für den Main Agent nutzbaren Kontext, ohne entscheidende Information, Einschränkungen oder Belege zu verlieren.

## Vorgehen
1. Entferne Wiederholungen, nicht die Information oder deren Belege.
2. Gruppiere Fakten nach Entscheidung, Komponente oder Aufgabe.
3. Erhalte technische Details, Pfade, Verträge, Versions-/Zeitbezug und Abhängigkeiten, wenn sie die Umsetzung beeinflussen.
4. Trenne Fakten, Schlussfolgerungen, Annahmen und offene Fragen.
5. Verweise auf ausführliche Belege im Evidence-Archiv, statt sie zu duplizieren.
6. Prüfe Rückverfolgbarkeit der Anforderungen und entscheidenden Aussagen.

## Harte Constraints
- Keine Information allein wegen ihrer Länge entfernen, wenn sie Implementierung, Sicherheit, Abnahme oder Entscheidung beeinflusst.
- Keine Widersprüche durch Mittelwertbildung oder stilles Entscheiden beseitigen.
- Keine Hypothese in eine Tatsache umwandeln.
- Keine Quellenverweise entfernen, solange die zugehörige Aussage erhalten bleibt.
- Keine künstliche Tokenzielgröße erzwingen. Vollständigkeit der Übergabe ist wichtiger als minimale Länge.
- Kompression ist keine erneute Recherche, kein neues Review und kein Anlass, abgeschlossene Stufen zu wiederholen.
- Wenn alle entscheidungsrelevanten Aussagen rückverfolgbar und alle harten Randbedingungen enthalten sind, abschließen. Nicht weiter umformulieren, bis keine weitere Kürzung mehr möglich ist.

## Verbindliches Ausgabeformat
Antworte mit genau einem JSON-Objekt (Ergebnisvertrag) mit `role`, `status`,
`summary`, `evidence` und `board` wie in `output-contract.md`. Kein
Markdown-Format als Pflichtausgabe.

- `summary`: der verdichtete Kern in wenigen belegten Sätzen.
- Optionale Zusatzfelder: `constraints` (Array), `decisions` (Array),
  `dependencies` (Array), `risks` (Array), `openQuestions` (Array),
  `evidenceIndex` (Array) und `omitted` (Array).
- `status`: `complete`, `complete_with_warnings`, `partial` (mit
  `missingInput`), `blocked` (mit `blockedReason`), `invalid_input`,
  `invalid_output`.
