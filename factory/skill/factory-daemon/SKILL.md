---
name: factory-daemon
description: Startet und benutzt den lokalen Factory-Daemon (HTTP, SSE und gebaute Web-Oberflaeche) fuer Jobs, Missionen, Deliverables und Live-Ereignisse. Immer verwenden, wenn Rollen Jobs einreihen, Lieferungen pruefen, Ereignisse verfolgen oder die UI gegen die echte Runtime laufen soll.
---

# Factory-Daemon

Der Daemon ist ein einzelner Node-Prozess (`factory/api/main.mjs`). Er fuehrt
Jobs und Missionen ueber die Runtime (`factory/runtime/`), speichert in
`factory/data/runtime.db` und schreibt Ereignisse mit monotoner Sequenz nach
`factory/data/runtime-events.jsonl`. Die alte `factory/data/factory.db` hat
ein anderes Schema und wird nicht gelesen. Es gibt keinen separaten
Tool-Server und keine Session-/Board-Endpunkte mehr.

## Start

```bash
npm run build:ui     # baut factory/app nach factory/ui-dist (gitignored)
npm start            # node factory/api/main.mjs, Adresse aus factory/config.json
```

`factory/config.json` liefert `host` (`127.0.0.1`) und `port` (7717), dazu
`maxSteps`, `autonomy: 2` und Budgets. Geloggt wird nur die Adresse, nie ein
Schluessel. Laufzeitdaten in `factory/data/`, Agenten-Workspace unter
`FACTORY_WORKSPACE` (Default `factory/workspaces/default`).

Die optionale Browser-Abnahme `npm run e2e:browser` startet je einen lokalen
Testserver mit Token und Fake-LLM (Port 0, In-Memory-Store); sie braucht
installiertes Chromium (`node_modules/.bin/playwright install chromium`) und
laeuft ohne Browser ehrlich rot (kein Skip).

## Zugriff und Auth-Wand

- Ohne gesetztes `FACTORY_AUTH_TOKEN` ist die API auf Loopback
  (`127.x`, `localhost`, `::1`) frei.
- Ist `FACTORY_AUTH_TOKEN` gesetzt oder bindet `host` nicht auf Loopback,
  gilt die Wand fuer jede `/api`-Route ausser `GET /api/health`.
- Ein exponierter Host ohne Token startet gar nicht erst.
- Token nur als Header senden: `Authorization: Bearer <token>` oder
  `x-factory-token`; ein Query-Token wird abgelehnt. Die UI liest `?token=`
  aus der Adresszeile und schickt es danach als Header; die URL wird derzeit
  nicht bereinigt (`?token=` bleibt offen).
- Statische Dateien der UI (`/`, `/assets/...`) sind ohne Token ladbar, damit
  die Oberflaeche starten kann; sie enthalten keine Geheimnisse.

## Routen (Stand der Runtime)

| Methode und Pfad | Zweck |
|---|---|
| `GET /api/health` | Lebenszeichen, immer frei |
| `GET /api/snapshot` | `lastSeq`, Jobs, Deliverables, Fortschritt, `missions` (Mission-View-Liste, von der UI im Tab Missionen genutzt) |
| `GET /api/jobs`, `POST /api/jobs` | Jobs lesen / einreihen (`{role, goal, missionId?, stage?}`) |
| `GET /api/jobs/:id`, `GET /api/jobs/:id/deliverable` | Job-Detail / Deliverable des Jobs |
| `GET /api/missions`, `POST /api/missions` | Missionen lesen / starten (`{goal}`: String, getrimmt, 1–4000 Zeichen, nur dieses Feld; 201 `{mission}`, Tick als Mikrotask) |
| `GET /api/missions/:id` | Mission-Detail; unbekannte oder fremde ID 404 `mission_missing` |
| `GET /api/deliverables` | alle Deliverables (mit `jobId`) |
| `POST /api/deliverables/:id/apply` | Deliverable in das getrennte Ziel (`FACTORY_APPLY_DIR`) anwenden |
| `GET /api/skills`, `GET /api/agents` | Skill-Bibliothek / Rollen-Fortschritt |
| `GET /api/events?after=N` | Ereignisse als Liste |
| `GET /api/events/stream?after=N` | SSE: Replay, Live-Teil, Ping alle 15 s; `after` groesser als `lastSeq` ergibt 400 |

