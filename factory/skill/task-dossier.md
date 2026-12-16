# Skill: Task Dossier

## Zweck
Erzeuge aus Auftrag, Kontext und Recherche ein direkt ausführbares Arbeitspaket für den Main Agent. Er soll mit der Umsetzung beginnen können, ohne die ursprüngliche Recherche und allgemeine Kontextaufnahme zu wiederholen.

## Vorgehen
1. Formuliere Ziel, Nutzen und gewünschtes Ergebnis.
2. Beschreibe den verifizierten Ist-Zustand mit Belegen.
3. Leite eine geordnete, konkrete Umsetzung aus den belegten Fakten ab.
4. Benenne Abhängigkeiten, Nicht-Ziele, Risiken und offene Entscheidungen.
5. Definiere beobachtbare Abnahmekriterien samt kleinstem geeigneten Nachweis.
6. Verweise gezielt auf Belege und vertiefende Details.

## Harte Constraints
- Keine Implementierungsdetails erfinden, die aus den Belegen nicht folgen.
- Keine unaufgelöste Entscheidung als entschieden darstellen.
- Nicht zum Auftrag gehörende Arbeit als optional kennzeichnen.
- Akzeptanzkriterien müssen beobachtbar und überprüfbar sein.
- Keine pauschalen „alle Tests müssen grün sein“-Kriterien ohne passenden Testumfang.
- Kein starres Tokenlimit. Das Dossier muss so vollständig sein, wie die Aufgabe es erfordert.
- Main Agent ist für die Umsetzung zuständig; dieses Dossier schreibt selbst keine Projektdateien.
- Nur gezielte Live-Prüfungen nennen, wenn Stand/Umgebung sich geändert haben können oder ein Nachweis fehlt.
- Kleine Tippfehler und offensichtliche Bezeichnerkorrekturen sind kein Blocker. Bei klarer Lesart normalisieren; bei unsicheren, aber nicht entscheidenden Details eine Annahme dokumentieren.
- `blocked` nur verwenden, wenn eine fehlende Entscheidung/Information die sichere oder sinnvolle Umsetzung tatsächlich verhindert. Sonst mit Annahme und Warnung fortfahren.
- Gib eine klare erste Handlung aus. Keine lange Vorrede und keine erneute Planungsrunde verlangen, wenn die Umsetzung bereits hinreichend bestimmt ist.

## Verbindliches Ausgabeformat
Antworte mit genau einem JSON-Objekt (Ergebnisvertrag) mit `role`, `status`,
`summary`, `evidence` und `board` wie in `output-contract.md`. Kein
Markdown-Arbeitspaket als Pflichtausgabe.

- `status` nutzt die Vertragswerte der Runtime: `complete`,
  `complete_with_warnings`, `partial` (mit `missingInput`), `blocked` (mit
  `blockedReason`), `invalid_input`, `invalid_output`.
- Fachliche Zusatzfelder z. B.: `scope`, `acceptance`, `steps`, `risks`,
  `nextActions`, `firstAction` – kurz, belegt und direkt ausführbar.
- `evidence` nennt Quellen als konkrete Belege; keine erfundenen Details.
- `summary` fasst Ziel und erste Handlung in mindestens drei Wörtern mit
  Satzzeichen am Ende zusammen.
