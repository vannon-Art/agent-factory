# FACTORY

<p align="center"><img src="docs/banners/hero.webp" alt="Agent Factory: Roboter arbeiten in einer warm beleuchteten Werkstatt zwischen Servern, Pflanzen und Hologrammen" width="100%"></p>

<p align="center">
  <strong>Ein Auftrag rein. Belege raus. Dazwischen: sieben Auftritte.</strong><br>
  <sub>Eine lokale Agenten-Runtime mit einer Skill-Engine, dauerhafter Historie, Modell-Routing und einem Leitstand, der den laufenden Betrieb ehrlich zeigt.</sub>
</p>

<p align="center">
  <img src="docs/stickers/vannon.png" alt="Vannon, der Betreiber" width="120">
  <img src="docs/stickers/shinon.png" alt="Shinon, die Orchestratorin" width="120">
  <img src="docs/stickers/lhytaria.png" alt="Lhytaria, die Edit-Expertin" width="120">
  <img src="docs/stickers/lillith.png" alt="Lillith, der Einwand" width="120">
  <img src="docs/stickers/jenova.png" alt="Jenova, die Gegenprobe" width="120">
</p>

<details>
<summary><strong>Kapitel 00 · Ein ganz normaler Morgen in der Stadt</strong></summary>

<p align="center"><img src="docs/story/agent-factory-city.webp" alt="Cozy Anime-Stadt bei Sonnenuntergang mit einer kleinen FACTORY-Werkstatt im lebendigen Stadtviertel" width="78%"></p>

> Über den Dächern läuft die nächste große Zukunftsvision. Ein freundlicher Roboter verspricht, dass bald alles von selbst funktioniert.
>
> Zwei Straßen weiter ist die FACTORY-Werkstatt schon geöffnet.
>
> „Die KI macht jetzt alles?“
>
> „Bestimmt. Was genau soll sie machen?“
>
> Der Orchestrator klappt den Auftrag auf. Die Katze bleibt liegen. Der Arbeitstag beginnt.

</details>

> [!IMPORTANT]
> **FACTORY ist eine lokale Laufzeit für koordinierte Agentenarbeit.** Ein Auftrag wird angenommen, ausgeführt, gegen einen Vertrag geprüft und mit Deliverable, Events und Lernspuren belegt. Werkzeugrechte, Job-Zustände, Contracts, Nachrichten und Evidenz gehören der Runtime, nicht dem Prompt.
>
> Standardadresse: `http://127.0.0.1:7717` · Persistenz: SQLite (Schema v4) + Event-Log · Bedienung: Web-Leitstand und HTTP-API.
>
> **Dieses README ist die Bühne, nicht das Handbuch.** Der geprüfte Ist-Stand, die Lücken und die Backlog-Reihenfolge stehen in der [Discovery-Baseline](docs/discovery/PHASE1_BERICHT.md), die Mechanik in der [Architektur](docs/ARCHITEKTUR.md), die Gates im [Testgate](docs/TESTGATE.md). Einstieg für alle Agenten: [AGENTS.md](AGENTS.md).

## Die Bühne

Bilder aus dem laufenden Leitstand der Code-Baseline `5e6951a`, aufgenommen am 18.12.2026 in 1440×900 und 390×844 gegen die lokale Preview-URL. Keine Retusche: Die Werte kommen aus dem lokalen Preview-Seed des Default-Workspace (3 Jobs, 1 Mission, 1 Thread, 19 Events, 2 Prompt-/2 Skill-Blöcke — echte Zeilen aus SQLite und `events.jsonl`, nicht in der UI hartkodiert; Seed-Hinweis in [docs/screenshots/discovery/README.md](docs/screenshots/discovery/README.md)).

![Leitstand 1440: TopBar-KPIs, fünf Tabs der damaligen Baseline, Bühne mit fünf Figuren und Ereignisstrom](docs/screenshots/discovery/01-leitstand-1440.png)
*Der Leitstand (Aufnahme der Baseline `5e6951a`): KPIs, fünf Tabs, die Bühne mit fünf Figuren und der Ereignisstrom mit echten Jobs und Events. Heute trägt der Leitstand acht Tabs.*

