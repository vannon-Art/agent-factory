# Spiel-Projektion: Runtime-Ereignisse als ehrliche Spielverben

Wenn eine Anzeige wie ein Spiel wirkt, muss sie sich aus echten
Runtime-Ereignissen speisen — nie aus erfundenen Werten. Dieses Skill sagt,
wie Quest, Mission, Figur, Fortschritt und Beute aus Snapshot und
Ereignisstrom der Factory projiziert werden, ohne Fake.

## Grundregel

Jede Spielmechanik dient einer echten Arbeitsaufgabe des Nutzers (Arbeit
starten, verstehen, pruefen, Ergebnis anwenden). Punkte, Balken oder
Ziehungen ohne Arbeitsbezug sind verboten. Diagnose vor dem Bauen: Welche
Mechanik soll welches Verhalten stuetzen — und woran merkt man im echten
Lauf, ob sie traegt? Mechaniken ohne Runtime-Quelle werden nicht gebaut.

## Verb-Tabelle (Stand der neuen Runtime)

| Verb | Echte Quelle | Anzeige-Regel |
|---|---|---|
| Quest | Job aus `POST /api/jobs` / `runtime.submitJob`, Ereignisse `job.assigned`, `job.started`, `job.completed`, `job.waiting`, `job.blocked`, `job.failed` | Zustand aus `payload.state` (Fallback-Tabelle im UI-Store); `role`, `goal`, `exit` nur aus Job/Snapshot |
| Mission | `POST /api/missions` / `runtime.submitMission({goal})`, `GET /api/missions`, `GET /api/missions/:id`, `/api/snapshot.missions`; Stufen `plan`, `plan-review`, `implement`, `adversarial-review`, `harden`, `final-gate`, `push` | Die UI zeigt Missionen im Tab **Missionen** aus `snapshot.missions` (Ziel, Zustand, `Stufe X/7 · stage`, Fortschrittsbalken, echte Job-Chips) und startet ueber `POST /api/missions` (`{ goal }`, 1–4000 Zeichen, getrimmt); Fehler/Auth werden ehrlich angezeigt, kein optimistischer Erfolg. `job.assigned` loest ueber `MISSION_REFRESH_EVENTS` einen Snapshot-Abgleich aus; keine eigenen `mission.*`-Events (der erste Stufen-Job loggt `job.assigned`). Stufe und Rolle nur aus Missions-/Job-Daten, keine erfundenen XP/Prozente; Browser-Abnahme real belegt (`npm run e2e:browser`, Headless-Chromium mit Fake-LLM): Missionskarte nach Start, `job.assigned`-Refresh ohne Reload, Reload-Persistenz, Mission nur bis `Stufe 2/7` beobachtet, Fehlerfaelle ungueltige Eingabe/401/409 ehrlich sichtbar; 409 im E2E-Setup mit injiziertem `mission_exists`, kein echter Provider-Lauf, `?token=` bleibt offen |
| Figur | Rolle aus `factory/roles/*.txt`; Fortschritt aus `/api/snapshot.progression` und `skill.learned`, `skill.upgraded`, `progression.level_up` | XP und Level woertlich aus dem Store; kein erfundenes Level |
| Beute | Deliverable aus `/api/snapshot.deliverables` (inkl. persistiertem `applied`, `appliedAt`, `appliedTo`), `delivery.created`, `delivery.applied`; Anwenden ueber `POST /api/deliverables/:id/apply` in das getrennte Ziel (`FACTORY_APPLY_DIR`) | `summary`, `files`, `patch`, `report.tests` (Name, Status, Evidence), `risks`, `nextActions` nur aus Bericht/Deliverable; `applied`/`appliedAt`/`appliedTo` nur aus Antwort/Snapshot; Fehler beim Anwenden echt anzeigen (409-Codes `already_applied`, `apply_target_missing`, `apply_target_invalid`, `apply_failed`; 404 `deliverable_missing`) |
| Skill | Skill-Engine `factory/skills/` (`/api/skills`), XP-Ledger | Skill-Level aus gespeichertem `level`, XP aus `xp`; keine Schaetzung aus Textlaenge |

Nicht vorhanden und deshalb in der UI nicht zu behaupten: Gacha, Fusion,
Coins, Boss-HP, Encounter-Zuege, Battle-Runden. Solche Mechaniken brauchen
zuerst eine echte Runtime-Quelle und Tests; bis dahin gibt es sie nicht.

## XP- und Level-Regeln (eine Quelle)

`factory/skills/progression.mjs` ist die einzige Wahrheit:

