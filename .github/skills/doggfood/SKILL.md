---
name: doggfood
description: 'Ergänzt den deutschen Dogfooder-Agenten um die Web-Suche-Ebene. Zwei Arbeitsteile: (A) LLM-Slop-Erkennung — AI-erzeugte Halluzinationen, Boilerplate und erfundene APIs im Repository auffinden; (B) Web-Suche-Verifikation — technische Behauptungen (API-Signaturen, Fehlercodes, Library-Verhalten, Versionskompatibilität) gegen autoritative Quellen (offizielle Doku, primärer Quellcode, Changelogs) prüfen. USE FOR: LLM Slop finden, AI-halluzinierte Doku/Code entlarven, "ist diese API/Fehlermeldung/Beschreibung echt?", Behauptung per Web-Suche verifizieren, Repo-Audit mit externem Beleg, Dogfooding bei Webzugang. NOT FOR: reines lokales Refactoring oder Tests — dafür der Dogfooder-Agent allein.'
argument-hint: "Pfad, Datei, Behauptung oder 'Slop-Scan' für den Workspace; z. B. 'Verifiziere die 409-Semantik in routes.mjs' oder 'Slop-Scan factory/lib'"
user-invocable: true
---

# Doggfood — LLM-Slop-Erkennung und Web-Suche

Dieser Skill ergänzt den deutschen **Dogfooder-Agenten** (`.github/agents/Dogfooder.agent.md`)
um die fehlende externe-Evidenz-Ebene. Der Agent beherrscht das Repository: Audit, Reparatur,
Validierung, UI-Grading. Er hat aber **kein Web**. Dieser Skill liefert:

1. **Slop-Scan (lokal):** Muster für AI-erzeugte Inhalte — halluzinierte APIs, Boilerplate-
   Kommentare, erfundene Fehlercodes, Plazhalter im Produktivpfad.
2. **Web-Suche (extern):** Verifikationstechnik für jede technische Behauptung, die der Agent
   im Repo findet oder selbst erzeugt — gegengeprüft gegen autoritative Quellen.

Ergebnis ist eine **Evidenztabelle** (Bestätigung / Widerspruch / unverifiziert, mit URL +
Datum), die der Dogfooder-Agent in seinen P0–P3-Befund übernimmt.

## Wann welcher Teil

| Anfrage des Users | Ausführen |
|---|---|
| "Slop-Scan", "AI-Schrott finden", "halluzinierte APIs" | Teil A |
| "Verifiziere …", "ist das echt?", "stimmt diese API/Doku?" | Teil B |
| "Dogfood mit Web-Beweis" / Agent findet im Audit eine Behauptung, die extern stützt wird | A + B |

Teil A ist immer schnell und lokal. Teil B erst ausführen, wenn Behauptungen mit
Produktrisiko vorliegen (falscher Fehlercode → falsche Retry-Logik; falsche API → Build-Breaker).

## Teil A: LLM-Slop-Erkennung (lokal)

Slop = plausibel wirkender, aber nicht verifizierter oder erfundener Inhalt. Prüfen in dieser
Reihenfolge, weil jede Stufe die nächste eingrenzt:

1. **Erfundene Referenzen** (schlimmste Sorte): Imports, Aufrufe, Fehlercodes, CLI-Flags,
   Konfigurationstasten, die in der Library/Doku **nicht existieren**.
   - Grep nach importierten Symbolen und aufrufenden Member-Zugriffen, dann per
     `grep_search` / Pylance-LSP oder Paket-Quellcode prüfen, ob es die gibt.
   - Nicht im Repo: `grep -rn "Symbol" node_modules/<pkg>` oder Quellcode der Library.
   - Jede erfundene Referenz = **P1-Befund** für den Dogfooder-Agenten.