![Chat 1440: Thread geöffnet, zwei echte Nachrichten, Lhytaria spricht](docs/screenshots/discovery/02-chat-1440.png)
*Der Chat: zwei echte Nachrichten, die Bühnenblase spricht mit Lhytaria. Der Job-Bezug jeder Nachricht ist an dieser Stelle noch nicht sichtbar — ein P0-Backlog-Punkt.*

![Figur-Akte 1440: StageDetail mit Job, Provider, Key-Slot-Name, letzter Nachricht und Skill](docs/screenshots/discovery/03-figur-akte-1440.png)
*Die Akte einer Figur: Job, Provider, Key-Slot-Name (nie der Key), letzte Nachricht, Skill-Level und XP.*

![Missionen 1440: eine Mission auf Stufe 3/7 mit echten Job-Chips](docs/screenshots/discovery/04-missionen-1440.png)
*Die Missionen: Stufe 3/7, echte Job-Chips. Der Fortschritt kommt aus der Runtime, nicht aus einem Fortschrittsbalken-Deko-Skript.*

![Figuren 1440: fünf Figuren-Karten mit ehrlichen XP-Werten](docs/screenshots/discovery/05-figuren-1440.png)
*Die Figuren: Lhytaria hat 30 XP und Skill-Level 2. Die anderen stehen ehrlich bei 0 XP.*

<p align="center">
  <img src="docs/screenshots/discovery/06-mobil-390.png" alt="Mobil 390: KPI-Labels überlappen, Tab-Navigation liegt unterhalb des ersten Viewports" width="42%">
  <img src="docs/screenshots/discovery/07-mobil-chat-390.png" alt="Mobil 390: Chat nach Scroll mit zwei Nachrichten und Composer" width="42%">
</p>

*Mobil 390×844: Der Chat funktioniert, aber KPI-Leiste, Tab-Navigation und StageDetail sind noch nicht alltagstauglich. Genau deshalb steht die UI-Note in der Discovery unter 8,00 und die Korrektur im Backlog.*

## Sieben Auftritte

*Die Mission hat sieben Stufen. Keine wird übersprungen — und die letzte ist heute noch ein Versprechen.*

**Auftritt eins — die Planung.** Der Orchestrator klappt den Auftrag auf: Ziel, Umfang, Abnahmekriterien.

**Auftritt zwei — der Einwand.** Eine zweite Rolle liest mit und sucht Annahmen, Abhängigkeiten und Lücken, bevor Code entsteht.

**Auftritt drei — die Werkbank.** Nur die Rolle `editor` bekommt `write_file`. Wer nur lesen darf, bekommt die Schreibberechtigung nicht einmal angeboten.

**Auftritt vier — die Gegenprobe.** Prüfrollen laufen über ein anderes Pool-Modell als der Ersteller, solange eines verfügbar ist. Behauptungen werden gegen Ergebnisse geprüft.

**Auftritt fünf — die Härtung.** Findings werden bearbeitet und erneut geprüft. Ein Skill-Befund kann `complete` ehrlich auf `complete_with_warnings` herunterstufen.

**Auftritt sechs — die Endabnahme.** Der Vertrag und der Job-Status entscheiden über den Missionszustand. Kein stilles Grün.

**Auftritt sieben — die Übergabe.** Die Stufe `push` nennt sich so, ist aber heute nur die Rolle `publish` mit einem Prompt: **kein Git-Werkzeug, kein Release-Service**. Der letzte Schritt bleibt beim Menschen — und bis dahin ist diese Stufe ehrlich als Lücke markiert.

## Hausordnung in drei Sätzen

*Drei Regeln, die nicht auf einem Plakat stehen, sondern im Code.*

- **Lesen und Schreiben sind getrennte Rechte.** Das Modell fragt. Die Runtime antwortet mit dem Werkzeugkasten: `list_files`, `read_file` — und `write_file` nur für `editor`.
- **Ein Contract ist eine prüfbare Abschlussbedingung.** „Fertig“ ist ein Wort. Status, Felder, Evidenz und Rollenpflichten werden geprüft, bevor ein Job als erledigt gilt.
- **Fehler bleiben Teil der Geschichte.** Eine Fortsetzung ergänzt die Akte über eine neue Generation; der Loop-Guard stoppt, wenn sich derselbe Fehler wiederholt.

