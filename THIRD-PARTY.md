# Fremde Bestandteile

Das gebaute Bundle (`factory/ui-dist/assets/index-*.js`, Vite-Build) enthält React 19 (MIT). Der Rest des Repos steht unter `AGPL-3.0-or-later` (siehe [LICENSE](LICENSE)).

## React 19 — MIT

Enthalten im Bundle, verteilt als npm-Paket `react` und `react-dom`.

```text
MIT License

Copyright (c) Meta Platforms, Inc. and affiliates.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## F2-Bühnen-Assets — CC BY 4.0 und SIL OFL 1.1

Seit F2 liegen 90 PNG-Dateien, 13 FX-Dateien, 9 WAV-Klangbausteine und 3 WOFF2-Schriften unter `factory/app/public/assets/` (Stand 20.12.2026, gezaehlt per find).
Die vollständige Herkunfts- und Änderungsliste steht in
[`factory/app/public/assets/README.md`](factory/app/public/assets/README.md).

| Bestand | Umfang | Herkunft | Lizenz / Urheber |
|---|---|---|---|
| Zustandsbilder der Kernfiguren | 30 (`state-<id>-<state>-cut.png`, 5 Figuren × 6 Zustände) | `https://github.com/vannon091118/agent-factory`, `main` `2cdf4b7`, `factory/ui/` | CC BY 4.0, Vannon (vannon-Art) |
| Rollenporträts | 30 (`agent-<id>-cut.png`, inkl. 5 Kernrollen) | wie oben | CC BY 4.0, Vannon (vannon-Art) |
| Raumfassungen | 12 (`room-<situation>-stage.png` und `room-<situation>.png`, 6 Situationen) | wie oben | CC BY 4.0, Vannon (vannon-Art) |
| Requisiten | 5 (`prop-{pendant,fern,papers,mug,toolbox}.png`) | wie oben | CC BY 4.0, Vannon (vannon-Art) |
| FX-Overlays | 4 (`fx-sparks`, `rain-heavy`, `fog-vignette`, `scanlines`) | `https://github.com/vannon-Art/factory-assets`, `main` `497a76c`, `fx/` | CC BY 4.0, Vannon (vannon-Art) |
| Schriften | 3 WOFF2 (`cinzel`, `plus-jakarta-sans`, `jetbrains-mono`) | `vannon091118/agent-factory`, `factory/ui/` | SIL Open Font License 1.1 |

- **CC BY 4.0:** Lizenztext in
  [`factory/app/public/assets/LICENSES/CC-BY-4.0.txt`](factory/app/public/assets/LICENSES/CC-BY-4.0.txt),
  Lizenz-URL <https://creativecommons.org/licenses/by/4.0/>. Änderungen: Auswahl,
  Umbenennung der Unterordner und Ablage als Vite-Public-Assets; die Bildinhalte
  selbst sind unverändert.
- **SIL OFL 1.1:** Lizenztexte liegen neben den Schriften unter
  `factory/app/public/assets/fonts/*.OFL.txt` (Cinzel, JetBrains Mono,
  Plus Jakarta Sans).
- **Verwendung:** `factory/app/assetMap.mjs` ist die einzige Pfadwahrheit; die
  Zuordnung Zustand/Rolle → Datei ist in Kapitel 04 der README und in
  `docs/ARCHITEKTUR.md` beschrieben. Es gibt keine erfundenen Bilder oder
  Zustände und keine alten UI-JS/CSS-Dateien aus dem Referenz-Repo.

## Was hier nicht steht

Alles andere im Repo — Code, Dokumente, Tests, Skripte — steht unter der AGPL, nicht unter diesen Lizenzen. Bilder, Figuren und Schriften sind ausschließlich die oben genannten Dateien unter `factory/app/public/assets/`; es gibt keine weiteren Asset-Pfade. Dev-Werkzeuge (Vite, `@vitejs/plugin-react`) sind nicht Teil des ausgelieferten Bundles; ihre Lizenzen stehen in den jeweiligen npm-Paketen.
