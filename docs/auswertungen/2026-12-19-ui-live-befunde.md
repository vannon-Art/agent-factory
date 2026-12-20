# UI- und Live-Befunde (19.12.2026)

**Stand:** 19.12.2026
**Art:** UI-/Live-Analyse
**Bezug:** lokale Preview `http://127.0.0.1:7717` mit den Workspaces `Testrepo` und `agent-todo-shell-main`; Bildreview über die Ansichten in 1440×900 und 390×844.
**Belege:** Beobachtungen aus dem laufenden Leitstand (DOM-Messungen und Screenshots waren lokal, nicht im Repo); Codeanker `factory/app/StageGraph.jsx`, `factory/app/StageNodes.jsx`, `factory/app/StageColumn.jsx`, `factory/app/TopBar.jsx`, `factory/app/GameHud.jsx`, `factory/app/RootCauseCard.jsx`.
**Status:** überholt — die Kernbefunde sind in `782ff0f` behoben (Cluster-Fokus, kompakte Bühne, mobile Tabs, Lage-Leiste, Kontraste); bewusst Offenes steht am Ende.

## 1. Live-Analyse der beiden Arbeitsstände

### 1.1 Testrepo

- Snapshot: 19 Jobs (überwiegend failed, einzelne complete), eine Mission (failed, Stufe plan), ein Thread mit 21 Nachrichten, keine Deliverables.
- Graph: 36 Knoten, 46 Kanten; Canvas 498×475 px; 30 Detailkarten und 8 Rollen-Slots ergaben 89 überlappende Kartenpaare (Bounding-Box).
- Detailtext 82 px breit gegen benötigte 192–274 px: jeder Detailtext wurde abgeschnitten (Ellipsis).
- Seite 2255 px hoch, kein horizontaler Overflow; Chat-Log 4746 px (scrollt), Chronik 1377 px; 51 abgeschnittene Elemente, 114 Texte unter 9 px.
- Zustand: KPIs zeigten 0 Am Werk / 0 Stockt / 9 Gescheitert / 0 Missionen; letztes Ereignis Seq 282.
- Root-Cause-Karte blieb als „? STOERUNG · Raetselhafter Schatten“ (Vertragsdrache `contract_invalid`) stehen; Mobs: Raetselhafter Schatten und Vertragsdrache.

### 1.2 agent-todo-shell-main

- Snapshot: 32 Jobs (12 failed, 5 blocked, Rest andere), eine Mission (done, Stufe push), ein Thread mit 31 Nachrichten.
- Graph: 59 Knoten, 76 Kanten; Canvas 498×619 px; 50 Detailkarten und 10 Rollen ergaben 210 überlappende Kartenpaare; Karten 82 px Textbreite.
- Seite 1561 px; Chat-Log 6996 px, Chronik 1350 px; 80 abgeschnittene Elemente, 180 Texte unter 9 px.
- KPIs: 0 Am Werk / 5 Stockt / 12 Gescheitert / 0 Missionen; letztes Ereignis Seq 551.
- HUD: „Analysieren und bewerten · ist vollbracht · Etappe 7/7 · Auslieferung“; die Root-Cause-Karte blieb trotz fertiger Mission auf dem neuesten Blocker stehen.
- Keine Console-/Page-Fehler, keine HTTP-Fehler ab 400, kein horizontaler Overflow.

## 2. Befunde aus dem Bildreview

1. **Tab-Ansichten lagen unter der Bühne (behoben):** Klick auf Auftraege/Missionen/Gilde/Gefaehrten/Beute/Werkstatt zeigte zuerst die Bühne; der Inhalt begann unter dem Faltbereich. Behoben: `StageColumn` rendert die gewählte Ansicht zuerst, dann Bühne, dann HUD/Subpanels (Chat unverändert).
2. **Graph-Knoten winzig und abgeschnitten (behoben):** Seit dem Zweispalten-Layout schrumpften die cqw-Schriften auf etwa 4–6 px. Behoben: px-Untergrenzen per `clamp`, Kartenbreite `clamp(100px, 12.2cqw, 150px)`, Labels zweizeilig, Rollen-Avatare `clamp(30px, 6.2cqw, 56px)`.
3. **Seitenpanel zu breit (behoben):** `minmax(300px, 340px)` → `minmax(260px, 300px)`; der Graph bekommt mehr Raum.
4. **KPI-Trenner zu schwach (behoben):** `border-right` von `hair2` auf `hair`.
5. **Missionboard-Kontrast über Raumfoto (behoben):** Overlay von 0.4/0.88 auf 0.58/0.93.
6. **Figuren-XP schlecht lesbar (behoben):** Balken 6 → 7 px, Hintergrund 0.09 → 0.16, XP-Text auf `muted`, Chip-Subtext auf 9 px.
7. **Ticker abgeschnitten (teilbehoben):** `title`-Attribut mit vollem Text; die Breitenbegrenzung in der Kopfzeile bleibt.
8. **Textarea-Resize-Griff auf Mobil (behoben):** `resize: none` unter 760 px.
9. **Graph übervoll (überholt):** Fixe Raster-Slots quetschten 30–50 Detailkarten auf 498 px; mit `782ff0f` klappt die Bühne unter Zoom 0.95 und mehr als sechs sichtbaren Detailknoten auf Cluster-Chips zusammen, ein Klick zoomt heran. Die Detailkarte schrumpft im Dock.
10. **Kanten hinter Karten auf unruhigem Foto (überholt):** Ebenen-Filter, Tooltip und Cluster-Fokus entschärfen das; Kanten bleiben Zustandsträger.
11. **Sehr kleine Schrift (überholt):** Mindestgrößen über `clamp` und größere Beschriftungen in `782ff0f`.
12. **HUD-Silbentrennung (überholt):** Kompaktes HUD im Dock, Titel nicht mehr in schmaler Spalte zerrissen.
13. **KPI „Missionen“ zählte nur aktive (überholt):** Lage-Leiste und HUD führen echte Zustände.
14. **Root-Cause blieb bei fertiger Mission hängen (überholt):** Root-Cause-Karte hängt an der aktuellen Lage statt an der ältesten Störung.

## 3. Bewusst offen

- Fehlende Lv/XP-Anzeige bei Figuren ohne Fortschritt ist ehrlich (keine erfundenen Werte).
- Dichte Graph-Cluster bei vielen Knoten überlappen teils; Filter „Ebenen“, Tooltip und Cluster-Fokus sind der vorgesehene Ausweg.
- ASCII-Transliteration (Gefaehrten, Gruendlich) ist Projektkonvention, kein Encoding-Fehler.
- Der wiederholte „Figur ansehen“-Knopf pro Chronik-Eintrag bleibt sichtbar und ist ein Kandidat für spätere Verdichtung.
- Mobs als Fehlerkarten bleiben ehrlich (Name, Code/Fehlertext, Job-ID); unbekannte Signale heißen „Raetselhafter Schatten“ (kein erfundener Archetyp).