Was noch fehlt — Delegation als Job-Baum, Leases, Checkpoints/Cancel/Resume und Crash-Recovery (den Herzschlag `job.tick` gibt es bereits) — steht im [Backlog](docs/discovery/BACKLOG.md).

## Die Besetzung

Fünf Figuren tragen die Fläche, 35 Rollen tragen die Arbeit. Die Figuren sind redaktionelle Perspektiven, keine Runtime-IDs: Was jemand darf, entscheiden Rolle, Werkzeuge und Pfadwächter.

<table>
<tr>
<td align="center" width="20%"><img src="docs/stickers/vannon.png" alt="Vannon, der Betreiber" width="130"></td>
<td align="center" width="20%"><img src="docs/stickers/shinon.png" alt="Shinon, die Orchestratorin" width="130"></td>
<td align="center" width="20%"><img src="docs/stickers/lhytaria.png" alt="Lhytaria, die Edit-Expertin" width="130"></td>
<td align="center" width="20%"><img src="docs/stickers/lillith.png" alt="Lillith, der Einwand" width="130"></td>
<td align="center" width="20%"><img src="docs/stickers/jenova.png" alt="Jenova, die Gegenprobe" width="130"></td>
</tr>
<tr>
<td valign="top"><strong>Vannon</strong> — der Betreiber. Prüft jede Ausnahme, statt sie zu übersehen. <em>„Ein Vertrag ist erst fertig, wenn er ohne Ausrede gilt.“</em></td>
<td valign="top"><strong>Shinon</strong> — die Orchestratorin. Hält die Lage und den nächsten Zug. <em>„Ranglisten sind keine Meinungen. Zeig mir die Messwerte.“</em></td>
<td valign="top"><strong>Lhytaria</strong> — die Edit-Expertin. Schneidet präzise und liest nach, was der Patch wirklich ändert. <em>„Offene Jobs bekommen ein Budget und einen Besitzer.“</em></td>
<td valign="top"><strong>Lillith</strong> — der Einwand. Legt den Widerspruch auf den Tisch und misst, was übrig bleibt. <em>„Sag den Satz. Ich drehe ihn gegen seine eigene Metrik.“</em></td>
<td valign="top"><strong>Jenova</strong> — die Gegenprobe. Glaubt dem Lauf, nicht der plausibleren Spur. <em>„Zwei Aussagen sind noch kein Beweis. Zeig mir den Lauf.“</em></td>
</tr>
</table>

Die PNG-Sticker stammen aus dem Bühnen-Asset-Satz der Runtime (`factory/app/public/assets/agents/`, CC BY 4.0; der gesamte Satz unter `factory/app/public/assets/` umfasst 90 PNG, 3 WOFF2 und 9 WAV). Auf der Bühne tragen fünf Figurenzustände den Betrieb; die 35 Rollen reichen von `orchestrator` bis `git-scout` — viele davon sind heute reine Prompt-Rollen ohne eigene Werkzeuge. Neue Chat-Threads starten seit dem 18.12. fest bei Shinon (`orchestrator`) und kommen ohne Figurenauswahl aus; bestehende Rollen-Threads bleiben lesbar. Der Leitstand führt acht Tabs: Kommando (Chat), Auftraege (Quests), Missionen, Gilde (Hub), Gefaehrten (Figuren), Beute, Werkstatt (Evolution) und Projekte.

## Was die Routine lernt

Nach jedem Projekt- und Chat-Turn wird die zweiphasige Evolutionsroutine eingereiht. **Phase 1** liest ein kompaktes Dossier aus Jobs, Missionen, Threads, Events, Blöcken und Notizen — keine Keys — und formuliert einen Auftrag. **Phase 2** bekommt einen neuen Kontext mit nur diesem Auftrag und dem Inventar, nicht das Dossier, und liefert getrennte Prompt- und Skill-Blöcke sowie Intents. Erst nach vollständiger Validierung wird geschrieben; ein Fehler endet sichtbar als `failed`-Lauf mit Event.