2. **Boilerplate-Muster** (erkennt AI-Text ohne externe Quelle):
   ```
   # häufige Slop-Signale in Kommentaren/Doku (case-insensitive):
   - "Note:", "it's important to", "It is important to"
   - "Note that", "It should be noted", "It is worth noting"
   - "I hope this helps", "Let me explain", "as an AI"
   - "robust and scalable", "seamless(ly)", "leverage[s]", "delve(s)? (into)"
   - "furthermore," am Satzanfang in Code-Kommentaren
   - Em-dash-Dichte: 3+ "—" in einem einzigen Kommentar
   - Docstrings, die nur die Signatur in Prosa wiederholen
   - "TODO: implement" neben plausibel aussehendem Platzhaltercode
   ```
   - Grep über den Zielbereich: `grep -rniE "(pattern)" <pfad>`.
   - **Wichtig:** Muster allein beweisen nichts. Jedes Treffer-Datei-Prüfen:
     Ist der Inhalt inhaltlich falsch oder nur stilistisch verdächtig? Stil allein ist
     Information, Falschangabe ist Befund.
3. **Inkonsistenz-Muster**: Doku/README behauptet X, Code tut Y (z. B. README nennt einen
   Parameter, den die Funktion nicht hat; CHANGELOG-Abschnitt beschreibt ein Feature, das
   es im Code nicht gibt). Grep beide Seiten, vergleichen.

Ergebnis Teil A: Liste `[Datei, Zeile, Muster, inhaltlich falsch? (ja/nein), P-Level]`.

## Teil B: Web-Suche-Verifikation (extern)

**Grundregel:** Eine Behauptung gilt nur dann als verifiziert, wenn mindestens **eine**
autoritative Quelle sie stützt. Autoritative Quelle = (1) offizielle Dokumentation des
Anbieters, (2) primärer Quellcode (GitHub), (3) Changelog/Release-Notes des Anbieters.
Blogs und Foren liefern nur Hinweise, wo (1)-(3) zu finden sind — nie als Endbeleg.

### Versionspinnung (vor jeder Suche)

Eine Behauptung ist immer **versionsabhängig**. Zuerst die im Projekt tatsächlich
genutzte Version ermitteln (Lockfile, `package.json`, `pyproject.toml`, `go.mod`,
Import-Pfad), dann die Suche auf diese Version zuschneiden. Eine API, die in `latest`
stimmt, ist kein Beleg für die gepinnte Version.

### Suchprotokoll (pro Behauptung)

1. **Behauptung exakt formulieren:** Was genau wird behauptet? (Signatur, Fehlercode,
   Semantik, Kompatibilität). Quelle im Repo (Datei + Zeile).
2. **Query bauen:** `<Library> <Symbol> <Aspekt> <Version>` + `site:docs.<anbieter>` bzw.
   `<Library> <Symbol> source site:github.com`. Zwei unabhängige Query-Perspektiven.
3. **Quellen öffnen und vergleichen:** Exakte Signatur/Semantik lesen, nicht nur dass
   "es ähnelt". Diff gegen die Behauptung.
4. **Status vergeben:**
   - `BESTÄTIGT` — Quelle stimmt exakt überein (URL + Zugriffsdatum + Version).
   - `WIDERSPRUCH` — Quelle widerlegt die Behauptung (URL + was stimmt). → **P0/P1-Befund**.
   - `UNVERIFIZIERT` — keine autoritative Quelle auffindbar. → **P2-Befund**, nie als
     Wahrheit behandeln.
5. **Evidenz eintragen** (Evidenztabelle unten).

### Verbote

- Niemals behaupten, eine Web-Suche durchgeführt zu haben, wenn sie nicht stattfand.
- Keine URL zitieren, die nicht tatsächlich geöffnet/gelesen wurde.
- Nie ein `WIDERSPRUCH`-Ergebnis durch einen zweiten Blog-Beleg neutralisieren —
  primäre Quellen entscheiden, nicht die Anzahl Sekundärquellen.
- Bei fehlendem Webzugang: alle Befunde als `UNVERIFIZIERT` kennzeichnen und den
  Dogfooder-Agenten informieren, dass externe Evidenz fehlt.

