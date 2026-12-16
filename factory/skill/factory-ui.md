# Factory-UI: Ereignis-Projektion mit Spielbühne

Bauen und prüfen der Agent-Factory-Oberfläche (`factory/web/neu/`)
nach dem festen Pattern vom 2026-12-16. Dieses Dokument ist die
arbeitsfähige Kurzform; die vollständige Begründung steht in
`docs/UI-ARCHITECTURE.md` und `docs/BUREAU-CONTRACT.md`.

## Eine Wahrheit

Alles Sichtbare ist eine Projektion des Runtime-Ereignisprotokolls.
Kein UI-Zustand ohne Ereignis, kein Ereignis ohne sichtbare
Entsprechung oder bewusste Unterdrückung mit Grund. Es gibt
keinen zweiten Zustand im Frontend: Auswahl, Fortschritt und
Status kommen aus `/api/status`, `/api/agents`, `/api/board`,
`/api/progression`, `/api/missions/:id` und dem SSE-Strom —
nie aus erfundenen Zählern, Timern oder Raten.

## Schichten (fest)

1. Runtime-Ereignisse (Backend): Mission, Job, Delegation,
   Provider, Tool, Patch, Review, Blocker, Recovery, XP.
2. Projektions-Kern: `factory/shared/` (reine Regeln) und
   `factory/web/neu/api.js` (Adapter). Gruppierung und Taxonomie
   stehen in `status-taxonomy.mjs` — eine Wahrheit für alle
   Ansichten, pur und testbar.
3. Bedeutung: Zustandsmaschine Wartend → Läuft → (Blockiert ⇄
   Läuft) → Fertig-geprüft | Fertig-unverifiziert | Fehler |
   Abgebrochen; Veraltet-getrennt nur mit echter Aktivitätszeit.
4. Darstellung: HUD (DOM, Rand, stabil) für kritische Wahrheit;
   Bühne (Canvas2D) für Welt und Graph; Karten/Sheets (DOM)
   für Dossier und Trace; Chat (DOM) als Eingang und Stop-Kanal.
5. Eingabe: genau ein Weg je Aktion. Jede Aktion erzeugt ein
   Runtime-Kommando mit Rückmeldung aus dem Ereignisstrom —
   kein optimistischer Fake-Erfolg, keine toten Knöpfe.

## Ehrlichkeits-Regeln (prüfbar)

- XP nur aus geprüfter Arbeit (Evidenz im Contract); Formel und
  Nenner sind sichtbar, jede Zahl lässt sich bis zum Trace
  zurückverfolgen.
- Fertig in einer Liste ist Fertig-unverifiziert, bis die
  Evidenz aus dem Detail geladen ist.
- Listen-Kappungen werden benannt (Gesamtzahl + Flag), Zähler
  kommen aus genau einer Quelle.
- „Stopp“ wirkt nur als ganzer Befehl (oder mit Job-Kennung),
  nie als Wort in einem Satz.
- Gacha ist deterministisch aus der Zug-ID mit offenen
  Gewichten; Fusion zeigt Preis (Quell-Skills) und Delta vor
  dem Auslösen; Battle ist autonom — der Nutzer greift nur per
  Stop oder Chat ein, ein Modellfehler wird Enthaltung.
- Unbekannt ist nicht null. Fehlt eine Backend-Angabe, zeigt
  die UI „unbekannt“ oder „nicht verfügbar“ und benennt die
  Lücke, statt zu raten.

## Leistungs-Budgets

Tap-Ack 50–100 ms; Zustandswechsel 150 ms; Sheet 300–400/200 ms;
Frame-Budget 16,66 ms, eigene Arbeit ≤ 10 ms; HUD-Commits
gebündelt (100–250 ms); Partikel gepoolt und gedeckelt;
rAF pausiert bei versteckter Seite; Reduced-Motion respektiert;
Touch-Ziele 44–48 px; Kontrast AA; nie Farbe allein
(Symbol + Wort + Farbe); kritische Info nie nur im Canvas.

## Beweis (Pflicht vor Abnahme)

```bash
node factory/test/ui-evidence.mjs   # Screenshots + Manifest
npm test                            # Fast-Gate (Scope)
node factory/test/ui-scheduler.mjs  # Taxonomie, Intent, Graph
```

`ui-evidence` schreibt `artifacts/ui-evidence/<lauf>/` mit
PNGs bei 360/390/768/1280 für Chat, Quests und Missionen plus
`manifest.json` (Commit, Zeitpunkt, SHA-256 je Bild). Ein
Screenshot ohne Manifest-Bindung ist keine Evidenz. Visuell
prüfen heißt: Bild öffnen, Zustände gegen die echte Runtime
halten, Abweichungen benennen — nicht aus dem Code heraus
behaupten, es stimme.

## Verbote

Zweite Wahrheit oder paralleles UI-System; Freigabe-Tore;
Fake-Daten, Fake-Prozente, Fake-XP; Zufalls-Gacha und
Near-Miss; Juice ohne Ereignis; Text im Canvas für kritische
Info; wanderndes HUD; gestapelte Sheets; Statistiken ohne
Nenner; blinde Snapshot-Updates ohne Manifest.
