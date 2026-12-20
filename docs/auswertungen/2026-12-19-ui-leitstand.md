# UI-Audit Leitstand — Befunde aus DOM-Messung und Screenshots
**Stand:** 19.12.2026 · **Art:** UI-Audit · **Bezug:** Baseline `sammel` @ `c56bac1`, Seed-Home `.factory/ux-visual-run` (Port 7799), Vite `http://localhost:3000` mit Proxy auf 7799
**Belege:** 14 Screenshots in [`docs/screenshots/auswertung-2026-12-19-leitstand/`](../screenshots/auswertung-2026-12-19-leitstand/README.md) · Geometrie-Dumps lokal unter `.factory/ux-visual-run/audit/*.json`
**Daten:** 8 Jobs, 3 Missionen, 3 Threads, 37 Events, 21 Graph-Knoten, 17 Kanten, 7 Figuren auf der Bühne
**Methode:** agent-browser (headless Chrome) gegen die laufende App, DOM-Messungen, eigene Screenshot-Serie (`run-*.png`, lokal in `.freepi/screenshots/`)
**Status:** überholt — Baseline `c56bac1`; Kernbefunde inzwischen behoben (u. a. `782ff0f`: Cluster-Fokus, kompakte Buehne, mobile Tabs, Lage-Leiste), Restpunkte in Backlog/[ENTSCHIEDUNGEN](../ENTSCHIEDUNGEN.md)
**Hinweis:** Zahlen in Klammern sind gemessen, nicht geschätzt. Wo ein Vision-Eindruck falsch war, steht das in Abschnitt 8.

---

## 1. Bühne / Graph (Fokus — hier ist der größte Handlungsbedarf)