## Evidenztabelle (Ausgabeformat)

Jede Verifikation landet in dieser Tabelle, die der Agent in seinen Abschlussbericht
(§ 9, Abschnitt "Gefundene Probleme") übernimmt:

| Behauptung | Quelle im Repo | Version | Status | Beleg-URL | Zugriffsdatum | P-Level |
|---|---|---|---|---|---|---|
| MCP-Sperre für Patches ist `factory_patches` mit `action: "apply"` ohne `FACTORY_PATCH_MCP_APPLY=1`; `dispatch_jobs` ist ein Delegationswerkzeug und keine Patch-Sperre | `factory/mcp.mjs:193-194,338-343` (Guard Zeile 341); `factory/lib/tools/defs.mjs:365`; `factory/lib/tools.mjs:152`; `factory/lib/dispatch.mjs:35` | n/a (eigener Daemon) | BESTÄTIGT | Lokale Code-Prüfung; Schema und Guard-Text in `factory/test/mcp-schemas.mjs:134-137` | 2026-12-15 | — |
| Auf geschlossener/archivierter Session liefern `POST /api/sessions/:id/swarm` und `POST /api/missions` HTTP 409 (`session_closed`); `POST /api/jobs` und `POST /api/intake` liefern HTTP 400 (`bad_request`) | `factory/lib/swarm-service.mjs:16-21`; `factory/lib/mission.mjs:249-253`; `factory/server/routes/flow.mjs:48-67,235-241`; `factory/server/routes/agents.mjs:192-206`; `factory/lib/http.mjs:57,64` | v0.0.1-alpha | BESTÄTIGT | `factory/test/session-api.mjs:330,337,357,363,369,376`; `factory/test/job-input.mjs` (Job-Eingang 400 bei Formatfehlern) | 2026-12-15 | — |
| `POST /api/sessions/:id/archive` liefert HTTP 409 (`conflict`) nur bei aktiven Aufträgen; auf einer bereits archivierten Session ohne aktive Aufträge liefert sie HTTP 200 | `factory/server/routes/flow.mjs:179-183`; `factory/lib/session/lifecycle.mjs:124-152` (Guard 130-138, Rückgabe 144); `factory/lib/http.mjs:64` | v0.0.1-alpha | BESTÄTIGT | Lokale Code-Prüfung; `factory/test/session-lifecycle.mjs:52-56` (aktive Aufträge blockieren), `factory/test/session-api.mjs:386-388` (Archiv-Route) | 2026-12-15 | — |
| Der Skill verweist auf den Agenten unter `.github/agents/Dogfooder.agent.md` | `.github/skills/doggfood/SKILL.md:10`; Datei `.github/agents/Dogfooder.agent.md` | n/a | BESTÄTIGT | Lokale Existenzprüfung der Datei | 2026-12-15 | — |

## Beispielauftrag

User: *"Verifiziere die 409-Semantik im Server und mach einen Slop-Scan über factory/lib."*

1. Slop-Scan `factory/lib`: Grep der Muster aus Teil A → Trefferliste.
2. Pro inhaltlich falsch markiertem Treffer: Web-Suche-Verifikation (Teil B) mit
   Versionspinnung aus `package.json`.
3. Evidenztabelle ausfüllen.
4. P-Level je Befund. Ergebnis an den Dogfooder-Agenten übergeben (oder direkt
   in dessen Abschlussbericht integrieren).

## Grenzfälle

- **Eigener Code (kein externes Framework):** Teil B entfällt — die Autoritative Quelle ist
  der Quellcode selbst, nicht das Web. Hier gilt: Test- und Belegpflicht, nicht Web-Suche.
- **Proprietäre/interne APIs:** Web-Suche liefert nichts. Status `UNVERIFIZIERT` +
  Hinweis, dass die Evidenz nur intern (Doku, API-Schema) geprüft werden kann.
- **Zeitkritisch:** Bei P0-Befunden nicht auf Teil A warten — direkt Teil B für die
  kritische Behauptung, Rest danach.