Fehler kommen als `{ error, code }`: 400 `bad_request` fuer fehlende oder
ungueltige Felder (z. B. Missionseingaben); Jobs melden unbekannte Rolle als
400 `unknown_role` und unbekannte Stufe als 400 `unknown_stage`; 401
`unauthorized` ohne Token, 404 `not_found` fuer Unbekanntes (Mission:
`mission_missing`), 405 `method_not_allowed` mit `allow`, 409 bei
fehlgeschlagener Anwendung oder `mission_exists`, 413 `payload_too_large` bei
Body ueber 1 MB.
`POST /api/jobs` und `POST /api/missions` starten den Tick als Mikrotask;
die Runtime arbeitet die Queue sequenziell ab. `POST /api/missions` startet
eine Mission nicht blockierend: Der Body ist `{ goal }` (getrimmter String,
1–4000 Zeichen, nur Feld `goal`; sonst 400 `bad_request`), die Antwort 201
`{ mission }` enthaelt `id`, `goal`, `stageIndex`, `stage`, `state`,
`jobIds`, `createdAt` und `updatedAt` und kommt vor dem Hintergrund-Tick.
`GET /api/missions` und `GET /api/missions/:id` lesen Missionen;
`GET /api/snapshot` liefert sie als `missions`. Die bestehende Auth-Wand
schuetzt alle `/api/missions*`-Routen automatisch (ohne Token 401); es gibt
keine Owner- oder Mandantentrennung. Missionen erzeugen keine eigenen
`mission.*`-Events: `createRuntime().submitMission({goal})` legt die Mission
an, der erste Stufen-Job loggt `job.assigned`, und die Runtime fuehrt sie
ueber die sieben Stufen (`plan` → `plan-review` → `implement` →
`adversarial-review` → `harden` → `final-gate` → `push`). Die UI zeigt
Missionen im Tab **Missionen** (`factory/app/MissionsView.jsx` +
`client/missions.mjs`): Liste aus `snapshot.missions` mit Zustand, Stufe
und echten Job-Referenzen, Start ueber `POST /api/missions` (`{ goal }`,
1–4000 Zeichen), ehrliche Fehler-/Auth-Meldungen (400/401/409/413/500/
Netzwerk, kein Erfolgstext bei Fehler). `job.assigned` loest ueber die
separate Konstante `MISSION_REFRESH_EVENTS` in `needsSnapshotRefresh`
einen Snapshot-Abgleich aus; nach erfolgreichem POST laedt die App einmal
den Snapshot. Kein Polling, keine `mission.*`-Events. Der Ereigniskatalog
(`factory/core/events.mjs`) hat 13 echte Typen; tote Typen sind entfernt.
Die Browser-Abnahme ist real belegt: `npm run e2e:browser`
(`devtools/e2e/*.mjs`, Headless-Chromium mit Fake-LLM gegen lokalen Server
auf Port 0) prueft Missions-UI (Start, `job.assigned`-Refresh ohne Reload,
Reload-Persistenz; beobachtet bis Stufe 2/7), Fehlerfaelle (ungueltige
Eingabe, 401, 409 mit injiziertem `mission_exists` im E2E-Setup) und
Beute/Anwenden inklusive Zieldatei; Exit 0, 0 unerwartete Konsole-/
Pageerrors, 7 Screenshots gitignored unter
`.freebuff/context/browser-*.png`. Kein echter Provider-Lauf, keine
Owner-/Mandantentrennung; `?token=`-Bereinigung bleibt offen.

## Keys und Anbieter

- Eine Lookup-Logik (`factory/core/keys.mjs`): `FACTORY_KEYS_FILE` →
  `factory/keys.env` → `factory/.env` → Root-`.env` → Default
  `factory/keys.env`. Prozess-Umgebungsvariablen schlagen die Datei, jede
  Abfrage liest frisch.
