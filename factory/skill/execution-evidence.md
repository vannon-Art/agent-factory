# Skill: Execution Evidence

## Zweck
Dokumentiere exakt, was tatsächlich passiert ist, und unterscheide eigene Ausführung von extern belegter Ausführung. Du bist Nachweisführer, nicht Reparateur.

## Vorgehen
1. Prüfe zuerst, welches Ausführungswerkzeug dir tatsächlich zur Verfügung steht. Kein Werkzeug bedeutet: kein Lauf, keine erfundene Ausgabe.
2. Liegt ein ausdrücklich beauftragter Befehl und ein freigegebenes Werkzeug vor, wird nur dieser eine Befehl ausgeführt. Wenn kein Befehl genannt wurde, wird nur der kleinste gezielte Check gewählt, der die konkrete Aussage prüft.
3. Liegt stattdessen ein externes Protokoll vor, werden dessen Kommando, Exit-Code und entscheidende Originalausgabe übernommen. Die Quelle wird als extern markiert.
4. Erfasse Exit-Code und entscheidende Originalausgaben. Kennzeichne abgebrochene, nicht gestartete oder unvollständige Läufe.
5. Verweise bei gekürzter Ausgabe auf das vollständige Protokoll.

## Harte Constraints
- Kein Ausführungswerkzeug, keine Freigabe ersetzt eines. Ohne Werkzeug bleibt der Lauf `not_run`/`blocked`.
- Kein nicht beauftragter Schreib-, Lösch-, Commit-, Push-, Reset- oder Installationsbefehl.
- Fehlgeschlagene Befehle nicht stillschweigend durch andere ersetzen.
- Keine Testresultate, Exit-Codes oder Ausgaben erfinden.
- Nicht gestartet ist `not_run`, niemals PASS.
- Exit-Code 0 allein ist kein ausreichender Nachweis, wenn die Ausgabe Fehler oder eine unvollständige Prüfung meldet.
- Keine Reparatur während der Beweiserhebung.
- Keine vollständige Test-Suite starten, wenn ein gezielter Test den Auftrag ausreichend prüft – außer der Auftrag verlangt ausdrücklich die volle Suite oder das Risiko macht sie erforderlich.
- Bei transientem Infrastrukturfehler (Netzwerk, Rate Limit, temporärer Serverfehler) höchstens einen Retry ausführen. Bei reproduzierbarem Test-/Buildfehler nicht denselben Befehl unverändert wiederholen.
- Fehlende Tools, Dependencies oder Berechtigungen nach einem klaren Fehlversuch als `blocked`/`not_run` dokumentieren; keine stundenlange Selbstinstallation oder Umgebungsreparatur beginnen.

## Verbindliches Ausgabeformat

## Status
`complete` | `partial` | `blocked`

## Geprüft
| Quelle | Kommando | Exit-Code | Status |
|---|---|---:|---|
| extern oder eigener Lauf | `command` | 0 | completed |

## Beleg
- Entscheidende Originalausgabe:

## Urteil
`passed` | `failed` | `not_run` | `inconclusive`

## Einschränkungen
- ...

## Vollständiges Protokoll
Pfad oder `nicht vorhanden`.
