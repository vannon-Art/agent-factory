# Fremde Bestandteile

Das gebaute Bundle (`factory/ui-dist/l4-app.js`) enthält fremden Code und drei
fremde Schriften. Deren Lizenzen gelten für genau diese Teile; der Rest des
Repos steht unter `AGPL-3.0-or-later` (siehe [LICENSE](LICENSE)).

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

## Schriften — SIL Open Font License 1.1

Die Dateien liegen neben ihrem Lizenztext in `factory/ui/`. Eingebunden über
`factory/ui/fonts.css`, im Bundle als Byte-Kopie.

| Schrift | Datei | Lizenz |
|---|---|---|
| Cinzel | `factory/ui/cinzel.woff2` | [`cinzel.OFL.txt`](factory/ui/cinzel.OFL.txt) |
| JetBrains Mono | `factory/ui/jetbrains-mono.woff2` | [`jetbrains-mono.OFL.txt`](factory/ui/jetbrains-mono.OFL.txt) |
| Plus Jakarta Sans | `factory/ui/plus-jakarta-sans.woff2` | [`plus-jakarta-sans.OFL.txt`](factory/ui/plus-jakarta-sans.OFL.txt) |

Die OFL erlaubt Weitergabe und Einbettung; die Schriften dürfen nicht einzeln
verkauft und nicht umbenannt weitergegeben werden. Der volle Text steht in den
drei Dateien, inklusive Copyright-Zeile je Projekt.

## Was hier nicht steht

Alles andere im Repo — Code, Dokumente, Tests, Skripte — steht unter der AGPL,
nicht unter diesen Lizenzen. Bilder und Figuren stehen unter CC BY 4.0; die
Zuordnung steht im README, Abschnitt „Lizenz".
