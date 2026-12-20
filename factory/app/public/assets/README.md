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
  Raumfassungen (6 Situationen, Buehnen- und Vollfassung), 5 Requisiten, 13
  FX-Dateien, 9 WAV-Klangbausteine und 3 Schriften; Umbenennung der
  Unterordner und Ablage als Vite-Public-Assets. Die Bildinhalte selbst sind
  unveraendert; Zaehler gezaehlt am Baum (Stand 20.12.2026).

## Verwendung

`factory/app/assetMap.mjs` ist die einzige Pfadwahrheit. Die fuenf Kernfiguren
(`shinon`, `vannon`, `lhytaria`, `lillith`, `jenova`) tragen sechs echte
Zustaende (`idle`, `active`, `review`, `waiting`, `failed`, `done`); alle
anderen Rollen mit Portraet zeigen ihr Rollenbild, fehlende Rollen einen
ehrlichen Fallback ohne geliehenes Gesicht. Keine erfundenen Zustaende,
Posen oder Bilder.

## FX-Bausteine (neu, 9 Stueck)

Die neun neuen FX-Overlays `fx-shards`, `fx-bolt`, `fx-bloom`, `fx-smoke`,
`fx-rune`, `fx-crown`, `fx-ember`, `fx-frost` und `fx-ward` sind eigene, mit
Freepi `generate_image` erzeugte Bausteine (768x768 PNG, Luminanz-Alpha,
Hintergrund transparent). Sie sind frei weiterverarbeitbar (eigene Erzeugung,
keine fremden Rechte) und werden ueber `factory/app/assetMap.mjs`
(`fxSrcByName`) und den FX-Baustein-Pool (`factory/app/client/fx-pool.mjs`)
als kombinierbare Mutatoren/Bausteine referenziert.

## Sound-Bausteine (neu, 9 Stueck)

Die neun WAV-Dateien `tone-info`, `tone-good`, `tone-warn`, `tone-bad`,
`tone-loot`, `tone-level`, `tone-skill`, `mob-spawn` und `mob-defeat` sind
prozedural erzeugte 16-Bit-Mono-WAVs (44,1 kHz, deterministische Synthese in
Node, keine fremden Rechte). Sie werden ueber `factory/app/assetMap.mjs`
(`audioSrcByName`), `factory/app/client/sound-pool.mjs` (Tonlage -> Datei,
Gegner-Spawn/Defeat) und `sound-player.mjs`/`use-sound.mjs` abgespielt; der
Schalter „Ton an/aus" in der Kopfzeile (Standard aus) steuert sie.
