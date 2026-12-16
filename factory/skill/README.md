# Context Forge – Skill-Sammlung
Diese Sammlung besteht aus wiederverwendbaren Markdown-Prompts. Diese Dateien sind die Guidance-Module der Skill-Pakete; ausführbare Module, Validatoren, Schemas und Referenzen liegen daneben (siehe `factory/lib/skills/package-model.mjs`).

## Verwendung

Eine Rolle nennt ihre Skills fest in der ersten Zeile `SKILLS:` und enthält an der Stelle, an der sie wirken sollen, den Platzhalter `{{"Skillinhalt"}}`. Die Runtime liest genau die dort genannten Dateien und ersetzt den Platzhalter durch deren vollständigen Inhalt. Daneben wirkt die dynamische Auswahl: `match.mjs` aktiviert gelernte Agenten-Skills je Aufgabe, und importierte Skill-Pakete (Library in `skill_packages`, Importer `factory/lib/skills/importer.mjs`) bringen ihre Guidance per Trigger in denselben Injektionspfad. Ausführbare Paket-Module löst der Resolver (`factory/lib/skills/runtime/resolver.mjs`) als `<paket>:<entrypoint>` auf — die 19 statischen Builtins bleiben unverändert registriert.

Beispiel im Rollenprompt:

```text
SKILLS: skill/paths-only.md, skill/output-contract.md

{{"Skillinhalt"}}

Du bist ...
```

Die Runtime entfernt die `SKILLS:`-Zeile aus dem Prompt und injiziert den Inhalt direkt an der Platzhalterstelle. Fehlt der Platzhalter, wird der Skillinhalt vor den Rollenprompt gesetzt. Skill-Abhängigkeiten deklariert ein Paket im Manifest (`dependsOn`); der Resolver prüft sie bei jeder Ausführung und blockiert benannt, was fehlt oder inkompatibel ist. Einzelaufruf und Pipeline benutzen denselben Pfad.

## Enthaltene Skills

| Skill | Zweck | Typischer Rolleneinsatz |
|---|---|---|
| `paths-only.md` | Nur verifizierte Dateipfade | Pathfinder, File Picker |
| `search-hits.md` | Suchtreffer mit Fundstelle und kurzem Kontext | Code Searcher |
| `export-inventory.md` | Öffentliche Exports und Signaturen | Export Mapper, API Analyst |
| `function-graph.md` | Begrenzter, belegter Funktions-/Aufrufgraph | Function Mapper |
| `evidence-report.md` | Aussagen mit überprüfbaren Belegen | Researcher, Evidence Verifier |
| `context-map.md` | Aufgabenbezogene Dateien, Verträge und Zusammenhänge | Context Harvester |
| `cross-source-synthesis.md` | Konfliktbewusste Zusammenführung mehrerer Quellen | Synthesizer |
| `context-compression.md` | Redundanz entfernen, entscheidende Information erhalten | Compressor |
| `task-dossier.md` | Direkt ausführbares Arbeitspaket | Planner, Hardener |
| `adversarial-review.md` | Einmalige, fokussierte Gegenprüfung | Crosschecker, Reviewer |
| `acceptance-contract.md` | Prüffähige Abnahmekriterien | Acceptance Planner |
| `execution-evidence.md` | Eigene oder extern belegte Befehle, Exit-Codes und Nachweise | Basher, Test Runner, Preflight, Gate |
| `unified-diff.md` | Konkreter Änderungsvorschlag ohne Schreiben | Editor |
| `output-contract.md` | Maschinenlesbarer Abschluss mit `CONTRACT` | Alle Rollen |
| `factory-ui.md` | UI nach Ereignis-Projektions-Pattern bauen und mit ui-evidence beweisen | Editor, Researcher |
| `game-projection.md` | Runtime-Ereignisse als ehrliche Spielverben projizieren (Quest, Encounter, XP, Gacha) | Editor, Researcher |
| `docs-consistency.md` | Doku am Code verifizieren und ausschließlich auf IST-Stand halten | Researcher, Editor |

## Gemeinsame Qualitätsregeln

- Skills definieren Arbeitsweise und Ausgabeformat. Sie vergeben keine Tool-Rechte. Rechte müssen technisch außerhalb des Prompts begrenzt werden.
- Keine erfundenen Pfade, Symbole, Zeilennummern, Signaturen, Testergebnisse oder Quellen.
- Nicht ausgeführt bedeutet `not_run`, nicht `passed`.
- Nicht gelesen bedeutet `unverified`, nicht `verified`.
- Unbekanntes wird als `unknown` oder `null` ausgegeben, niemals geraten.
- Tippfehler und offensichtliche Schreibvarianten sind kein eigener Fehlerzustand. Wenn die beabsichtigte Bedeutung eindeutig ist, normalisieren und weitermachen. Nur bei entscheidungsrelevanter Mehrdeutigkeit blockieren.
- Fehlende optionale Daten werden als `null`, Warnung oder Einschränkung ausgegeben. Sie lösen keine neue Agentenrunde aus.
- Ausgabeformate sind verbindlich. Bei ungültigem JSON darf die Runtime bis zu zwei reine Formatkorrekturversuche ausführen; dabei keine Recherche oder Analyse wiederholen. Bleibt die Ausgabe ungültig, Rohantwort sichern und als `invalid_output` abschließen.
- Ein inhaltlicher Review ist standardmäßig ein Durchgang. Eine gezielte Nachprüfung ist nur bei einer konkreten, entscheidungsrelevanten Korrektur zulässig. Keine vollständigen Review-Ketten ohne neue Evidenz.
- Ein Ergebnis darf `complete_with_warnings` sein. Nicht jeder Hinweis ist ein Blocker.

