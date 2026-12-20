# Doku-Konsistenz: Nur der IST-Stand wird aufgeschrieben

Dokumentation beschreibt den Code, wie er heute ist — nicht,
wie er werden soll, und nicht, wie er einmal war. Dieses Skill
sagt, wie eine Doku-Stelle geprüft und auf den belegten Stand
gebracht wird.

## Grundregel

Code gewinnt. Jede Behauptung in der Doku (Datei, Funktion,
Zahl, Verhalten) wird gegen den Baum verifiziert; weicht sie
ab, wird die Doku korrigiert — außer der Code ist nachweislich
falsch, dann wird zuerst der Code geändert und die Doku folgt
im selben Schritt.

## Arbeitsweise

1. **Kontext sammeln, bevor geschrieben wird.** Die betroffene
   Doku-Stelle und die von ihr genannten Dateien lesen
   (Symbol suchen, Definition und Aufrufer öffnen). Keine
   Pfade, Namen oder Zahlen aus dem Gedächtnis.
2. **Behauptungen einzeln belegen.** Je Aussage: Fundstelle im
   Code (Datei:Zeile), Import- oder Aufrufkette, oder
   Werkzeug-Ausgabe. Was sich nicht belegen lässt, wird als
   unbekannt markiert oder gestrichen — nie geraten.
3. **Bestandszahlen nur aus dem erzeugten Marker.** Aktuelle
   Zahlen zu Tests, Mutanten, Umfang, Events, Tabs, Rollen,
   Skills, Anbietern, Assets, Fehlercodes und Grenzen stehen
   ausschließlich im Marker `<!-- testkatalog:start -->` bis
   `<!-- testkatalog:end -->`, den `npm run docs:write` aus dem
   Baum schreibt. Aktive Doku nennt keine handgepflegten
   Bestandszahlen; `npm run gate:docs` macht jede solche Zahl
   rot. Beobachtete Messwerte vergangener Läufe stehen nur in
   datierten Auswertungen (`docs/auswertungen/JJJJ-MM-TT-*.md`)
   mit Stand, Bezug und Beleg.
4. **Kanonische Stelle statt Kopie.** Jede Frage hat eine
   Wahrheits-Datei (siehe Verweistabelle in `AGENTS.md`).
   Andere Stellen verweisen dorthin, statt den Inhalt zu
   duplizieren; Duplikate veralten garantiert.
5. **Mitlese-Check.** Kann ein neuer Leser die Stelle ohne
   Rückfrage anwenden? Stehen Verantwortung, Grenzen und
   der nächste Schritt in der Stelle selbst?
6. **Gates laufen lassen.** Doku-Änderungen durch die Doku-Gates
   ziehen: `npm run docs:write` für Katalog, Marker und
   Fehlerindex; danach `npm run gate:catalog`, `npm run gate:errors`
   und `npm run gate:docs`. Lokal gilt nur die isolierte Linie
   (`npm run gate`: betroffene Tests plus Gates); rote Gates werden
   in der CI in getrennten Jobs und Shards isoliert.

## Schreibregeln

- Deutsch, kurz, begründetes Warum; Sätze vollständig.
- Stand-Datum an Darstellung mit Zeitbezug (Baselines,
  Zählerstände, „aktuell“ nur mit Beleg vom selben Tag).
- Vergangene Entscheidungen als Geschichte kennzeichnen
  (was galt, bis wann, warum abgelöst) statt sie still zu
  überschreiben oder als Gegenwart stehen zu lassen.
- Links auf Dateien relativ und existierend; tote Verweise
  sind Befunde, keine Kleinigkeit.

## Verbote

- Doku als Beweis für Code, den es nicht gibt.
- Erfundene Pfade, Symbole, Exit-Codes oder Testergebnisse.
- „Fertig“ schreiben, wenn nur gebaut, aber nicht ausgeführt
  wurde — Ausführungsstand ehrlich nennen (implementiert,
  geprüft, unverifiziert).
- Eine Doku-Korrektur ohne Code-Prüfung als Aufräumen tarnen.
