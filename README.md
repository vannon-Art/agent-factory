# Agent Factory · Pre-Release 0.0.1-alpha

> **Eine Agenten-Runtime, die ihre Arbeit belegen muss.** Aufträge werden zu
> Missionen, Missionen zu Jobs, Jobs zu geprüften Ergebnissen. Ein grüner
> Prompt ist kein Ergebnis. Ein grüner Lauf ist ein Ergebnis mit begrenzter
> Aussage — und genau so wird er angezeigt.

<p align="center">
  <img src="docs/assets/cast-medallions.png" alt="Shinon, Vannon, Lhytaria, Lillith und Jenova" width="100%">
</p>

Fünf Identitäten, ein Bündnis auf Zeit: **Shinon** orchestriert, **Vannon**
betreibt, **Lhytaria** schneidet, **Lillith** widerspricht, **Jenova** prüft
gegen. Sie arbeiten zusammen, weil das für ihr eigenes Ziel der beste Weg ist —
nicht, weil sie sich einig sind. Die Oberfläche zeigt das: jede Figur hat
Antrieb, Bogen und eigene Zitate, getrennt von Messwerten.

## Was du nach dem Start siehst

<p align="center">
  <img src="docs/assets/stage-night.jpg" alt="Die Bühne: Figuren als Cutouts im Raum, Aufträge und Gilden als Knoten" width="100%">
</p>

Der Graph ist die Fläche, nicht eine Karte in einer Spalte. Figuren stehen als
Cutouts im Raum, Aufträge und Gilden sind Knoten, der Chat ist ein Dock am
Rand. Bewegung entsteht aus Ereignissen: jeder Status-Poll schickt einen
sichtbaren Tick durch den Graphen, ein Abschluss Partikel, eine Blockade einen
Amber-Ring. Dazwischen steht das Bild ruhig. Keine Dauer-Dekoration, keine
Panel-Wand.

<p align="center">
  <img src="docs/assets/card-shinon.jpg" alt="Charakter-Karte mit Ganzkörper, Antrieb, Bogen und Zitaten" width="92%">
</p>

Die Karte ist pro Figur eigen: Ganzkörper oder ehrliche Silhouette, Antrieb,
drei Bogenstationen, Zitate. Darunter getrennt: Level, XP, Fähigkeiten, Auftrag
und Belege. Was die Runtime nicht meldet, steht als „unbekannt“ da.

## Start

**Voraussetzungen:** Node.js `>=24.15.0` (native SQLite) und npm.

```sh
npm ci
npm start          # Daemon detached auf http://127.0.0.1:7717
```

Öffne `http://127.0.0.1:7717`. Für die UI-Entwicklung mit Hot Reload:

```sh
npm run dev:ui
```

Ohne Schlüssel läuft die Factory im Mock-Modus: feste Antworten, eingebaute
Fehler, kein Netz. Das ist sichtbar und kein verstecktes Verhalten.

| Befehl | Zweck |
|---|---|
| `npm run daemon` | Daemon im Vordergrund |
| `npm run build:ui` | UI-Bundle nach `factory/ui-dist/` |
| `npm run test:docs` | Baseline: Inventar, Pfade, Bytes, DB-Integrität |
| `npm test` | Schnelles, diff-bezogenes Gate |
| `npm run test:full` | Volle lokale Kette |
| `npm run test:separated` | Serieller Block (Mission, Release, Progression, Delegation) |
| `npm run test:ui` | Responsive-Prüfung im Browser |
| `npm run bench:metric` | Benchmark-Metrik (Mock, offline) |
| `npm run assets:check` | UI-Assets gegen die Store-Regeln prüfen |

## Der Arbeitsweg

1. **Auftrag aufnehmen.** Der Chat ist der einzige Eingang. Ziel, Kontext und
   Abnahmekriterien werden zu einer Mission.
2. **Arbeit teilen.** Der Orchestrator erzeugt Jobs und delegiert sie an
   Rollen; ein wartendes Kind ist offen, nicht gescheitert.
3. **Modelle wählen.** Routing nutzt Provider, Modelle und deren Betriebszustand.
   Fehlender Schlüssel oder toter Provider ist ein eigener Fehlerpfad, kein
   erfolgreicher Fallback.
4. **Ändern.** Schreibrechte bleiben begrenzt; Arbeit läuft in Worktrees, Änderungen
   kommen als Patch mit Freigabe zurück.
5. **Prüfen.** Contracts, Tests, Provenienz und Ereignisse entscheiden über den
   Abschluss. Exit-Codes sind Vertrag: `0` gültig, `95` Contract fehlt,
   `96` gültig mit Warnung, `97` Rolle unbekannt, `99` Laufzeitfehler.
6. **Übergeben.** Release-Aktionen sind von normaler Agentenarbeit getrennt und
   brauchen die vorgesehene Freigabe.

## Prüfkette: fail closed

Der GitHub-Action-Workflow `.github/workflows/ci.yml` läuft auf `main` und in
jedem Pull Request und fährt die volle Kette: Baseline, volle Suite,
separierter Block, Benchmarks (Mock), Scheduler, Responsive-Prüfung,
Mockup-Messlauf und Version.