## Laufzeitregeln gegen Endlosschleifen

Diese Regeln sind für die Runtime/den Orchestrator gedacht. Prompt-Constraints allein können Modellaufrufe, Handoffs oder Retries nicht technisch begrenzen.

1. **Ein Job, ein Deliverable:** Jeder Job braucht einen klaren Zweck und genau ein erwartetes Ergebnisformat. Vage Folgeaufträge nicht starten.
2. **Delegation nur mit Nutzen:** Nur abgrenzbare, unabhängige Teilaufgaben delegieren, deren parallele Bearbeitung Zeit oder Qualität tatsächlich verbessert. Einfache Tippfehler, einzelne kleine Suchvorgänge oder lineare Schritte nicht spawnen.
3. **Begrenzte Handoffs:** Handoffs nur an erlaubte CI-Rollen und nur mit konkretem Folgeauftrag. Deduplizierung über Run-ID + normalisierten Auftrag + Rolle. Keine identischen Folgeaufträge erneut einreihen.
4. **Keine rekursive Review-Kette:** Standard: ein Review-Durchlauf. Maximal eine gezielte Nachprüfung für behobene, bestätigte kritische/hohe oder abnahmerelevante Findings. Danach Ergebnis abschließen und verbleibende Punkte als offen ausweisen.
5. **Formatfehler:** Bis zu zwei Format-only-Reparaturaufrufe. Keine komplette Neuanalyse wegen fehlender Klammer, falschem Quote oder Extra-Text.
6. **Transiente Fehler:** Provider-/Netzwerkfehler höchstens einmal automatisch wiederholen, mit kurzem Backoff. Deterministische Fehler (falsche Argumente, fehlende Berechtigung, reproduzierbarer Testfehler) nicht unverändert wiederholen.
7. **Fehlende Details:** Offensichtliche Tippfehler normalisieren. Nicht essentielle fehlende Felder als `null`/Warnung behandeln. Nur entscheidungsrelevante Mehrdeutigkeit blockiert.
8. **Fortschrittsbedingung:** Eine neue Runde ist nur erlaubt, wenn sie neue Belege, eine konkrete Korrektur oder ein vorher fehlendes Ergebnis verarbeitet. Wenn die nächste Runde denselben Stand ohne neue Information wiederholen würde: stoppen.
9. **Harte Prozessgrenzen:** Der Runner muss Modellturns, Job-Laufzeit, Handoff-Tiefe, Gesamtjobs und Provider-Parallelität technisch begrenzen. Ein Prompt kann diese Grenzen nicht erzwingen.
10. **Terminale Zustände:** `complete`, `complete_with_warnings`, `partial`, `blocked`, `invalid_input`, `invalid_output`, `retry_exhausted`. Jeder Job muss einen terminalen Zustand erreichen; Fehler dürfen nicht durch künstliches Wiederholen versteckt werden.

Empfohlener Startwert für die Runtime: kleine, rollenabhängige Turn-Budgets; einfache Extraktion erhält nur so viele Modellturns wie für Tool-Aufruf und Ergebnis nötig sind, Recherche/Synthese/Planung etwas mehr. Parallelisierbare Tool-Aufrufe bündeln. Keine pauschale Turn-Zahl für alle Rollen. Maximal zwei Format-Reparaturversuche, ein Retry für transiente Fehler und eine gezielte Review-Nachprüfung. Diese Werte sind Runtime-Konfiguration, keine Aufforderung an Agenten, selbst neue Schleifen zu beginnen.

## Output-Status

- `complete`: Der beauftragte Umfang wurde ausgeführt; keine wesentliche Lücke bekannt.
- `complete_with_warnings`: Ergebnis nutzbar; nicht-blockierende Einschränkungen sind genannt.
- `partial`: Ein Teil des Auftrags ist erledigt, ein Teil konnte nicht verifiziert werden.
- `blocked`: Eine entscheidungsrelevante Voraussetzung fehlt oder ein konkretes erhebliches Risiko verhindert Fortsetzung.
- `invalid_input`: Auftrag ist strukturell nicht interpretierbar; kein gewöhnlicher Tippfehler.
- `invalid_output`: Ausgabe bleibt nach zwei Formatkorrekturversuchen ungültig.

