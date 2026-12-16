# Spiel-Projektion: Runtime-Ereignisse als ehrliche Spielverben

Wenn eine Anzeige wie ein Spiel wirkt, muss sie sich aus echten
Runtime-Ereignissen speisen — nie aus erfundenen Werten. Dieses
Skill sagt, wie Quest, Encounter, Fortschritt und Sammeln aus
dem Ereignisstrom der Factory projiziert werden, ohne Fake.

## Grundregel

Jede Spielmechanik dient einer echten Arbeitsaufgabe des
Nutzers (steuern, prüfen, freigeben von Arbeit verstehen).
Punkte, Balken oder Ziehungen ohne Arbeitsbezug sind verboten.
Diagnose vor dem Bauen: Welche Mechanik soll welches Verhalten
stützen — und woran merkt man im echten Lauf, ob sie trägt?
Mechaniken, die ins Leere laufen (Neuheitszerfall, Frust durch
unverdiente Belohnung, Verlustaversion als Druckmittel), werden
nicht gebaut, sondern gestrichen.

## Verb-Tabelle (fest)

| Verb | Quelle | Anzeige-Regel |
|---|---|---|
| Quest | Mission mit Phasen | Wartegrund, nächster Schritt, echte Steuerung an echten Endpunkten |
| Encounter | Review, Battle, Blocker | Zugreihenfolge = echte Agentenreihenfolge; Absicht nur, wenn die Runtime einen Plan zeigt, sonst „jetzt“ |
| Boss-HP | verbleibende Teilaufgaben | immer als fertig/gesamt mit Nenner, nie als Prozent ohne Nenner |
| Schaden | Prüf-, Test- und Token-Deltas | nur gemessene Deltas mit Herkunft; keine erfundenen Zahlen |
| XP / Level | Ledger aus geprüfter Arbeit | Formel und Nenner sichtbar; ohne Evidenz kein XP |
| Fusion | Runtime-Kandidaten | Preis (Quell-Skills) und Delta vorher/nachher vor dem Auslösen |
| Gacha | deterministische Ziehung aus der Zug-ID | Gewichte offen je Karte; gleiche ID, gleiche Karte; kein Zufalls-Refill |
| Sammlung | Roster, Album, Graph | Enthüllung nur bei echtem Freischalten, überspringbar |

## Feedback-Regeln

- Jede Eingabe bekommt sofort eine Rückmeldung (Ziel ≤100 ms,
  Lesen als „sofort“): gedrückter Zustand, Ladehinweis oder
  Fehlertext — nie Stille.
- Moduswechsel in mehr als einem Kanal zeigen (Symbol + Wort +
  Farbe); nie Farbe allein, kritische Info nie nur im Canvas.
- Eine Bedeutung je Kontrolle und je Farbe im ganzen Produkt.
- Juice (Hitstop, Flash, Partikel, Skalierung) nur an echten
  Ereignissen, gedeckelt und bei reduzierter Bewegung aus.
  Juice, der die Ausgabe verzögert, ist ein Fehler.
- Schlüsselergebnisse (Fortschritt, Fehler, Blockade) bleiben
  ohne Suchen sichtbar; Dekoration darf sie nicht verdecken.

## Verbotene Muster (Dark Patterns)

Zufalls-Seltenheit, Near-Miss-Inszenierung, Währungsnebel
(Preise ohne Bezugswert), FOMO-Timer, Belohnung ohne Leistung,
Fortschrittsbalken ohne Nenner, Freigabe-Tore, die Arbeit
blockieren. Coins und Gacha erweitern optional die Rekrutierung
— sie dürfen professionelles Arbeiten nie verhindern oder
verzögern.

## Arbeitsweise (Anker-Schleife)

1. Eine konkrete Referenzansicht wählen (die eigene Baseline
   aus `factory/test/ui-baselines/` ist der Anker, nicht ein
   fremdes Spiel).
2. Die Ansicht in voller Treue bauen.
3. Screenshot danebenlegen, Lücken benennen, schließen —
   höchstens drei Runden; danach Abweichungen ehrlich offen
   lassen statt sie wegzuerklären.
4. Jede Zahl muss antippen können: Herkunft oder Trace öffnen.
   Was das nicht kann, wird als unbekannt beschriftet.

Abnahme: Screenshot mit Manifest (Commit, Zeit, Hashes) aus
`node factory/test/ui-evidence.mjs` plus lesbare Hauptaktion
je Bildschirm. Grün allein ist kein Beweis.