- XP je Ergebnisstatus: `complete` 10, `complete_with_warnings` 6,
  `partial` 2, `blocked`/`invalid_input`/`invalid_output`/`failed` 0.
- Skill-Level-Schwellen: `[0, 30, 80, 150, 250, 400]`.
- Rollen-Level: `1 + floor(Gesamt-XP / 100)` ueber alle Skill-XP der Rolle
  (`ROLE_LEVEL_STEP = 100`); die UI berechnet dasselbe aus dem Fortschritt.
- Nur echte Statuswerte der Runtime zaehlen. Ein Job ohne Ergebnisvertrag
  vergibt kein XP.

## Feedback-Regeln

- Jede Eingabe bekommt sofort eine sichtbare Rueckmeldung (gedrueckter
  Zustand, Ladehinweis oder Fehlertext) — nie Stille, nie optimistischer
  Fake-Erfolg.
- Zustandswechsel in mehr als einem Kanal zeigen (Symbol, Wort, Farbe);
  nie Farbe allein.
- Eine Bedeutung je Kontrolle und je Farbe im ganzen Produkt.
- Effekte nur an echten Ereignissen, gedeckelt und bei reduzierter Bewegung
  aus; Effekte, die eine Aktion verzoegern, sind ein Fehler.
- Schluesselergebnisse (Fortschritt, Fehler, Blockade) bleiben ohne Suchen
  sichtbar; Dekoration darf sie nicht verdecken.
- „Unbekannt“ ist nicht null: Fehlt eine Angabe, zeigt die UI „unbekannt“
  oder laesst das Feld weg, statt zu raten.

## Verbotene Muster (Dark Patterns)

Zufalls-Seltenheit, Near-Miss-Inszenierung, Waehrungsnebel (Preise ohne
Bezugswert), FOMO-Timer, Belohnung ohne Leistung, Fortschrittsbalken ohne
Nenner, Freigabe-Tore, die Arbeit blockieren. Spielmechanik darf
professionelles Arbeiten nie verhindern oder verzoegern.

## Arbeitsweise (Anker-Schleife)

1. Anker ist die echte Runtime-Ausgabe: Snapshot und Ereignisse eines
   Testlaufs mit Fake-LLM (keine echten Keys, kein Netz).
2. Die Ansicht dagegen bauen: `factory/app/client/store.mjs` als reiner
   Reducer (Node-Tests in `tests/ui/`), `client/missions.mjs` fuer die reine
   Missionslogik, darueber `App.jsx`, `MissionsView.jsx` und `views.jsx`.
3. Luecken benennen statt wegerklaeren: Node-Tests und `npm run build:ui`
   belegen Reducer, Missionslogik und Bundle, nicht das gerenderte Bild. Die
   Browser-Abnahme `npm run e2e:browser` (`devtools/e2e/*.mjs`, Headless-
   Chromium, lokaler Server, Fake-LLM) rendert und klickt die Buehne real:
   Tabs inkl. Missionen, Startknopf, Missionskarte, `job.assigned`-Refresh
   ohne Reload, Fehleranzeige (ungueltige Eingabe, 401, 409), Beute/Anwenden
   inklusive Zieldatei und Reload-Persistenz; 41 Missions-, 3 Fehler- und 20
   Beute-Checks, 0 unerwartete Konsole-/Pageerrors, sieben echte Screenshots
   gitignored unter `.freebuff/context/browser-*.png`. Das ist ein
   Headless-Test mit Testdaten (Mission nur bis `Stufe 2/7`, 409 per
   injiziertem `mission_exists`), kein echter Provider-Lauf; manueller Blick
   in anderen Browsern, `?token=`-Bereinigung und Owner-Trennung bleiben
   offen.
4. Jede angezeigte Zahl muss auf ihre Herkunft zurueckfuehrbar sein (Job,
   Deliverable, Progression oder Event). Was das nicht kann, ist ein Bug.

Abnahme: `node tests/run.mjs --scope ui` (5 Dateien/52 Faelle) gruen,
`npm run build:ui` (23 Module) gruen, `npm run e2e:browser` (drei echte
Headless-Chromium-Laeufe mit Fake-LLM; Exit 0, 0 unerwartete Konsole-/
Pageerrors) gruen und eine ehrliche Liste der nicht geprueften Stellen
(echter Provider-Lauf, `?token=`-Bereinigung, Owner-/Mandantentrennung,
manueller Blick ausserhalb Headless, Mission nicht ueber alle sieben Stufen).