Im laufenden Lauf belegt: `/api/evolution` liefert zwei Läufe, zwei Prompt-Blöcke, zwei Skill-Blöcke, einen Intent und eine Notiz. Die Modellwahl liegt in `runtime_settings` (schlägt Env, dann Auto-Pool). Die Evolution-Ansicht im Tab „Werkstatt“ zeigt Routine-Modellwahl, Läufe, Prompt- und Skill-Bausteine, Intents und Notizen getrennt von der Projektarbeit; die sechs `evolution.*`-Events erscheinen mit Routine-Label im Ereignisstrom. Der Tab „Gilde“ übersetzt echte Factory-Daten in ein Gildenbrett: Stufe, XP, Verbesserungen mit Voraussetzungen, Figurenfortschritt und Beute; freigeschaltet wird über `POST /api/hub/unlock`. Was noch fehlt: Gewichts-Historie, Rollback und ein Ledger, das XP idempotent macht.

## Graph, Chat und der Ereignisstrom

Der Nutzerauftrag ist klar: **alles, was passiert, muss in Chat und Graph nachvollziehbar sein.** Der ehrliche Stand:

- **Chat:** Der Chat ist die zentrale Interaktion und sitzt links (knapp die Hälfte), die Spielbühne rechts (unter 900 px gestapelt). Quests, Missionen, Figuren und Beute sind Bildflächen statt Listen: Figur, Raumkulisse, Etappenpfad, Porträt, Requisite und Credits kommen aus dem echten Asset-Satz (`assetMap`, CC BY 4.0 / SIL OFL, Belege in `THIRD-PARTY.md`). Neue Threads starten bei Shinon ohne Figurenauswahl; die Laufdauer liegt kompakt im Chat. Die Bühne ist standardmäßig breiter und lässt sich mit „Buehne gross“ auf die volle Arbeitsbreite schalten; ein Ebenen-Untermenü filtert den Graphen, Tooltips zeigen Knoten-Kontext beim Überfahren, und darunter liegt die Chronik mit echten Ereignissen als Geschichte. Ein Hauptquest-HUD zeigt Mission, Etappen und Figuren unterwegs. Technische Arbeit (IDs, Exit-Codes, Rohdaten, Dateien, Tests, Patch) bleibt standardmäßig verborgen und erscheint erst über „Arbeit zeigen“. Jede Nachricht trägt ihren Job-Bezug; beendete Jobs zeigen ein klares Signal (fertig, blockiert, unvollständig, gescheitert) und Follow-up-Vorschläge, die nur den Composer füllen. Der Orchestrator liest nur die von der Runtime gebaute Lage (Hierarchie, Struktur, frühere Blocker, Contract-Snapshots), plant Delegationen und legt Contracts als wiederverwendbare Snapshots unter `.factory/contracts/` ab; Prüfrollen lesen den Snapshot zuerst statisch, dann die Codebasis. Was weiter fehlt: eine durchgehende Job-/Loop-Guard-Anzeige in der Figuren-StageDetail für alle Fehlerfälle.
- **SSE:** Der Strom verbindet sich, liefert Replay und Resync bei Sequenzlücken. Beim Laden löst das Replay derzeit mehrere Snapshot-Requests aus; Routine-Ereignisse (`evolution.*`) tragen im Strom ein eigenes Label und werden getrennt von der Projektarbeit geführt.
- **Graph = Bühne:** Die Bühne ist der Graph. Es gibt keinen getrennten Graph-Tab mehr; `GET /api/graph` und `snapshot.graph` liefern die echte Projektion aus Jobs, Missionen, Threads, Rollen und Lieferungen direkt an die Bühne. Rollen sitzen auf festen Ring-Slots, Missionen, Jobs, Threads und Lieferungen auf festen Raster-Slots; bis 18 Innenknoten bleibt die Fläche fest, solange der untere Mittelgang frei ist; sonst oder ab dem 19. Innenknoten wächst sie nach unten, und neue Knoten schieben nichts weg, sondern laufen per Feder vom Elternknoten auf ihren freien Slot. Beim Wechsel des Workspace werden Cues und Feed zurückgesetzt. Kanten zeigen im Ruhezustand nur ihren Zustand: laufend pulsiert langsam, fertig steht still, gescheitert ist dunkelrot. Echte Ereignisse werden zu kurzen Cues (0,7–1,4 s) entlang echter Kanten — ohne Endlosschleifen, ohne Cues ohne Erzeuger; Replays werden gedeckelt. Die WebGL-Schicht zeichnet die Kanten nach Zustand und wird nicht pro Snapshot neu gebaut; ohne WebGL übernimmt SVG/CSS. Fracht-Tags erscheinen am Kabel-Hover. In Leerlaufphasen ohne laufende Jobs erzählt das sichtbar markierte **Pausenlager** kurze Geschichten der Figuren und lässt ein gestricheltes, entsättigtes Ambient-Skript laufen: Ein Bug krabbelt eine echte Kante entlang, ein Porträt stößt 20 px vor, der Bug zerfällt zu Staub, Sprechblasen wandern zwischen Rollen. Beim ersten echten Event blendet das Ambient-Bild in 300 ms aus; `prefers-reduced-motion` friert alles ein. Unter 760 px bleibt die Bühne mit 620 px Mindestbreite lesbar und seitlich wischbar. Reine Unterhaltung, keine erfundenen Events, XP oder Drops; auch keine erfundenen Knoten oder Delegationskanten.