| # | Befund | Messung | Schwere |
|---|---|---|---|
| 1.1 | **Knoten überlagern Figuren und einander.** Mit nur 8 Jobs/3 Missionen/3 Threads/2 Lieferungen liegen die Knotenkarten auf den Porträts. | 23 `.stage-graph-node` + 7 `.stage-figure` → **24 Knoten-Figur-Überlappungen** (z. B. `Job running Tokens in theme.css…` auf Jenova 57×29 px), **15 Knoten-Knoten-Überlappungen** bei 1440×900. | 🔴 P0 |
| 1.2 | **Hinweistext wird von einem Porträt überdeckt.** „Feste Slots, echte Cues aus Ereignissen, stille Kanten nach Zustand." | `.stage-graph-hint` (456–791, 335 px breit) überlappt 1 Figur; `.stage-graph-meta` (802 px) ebenfalls 1 Figur. | 🔴 P0 |
| 1.3 | **Knoten-Schriften sind nicht lesbar.** | Label **8,66 px**, Kind 7,06 px, State 6,58 px, Detail 6,90 px (1440). Mobil 5,4–7,1 px. | 🔴 P0 |
| 1.4 | **Alle Knotentitel sind abgeschnitten** („Exportknopf im Missionsberich…", „Kontrast der Leitstan…"). | Sichtbar in jedem Screenshot; Ursache: schmale Karte + 8,66-px-Label. | 🟠 P1 |
| 1.5 | **Zähler vs. DOM:** Kopf sagt „21 Knoten · 17 Kanten", gerendert werden 23 Knoten-Els. | API-Graph: 2 deliverable + 8 job + 3 mission + 5 role + 3 thread = 21. Zusätzlich 2 Cast-Figuren (Vannon, Lillith) auf der Bühne. | 🟡 P2 (bewusste Cast-Anzeige, aber erklärungsbedürftig) |
| 1.6 | **Zwei Lieferungen sehen identisch aus**, weil Labels gleich abgeschnitten werden („Lieferung dlv-ux-job-…"). | Seed erzeugt 2 Deliverables mit gleichem Text; Unterscheidung im Label fehlt. | 🟡 P2 |
| 1.7 | **Knotenkarten sind nicht interaktiv/fokussierbar**, nur die 7 Figuren sind Buttons mit aria-label. | `nodesInteractive = 7` (nur Figuren). | 🟠 P1 (Tastatur/Pfadgeber) |

---

## 2. Kopfzeile / KPIs

| # | Befund | Messung | Schwere |
|---|---|---|---|
| 2.1 | **KPI „Missionen" zählt nur aktive Missionen**, im Seitenbald steht „Missionen 3 (1 aktiv)". | `TopBar.jsx` → `missionsActive`; Werte 1 vs. 3 im selben Screen. | 🟠 P1 (Label irreführend) |
| 2.2 | **Fehlgeschlagene Jobs fehlen in der KPI-Leiste** („Fertig 4" zählt complete + complete_with_warnings). | 8 Jobs = 1 queued + 1 running + 1 blocked + 4 done + **1 failed**. 1+1+1+4 = 7 ≠ 8. `counts.failed` existiert, wird aber nirgends in `KPIS` gerendert. | 🔴 P0 |
| 2.3 | „Sequenz 37" steht rechts 18 px vom Rand — **nicht abgeschnitten** (gemessen 1338–1422 bei 1440). | Vision **falsch**, siehe 8. | — |
| 2.4 | „Strom verbunden" vorhanden, Sequenz zählt — SSE ok. | — | — |

---

## 3. Chat-Spalte (rechts)

| # | Befund | Messung | Schwere |
|---|---|---|---|
| 3.1 | **Composer liegt bei 1440×900 unter der Falte.** Die Seite scrollt global (Dokumenthöhe 1644). | Composer `top 846, bottom 988`, Viewport 900 → nur Oberkante sichtbar. | 🔴 P0 |
| 3.2 | **Thread-Liste scrollt intern (112 px hoch, 248 px Inhalt)** — 2 von 3 Threads sichtbar, kein Scroll-Hinweis. | `.thread-list clientH 112 / scrollH 248`. Gleiches Muster bei `.mission-history-list` (250/305) und `.stream-list` (360/2026). | 🟠 P1 |
| 3.3 | **Composer-Input abgeschnitten** („Neuer Thread · Titel (…"), Button daneben — auf schmaler Breite knautscht der Placeholder. | sichtbar in Screenshots. | 🟡 P2 |
| 3.4 | **„Senden" ist ein 71×29-Touchziel** auf Mobil; Thread-Input 336×33. | <44 px Höhe. | 🟠 P1 (Mobil) |

---

## 4. Missionsverlauf & Ereignisstrom

| # | Befund | Messung | Schwere |
|---|---|---|---|
| 4.1 | **„Versuch 1" steht 4× untereinander** — kein Datenfehler: `history.mjs` nimmt `generation` (Seed setzt überall 1). Es wirkt aber wie ein Bug; der Verlauf braucht Datum/Stage-Unterscheidung im Titel. | 4 Einträge, alle `attempt 1`. | 🟠 P1 (Erklärung nötig) |
| 4.2 | **4. Eintrag am unteren Rand halb abgeschnitten**, obwohl Zähler 4 zeigt. | `.mission-history-list clientH 250 / scrollH 305`. | 🟠 P1 |
| 4.3 | **Ereignisstrom kappt unten** (#31 „Arbeit gestartet" halb sichtbar) und scrollt nur intern (2026 px Inhalt in 360 px). | `.stream-list clientH 360 / scrollH 2026`. | 🟠 P1 |
| 4.4 | **Vereinzelte Label-Formatierung:** #31/#32/#33 haben kein Typ-Badge, ROUTINE-Zeilen sind zweizeilig und zentriert, andere einzeilig — Zeilenrhythmus unruhig. | Screenshot + DOM. | 🟡 P2 |
| 4.5 | **836 px leere Fläche:** die große gestrichelte Leerbox rechts („Waehle einen Thread…") bleibt auch bei vorhandenen Threads stehen, solange keiner selektiert ist. | sichtbar in jedem Desktop-Screenshot. | 🟡 P2 |

---

## 5. Mobil 390×844

| # | Befund | Messung | Schwere |
|---|---|---|---|
| 5.1 | **Tab-Leiste ist korrekt fixiert (unten).** Vision behauptete „im Seitenfluss" — das liegt am 390×2603-Full-Page-Foto. | `tablist top 787, bottom 844, position fixed`. | — (Vision falsch) |
| 5.2 | **Fixierte Tab-Leiste verdeckt den letzten Stream-Eintrag** beim maximalen Scroll (kein Bottom-Padding-Ausgleich). | Bei `scrollY 1759` überlappt `stream-item` 763–813 die Nav ab `top 787`. | 🟠 P1 |
| 5.3 | **Bühne ist horizontal 680 px breit in 346 px Sicht** — Graph muss seitlich gescrollt werden; 181 Elemente ragen über den Viewport (innerhalb des Scrollcontainers). | `.stage-graph-scroll clientWidth 346 / scrollWidth 680, overflowX auto`. | 🟠 P1 |
| 5.4 | **13 Bedien-Elemente unter 44×44 px:** Dropdown 77×27, „Workspaces" 91×25, Modus-Chips 42–85×23, „Thread eroeffnen" 336×27, Senden 71×29, Chips 19–23 px. | gemessen. | 🟠 P1 |
| 5.5 | Dokument 2603 px hoch; im ersten Viewport sieht man KPI, Workspace, Laufdauer, Thread-Formular, Thread-Liste — Chat-Inhalt beginnt erst darunter. | `docH 2603`. | 🟡 P2 |
| 5.6 | KPI-Labels sind **nicht** überlappt (Warteschlange/Im Werk/Blockiert/Fertig/Missionen/Threads alle lesbar) — Vision falsch, siehe 8. | 370 px Innenbreite, 2 Reihen à 3. | — |

---

## 6. Kontrast & Typografie (gemessen mit Alpha-Blending)

- Meta-Texte liegen **über** 4,5:1: `.thread-meta` 9 px → 4,55–5,39:1, `.rail-meta` 10 px → 6,02:1, `.stream-time` 9,5 px → 5,76:1, `.kpi-label` 9,5 px → 6,02:1, `.seq` 11 px → 8,74:1.
- **Das Problem ist nicht der Kontrast, sondern die Größe:** 5,4–11,5 px für Meta/Graph-Texte. Vision „Kontrast zu niedrig" → nachgerechnet falsch.
- **Umlaut-Mix:** „Waehle", „eroeffne", „Gruendlich", „haerten" vs. „BÜHNE" / „Missionen". In den JSX-Dateien steht beides gemischt.
- **A11y:** Tabs haben `role=tab` + `aria-selected`, aber **kein `aria-controls`**, alle `tabIndex 0` (6 Tab-Stops statt 1 roving). `.stage-graph-node` nicht fokussierbar (1.7).

---

## 7. Ehrliche Daten — was *kein* Bug ist (damit Agenten nicht „fixen", was korrekt ist)

- **„Versuch 1" × 4:** kommt aus `generation = 1` im Seed — ehrliche Daten, nur schlecht lesbar (4.1).
- **Zwei Beute-Karten mit gleichem Inhalt:** Seed schreibt beiden Deliverables denselben Bericht (unterschiedliche IDs `dlv-ux-job-ux1` / `dlv-ux-job-ux4`). Kein Dedupe-Bug.
- **1 Mission aktiv, 3 gesamt:** TopBar zählt `missionsActive`, SideRail zählt gesamt — kein Zähl-Bug, aber Label-Falle (2.1).
- **Fehlender „Failed"-KPI:** echter Bug (2.2).

---

## 8. Vision-Fehlalarme (nicht nachfixen!)

| Vision-Behauptung | Nachgemessen |
|---|---|
| „Sequenz 37 am Rand abgeschnitten" | Rect 1338–1422 in 1440 → 18 px Luft. ok. |
| „LAUFAUER / LAUF… Tippfehler" | DOM: `Laufdauer` / `aria-label=Laufdauer`. ok. |
| „WARTECHLANGE Tippfehler" | `Warteschlange`. ok. |
| „Kontrast unter 4,5:1" | mit Alpha-Blending ≥ 4,55:1; Problem ist die Schriftgröße. |
| „Tab-Leiste auf Mobil im Seitenfluss" | `position fixed, bottom 0`; Full-Page-Foto (390×2603) täuscht. |
| „KPI-Labels überlappen auf Mobil" | alle 6 Labels vollständig sichtbar. |

---

## 9. Reproduzieren

```bash
# Seed-Daemon (Port 7799) muss laufen; sonst neu:
FACTORY_HOME=.factory/ux-visual-run node factory/api/main.mjs
# Vite gegen den Seed-Daemon
FACTORY_DEV_API=http://127.0.0.1:7799 npx vite --port 3000
# Browser
agent-browser --session fp-leitstand open http://localhost:3000/
agent-browser --session fp-leitstand set viewport 1440 900
agent-browser --session fp-leitstand screenshot .freepi/screenshots/run-leitstand-1440.png
```

Screenshots dieses Laufs (lokale Kopien, nicht im Repo): `.freepi/screenshots/run-leitstand-1440.png`, `run-quests-1440.png`, `run-missionen-1440.png`, `run-figuren-1440.png`, `run-beute-1440.png`, `run-evolution-1440.png`, `run-chat-thread-1440.png`, `run-mobile-top-390.png`, `run-chat-mobile-390.png`. Die im Repo abgelegte Screenshot-Serie steht in [`docs/screenshots/auswertung-2026-12-19-leitstand/`](../screenshots/auswertung-2026-12-19-leitstand/README.md).
Rohdaten der früheren Geometrie-Dumps: `.factory/ux-visual-run/audit/*.json`.

---

## 10. Shots-Serie `docs/screenshots/auswertung-2026-12-19-leitstand/` (14 Bilder)

Die 7 Tab-Shots (main, quests, missions, figures, beute, evolution, chat-thread) sind ein früherer Lauf mit demselben Seed — per Bilddifferenz Δ≈15/255 praktisch identisch mit meinem Lauf, Befunde 1–7 gelten 1:1. `1440x900-chat.png` ist bytegleich mit `1440x900-main.png` (Diff 0.0, beides derselbe Screen). Die 6 neuen Zustände (empty, role-detail, workspace-manager, 1280, 768, 390) wurden zusätzlich per DOM gemessen.

### 10.1 Leerzustand (`1440x900-empty.png`, Workspace `leer`: 0 Jobs/Missionen/Threads)

- **Fünf Leerboxen gleichzeitig** (gemessen): Missionspanel 206×35, Missionsverlauf 832×40, Ereignisstrom 832×40, Thread-Liste 284×80 und **Thread-Detail 260×288**. Die letzten zwei sagen fast dasselbe („Noch kein Thread…" / „Waehle einen Thread oder eroeffne einen neuen.") — die 288-px-Box ist der größte Luftfresser im Screen. (P1)
- **„BLOCKIERT 0" steht in Warnfarbe Orange** (gemessen `rgb(255,190,85)` bei Wert 0) — Alarmfarbe ohne Anlass; 0 sollte neutral sein. (P2)
- **Bühne ist trotz „0 überall" voll**: 5 Figuren, Szenenbild, Pausenlager-Story. Vom Design gewollt (Leerlauf-Geschichte, als „keine echten Events" markiert) — für Agenten der wichtigste Erklärungspunkt: leer heißt hier nicht „leere Bühne".
- **Hängendes Lampenkabel endet über/am Jenova-Kreis ohne Ziel** — Deko-Asset, kein Bug (aber prüfen, ob Absicht).
- Dokumenthöhe im Leerzustand 1234 px bei 900 px Viewport → scrollt.

### 10.2 Rollen-Akte (`1440x900-role-detail.png`, Lillith)

- Panel rechts oben ~410×520, saubere 1:1-Label/Wert-Liste, alle Werte ehrlich leer („Kein Job fuer diese Rolle.", „Keine Provider-Daten." …).
- **Einzige Auffälligkeit:** Der Abschnitt „SPUREN" durchbricht als einziger die 1:1-Struktur (Hinweisbox + freistehendes „Noch keine Spuren.").
- Schließen über das 40-px-X oben rechts (Lime-Rahmen). Sonst kein Mangel sichtbar.

### 10.3 Workspace-Manager (`1440x900-workspace-manager.png`)

- **NEU (P1): Panel schließt nur über den Toggle-Button.** `Escape` lässt es offen (gemessen), Klick daneben (h1) auch. `role=null`, `aria-label=Workspace-Verwaltung`, kein `role=dialog`/`aria-modal`, kein Close-Button.
- Panel hat sehr wohl einen Box-Shadow (`rgba(0,0,0,.45) 0 12px 28px`) und pro Eintrag einen „Entfernen"-Button — **zwei Vision-Fehlalarme** (siehe 10.7).
- Panel legt sich über die rechte Spalte (Chat-Kopf, Thread-Liste) — bei Popover erwartbar, bei 1280 fast die ganze Spalte.
- „Anlegen" ist bei leerem Feld disabled mit niedrigem Kontrast — Grenzfall.

### 10.4 Tablet 768×1024 (`768x1024-chat.png`)

- **Kopfzeile bricht in zwei Reihen** (Topbar h=101 px). KPI-Strip endet bei x=750 < 768 → **nichts abgeschnitten** (Vision-Fehlalarm).
- **73 overflow-Elemente** — alle innerhalb `.stage-graph-scroll` (cw 478 / sw 680, overflow-x auto): der Graph ist horizontal scrollbar, nicht abgeschnitten.
- `docH 2265` > 1024 → Seite scrollt; beide Unterpanels liegen unter der Falte.
- Tablist steht hier als Sidebar (pos static, top 68) — kein Bottom-Nav-Fix nötig.

### 10.5 Mobil 390×844 (`390x844-chat.png`)

- **NEU (P2): „Sequenz 37" rutscht in eine zweite Zeile** — gemessen: `.top-status` h=71, `.seq` bei y −554, die übrigen Elemente bei y −583.
- „Gruendlich" ist **nicht** rot — gemessen `rgb(210,197,180)` wie die anderen Chips (Vision-Fehlalarm).
- Tab-Bar bleibt `position fixed; bottom 0` — Max-Scroll-Problem 5.2 gilt weiter.
- Chat-Inhalt beginnt erst unterhalb von KPI/Workspace/Laufdauer/Thread-Liste (Dokument 2603 px).

### 10.6 1280×800 (`1280x800-chat-thread.png`)

- **0 Overflow-Elemente** bei 1280 (gemessen), `docH 1600` > 800 → scrollt.
- Mit offenem Workspace-Panel verdeckt das Popover fast die gesamte rechte Spalte (Verweis 3.3/10.3).

### 10.7 Weitere Vision-Fehlalarme aus der Shots-Serie

| Vision | Nachgemessen |
|---|---|
| „Workspace-Panel ohne Schatten" / „keine Aktionen, nur Default" | Box-Shadow vorhanden; „Entfernen"-Button pro Eintrag vorhanden |
| „768: KPI THREADS abgeschnitten" | KPI-Strip right=750 < 768, alle 6 KPIs drin |
| „390: Gruendlich in Rot" | Farbe identisch (210,197,180) |
| „768: kein horizontaler Scroll-Indikator" | `.stage-graph-scroll` overflow-x auto, cw 478 / sw 680 |

### 10.8 Neue echte Befunde aus der Shots-Serie (kompakt)

1. **Leerzustand: zwei gestrichelte Thread-Leerboxen** (80 px + 288 px) — redundant, 288 px toter Raum. (P1)
2. **Leerzustand: „Blockiert 0" in Warn-Orange** — 0 braucht keine Alarmfarbe. (P2)
3. **Workspace-Panel: kein Escape / Klick-außerhalb, kein dialog-Role** — nur der Toggle schließt. (P1)
4. **Mobil 390: „Sequenz 37" bricht in Zeile 2** (Statuszeile 71 px hoch). (P2)
5. **Workspace-Popover deckt bei 1280 fast die ganze Chat-Spalte** — erwartbar, aber ohne sichtbare Abgrenzung. (P2)
