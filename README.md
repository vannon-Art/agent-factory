# The Factory: An Illustrated Incident Report

**Agent Factory · Pre-Release `0.0.1-alpha`**  
*Eine illustrierte Novelle über eine Agentenorganisation, die ihre Arbeit belegen muss — und über die Figuren, die die Darstellung des Erzählers jeden Satz lang korrigieren.*

<p align="center">
  <img src="docs/assets/readme/generated/title-factory.jpg" alt="Generierte Titelillustration: Shinon steht auf der Orchestrierungsfläche der Factory bei Nacht, hinter ihr Kartenwand, Monitore und arbeitende Kollegen" width="100%"><br>
  <sub>Titelbild · generierte Szene · Shinon abgeglichen an der Store-Büste (keep)</sub>
</p>

> **Redaktioneller Hinweis.** Erzähler, Dialoge und der „Vorfall“ im Titel sind erfundene Rahmung. Die Figuren, ihre Rollen und Zitate stammen aus `factory/ui/cast.js` und `factory/web/neu/character-lore.mjs`. Jede technische Aussage ist Stand **16.12.2026** (Version `0.0.1-alpha`) und im Baum belegbar; Belege stehen als Links daneben.
>
> Die Bilder sind Store-Originale aus [`vannon-Art/factory-assets`](https://github.com/vannon-Art/factory-assets) am Commit `497a76c8a045113669d58f8278d0b2d52ccfbae1` — zehn Dateien mit Status `keep` plus Jenovas Store-Prototyp (`prototype`) — und sechs generierte Szenenillustrationen, deren Figuren an den Store-Büsten abgeglichen wurden. Die Store-Bilder stehen unter CC BY 4.0, Nennung Vannon (vannon-Art); die generierten Szenen sind als generiert gekennzeichnet. Sie illustrieren die Welt; sie sind keine Screenshots und kein Nachweis eines Live-Laufs. Quellen und Hashes: [Bildquellen](docs/assets/readme/SOURCES.md).

**Inhalt:** [Schnellstart](#bevor-die-vorstellung-beginnt) · [Besetzung](#besetzung) · [01 Die Organisation](#kapitel-01--die-organisation) · [02 Jeder hat einen Job](#kapitel-02--jeder-hat-einen-job-niemand-darf-sieg-erklären) · [03 Werkstatt und Wirklichkeit](#kapitel-03--die-werkstatt-und-die-wirklichkeit)  
[04 Schnitt und Einwand](#kapitel-04--der-schnitt-und-der-einwand) · [05 Die Prüfung](#kapitel-05--die-prüfung-was-wir-nachweisen-können) · [06 Die Erkenntnis](#kapitel-06--die-erkenntnis) · [Anhänge A–E](#anhang-a--befehle)

## Bevor die Vorstellung beginnt

**Voraussetzungen:** Node.js `>= 24.15.0` und npm.

```sh
npm ci
npm start          # Daemon detached auf http://127.0.0.1:7717
```

Öffne `http://127.0.0.1:7717`. Für die Oberfläche mit Hot Reload: `npm run dev:ui`.

Ohne Schlüssel startet der Daemon und die Oberfläche lädt; Modelljobs enden mit Exit `3` („keine Schlüssel“). Der Mock-Modus gehört zum Offline-Benchmark (`npm run bench:metric`), nicht zur Runtime. Die wichtigsten Befehle stehen in [Anhang A](#anhang-a--befehle).

Die Factory ist eine Agenten-Runtime, die ihre Arbeit belegen muss: Aufträge werden zu Missionen, Missionen zu Jobs, Jobs zu geprüften Ergebnissen. Ein grüner Prompt ist kein Ergebnis. Ein grüner Lauf ist ein Ergebnis mit begrenzter Aussage — und genau so wird er angezeigt.

## Besetzung

Fünf Figuren, fünf Zuständigkeiten, kein gemeinsames Interesse. Die vier Figuren mit Character-Lock haben freigegebene Store-Büsten (`keep`) in ihrer Haltung: Shinon skeptisch, Vannon skeptisch, Lhytaria ungläubig, Lillith amüsiert. **Jenova hat keinen Character-Lock**, aber ein Store-Prototyp-Porträt (`proto/proto-cast-jenova-stylefill.png`, 512×512, Status `prototype`). Die README nutzt dieses größte vorhandene Jenova-Bild sichtbar als Prototyp — kein geliehenes Gesicht.

| Figur | Aufgabe · Zeichen · Stimme |
|:---:|---|
| <img src="docs/assets/readme/cast-shinon.png" width="100" alt="Shinon, freigegebene Store-Büste, skeptischer Blick"><br>**SHINON**<br>Orchestrierung<br>`orchestrator` | **Aufgabe:** Koordiniert, plant und delegiert. Sie will einen Abschluss, den sie unterschreiben kann.<br>**Zeichen:** Geordnete Karten, klare Linien. Mint `#6ef7c8`.<br>**Stimme:** Kontrolliert, trocken, gelegentlich genervt. |
| <img src="docs/assets/readme/cast-vannon.png" width="100" alt="Vannon, freigegebene Store-Büste, skeptischer Blick"><br>**VANNON**<br>Entwicklung<br>`main` | **Aufgabe:** Baut, öffnet die Werkstatt und hasst Abkürzungen. Er teilt gern, gibt aber nicht ab.<br>**Zeichen:** Notizen, Skizzen, Werkstattdetails. Pfirsich `#ffae82`.<br>**Stimme:** Direkt, selbstironisch, pragmatisch. |
| <img src="docs/assets/readme/cast-lhytaria.png" width="100" alt="Lhytaria, freigegebene Store-Büste, ungläubiger Blick"><br>**LHYTARIA**<br>Editing<br>`editor` | **Aufgabe:** Schneidet, um zu schärfen, nicht um zu schmücken. Ihr Ziel ist ein Diff, der wahr bleibt.<br>**Zeichen:** Präzise Markierungen, Schnittlinien, Dokumentfragmente. Lavendel `#c29bff`.<br>**Stimme:** Exakt, sachlich, pedantisch. |
| <img src="docs/assets/readme/cast-lillith.png" width="100" alt="Lillith, freigegebene Store-Büste, amüsierter Blick"><br>**LILLITH**<br>Review<br>`evil-twin` | **Aufgabe:** Sucht den Fehler, bevor es jemand anders tut — und zeigt ihn dann.<br>**Zeichen:** Rote Korrekturmarken, Stempel, Randkommentare. Pink `#ff5cae`.<br>**Stimme:** Schwarzer Humor, Sarkasmus, gnadenlose Kürze. |
| <img src="docs/assets/readme/cast-jenova.png" width="100" alt="Jenova, Store-Prototyp-Porträt (prototype), quadratisches Bild"><br>**JENOVA**<br>Crosschecking<br>`crosscheck`<br><sub>Store-Prototyp (`prototype`)</sub> | **Aufgabe:** Prüft gegen, was behauptet wurde. Zwei Blicke, ein Befund.<br>**Zeichen:** Übereinandergelegte Dokumente, Vergleichsmarken. Himmelblau `#78c8ff`. Quadratisches Beweisstück statt Cutout.<br>**Stimme:** Ruhig, analytisch, trockene Ironie. Kein Character-Lock, kein `keep`. |

<p align="center">
  <img src="docs/assets/readme/prop-badge.png" width="34" alt="Badge als Requisite aus dem Store (keep)"><br>
  <sub>Requisite · Badge aus dem Store (keep) · kein Character-Lock</sub>
</p>

**Zeichen der Redaktion.** Ein eigenes kleines Symbolsystem statt einer Emoji-Sammlung:

| Zeichen | Bedeutung | Wo es steht |
|:---:|---|---|
| `▸` | Mission | Stufenfolge, Ablauf, Vannons Blöcke |
| `⇢` | Delegation | Shinons Blöcke, Ablauf |
| `│` | Schnitt | Lhytarias Blöcke, Kapitelmarken |
| `!` | Review | Lilliths Blöcke |
| `≡` | Evidenz / Crosscheck | Jenovas Blöcke, Belegabschnitte |
| `↯` | Eskalation | Battle, Abbruch |

Die Statuszeichen der Oberfläche (`⚙ ⏳ ! ✕ ✓ ·`) sind ein getrenntes Code-Vokabular aus Kapitel 03; dort bedeutet `!` *blockiert*, nicht *Review*.

## Kapitel 01 · Die Organisation

**ERZÄHLER**

Die Factory ist eine sorgfältig strukturierte Umgebung. Sie koordiniert autonome Arbeit, verteilt Verantwortung und sorgt dafür, dass jeder Auftrag zu einem belegbaren Abschluss kommt.

Eine geordnete Institution.

Eine bemerkenswert geordnete Institution.

<p align="center">
  <img src="docs/assets/readme/chapter-01-city.jpg" alt="Stadt bei Nacht durch ein Fenster" width="64%">
</p>

> <img src="docs/assets/readme/cast-shinon.png" width="88" align="right" alt="">
>
> **⇢ SHINON · ORCHESTRIERUNG**
>
> „Du bist seit elf Minuten hier. Wir haben bereits zwei Eskalationen.“

**ERZÄHLER**

Geordnet. Innerhalb üblicher statistischer Toleranzen.

> <img src="docs/assets/readme/cast-lillith.png" width="88" align="right" alt="">
>
> **! LILLITH · REVIEW**
>
> „Du beschreibst einen Vorfall als Institution.“

**ERZÄHLER**

Auf diese Unterscheidung kommen wir gleich zurück.

Was hier tatsächlich gebaut ist: ein lokaler Agenten-Daemon. Ein HTTP-Prozess auf `http://127.0.0.1:7717`, ein Worker-Pool (Standard 3, höchstens 8), SQLite je Workspace über `node:sqlite` (WAL, `synchronous=FULL`) und ein MCP-Server über stdio. Der Daemon selbst hat keine Laufzeitabhängigkeit außer Node.js ab 24.15; React 19 und Vite 8 gehören zur Oberfläche.

Die Factory nimmt Aufträge an, zerlegt sie, delegiert sie an Rollen, führt sie in Workspaces aus und prüft sie gegen Contracts. Die Einstiegspunkte sind `factory/server.mjs`, `factory/lib/orchestrator/`, `factory/mcp.mjs` und `factory/web/main.jsx`. Das Betreiber-Handbuch steht in [`factory/README.md`](factory/README.md).

Der Rest dieser README erklärt, was dazwischen passiert. Die Figuren werden nicht immer einverstanden sein.

## Kapitel 02 · Jeder hat einen Job. Niemand darf Sieg erklären.

<p align="center">
  <img src="docs/assets/readme/generated/station-shinon.jpg" alt="Generierte Szenenillustration: Shinon legt an einem gläsernen Plantisch in der Orchestrierungszentrale eine Missionskarte auf ein verzweigtes Delegationsnetz, Figur abgeglichen an der Store-Büste" width="72%"><br>
  <sub>Generierte Szene · Shinon abgeglichen an der Store-Büste (keep)</sub>
</p>

**ERZÄHLER**

Die Factory bekommt Aufträge. Manche sind klein. Manche sind kompliziert. Ein paar kommen mit Anforderungen, die offensichtlich von jemandem geschrieben wurden, der das System nie getroffen hat.

In der Oberfläche ist der Chat der einzige Eingang; die HTTP-API kennt zusätzlich `POST /api/intake` und `POST /api/jobs`, und der MCP-Server läuft über stdio. Die Intake-Leiter entscheidet aus dem Auftrag, wie viel Struktur nötig ist: **chat** (eine Antwort ohne Werkzeuge), **quick** (ein einzelner Job) oder **Mission** (sieben Stufen). Die Klassifikation steht in `factory/lib/intake/classify.mjs`; sie ist eine Heuristik mit bekannten Kanten, keine zweite Aufgabenplanung.

Jede Mission braucht einen Plan, passende Rollen und eine Möglichkeit festzustellen, ob die Arbeit wirklich getan wurde. Hier kommt Shinon ins Spiel.

> <img src="docs/assets/readme/cast-shinon.png" width="88" align="right" alt="">
>
> **⇢ SHINON · ORCHESTRIERUNG**
>
> „Ich koordiniere die Arbeit. Ich verbessere nicht magisch das Urteil aller anderen.“

**ERZÄHLER**

Shinon bewertet den Auftrag, bestimmt die Delegationsstrategie und koordiniert die Ausführung. Die Rollen sind nicht austauschbar: Fähigkeiten, Rechte, Kosten und bisheriger Verlauf entscheiden, wer eine Aufgabe bekommt. Die Factory fragt nicht nur, wer verfügbar ist. Sie fragt, wer die Arbeit bekommen darf.

> <img src="docs/assets/readme/cast-lillith.png" width="88" align="right" alt="">
>
> **! LILLITH · REVIEW**
>
> „Vorsicht. Du hast das Wort Vertrauen benutzt.“

**ERZÄHLER**

Ich habe „wer die Arbeit bekommen darf“ gesagt.

> <img src="docs/assets/readme/cast-lillith.png" width="88" align="right" alt="">
>
> **! LILLITH · REVIEW**
>
> „Du hast es gemeint.“

**ERZÄHLER**

Vertrauen ist ein bequemes Wort. Belege sind nützlicher. Ein Ergebnis wird erst angenommen, wenn es die passenden Contracts und Prüfregeln erfüllt. Ein Contract prüft Struktur und Pflichtfelder — nicht die inhaltliche Wahrheit. Dafür stehen Diff, Trace, Test und Gegenprüfung bereit. Das Evidenz-Gate prüft jede Behauptung mit Datei und Zeile gegen den Arbeitsbaum; erfundene Zeilen fallen durch.

> <img src="docs/assets/readme/cast-jenova.png" width="88" align="right" alt="">
>
> **≡ JENOVA · CROSSCHECKING**
>
> „Und die Übereinstimmung zweier Agenten ist keine unabhängige Bestätigung.“

### ▸ Die Stufenfolge einer Mission (`factory/lib/mission/stages.mjs`)

`Planung` → `Falsifizierung des Plans` → `Implementierung` → `Adversarialer Review` → `Härtung` → `Endabnahme` → `Push`

Die Stufenfolge ist fest; die Runtime überspringt Stufen ohne Schritt, **Endabnahme** und **Push** bleiben Pflicht (`factory/lib/mission/plan.mjs`). Mit aktiver Plan-Falsifizierung (`planFalsification`, Standard `true`) ist auch **Plan-Review** Pflicht, selbst ohne eigenen Plan-Schritt (`factory/lib/mission/advance.mjs`, `factory/lib/mission/plan.mjs`). Die **Push**-Stufe ist kein Modelljob, sondern ein manuelles Release-Gate: nur mit konfiguriertem Git-Remote und ausdrücklicher Freigabe, kein automatischer Push auf `main`. Optional kann vorher ein **Team-Meeting** mit sieben Sitzen laufen. `approved` braucht die Mehrheit der Ja/Nein-Stimmen und mindestens vier Ja; ein einzelner Lead-Reject ist nur eine Nein-Stimme, ein Veto braucht die Einstimmigkeit beider Veto-Sitze (`team-lead`, `department-manager`). Regeln: `factory/lib/mission/battle-rules.mjs`.

**ERZÄHLER**

Ein Plan, der sich selbst falsifizieren muss. Endlich eine Organisation, die Demut automatisiert.

> <img src="docs/assets/readme/cast-lhytaria.png" width="88" align="right" alt="">
>
> **│ LHYTARIA · EDITING**
>
> „Das ist keine Demut. Das ist eine Pflichtstufe mit Exit-Code. Scope und Acceptance sind keine Stimmung; sie stehen im Contract.“

**ERZÄHLER**

Ich streiche „Demut“.

### ⇢ Delegation und Verantwortung

Der Heartbeat schiebt eine Mission weiter, sobald der Delegationsbaum einer Stufe terminal ist. Ein wartendes Kind ist **offen, nicht gescheitert**: Exit `96` als `partial` hält den Stamm am Leben und macht den Parent `complete_with_warnings` (Exit `0`); `blocked` blockiert weiter. Wer `96` als Fehlschlag liest, tötet den Baum an einem Blatt, das nur auf Eingang wartet. Bleibt ein eigenständiger Job mit Exit `96` offen oder scheitert er am Vertrag (Exit `95`/`88` mit benanntem `contract_error`), spawnt der Heartbeat eine Fortsetzung mit gleicher Rolle, Session und Workspace, verlinkt über `replaces_job_id`; die Kette ist auf drei Generationen begrenzt und läuft nur mit Auto-Repair-Opt-in oder Schreibrecht im Workspace.

### ↯ Eskalation

Fehlt der Eingang in einer Mission, bleibt sie nicht still stehen: Die Eskalation geht ins Battle.

| Figur | Zitat |
|:---:|---|
| <img src="docs/assets/readme/scene-shinon.png" alt="Shinon als freigestellte Ganzkörperfigur in heroischer Pose" width="120"> | **⇢ SHINON · ORCHESTRIERUNG**<br><br>„Ich verteile keine Arbeit. Ich verteile Verantwortung.“ |

**ERZÄHLER**

Unter der Haube sieht der Weg so aus — abgeleitet aus der implementierten Runtime, nicht aus einer Wunschzeichnung:

```text
Eingang: UI-Chat | HTTP-API (/api/intake, /api/jobs) | MCP
  │  Intake-Leiter: chat | quick | Mission
  ▸ Mission: Stufenfolge (Planung … Endabnahme → Push-Gate)
  ⇢ Delegation: Orchestrator → Rollen/Jobs → Kind-Jobs
  │  Werkzeuge + Workspace (Git-Worktree; Rechte vergibt die Runtime)
  ≡ Contract + Evidenz-Gate (Datei:Zeile gegen den Arbeitsbaum)
  ├─ Exit 0   → angenommen: complete / complete_with_warnings
  ├─ Exit 96  → partial (offen) oder blocked
  ├─ Exit 95  → Contract fehlt oder ist ungültig
  ├─ Exit 97  → Rolle unbekannt
  ├─ Exit 99  → Laufzeitfehler
  └─ Exit 3   → keine Schlüssel (eigener Fehlerpfad)
  ↯ Eskalation / Battle, wenn Eingang oder Entscheidung fehlt
```

**ERZÄHLER**

Das ist die Ordnung. Sie hält, solange niemand die Werkzeuge anfasst. Dann kommt die Werkstatt.

## Kapitel 03 · Die Werkstatt und die Wirklichkeit

<p align="center">
  <img src="docs/assets/readme/generated/station-vannon.jpg" alt="Generierte Szenenillustration: Vannon arbeitet bei Nacht in der Werkstatt an einem halbfertigen Gerät mit Werkzeug und Schaltplänen, Figur abgeglichen an der Store-Büste" width="72%"><br>
  <sub>Generierte Szene · Vannon abgeglichen an der Store-Büste (keep)</sub>
</p>

**ERZÄHLER**

Die Factory arbeitet nicht direkt im Originalcode. Jeder Workspace läuft in einem eigenen Git-Worktree mit eigener Datenbank (`factory/data/stores/<id>/factory.db`); der globale Store (`factory/data/factory.db`) hält Registry, Schlüssel-Overlay, Gilde und Events. Ein Schreiber ist der Daemon; die UI redet nur HTTP, der MCP-Server startet den Daemon bei Bedarf.

Änderungen entstehen als Patches: JSON über `factory/patch.mjs`, Ziel nur unter `FACTORY_PATCH_ROOT`, kein Shell-Ersatz. Übernommen wird ein Patch nur mit Freigabe — automatisch bei definiertem Schreibrecht im Workspace oder per ausdrücklicher Freigabe. Analyse-Rollen sind read-only; der Editor hat im schreibbaren Workspace Schreibrecht und eine Workspace-Shell. Die einheitliche Factory-Shell bevorzugt bash (Linux und Windows/Git Bash) mit Fallbacks `/bin/sh`, PowerShell und `cmd.exe`, nennt ihre Version im Ergebnis und sperrt gesperrte Pfade, Runtime-Dateien für Schreibzugriffe sowie Git- und Veröffentlichungsbefehle. Rechte vergibt die Runtime über Rollen und Capabilities, nicht der Prompt.

> <img src="docs/assets/readme/cast-vannon.png" width="88" align="right" alt="">
>
> **▸ VANNON · ENTWICKLUNG**
>
> „Sieben Stufen, eigener Worktree, Patch mit Freigabe. Klingt nach Bürokratie? Ist es. Ich habe trotzdem keine Lust, deinen ‚kurz mal direkt‘-Commit aus dem Hauptbaum zu kratzen. Also zeig mir, was du gebaut hast, dann reden wir über Qualität.“

| Figur | Zitat |
|:---:|---|
| <img src="docs/assets/readme/scene-vannon.png" alt="Vannon als freigestellte Ganzkörperfigur an seinem Arbeitsplatz" width="120"> | **▸ VANNON · ENTWICKLUNG**<br><br>„Wer nichts baut, hat nichts zu verteidigen.“ |

**ERZÄHLER**

Die Modelle wählt das Routing aus Providern, Modellen und deren Gesundheitszustand. Ein fehlender Schlüssel oder ein toter Provider ist ein eigener Fehlerpfad, kein erfolgreicher Fallback. Ohne Schlüssel startet der Daemon, aber ein Modelljob endet mit Exit `3` („keine Schlüssel“).

> <img src="docs/assets/readme/cast-lillith.png" width="88" align="right" alt="">
>
> **! LILLITH · REVIEW**
>
> „Im alten Text stand, ohne Schlüssel liefe die Factory im Mock-Modus.“

**ERZÄHLER**

Eine optimistische Zusammenfassung.

> <img src="docs/assets/readme/cast-lillith.png" width="88" align="right" alt="">
>
> **! LILLITH · REVIEW**
>
> „Es war falsch. Ein Job ohne Schlüssel endet mit Exit 3. Der Mock ist der Benchmark.“

**ERZÄHLER**

Der Mock-Modus (`factory/bench/mock.mjs`, `npm run bench:metric`) gehört zum Offline-Benchmark: keine Schlüssel, kein Netz, feste Antworten mit eingebauten Fehlern. Er ist sichtbar als Mock etikettiert und misst Mechanismen, Overhead und Fehlerbehandlung — niemals Modellqualität. Ein Live-Lauf braucht `--live`, Budget und echte Schlüssel.

**Exit-Codes sind Contract-Semantik, keine Shell-Konvention:**

| Code | Bedeutung |
|---|---|
| `0` | Contract gültig, Status `complete` oder `complete_with_warnings` |
| `95` | Contract fehlt oder ist ungültig (nach zwei Korrekturversuchen) |
| `96` | Contract gültig, aber `blocked`, `partial` oder `invalid_*`; `partial` ist offen, nicht gescheitert |
| `97` | Rolle unbekannt |
| `99` | Laufzeitfehler im Job oder Daemon beim Start abgebrochen |
| `3` | keine Schlüssel im Primär- und keinem Fallback-Pool; der Fehler nennt den Grund |

**ERZÄHLER**

Die Oberfläche ist das Gedächtnis der Factory.

> <img src="docs/assets/readme/cast-shinon.png" width="88" align="right" alt="">
>
> **⇢ SHINON · ORCHESTRIERUNG**
>
> „Die Oberfläche ist eine Ansicht. Das Gedächtnis liegt in SQLite — und in dem, was du nicht gelöscht hast.“

**ERZÄHLER**

Sie zeigt Zustand, Verlauf und Figuren. Ohne sie sieht niemand, was gerade passiert.

> <img src="docs/assets/readme/cast-shinon.png" width="88" align="right" alt="">
>
> **⇢ SHINON · ORCHESTRIERUNG**
>
> „Sie zeigt, was du ihr gibst. Denken darfst du.“

**ERZÄHLER**

Gut. Die Ansicht.

**Was du nach dem Start siehst.** Es gibt genau eine Oberfläche: `factory/web/main.jsx` mountet `factory/web/neu/NeuApp.jsx`. Die Ansichten sind `Chat`, `Quests`, `Missionen`, `Figuren`, `Fusion` und `Forum` (`factory/web/neu/registry.mjs`). Der Graph ist die Fläche, nicht eine Karte in einer Spalte: Figuren stehen im Raum, Aufträge und Gilden sind Knoten, der Chat ist ein Dock am Rand. Die Bühne zeigt an den Graphknoten runde Porträts: für jede Rolle eine Büste oder das neutrale Glyph; die Zustandsposen der vier Kernfiguren mit Character-Lock bleiben Charakterblatt und Avatar vorbehalten. Jenova steht in der Oberfläche derzeit als neutrales Glyph.

Die Oberfläche liest ausschließlich echte Runtime-Daten über die bestehenden Endpunkte (`/api/status`, `/api/board`, `/api/forum`, `/api/progression`, `/api/agents`, `/api/escalations`, `/api/health`). Was die API nicht liefert, bleibt `null` und heißt „unbekannt“ — nicht 0, nicht Erfolg, nicht erfunden. Verbindungszustände sind `live`, `offline` und `prüft` und werden angezeigt, nicht erfunden. Bewegung entsteht nur aus echten Zustandswechseln über den zentralen Scheduler (`factory/ui/scheduler.js`); dazwischen steht das Bild ruhig, ohne Dauerdekoration.

**Statuszeichen der Oberfläche.** Das ist ein eigenes, festes Code-Vokabular aus Monospace-Zeichen, keine Redaktionssymbole: `!` heißt hier *blockiert*, nicht *Review*.

| Zeichen | Wort | Bedeutung |
|:---:|---|---|
| `⚙` | arbeitet | Job läuft |
| `⏳` | wartet | Job wartet |
| `!` | blockiert | braucht eine Entscheidung |
| `✕` | gescheitert | Job fehlgeschlagen |
| `✓` | fertig | mit Beleg abgeschlossen |
| `·` | ruht | kein Job dieser Rolle |

Farbe trägt nie allein die Bedeutung: Jeder Zustand hat Symbol, Wort und Farbe. Modulgrenze und Datenquelle stehen in [`docs/UI-ARCHITECTURE.md`](docs/UI-ARCHITECTURE.md), der Bühnenvertrag in [`docs/BUREAU-CONTRACT.md`](docs/BUREAU-CONTRACT.md), die Gestaltungsregeln in [`docs/UI-DESIGN-BUEHNE.md`](docs/UI-DESIGN-BUEHNE.md).

## Kapitel 04 · Der Schnitt und der Einwand

**ERZÄHLER**

Bis hierher klang es nach einem geordneten Ablauf. Die Wirklichkeit hat einen Schnitt, und der Schnitt hat eine Meinung.

| **│ LHYTARIA · EDITING** | **! LILLITH · REVIEW** |
|:---:|:---:|
| <img src="docs/assets/readme/generated/station-lhytaria.jpg" alt="Generierte Szenenillustration: Lhytaria schneidet bei Nacht mit rotem Stift Manuskriptseiten, Figur abgeglichen an der Store-Büste" width="100%"> | <img src="docs/assets/readme/generated/station-lillith.jpg" alt="Generierte Szenenillustration: Lillith stempelt bei Nacht ein Dokument im Review-Büro, Figur abgeglichen an der Store-Büste" width="100%"> |
| „Ein falsches Wort ist ein falscher Schnitt.“ | „Ich prüfe nicht deine Absicht. Ich prüfe dein Ergebnis.“ |

<p align="center"><sub>Generierte Szenen · Lhytaria und Lillith abgeglichen an ihre Store-Büsten (keep)</sub></p>

> <img src="docs/assets/readme/cast-lhytaria.png" width="88" align="right" alt="">
>
> **│ LHYTARIA · EDITING**
>
> „Du schreibst ‚geändert‘. Geändert wurde eine Datei, ein Bereich, ein Verhalten. Wenn du das nicht unterscheidest, ist dein Diff nur Papier.“

**ERZÄHLER**

Ich schreibe, dass die Arbeit über Patches in den Workspace kommt.

> <img src="docs/assets/readme/cast-lhytaria.png" width="88" align="right" alt="">
>
> **│ LHYTARIA · EDITING**
>
> „Dann schreib es genau so. ~~Der Agent ändert den Code.~~ Der Agent erzeugt einen Patch; die Runtime übernimmt ihn mit Freigabe.“

**ERZÄHLER**

Änderungen sind präzise oder sie sind Verdacht. Eine Mission ist erst dann fertig, wenn der delegierte Baum terminal und fehlerfrei ist und der Stufenjob einen gültigen Contract mit passender Rolle, Scope und Acceptance liefert. Ab der Implementierung verlangt das Gate auflösbare Evidenz; die Endabnahme lehnt `complete_with_warnings` ab und verlangt `complete`. Der Vertrag selbst prüft Struktur, nicht Wahrheit.

Der Prozess ist verlässlich.

> <img src="docs/assets/readme/cast-lillith.png" width="88" align="right" alt="">
>
> **! LILLITH · REVIEW**
>
> „Der Prozess ist eine Wand. Ob dahinter etwas steht, ist eine andere Frage. Ein grüner Contract ohne Beleg ist ein hübsch gerahmtes Nichts.“

**ERZÄHLER**

Wir sind hier eigentlich bei einer technischen Dokumentation.

> <img src="docs/assets/readme/cast-lillith.png" width="88" align="right" alt="">
>
> **! LILLITH · REVIEW**
>
> „Dann benimm dich wie eine.“

> <img src="docs/assets/readme/cast-lhytaria.png" width="88" align="right" alt="">
>
> **│ LHYTARIA · EDITING**
>
> „Sie hat recht. Und du schreibst ‚Vertrag‘, wo ‚Contract‘ stehen muss. ‚Vertrag‘ klingt nach Mietrecht.“

**ERZÄHLER**

Ich meinte Contract.

> <img src="docs/assets/readme/cast-lhytaria.png" width="88" align="right" alt="">
>
> **│ LHYTARIA · EDITING**
>
> „Dann schreib es.“

**ERZÄHLER**

Deshalb ist die Prüfkette fail closed. Der GitHub-Actions-Workflow [`.github/workflows/ci.yml`](.github/workflows/ci.yml) läuft auf `main` und in jedem Pull Request: Baseline (`test:docs`), volle Kette (`test:full`), separierter Block (`test:separated`), Benchmarks (Mock), Scheduler, UI-Build, Responsive-Prüfung, Mockup-Messlauf und `version:check`. Kein `|| true`, kein stiller Skip. Eine Warnung ist nur für `bench-live` und `e2e-live` erlaubt, weil sie echte Schlüssel und Netz brauchen; die Liste steht in `factory/shared/gate-policy.mjs`, in [`docs/GATE-POLICY.md`](docs/GATE-POLICY.md) und im Technik-Schrank als „Experimentell“.

Damit ist die Prüfkette unbestechlich.

> <img src="docs/assets/readme/cast-vannon.png" width="88" align="right" alt="">
>
> **▸ VANNON · ENTWICKLUNG**
>
> „Sie ist wiederholbar. Das ist das Beste, was ein Skript sein kann. Unbestechlich ist sie, wenn niemand die Ausnahmen dazwischenschreibt.“

**ERZÄHLER**

Die Ausnahmen sind registriert. Jede mit Etikett.

> <img src="docs/assets/readme/cast-vannon.png" width="88" align="right" alt="">
>
> **▸ VANNON · ENTWICKLUNG**
>
> „Ein Etikett macht aus einer Lücke keine Prüfung. Es macht sie nur sichtbar.“

**ERZÄHLER**

Registriert heißt nicht harmlos. Wiederholbar, nicht unbestechlich. Und die Liste der Ausnahmen ist lang genug, um sie ernst zu nehmen.

Der bislang dokumentierte Volllauf datiert vom 14.12.2026 (Basis `ab22c85`): `npm run test:full`, Exit `0`, `PASS=985 FAIL=0 missing=0 required=985 not_run=0`, `run=complete`, 49,2 s. Das ist ein Beleg für diesen Stand, kein Dauerzustand für jeden späteren Commit. Beleg: [`docs/testlauf-2026-12-14-voll.md`](docs/testlauf-2026-12-14-voll.md).

### │ Versuchte Aktion und akzeptiertes Ergebnis

Die Factory unterscheidet versuchte Aktion und akzeptiertes Ergebnis. Belege sind eine Wahrheit (`receipts`); was passiert ist, steht im Trace, was angenommen wurde, im Contract-Urteil.

## Kapitel 05 · Die Prüfung: Was wir nachweisen können

<p align="center">
  <img src="docs/assets/readme/generated/station-jenova.jpg" alt="Generierte Szenenillustration: Jenova vergleicht bei Nacht im Archiv zwei Dokumente mit der Lupe, Figur abgeglichen an der Store-Prototyp-Vorlage" width="72%"><br>
  <sub>Generierte Szene · Jenova abgeglichen an der Store-Prototyp-Vorlage (prototype)</sub>
</p>

**ERZÄHLER**

Es gibt eine Figur, die bis jetzt genau einen Satz gesagt hat. Das war Absicht. Sie wartet auf den Moment, in dem jemand „bewiesen“ sagt.

| ≡ BEWEISSTÜCK | STORE-PROTOTYP · JENOVA · CROSSCHECKING |
|:---:|---|
| <img src="docs/assets/readme/cast-jenova.png" width="150" alt="Jenova, Store-Prototyp-Porträt (prototype): quadratisches Bild mit Küchenhintergrund"> | **„Ich glaube dir. Aber ich prüfe es.“**<br><br><sub>Kein Character-Lock, kein Cutout. Das größte vorhandene Jenova-Bild im Store (512×512, Status `prototype`) — bewusst als quadratisches Beweisstück geführt, nicht als freigegebene Büste.</sub> |

> <img src="docs/assets/readme/cast-jenova.png" width="88" align="right" alt="">
>
> **≡ JENOVA · CROSSCHECKING**
>
> „Zwei Blicke, ein Befund. Ein Blick ist eine Meinung.“

**ERZÄHLER**

Jenova prüft gegen, was behauptet wurde. Ihre Rolle ist nicht, eine dritte Meinung hinzuzufügen, sondern zu fragen, ob zwei Aussagen wirklich unabhängig voneinander sind. Ein Crosscheck gegen dieselbe Quelle ist kein Crosscheck. Ein UI-Test, der eine Zahl rendert, beweist nicht, dass die Zahl aus einem echten Lauf kommt.

<p align="center">
  <img src="docs/assets/readme/prop-data-drive.png" width="84" alt="Datenträger als Beweisstück aus dem Store (keep)"><br>
  <sub>Beweisstück · Datenträger aus dem Store (keep) · keine Runtime-Daten</sub>
</p>

### ≡ Was wir nachweisen können

- **Aktuelle Testzahlen stehen nur in der CI.** Die datierte Momentaufnahme vom 14.12.2026 wurde ersetzt: [`docs/testlauf-2026-12-14-voll.md`](docs/testlauf-2026-12-14-voll.md) erklärt, warum handgepflegte Zähler entfernt wurden (sie driften), und verweist auf `npm run test:full` sowie die GitHub-CI (`.github/workflows/ci.yml`) als lebende Quelle für Zähler, Dauer und Exit.
- **Live-E2E-Läufe sind belegt:** Am 14.12.2026 bestand `node factory/test/e2e.mjs` mit dem Stub-Daemon 80/80. Zwei Live-Läufe von `e2e-live.mjs` mit echten Provider-Aufrufen endeten mit HTTP 200 und `complete/0`: der Gate-3-Lauf um 06:18 mit 10/10 (`job-mxmvt2ca-b4c776`) und der Folgelauf um 06:32 (`job-mxmwaxxa-494c79`). Belege: [`docs/evidence/gate3/2026-12-14-gate3.md`](docs/evidence/gate3/2026-12-14-gate3.md) und [`docs/evidence/e2e-live/2026-12-14-live.json`](docs/evidence/e2e-live/2026-12-14-live.json).
- **Die Prüfkette ist mechanisch prüfbar:** `factory/test/baseline-gate.mjs` kontrolliert unter anderem, dass kein `|| true` in der CI steht und jede Lockerung in `gate-policy.mjs` registriert ist.
- **Die Oberfläche ist gegen den echten Daemon gelaufen (Abnahme 14.12.2026).** Die datierten JSON-Berichte und Screenshots liegen in [`docs/evidence/abnahme-2026-12-14/`](docs/evidence/abnahme-2026-12-14/ENDABNAHME.md); die Zusammenfassung dort nennt bewusst keine Zähler mehr. Aktuelle Messungen erzeugt die CI (`test:ui`, Artefakt `mockup-bericht`).
- **Die Asset-Auswahl ist belegt:** Jede Illustration dieser README hat Pfad, Maße, Bytes und SHA-256 in [`docs/assets/readme/SOURCES.md`](docs/assets/readme/SOURCES.md); Store-Bilder zusätzlich den Store-Pfad, generierte Szenen ihre Charakter-Referenz.

### ≡ Was wir nicht behaupten

- **Kein Live-Benchmark- und kein `model-health`-Nachweis in diesem Stand.** Live-Benchmark und `model-health` brauchen Schlüssel und Budget; ohne Nachweis bleiben sie experimentell. Die datierten Belege vom 14.12.2026 (`docs/evidence/abnahme-2026-12-14/`) führen keinen Live-Modelljob mit Schlüsseln; ein solcher Job ohne Schlüssel endet mit Exit `3` und ist hier nicht als Nachweis behauptet. Der Live-E2E-Lauf oben ist ein separater, belegter Lauf.
- **Der Live-Benchmark ist eingecheckt, aber nicht als gelaufener grüner Lauf belegt.** Ein grüner Lauf ist erst ein grüner Lauf. Im CI dürfen Live-Benchmark und Live-E2E warnen (Etiketten `bench-live`, `e2e-live`), weil sie dort ohne Schlüssel und Netz nichts Belastbares messen können. Das sind registrierte Ausnahmen, keine bestandenen Tests.
- **WebGL-Shader-Schicht, Sprite-Atlas mit Zustandsframes, Kampf-Szene, Sound-Dateien und Pinch-Zoom auf echten Geräten sind nicht gebaut.** Die Bühne nutzt Canvas 2D und DOM; eine Shader-Schicht ohne Ereignisbezug wäre Dekoration.
- **Die 25 Rollen der Pipeline tragen Store-Prototyp-Porträts** (Status `store-prototype`, sichtbar so geführt). Sie sind kein `keep` und dürfen nicht als freigegeben gelten, bis der Store sie hochstuft.
- **Jenova hat keinen Character-Lock.** Kein Cutout, kein `keep`-Bild; ihr README-Porträt ist der größte vorhandene Store-Prototyp (`prototype`), sichtbar so geführt. Ein geliehenes Gesicht wäre eine Lüge im Bild.
- **UI-Screenshots und Mockup-Läufe belegen Oberfläche und Mechanik, nicht Live-Modellqualität.** Die Bilder dieser README sind Store-Assets oder als generiert gekennzeichnete Illustrationen, keine Runtime-Screenshots.

**ERZÄHLER**

Ich könnte an dieser Stelle sagen, dass die Factory damit vollständig beschrieben ist.

> <img src="docs/assets/readme/cast-lillith.png" width="88" align="right" alt="">
>
> **! LILLITH · REVIEW**
>
> „Du könntest. Es wäre nur nicht wahr.“

**ERZÄHLER**

Schön. Wie prüfen wir diesen Abschnitt?

> <img src="docs/assets/readme/cast-jenova.png" width="88" align="right" alt="">
>
> **≡ JENOVA · CROSSCHECKING**
>
> „Beruht dieser Abschnitt auf tatsächlichem Laufzeitverhalten?“

**ERZÄHLER**

Natürlich.

> <img src="docs/assets/readme/cast-jenova.png" width="88" align="right" alt="">
>
> **≡ JENOVA · CROSSCHECKING**
>
> „Quelle?“

**ERZÄHLER**

…Wir fügen einen Link hinzu.

Belege: [Gate 3 E2E 14.12.2026](docs/evidence/gate3/2026-12-14-gate3.md) · [Abnahme-Belege 14.12.2026](docs/evidence/abnahme-2026-12-14/bericht-live.json) · [Gate-Politik](docs/GATE-POLICY.md) · [CI-Workflow](.github/workflows/ci.yml) · [UI-Architektur](docs/UI-ARCHITECTURE.md) · [Bildquellen](docs/assets/readme/SOURCES.md)

> <img src="docs/assets/readme/cast-vannon.png" width="88" align="right" alt="">
>
> **▸ VANNON · ENTWICKLUNG**
>
> „Wenn du wegen des Wortes ‚autonom‘ hier bist: Lies zuerst die Grenzen. Danach darfst du dich freuen.“

## Kapitel 06 · Die Erkenntnis

<p align="center">
  <img src="docs/assets/readme/chapter-06-rooftop.jpg" alt="Dach bei Nacht mit Antenne und Blick über die leuchtende Stadt" width="40%">
</p>

**ERZÄHLER**

Ich habe die Factory als geordnete Institution vorgestellt. Das war nicht falsch. Es war nur die Hälfte.

Eine gute Organisation entsteht nicht dadurch, dass man sie schön beschreibt. Sie entsteht dadurch, dass sie Grenzen kennt, Fehler nicht versteckt, Ergebnisse belegt und Verantwortung nicht an das Wort „autonom“ abgibt. Die Figuren haben mich korrigiert, wo ich es mir einfach machen wollte. Sie hatten recht. Meistens.

> <img src="docs/assets/readme/cast-shinon.png" width="88" align="right" alt="">
>
> **⇢ SHINON · ORCHESTRIERUNG**
>
> „Meistens ist eine ausreichende Quote.“

Die Factory wurde gebaut, um autonome Arbeit möglich zu machen.

Sie wurde nicht auf der Annahme gebaut, dass Autonomie Verantwortung überflüssig macht. Autonomie ist hier kein Zustand, sondern eine Behauptung, die jeder Lauf neu belegen muss.

Die Factory soll nicht behaupten, dass Agenten zuverlässig arbeiten. Sie soll zeigen, wann sie es tun, wann sie scheitern, und einen Abschluss verweigern, wenn der Beleg fehlt.

Die Agenten haben die Arbeit wieder aufgenommen.
Shinon hat einen neuen Auftrag.
Lillith hat einen neuen Einwand.
Jenova hat nach der Quelle gefragt.
Und der Erzähler wurde gebeten, aufzuhören, über den Erzähler zu schreiben.

Einverstanden.

**Stand: 15.12.2026 · Version `0.0.1-alpha` (eingefroren in `factory/release.json`, `thawed: false`) · historienfreier Baum mit Root-Commit; Tag `rc-0.0.1-alpha` auf `origin`.**

---

## Anhang A · Befehle

| Befehl | Zweck |
|---|---|
| `npm start` | Daemon detached starten, wartet auf `/api/health` |
| `npm run daemon` | Daemon im Vordergrund |
| `npm run dev:ui` | Vite-Dev-Server, proxyt `/api` und `/ui` auf den Daemon |
| `npm run build:ui` | UI-Bundle nach `factory/ui-dist/` |
| `npm run mcp` | MCP-Server über stdio |
| `npm run test:docs` | Gate 0: Inventar, Pfade, Bytes, DB-Integrität |
| `npm test` | Schnelles, diff-bezogenes Gate |
| `npm run test:full` | Volle lokale Kette |
| `npm run test:separated` | Serieller Block (Mission, Release, Progression, Delegation) |
| `npm run test:ui` | Responsive-/Layout-Prüfung im Browser (braucht Chromium) |
| `npm run bench:metric` | Benchmark-Metrik (Mock, offline) |
| `npm run bench:metric:live` | Live-Benchmark, braucht Schlüssel und Budget |
| `npm run assets:check` | UI-Assets gegen die Store-Regeln prüfen |

## Anhang B · Dokumentation

| Dokument | Wofür |
|---|---|
| [`AGENTS.md`](AGENTS.md) | Arbeitsregeln, Sammelzweig, Nachrichten-Gate, Release |
| [`factory/README.md`](factory/README.md) | Betrieb, HTTP, Exit-Codes, Testmatrix |
| [`docs/GATE-POLICY.md`](docs/GATE-POLICY.md) | Fail closed, erlaubte Warnungen, wo sie geprüft werden |
| [`docs/UI-ARCHITECTURE.md`](docs/UI-ARCHITECTURE.md) | Modulgrenze Runtime → Adapter → Szene; Datenquellen |
| [`docs/UI-DESIGN-BUEHNE.md`](docs/UI-DESIGN-BUEHNE.md) | Bühne, Tokens, Bewegungsregeln |
| [`docs/BUREAU-CONTRACT.md`](docs/BUREAU-CONTRACT.md) | Bühnen-Vertrag (Eingang, Zustände; historischer Dateiname) |
| [`docs/ASSET-INVENTORY.md`](docs/ASSET-INVENTORY.md) | Asset-Auswahl, Herkunft, offene Lücken (Stand 13.12.2026; Hinweis 15.12.2026) |
| [`factory/ui/ASSET-CREDITS.md`](factory/ui/ASSET-CREDITS.md) | Credits der UI-Assets |
| [`docs/assets/readme/SOURCES.md`](docs/assets/readme/SOURCES.md) | Quellen, Maße, Hashes und Generierungsvermerke der README-Bilder |
| [`docs/testlauf-2026-12-14-voll.md`](docs/testlauf-2026-12-14-voll.md) | Historischer Hinweis: warum Handzahlen entfernt wurden; aktuelle Zahlen nur in der CI |
| [`docs/evidence/abnahme-2026-12-14/ENDABNAHME.md`](docs/evidence/abnahme-2026-12-14/ENDABNAHME.md) | Historischer Hinweis zur Abnahme (JSON-Berichte und Screenshots im selben Ordner) |
| [`CHANGELOG.md`](CHANGELOG.md) | Datierte Änderungen; kein Ersatz für eine Release-Freigabe |
| [`INVENTAR.md`](INVENTAR.md) / [`INVENTAR.csv`](INVENTAR.csv) | Struktur-Inventar, datierte Momentaufnahme |

## Anhang C · Bilder und Quellen

Die README nutzt 17 Bilder in zwei Kategorien.

**Store-Originale.** Zehn Dateien mit Manifest-Status `keep` und Jenovas Store-Prototyp (`prototype`) stammen unverändert aus [`vannon-Art/factory-assets`](https://github.com/vannon-Art/factory-assets) am Commit `497a76c8a045113669d58f8278d0b2d52ccfbae1`: zwei Hintergründe, vier freigegebene Büsten in ihrer Charakterhaltung, zwei Ganzkörperposen und zwei Requisiten (Badge in der Besetzung, Datenträger im Belegabschnitt). Die einzige dokumentierte Store-Ausnahme ist Jenova: kein Character-Lock, kein `keep`-Bild; die README nutzt das größte vorhandene Bild (`proto/proto-cast-jenova-stylefill.png`, 512×512, Status `prototype`) als bewusst quadratisches Beweisstück. Lizenz: **CC BY 4.0**, Nennung **Vannon (vannon-Art)**.

**Generierte Szenen.** Sechs Szenenillustrationen sind neu generiert und als generiert gekennzeichnet: Titelbild (Shinon), Delegation (Shinon), Werkstatt (Vannon), Editing (Lhytaria), Review (Lillith) und Crosschecking (Jenova). Jede Figur wurde an ihrer Store-Büste als Referenz abgeglichen, damit Gesicht, Frisur, Augen und Kleidung über Porträt, Dialog und Szene konsistent bleiben. Die generierten Bilder sind keine Store-Assets, kein `keep` und kein Live-Nachweis; sie zeigen ausschließlich fiktive Szenen.

Nicht verwendet werden `regenerate`, `superseded`, `drop`, `references`, kleinere Jenova-Zustandsbilder (384×384), FX-Overlays, Extras oder erfundene Runtime-Belege. Die Tabelle mit Store-Pfad, Maßen, Bytes, SHA-256, Status, Referenzen und Generierungsvermerk steht in [`docs/assets/readme/SOURCES.md`](docs/assets/readme/SOURCES.md).

Die UI-Assets sind davon getrennt geführt: Die vier Kernfiguren mit Lock nutzen freigegebene Cutouts (`keep`), die 25 Rollen der Pipeline ihre Store-Prototyp-Porträts (`store-prototype`); Jenova hat keinen Character-Lock und steht in der Oberfläche in diesem Stand als neutrales Glyph. Details: [`factory/ui/ASSET-CREDITS.md`](factory/ui/ASSET-CREDITS.md) und `factory/ui/ASSET-SOURCES.json`.

## Anhang D · Git und Release

- **Remote:** `origin` = `https://github.com/vannon-Art/agent-factory`; `main` ist der gemeinsame Stand.
- **Sammelzweig:** Jeder Commit erreicht `main` nur über den Zweig `sammel` und einen Merge Request. `.githooks/pre-push` weist einen Push nach `main` von jedem anderen Zweig ab.
- **Nachrichten-Gate:** Die Kopfzeile ist ein vollständiger Satz (maximal 72 Zeichen); der Rumpf hat mindestens 100 Wörter und erklärt jede Änderung. Der Merge-Body ist das Dev-Tagebuch der eingegliederten Bodies. `Generated with`-, `Co-Authored-By`- und andere KI-Trailer sind in Commit-, Merge- und PR-Nachrichten verboten. Details: [`AGENTS.md`](AGENTS.md).
- **Version eingefroren:** `factory/release.json` führt `released: "0.0.1-alpha"`, `thawed: false`. Nur `npm run release:thaw` öffnet einen Bump; `npm run release:freeze -- <stand>` schließt ihn wieder. Kein Force-Push, kein direkter Arbeits-Commit auf `main`.

## Anhang E · Redaktionsregeln dieser README

| Element | Regel |
|---|---|
| Erzähler | Hauptstimme, erklärt Produkt und Welt |
| Agenten | Unterbrechen, widersprechen, ergänzen |
| Humor | Situativ, trocken, intelligent, gelegentlich schwarz |
| Vierte Wand | Bewusst und dramaturgisch eingesetzt, nicht als Dauerwitz |
| Charakterstimmen | Individuell und über alle Kapitel konsistent |
| Illustrationen | Hochwertig, wiedererkennbare Figuren; Store-Originale (`keep`, Jenova als dokumentierter Store-Prototyp) plus als generiert gekennzeichnete Szenen mit abgeglichenen Charakter-Referenzen |
| Banner | Kapitel als visuelle Erzählstationen |
| Icons | Eigenes Symbolsystem statt beliebiger Emoji-Sammlung |
| Technische Aussagen | Immer präzise und belegbar |
| Fiktive Szenen | Als solche erkennbar, nie als echte Runtime-Ereignisse getarnt |

Die vierte Wand hat vier Stufen: **(1)** Die Figur spricht über die Organisation. **(2)** Sie spricht mit dem Erzähler. **(3)** Sie spricht den Leser an. **(4)** Sie erkennt die README selbst.

GitHub-Markdown kennt keine frei positionierbaren Sprechblasen oder Comic-Panels. Dialoge sind deshalb gestaltete Markdown-Blockquotes mit Charakterporträt, Figuren stehen als freigestellte Karten neben dem Text, Kapitel und Stationen haben eigene Szene- oder Hintergrundbilder. Die Rahmung ist erfunden, die Belege sind es nicht.