Die Details mit Dateizeilen und Messwerten stehen in der [Funktionslandkarte](docs/discovery/FUNKTIONSKARTE.md) und im [Backlog](docs/discovery/BACKLOG.md).

## FAQ

<p align="center"><img src="docs/banners/faq.jpg" alt="Ein Roboter erklärt an einer Tafel voller Fragezeichen die FACTORY-Grundlagen; eine Katze schläft daneben" width="100%"></p>

### Warum nicht einfach ein Chat oder ein Tool?

Weil ein Chat mit Rollenbeschreibung noch keine Runtime ist. Er vergisst, welche Werkzeuge erlaubt waren, sobald die Unterhaltung lang wird, und er kann „fertig“ sagen, ohne dass irgendwo ein Beleg liegt. FACTORY führt Zustände: Rechte, Contracts, Jobs, Nachrichten, Events und Lernspuren. Wenn du eine Unterhaltung willst, ist ein Chat die bessere Wahl. Wenn du Arbeit mit Zustand, Abnahmebedingung und einer Historie willst, die einen Neustart überlebt, brauchst du diese Runtime.

### Und woher weiß ich, dass das stimmt?

Aus diesem Text gar nicht — Prosa ist kein Beleg. Der Beleg sind die Läufe und Dateien: Der [Testkatalog](docs/TESTKATALOG.md) nennt den automatisch erzeugten Stand, der [Fehlerindex](docs/FEHLERINDEX.md) führt jeden Fehlercode mit Datei und Zeile. Die schnelle Schleife beginnt mit `npm run test:changed`, lokal prüft `npm run gate` die schnelle Linie, vor dem Push fährt `npm run gate:full` alles. Der Test-Runner cached grüne Dateien: lokal im gitignorierten Overlay `tests/.cache/test-cache.local.json`, die versionierte Basis `tests/.cache/test-cache.json` schreibt der CI-Workflow nach einem grünen Gesamtlauf für alle Klone. Nach dem ersten Vollauf läuft nur, was sich an Inhalt, Importkette oder berührten Daten geändert hat. Die [Architektur](docs/ARCHITEKTUR.md) und das [Testgate](docs/TESTGATE.md) halten Pfade und Kommandos fest; der Discovery-Bericht bleibt datierter Schnappschuss. Der Migrationsanker über 1035 Originalpfade ist grün. Was offen ist, steht als P0/P1/P2 im [Backlog](docs/discovery/BACKLOG.md). „Fertig“ bleibt ein Status, der Beweis ist eine andere Datei.

<!-- testkatalog:start -->
Automatisch erzeugt aus Tests, Mutationsmanifesten und Schema. Nicht von Hand aendern.

- Testdateien: 143 (fast: 123, hard: 20)
- Faelle: 1226, Pflichtfaelle: 1198
- Mutation: 62 Manifeste, 944 Mutanten, 116 Scopes
- Produktdateien: 194, erreichbar: 130, begruendet ausgenommen: 64
- Umfang: 194 Produktdateien mit 25126 Zeilen; 188 Werkzeug-/Testdateien mit 32995 Zeilen; 0 Legacy-Ausnahmen
- Details: docs/TESTKATALOG.md und docs/FEHLERINDEX.md
<!-- testkatalog:end -->

