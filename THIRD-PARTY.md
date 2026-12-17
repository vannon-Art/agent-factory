# Fremde Bestandteile

Das gebaute Bundle (`factory/ui-dist/assets/index-*.js`, Vite-Build) enthält React 19 (MIT). Der Rest des Repos steht unter `AGPL-3.0-or-later` (siehe [LICENSE](LICENSE)). Derzeit liegen keine Schrift- oder Bilddateien im Baum; frühere Verweise auf `factory/ui/*.woff2` und `factory/ui-dist/l4-app.js` waren tote Pfade und sind entfernt.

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

## Schriften — derzeit keine im Baum

Es sind keine WOFF2-Dateien und keine OFL-Texte im Repository. Der Asset-Store `vannon-Art/factory-assets` ist öffentlich per GitHub erreichbar (Bilder/Paletten CC BY 4.0, Schriften SIL OFL 1.1); eine separate ARTSTYLE-Doku wurde in den Hauptbäumen nicht gefunden. Die Übernahme von Bildern oder Schriften erfolgt erst nach Stil- und Lizenzprüfung; dann werden die Lizenztexte mitgeliefert. Keine erfundenen Pfade oder Lizenzbehauptungen.

## Was hier nicht steht

Alles andere im Repo — Code, Dokumente, Tests, Skripte — steht unter der AGPL, nicht unter diesen Lizenzen. Es sind keine Bilder oder Figuren im Baum; frühere CC-BY-4.0-Verweise auf `factory/ui/*` sind entfernt, bis Assets tatsächlich mit Attribution vorliegen. Dev-Werkzeuge (Vite, `@vitejs/plugin-react`, Playwright) sind nicht Teil des ausgelieferten Bundles; ihre Lizenzen stehen in den jeweiligen npm-Paketen.
