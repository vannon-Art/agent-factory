# Büro-2.0-Vertrag

Stand: 2026-12-13. UI-only. Keine Runtime-Änderung, keine neue Datenquelle.

## Eingang

Die Bühne liest denselben Stage-Selector wie die Gilde:

| Feld | Nutzung | Fehlt es |
|---|---|---|
| `status.agents[]` | jede Figur: `id`, `role`, `state` | Bühne bleibt leer, sagt es |
| `status.jobs[]` | Arbeit, Warten, Abschluss, Fehler | Zustand bleibt `idle` |
| `board.threads[].pings` | offener Ping der Rolle -> `talk` | kein Gespräch |
| `board.threads[].comments` | frischer Kommentar (<120 s) -> `talk` | kein Gespräch |
| `status.missions.current` | laufender Auftrag | kein Fokus |
| `status.blockedMissions/Jobs` | Health, nicht Figur | keine Erfindung |
| `connection.state` | Live/Stale/Reconnecting/Offline/Replay/Truncated/Missing | `live` als Anzeige, keine Daten |
| `routing.keys`, `board.threads` | nur Kennzahlen | 0 |

Verbindungszustände werden angezeigt, nicht erfunden: `live`, `stale`,
`reconnecting`, `offline`, `replay`, `truncated`, `missing`. Die Projektion
setzt dafür `signals.connection` und je Zustand ein Flag. Ein unbekannter Wert
bleibt sichtbar als Text. `status.pings` liefert die API derzeit nicht; `talk`
kommt aus `board.threads[].pings` und frischen Kommentaren.

## Szenenmodell

`bureau-layout.js` besitzt sieben Räume und sechzehn Plätze. Die Kernfiguren
haben feste Plätze: Shinon `ceo-1`, Vannon `office-1`, Lhytaria `forge-1`,
Lillith `social-1`, Jenova `wall-1`. Alle anderen Rollen füllen ihren Raum,
dann einen freien Platz. Eine unbekannte Rolle bekommt über einen Hash einen
Raum und einen freien Platz; sie braucht keinen Eintrag in einer zentralen
Liste.

Ein Platz hat Bodenkontakt (`x/y`), Tiefe (`layer`), Größe (`scale`) und
optional Möbel (`desk`). Die hintere Reihe teilt eine lange Arbeitsbank;
vorne stehen Lounge, Gang und Schmiedebank. Ein Weg ist eine Polylinie:
Zuhause -> Gang -> Ziel. `bureau-motion.js` sampelt sie; die Animation ändert
keinen Zustand.

## Darstellungsschichten

| Schicht | Datei | Aufgabe |
|---|---|---|
| React | `BureauWorkspace.jsx` | Auswahl, Variante, Fokus, lokale Ansicht |
| DOM | `BureauStage.jsx` | Figuren, Räume, Möbel, Labels, Klicks |
| CSS | `bureau.css` | Layout, Tiefe, HUD, responsive Komposition |
| Canvas 2D | `bureau-canvas.js` | Boden, Perspektive, Licht, Schatten |
| WebGL | `bureau-webgl.js` | Regen, Dunst, Vignette; Fallback ohne WebGL |

Die Runtime-Daten sind in allen Varianten dieselben. `full`, `focus`,
`compact` und `performance` ändern nur Dichte, Möbel und Effekte.

## Zonen

Sieben UI-Regionen auf einem Panorama. Die Zuordnung ist eine
Darstellungsregel, keine Aussage über den Grundriss.

| Zone | Rollen |
|---|---|
| CEO | `orchestrator` |
| Office | `main`, `department-manager`, `kontext` |
| Workshop | `basher`, `harden`, `atomizer`, `publish`, `preflight`, `post-commit`, `git-rebaser` |
| Corridor | `runner`, `file-picker`, `export-mapper`, `gate`, `git-scout` |
| Social | `team-lead`, `thinker`, `harvest`, `reason`, `red-team`, `git-conflict-thinker`, `evil-twin` |
| Skill Forge | `editor`, `distill`, `synthesize`, `compress`, `function-mapper` |
| Monitor Wall | `static-analyst`, `code-searcher`, `code-researcher`, `test-agent`, `crosscheck`, `git-integrator` |

Unbekannte Rollen bekommen über einen Hash einen Raum und einen freien Platz.
Der Fallback ist deterministisch; es gibt keine geschlossene Rollenliste.

## Neun Zustände

| Zustand | Signal |
|---|---|
| `idle` | kein Job, kein Ping, kein Abschluss |
| `work` | laufender Job des Agenten |
| `walk` | `queued` Job der Rolle |
| `talk` | Thread-Ping `open`/`fetched`/`seen` oder Kommentar <120 s |
| `review` | Job in Prüfphase |
| `cheer` | Abschluss in den letzten 30 s |
| `waiting` | Job `waiting` oder blockiert |
| `failed` | Fehlschlag in den letzten 120 s |
| `done` | älterer sauberer Abschluss |

Keine Pose wird erfunden. Fehlt ein Zustandsbild, fällt die Figur auf `idle`
zurück, dann auf ihr Rollenzeichen.

## Assets

Die Bühne nutzt dieselben Store-Assets wie die Gilde. Die lange Bank und die
Lounge sind CSS-Möbel, keine neuen Bilddateien; die Monitorbilder kommen aus
`prop-monitors.png`. Fehlende Figuren bleiben beim Rollenzeichen.

- 30 Porträts aus den Store-Templates, Status `store-prototype`, SHA-256
  geprüft. Die Bühne zeigt für jede Rolle dieselbe Büste.
- 36 Posen (4 Figuren × 9) aus dem Store, Status `keep`. Sie bleiben für
  Avatar und Datenbestand; die Bühne animiert die Büste über CSS.
- Requisiten: 8, davon 5 mit Store-Keyer freigestellt.
- Raumplatte: lokal generiertes Cutaway-Panorama, 1060×560, Status
  `generated-local`, kein Store-`keep`. Sechs Situationen sind
  Farbableitungen derselben Platte.
- Lange Arbeitsbank, Lounge und Schmiedebank sind CSS-Möbel; sie liegen als
  DOM-Ebenen vor den Beinen. Die alte Vordergrundkante wird nicht mehr genutzt.
- Gilden-Halle: 12 Schattenrisse, aus den Posen abgeleitet.
- Jenova: kein Store-Lock, aber ein Template-Porträt (`store-prototype`).
  Das Etikett „Lock fehlt“ bleibt sichtbar; die Freigabe bleibt offen. Fällt
  das Porträt aus, zeigt die Bühne eine Silhouette, kein geliehenes Gesicht.

## Grenzen

- Die 30 Porträts sind Prototypen, nicht `keep`. Vor einem produktiven
  Release muss der Store sie freigeben.
- Kein 16:9-Interieur im Store; die Platte ist lokal generiert.
- Keine eigenen Tagesbilder; die sechs Situationen sind Farbableitungen.
- Keine Runtime-Änderung, kein neuer Endpunkt, keine DB-Schreibung.