<p align="center"><img src="docs/banners/beweis.jpg" alt="Ein Roboter-Inspektor prüft gestempelte Papiere mit der Lupe; Beleg statt Behauptung" width="100%"></p>

### Beim Starten kommt ein Fehler — was mache ich falsch?

Meistens eine der drei langweiligen Sachen: Node ist älter als 24.15, die Abhängigkeiten fehlen, oder Port 7717 ist belegt. Prüfe `node --version`, installiere mit `npm ci`, baue die Oberfläche mit `npm run build:ui` und starte dann `npm start`. Der Daemon liefert `/` erst nach dem UI-Build; vorher antwortet er dort mit 404, die API bleibt erreichbar. Fehlt ein Provider-Key, startet die Runtime trotzdem — sie kann dann nur nichts routen. Die Startbefehle und Grenzen stehen in der [Architektur](docs/ARCHITEKTUR.md); wenn es danach noch klemmt, lies den [Discovery-Bericht](docs/discovery/PHASE1_BERICHT.md).

### Was läuft lokal und was in CI?

Dieselben Skripte, zwei Umgebungen: Windows ist die lokale Arbeitsumgebung, Linux die Cloud. Lokal bist du mit `npm run gate` schnell unterwegs: `test:changed` wählt aus Git-Diff, Importgraph und Mutationsmanifesten nur betroffene Tests, dazu kommen Migration, LOC, Katalog und Fehlerindex; die harten Tests und das Mutations-Gate laufen in CI. Vor dem Push fährt `npm run gate:full` alle Tests, Migration, LOC, Katalog, Fehlerindex und den UI-Build — das volle Mutations-Gate bleibt bewusst CI vorbehalten. Der Runner fährt Dateien parallel über `--jobs` (Worker-Pool). Der Test-Cache liegt versioniert unter `tests/.cache/test-cache.json` (Basis mit Node 24.15.0, Schlüssel nur nach Node-Major und Plattform); lokal schreibt der Runner nur in das gitignorierte Overlay `tests/.cache/test-cache.local.json`, CI schreibt den versionierten Stand. In CI (`.github/workflows/ci.yml`) laufen die schnellen Tests (`npm run test:fast`) auf Ubuntu und Windows, die harten Tests einmal auf Ubuntu, danach das Mutations-Gate als acht Shards mit Aggregat; der Cache-Job committet nur nach komplett grünem Lauf und geprüfter Nachricht. `sammel` und `main` fahren denselben Workflow: `main` bekommt nur freigegebene, grüne Stände aus `sammel` per Merge, also ist grünes `sammel` nach dem Merge auch grünes `main`. Nutzerentscheidung 20.12.2026: Bis die Migration abgeschlossen ist, bleibt `main` bewusst der alte Stand; Release-Merges sind bis dahin zurückgestellt. `.github/workflows/watch.yml` liegt auf `main` und öffnet bei roten Push-Läufen auf `sammel` oder `main` ein Issue; ein späterer grüner Lauf schließt es wieder. Browser- und E2E-Tests werden manuell in eigenen Umgebungsmöglichkeiten ausgeführt; dafür gibt es keine vordefinierten Skripte, und der Scope richtet sich auf die aktuelle Arbeit. Die aktuellen Zahlen stehen im Katalog-Marker oben und werden von `npm run docs:write` erzeugt, nicht von Hand gezählt.

### Kann ich das im Team betreiben?

Nicht als geteilten Dienst. SQLite und Daemon sind für einen lokalen Betreiber ausgelegt, nicht als Mehrbenutzer-Datenbank. Anmeldung, Mehrbenutzerbetrieb und Hosting liegen ausdrücklich außerhalb des Scopes. Bis dahin gilt: ein Rechner, ein Betreiber, ein Leitstand — Loopback `127.0.0.1`.

## Starten

Voraussetzung ist **Node.js 24.15 oder neuer** (eingebaute `node:sqlite`-API).

```bash
node --version
npm ci
npm run build:ui
npm start
```