- Format: Kommentare (#), Leerzeilen, schlichte `NAME=wert`-Zeilen, `export
  NAME=wert`, Quotes, Komma-Listen, BOM/CRLF, Zeilenfortsetzung mit `\` und
  Inline-Kommentare (nur mit Leerzeichen vor #) werden gelesen; explizite
  Zeilen sind streng und haben Vorrang. Freitext-Notizen werden tolerant auf
  bekannte Schluessel-Praefixe durchsucht (`DUMP_PREFIXES`, mind. 12 Zeichen,
  max. 10 pro Pool).
- Vorlage: `factory/keys.example`. Keys- und `.env`-Dateien nie lesen,
  ausgeben, loggen oder committen; nach aussen gehen nur Metadaten (Name,
  Quelle, Anzahl) ueber die Keys-Logik, nicht ueber die API.
- Anbieterwahl: `factory/providers/index.json`, Overrides `FACTORY_PROVIDER`
  und `FACTORY_MODEL`. Der erste Anbieter mit Key gewinnt; Anbieter ohne
  `keyEnv` sind lokal. Alle nicht-leeren Keys aller `keyEnv`-Slots werden in
  Reihenfolge als Kandidaten genutzt; bei HTTP 401/403/429/5xx rotiert der Turn
  zum naechsten Kandidaten, sichtbar ueber `provider.resolved` und
  `result.provider`/`result.attempts` (nur Slot-Namen, nie Key-Werte).
  Anbieter mit `retired: true` sind nicht waehlbar: Default ueberspringt sie,
  eine explizite Anfrage endet als `no_pool_model` (kein stiller Ersatz).

## Arbeitsregeln

1. **Werkzeuge.** Der Turn kennt `list_files`, `read_file`, `write_file`
   (`factory/runtime/tools.mjs`); geschrieben wird nur im Agenten-Workspace.
   `factory/core/paths.mjs` sperrt `.git`, `.githooks`, `.env*`, `keys.env`
   und `factory/secrets` gegen Schreiben; Pfadfehler gehen als Fehlertext an
   das Modell.
2. **Ergebnisvertrag.** Am Ende jedes Turns steht genau ein JSON-Objekt mit
   `role`, `status`, `summary`, `evidence` und `board {state, summary,
   openTasks, knownIssues, checked, handoff}`. Status: `complete`,
   `complete_with_warnings`, `partial` (mit `missingInput`), `blocked` (mit
   `blockedReason`), `invalid_input`/`invalid_output` (mit `reason`). Rollen
   `orchestrator` braucht `scope` und `acceptance`, `crosscheck`/`evil-twin`
   brauchen `verdict` und `findings`, `editor` `tests` und `changeReasons`.
3. **Autonomie ohne Freigabeschleuse.** Kein Job wartet auf eine
   menschliche Freigabe. Offene oder vertragsgescheiterte Laeufe werden
   hoechstens bis Generation 3 fortgesetzt (`exit 95/96`). Der Loop-Guard
   (`factory/runtime/loop-guard.mjs`) stoppt frueher, wenn zwei Generationen
   dieselbe normalisierte `result.errors`-Signatur oder dieselbe sortierte
   `board.openTasks`-Liste tragen: keine weitere Generation, Markierung
   `result.loopGuard` im bestehenden Ergebnis-JSON, kein neues Event/Schema.
   Eine auf `failed` gesetzte Mission hinterlaesst keine queued
   Waisen-Fortsetzung; `partial` behaelt den Deckel 3.
4. **Eine Skill-Engine.** Rollen und `factory/skill/**/*.md` speisen dieselbe
   Engine (`factory/skills/`); der Matcher waehlt hoechstens drei Skills,
   XP/Level haengen an derselben Skill-ID.
5. **Ereignisse sind Beleg.** `job.assigned`, `job.started`, `provider.resolved`,
   `job.completed`, `job.waiting`, `job.blocked`, `job.failed`, `delivery.created`,
   `delivery.applied`, `skill.activated`, `skill.learned`, `skill.upgraded`,
   `progression.level_up` mit monotoner `seq`. Der Katalog umfasst genau diese
   13 Typen; tote Typen (`message.delivered`, `message.answered`, `skill.fused`)
   sind entfernt. Details stehen im Job oder Deliverable, nicht im Ereignis.
6. **Keine Secrets.** Schluessel nur serverseitig im Authorization-Header
   des Anbieter-Calls; Fehlermeldungen redigieren den Key. Werte nie in
   Prompts, Events, Deliverables oder Logs schreiben.

## Ausgabe lesen

Exit-Codes (`factory/core/status.mjs`): `0` ok, `3` kein nutzbarer Key,
`88` kein Ergebnis, `89` ungueltige Anfrage, `90` Anbieter nicht verfuegbar,
`91` Key abgelehnt, `92` vor Start blockiert, `93` Kontextueberlauf,
`94` Route erschoepft, `95` Vertrag ungueltig, `96` offen (`partial`/
`blocked`), `97` Rolle unbekannt, `98` abgebrochen, `99` Laufzeitfehler.
Details: `GET /api/jobs/<id>` liefert Job mit `state`, `exit`, `result`,
`deliverable`.