- **Alles blockiert.** Kein `|| true`, kein stiller Skip. Ein Baseline-Fehler
  macht den Lauf rot.
- **Warnung nur mit Etikett.** Nur `bench-live` und `e2e-live` dürfen warnen:
  Sie brauchen echte Schlüssel und Netz. Die Liste steht in
  `factory/shared/gate-policy.mjs`, in `docs/GATE-POLICY.md` und im
  Technik-Schrank der Oberfläche als „Experimentell“.
- **Kein gestarteter Benchmark ist ein bestandener.** `bench:metric` und
  `test:benchmark` laufen offline und deterministisch; Live-Zahlen entstehen
  nur mit `--live` und Budget.

## Stand und Grenzen

**Stand: 14.12.2026 · Version `0.0.1-alpha` (eingefroren) · ein Root-Commit.**

Ehrlich benannt, nicht behauptet:

- Die Screenshots stammen aus dem lokalen Mockup-Lauf
  (`node factory/tools/ui-mockup-demo.mjs`) gegen den Daemon ohne Schlüssel.
  Sie belegen Oberfläche und Mechanik, nicht Live-Modellqualität.
- Es gibt in diesem Stand **keine Live-Provider-Nachweise**. `model-health`
  und Live-Benchmarks brauchen Schlüssel; ohne sie bleiben sie experimentell.
- Der Live-Benchmark-Workflow ist eingecheckt, aber in dieser Sitzung nicht auf
  GitHub ausgeführt. Ein grüner Lauf ist erst ein grüner Lauf.
- Die WebGL-Shader-Schicht, ein Sprite-Atlas mit Zustandsframes, Kampf-Szene,
  Sound-Dateien und Pinch-Zoom auf echten Geräten sind **nicht** gebaut.
- Jenova hat keinen Character-Lock im Store. Ihre Karte zeigt eine Silhouette,
  wenn kein Cutout vorliegt — kein geliehenes Gesicht.
- Ein UI-Test belegt nicht, dass dargestellte Werte aus einem echten Lauf
  kommen. Die Datenquelle steht in `docs/UI-ARCHITECTURE.md`.

## Dokumentation

| Dokument | Wofür |
|---|---|
| [AGENTS.md](AGENTS.md) | Arbeitsregeln, Sammelzweig, Nachrichten-Gate, Release |
| [docs/GATE-POLICY.md](docs/GATE-POLICY.md) | Fail closed, erlaubte Warnungen, wo sie geprüft werden |
| [docs/UI-DESIGN-BUEHNE.md](docs/UI-DESIGN-BUEHNE.md) | Bühne, Tokens, Bewegungsregeln |
| [docs/UI-ARCHITECTURE.md](docs/UI-ARCHITECTURE.md) | Modulgrenze Runtime → Adapter → Szene |
| [docs/BUREAU-CONTRACT.md](docs/BUREAU-CONTRACT.md) | Bühnen-Vertrag (Eingang, Zustände) |
| [docs/ASSET-INVENTORY.md](docs/ASSET-INVENTORY.md) | Asset-Auswahl, Herkunft, offene Lücken |
| [factory/README.md](factory/README.md) | Betrieb, HTTP, Exit-Codes, Testmatrix |
| [CHANGELOG.md](CHANGELOG.md) | Datierte Änderungen, keine erfundenen Releases |
| [INVENTAR.md](INVENTAR.md) / [INVENTAR.csv](INVENTAR.csv) | Struktur-Inventar, datierte Momentaufnahme |

## Assets

Einzige Quelle: [factory-assets](https://github.com/vannon-Art/factory-assets)
am Commit `497a76c8a045113669d58f8278d0b2d52ccfbae1`. Nur `keep` ist
Produktionskandidat. Die fünf Kernfiguren nutzen freigegebene Cutouts und
Zustandsposen; die 25 Rollen der Pipeline nutzen ihre Store-Template-Porträts
(Status `store-prototype`, sichtbar so geführt). Jenova nutzt das
Prototyp-Porträt, bis ein Lock im Store liegt. Lizenz CC BY 4.0, Nennung
„Vannon (vannon-Art)“ — Details in `factory/ui/ASSET-CREDITS.md`.

Fehlendes Asset bleibt neutral: keine erfundenen Figuren, Jobs, XP oder
Character-Locks.

## Git und Release

Dieser Baum ist historienfrei: ein Root-Commit, Tag `rc-0.0.1-alpha`. Die
Version ist eingefroren; `npm run release:thaw` ist der einzige Anlass für
einen Bump. Jeder Commit erreicht `main` nur über den Sammelzweig und einen
Merge Request. Details und Pflichten stehen in [AGENTS.md](AGENTS.md).

---

**Kurz gesagt:** Die Factory soll nicht behaupten, dass Agenten zuverlässig
arbeiten. Sie soll zeigen, wann sie es tun, wann sie scheitern, und einen
Abschluss verweigern, wenn der Beleg fehlt.