Der Leitstand läuft dann unter **http://127.0.0.1:7717**. Alle lokalen Daten legt der Daemon beim ersten Start in `.factory/` neben dem Code ab: Registry und Stores unter `.factory/data/`, Arbeitsbäume unter `.factory/workspaces/` (im Tab „Projekte“ anlegen, im Explorer öffnen und entfernen; direkt dort abgelegte Ordner erscheinen automatisch als Workspaces, Symlinks werden ignoriert) und Anwendungsziele unter `.factory/targets/`. Den Ort überschreibt `FACTORY_HOME`; `.factory/` ist gitignored und wird nie mitcommittet. Für die Entwicklung mit heißem Reload:

```bash
npm run dev:ui -- --port 3000   # Vite auf http://127.0.0.1:3000, proxyt /api an den Daemon
```

Ohne `--port 3000` startet Vite auf seinem Standardport 5173; der Daemon bleibt unter 7717.

Die API schützt alles außer `/api/health` mit `FACTORY_AUTH_TOKEN` (Bearer oder `x-factory-token`; exponierter Host ohne Token startet nicht). Provider-Keys gehören in `factory/keys.env`, `.env` oder `<FACTORY_HOME>/keys.env` — nie in Git. Vorlage: `factory/keys.example`. Alle Test- und Gate-Kommandos stehen im [Testgate](docs/TESTGATE.md).

<p align="center"><img src="docs/banners/05-start.webp" alt="Kapitel 05: Start und Käfig — Vannon sitzt mit Kopfhörern neben der geöffneten Serverluke, warmes Amberlicht, Kabel, Pflanzen und ein schlafender Kater" width="100%"></p>

## Was FACTORY nicht kann

FACTORY macht Abläufe nachvollziehbar und erzwingt definierte Übergänge. Sie kann nicht jede inhaltliche Behauptung eines Modells automatisch verifizieren — und manches, was das Zielbild verspricht, ist heute noch nicht gebaut.

- **Einzelplatz, Loopback:** kein Mehrbenutzerbetrieb, keine öffentliche Freigabe ohne eigene Härtung.
- **Keine inhaltliche Wahrheit:** ein valider Contract bestätigt Struktur, nicht die Wahrheit jeder Aussage.
- **Keine Provider-Garantie:** Keys, Quoten und Modellverfügbarkeit ändern sich außerhalb der Runtime; ein Live-Provider-Lauf mit echten Keys steht aus.
- **Keine Crash-Atomizität:** lokales Apply rollt gewöhnliche Fehler zurück, nicht jeden Dateisystemzustand; Job und Event sind nicht atomar, und ein Absturz kann einen Job in `running` zurücklassen.
- **Noch nicht gebaut:** Delegations-Job-Baum, Leases/Checkpoints/Cancel/Resume (den Herzschlag `job.tick` gibt es), Crash-Recovery, RPM/TPM/Health-Budgets, Grant-Persistenz, MCP, Release-Service, Gacha/Fusion/Beziehungen. Das Kampf-HUD zeigt Gegnerwellen aus echten Fehlerereignissen (`tests/ui/battle.test.mjs`); ein ausgearbeitetes Battle-System mit eigenen Regeln bleibt Backlog. Die GitHub-Anbindung liest den Repo-Zustand und fährt eine Branch-Pipeline, die auf Knopfdruck offene Änderungen committet und den Branch pusht (jeden Branch, ohne `main`-Schutz); der Merge ins Ziel bleibt beim Menschen, ein Release-Service fehlt. Beschlossen ist, künftig nur den eigenen Factory-Branch zu pushen und den Merge in der App freizugeben. Evolution-Ansicht und Hub (Gildenbrett) sind gebaut; diese Punkte hier sind Backlog, keine Behauptungen.
- **`push` ist kein Push:** Die siebte Missionsstufe nutzt die Rolle `publish` mit Prompt; Git- und Netzbefehle sind dort ausdrücklich verboten.

Die vollständige Liste mit Belegen steht in [BACKLOG.md](docs/discovery/BACKLOG.md). Getroffene Entscheidungen und bewusste Lücken sind gebündelt in [ENTSCHIEDUNGEN.md](docs/ENTSCHIEDUNGEN.md).

<p align="center"><img src="docs/banners/07-grenzen.webp" alt="Kapitel 07: Grenzen — Lillith steht im Regen hinter einer rot glühenden Grenzlinie vor dem verschlossenen Tor, magentafarbenes Gegenlicht" width="100%"></p>

