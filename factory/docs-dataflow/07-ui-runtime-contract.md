# 07 — UI-Runtime-Vertrag

Verbindliche Schnittstelle zwischen `factory/ui/` (Eigentümer: UI-Workstream)
und der Runtime. Die Runtime ändert diesen Vertrag nur mit Änderung dieses
Dokuments; `factory/test/ui-runtime-contract.mjs` prüft, dass jede hier
genannte Route im Server existiert.

## 1. Auth

- Jede Route unter `/api/` außer `/api/health` und
  `/api/github/oauth/callback` verlangt den Daemon-Token
  (`Authorization: Bearer <token>` oder `?token=`), geprüft in `server.mjs`.
- Fehlt der Token: `401` mit `{ error, code: 'unauthorized' }`.
- Schreibende Routen prüfen zusätzlich den Origin (`requireSameOrigin`) und
  antworten bei fremdem Origin mit `403`.

## 2. Endpunkte

Antworten sind JSON. Fehler haben immer `{ error: string, code?: string }` und
einen der Status `400/401/403/404/409/422/500`.

| Methode | Pfad | Antwort (Kurzform) |
| --- | --- | --- |
| GET | `/api/health` | `{ ok, pid, port, db, source }` — ohne Auth |
| GET | `/api/status` | `{ runtime, jobs, queue, routing, sessions }` |
| GET | `/api/runs` | `{ runs: [...] }` |
| GET | `/api/workspaces` | `{ workspaces: [...] }` |
| GET | `/api/routing` | Routing-Snapshot (Abschnitt 4) |
| GET | `/api/model-scores` | `{ scores: [...] }` |
| GET | `/api/capabilities` | `{ capabilities: [...] }` |
| POST | `/api/capabilities/refresh` | aktualisierte Capability |
| GET | `/api/trace` | `{ events: [...] }`, `?since=&limit=` |
| GET | `/api/events` | SSE, Abschnitt 3 |
| GET | `/api/sessions` | `{ sessions: [...] }` |
| POST | `/api/sessions` | `201 { session }` |
| GET | `/api/agents` | `{ agents: [...] }` |
| POST | `/api/agents` | `201 { agent }` |
| GET | `/api/roles` | `{ roles: [...] }` |
| POST | `/api/roles` | `201 { role }` |
| GET | `/api/board` | `{ board }` |
| POST | `/api/board` | `{ board }` |
| GET | `/api/identities` | `{ identities: [...] }` |
| GET | `/api/permissions` | `{ permissions: [...] }` |
| GET | `/api/reasoning` | `{ reasoning: [...] }` |
| GET | `/api/contract-requests` | `{ requests: [...] }` |
| POST | `/api/jobs` | `201 { job }` |
| GET | `/api/jobs/:id` | `{ job }`, `404` bei unbekannter ID |
| GET | `/api/escalations` | `{ escalations: [...] }` |
| GET | `/api/missions` | `{ missions: [...] }` |
| POST | `/api/missions` | `201 { mission }` |
| GET | `/api/releases` | `{ releases: [...] }` |
| POST | `/api/releases/prepare` | `{ release }` |
| GET | `/api/guild` | `{ guild }` |
| GET | `/api/progression` | `{ progression }` |
| GET | `/api/skills/activations` | `{ activations: [...] }` |
| GET | `/api/patches` | `{ patches: [...] }` |
| POST | `/api/intake/preview` | `{ preview }` |
| POST | `/api/intake` | `201 { job }` |

## 3. Ereignisstrom (SSE)

`GET /api/events` liefert `text/event-stream`.

- **Wiedereinstieg:** der Client schickt `Last-Event-ID: <seq>` (oder
  `?since=<seq>`). Der Server beginnt bei `max(0, header, query)`. Beide werden
  zusammengeführt, der größere Wert gewinnt.
- **`id`** ist die Event-`seq` aus der `events`-Tabelle. Sie ist monoton und
  überlebt Neustarts; der Client speichert die zuletzt gesehene `id`.
- **Lücke:** liefert der Puffer die angeforderte `since` nicht mehr (Retention),
  beginnt der Strom beim ältesten vorhandenen Event. Der Client erkennt das an
  einer `id`, die größer ist als `since + 1`, und muss den Zustand über
  `GET /api/status` und `GET /api/jobs/:id` neu laden, statt Events zu raten.
- **Doppelte Events:** möglich (Reconnect während eines Schreibvorgangs). Der
  Client muss anhand von `id` deduplizieren; die Runtime garantiert
  At-least-once, nicht exactly-once.

## 4. Routing-Snapshot

`GET /api/routing` liefert je Provider/Key:

```json
{
  "phase": "learning|stable|braked",
  "brakeRpm": null,
  "safeRpm": 5,
  "margin": 3,
  "peakRpm": 12,
  "samples": 0,
  "calibrations": 0,
  "confidence": 0,
  "lastStatus": null,
  "lastObservedAt": null,
  "nextProbeAt": null
}
```

- `brakeRpm` ist der beobachtete 429-Punkt, `safeRpm` der daraus abgeleitete
  Deckel (`brakeRpm - margin`), `confidence` die Reife der Kalibrierung.
- Eine Bremse gilt erst nach **zwei** 429 im Fenster (`BRAKE_CONFIRM_MS`,
  30 s); ein einzelner 429 ist ein Verdacht und drosselt nur vorübergehend.
  Nach `BRAKE_DECAY_MS` (10 min) ohne 429 rückt `brakeRpm` eine Stufe die
  halbe Reststrecke zum Provider-Deckel hoch — der Key erholt sich also
  wieder, wenn das Limit steigt.
- `nextProbeAt` ist die früheste Zeit für die nächste Peak-Probe; der Router
  liest den Wert vor jedem Probe-Schritt.
- `phase` ist abgeleitet, kein gespeicherter Zustand.
- Die UI darf `safeRpm` anzeigen, aber nicht selbst als Limit verwenden.

## 5. Job-Zustände

- Flüssig: `queued`, `running`, `waiting`.
- Terminal: `complete` (Exit 0), `complete_with_errors` (95/96),
  `failed` (3/90), `cancelled` (98).
- `GET /api/jobs/:id` liefert `state`, `status`, `exit`, `error`, `provider`,
  `model`. Ein terminaler Job ändert sich nicht mehr; ein `waiting`-Job kann
  durch ein Kind geweckt werden.
- Ungültige Übergänge lehnt die Runtime mit `409` und `code: 'conflict'` ab
  (`transitions.mjs`).

## 6. Aktualisierung im UI

1. Beim Start: `GET /api/status`, `GET /api/routing`, `GET /api/sessions`.
2. Danach `GET /api/events` mit der zuletzt gespeicherten `id`.
3. Bei Lücke oder Reconnect ohne `id`: Vollrefresh über Schritt 1.
4. Job-Details nur über `GET /api/jobs/:id` nachziehen, wenn ein Event sie
   nennt — kein Polling je Job.

## 7. Grenzen

- Kein WebSocket, kein GraphQL, kein Schreibzugriff auf `events`.
- Die UI liest `factory/ui/cast.js` selbst; die Runtime liefert nur
  `GET /api/identities` als Sicht.
