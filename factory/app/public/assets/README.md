# F2-Buehnen-Assets

Dieses Paket uebernimmt die fuer die Spielbuehne gedachten Assets des
Referenz-Leitstands und des oeffentlichen Asset-Stores. Es ist keine neue
Bildserie; die Dateien sind unveraendert kopiert (Auswahl und Ablage sind die
einzige Aenderung).

## Herkunft

- Figuren, Zustaende, Rollenportraets, Raeume, Requisiten und Schriften:
  `https://github.com/vannon091118/agent-factory`, Stand `main` `2cdf4b7`,
  Verzeichnis `factory/ui/` (Figuren-/Zustandsbilder 384x384, Raeume 1280x720
  bzw. 1060x560, drei WOFF2-Schriften).
- FX-Overlays (`fx-sparks`, `rain-heavy`, `fog-vignette`, `scanlines`):
  `https://github.com/vannon-Art/factory-assets`, Stand `main` `497a76c`,
  Verzeichnis `fx/`.

## Lizenz und Urheber

- Bilder und Figuren: **CC BY 4.0**, Urheber **Vannon (vannon-Art)**,
  Lizenztext in [`LICENSES/CC-BY-4.0.txt`](LICENSES/CC-BY-4.0.txt),
  Lizenz-URL <https://creativecommons.org/licenses/by/4.0/>.
- Schriften: **SIL Open Font License 1.1**; Lizenztexte liegen neben den
  Dateien in `fonts/*.OFL.txt` (Cinzel, JetBrains Mono, Plus Jakarta Sans).
- Aenderungen: Auswahl der 30 Zustandsbilder, 30 Rollenportraets, 12
  Raumfassungen (6 Situationen, Buehnen- und Vollfassung), 5 Requisiten, 4
  FX-Dateien und 3 Schriften; Umbenennung der Unterordner und Ablage als
  Vite-Public-Assets. Die Bildinhalte selbst sind unveraendert.

## Verwendung

`factory/app/assetMap.mjs` ist die einzige Pfadwahrheit. Die fuenf Kernfiguren
(`shinon`, `vannon`, `lhytaria`, `lillith`, `jenova`) tragen sechs echte
Zustaende (`idle`, `active`, `review`, `waiting`, `failed`, `done`); alle
anderen Rollen mit Portraet zeigen ihr Rollenbild, fehlende Rollen einen
ehrlichen Fallback ohne geliehenes Gesicht. Keine erfundenen Zustaende,
Posen oder Bilder.