## Lizenz

Der Code steht unter der **GNU Affero General Public License v3.0 oder später** (`AGPL-3.0-or-later`), Copyright 2026 Vannon091118; der volle Text liegt in [LICENSE](LICENSE). Zusätzliche Bedingungen nach Abschnitt 7: Urheberangaben bleiben erhalten. Nur **Namen und Logos** (Vannon, Shinon, Lillith, Lhytaria, Jenova, das FACTORY-Logo) sind nicht Teil der Lizenz — kein Markenversprechen, nur diese Ausnahme.

Bilder und Figuren — `docs/banners/`, `docs/stickers/`, `docs/screenshots/`, `docs/story/` sowie `factory/app/public/assets/` — stehen unter **CC BY 4.0**: auch kommerziell nutzbar, solange die Quelle genannt wird. Die Banner und Story-Bilder stammen aus `vannon091118/agent-factory` (`2cdf4b7`), die PNG-Sticker und Screenshots aus diesem Repository. Fremde Bestandteile im Bundle — React und drei Schriften — haben eigene Lizenzen, Text und Zuordnung in [THIRD-PARTY.md](THIRD-PARTY.md).

Dieses Repository wurde mit KI erzeugt. Das steht hier als Transparenz, nicht als Pflicht: laut Leitlinien der EU-Kommission nimmt Art. 50 Abs. 2 des AI Act Quellcode ausdrücklich aus.

## Wo liegt was

- [Discovery-Bericht](docs/discovery/PHASE1_BERICHT.md) — Ergebnis, Subagents, Gates, Widerspruchs-Entscheidungen, Reviewer/Auditor.
- [Funktionslandkarte](docs/discovery/FUNKTIONSKARTE.md) — Flusskanten, Domänenstatus, UI/Graph/SSE-Befunde, Lesebelege.
- [Paritätsmatrix](docs/discovery/PARITAETSMATRIX.md) — sammel ↔ main ↔ Original, M0-Register, gute Portier-Slices.
- [DB-Analyse](docs/discovery/DB-ANALYSE.md) — Schema v3, Reduktionen, Lernen/Replay/Idempotenz.
- [Backlog](docs/discovery/BACKLOG.md) — P0/P1/P2 mit Beleg, Zielphase und Abnahme; UI-Noten und Korrekturziele.
- [Screenshots](docs/screenshots/discovery/README.md) — Herkunft und Aufnahmeregeln der Discovery-Bilder.
- [Testlinien-Audit](docs/AUDIT_TESTLINIE.md) — Sparsamkeit, Ressourcen, Abdeckung und Vertrauenswürdigkeit mit Messwerten und Mindestnote 8 (Vertrauen P0).
- [Auswertungen](docs/auswertungen/README.md) — datierte Arbeitsauswertungen (UI-Audit, Lauf-Auswertung, RCA) mit Belegen, Screenshots und Status.
- [AGENTS.md](AGENTS.md) — Arbeitsregeln, Gates, Nachrichten-/Commit-Regeln.
- [Architektur](docs/ARCHITEKTUR.md) — Ist-Struktur und Funktionslandkarte mit Code-Ankern.
- [Routing-Übersicht](docs/ROUTING.md) — Anbieterkatalog, Pool-Reihenfolge, Routenwahl, Failover-Matrix und Key-Slots.
- [Testgate](docs/TESTGATE.md) — Testkommandos, Cache, Pflichtfälle, Mutations- und Gate-Regeln.
- [Lizenz](LICENSE) und [Drittanbieter](THIRD-PARTY.md).

<p align="center"><img src="docs/banners/08-orientierung.webp" alt="Kapitel 08: Orientierung — Shinon zeigt auf einen Stadtplan an der Werkstattwand, teal-farbene Routenlinien, Ordner, Kaffeetasse und ein Kater" width="100%"></p>

---

<p align="center">
  <strong>FACTORY</strong><br>
  <sub>Der Agent sagt „fertig“. FACTORY fragt nach dem Zustand, dem Ergebnis und dem Beleg — und legt die Antwort dorthin, wo sie den nächsten Lauf übersteht.</sub>
</p>
