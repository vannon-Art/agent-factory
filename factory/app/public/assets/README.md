# F2-Buehnen-Assets

Dieses Paket uebernimmt die fuer die Spielbuehne gedachten Assets des
Referenz-Leitstands und des oeffentlichen Asset-Stores. Es ist keine neue
Bildserie; die Dateien sind unveraendert kopiert (Auswahl und Ablage sind die
einzige Aenderung). Bestandszahlen stehen ausschliesslich im erzeugten Marker
(AGENTS/README/TESTGATE/AUDIT_TESTLINIE), nicht von Hand hier.

## Herkunft

- Figuren, Zustaende, Rollenportraets, Raeume, Requisiten und Schriften:
  `https://github.com/vannon091118/agent-factory`, Stand `main` `2cdf4b7`,
  Verzeichnis `factory/ui/` (Figuren-/Zustandsbilder 384x384, Raeume 1280x720
  bzw. 1060x560, WOFF2-Schriften).
- FX-Overlays (`fx-sparks`, `rain-heavy`, `fog-vignette`, `scanlines`):
  `https://github.com/vannon-Art/factory-assets`, Stand `main` `497a76c`,
  Verzeichnis `fx/`.

## Lizenz und Urheber

- Bilder und Figuren: **CC BY 4.0**, Urheber **Vannon (vannon-Art)**,
  Lizenztext in [`LICENSES/CC-BY-4.0.txt`](LICENSES/CC-BY-4.0.txt),
  Lizenz-URL <https://creativecommons.org/licenses/by/4.0/>.
- Schriften: **SIL Open Font License 1.1**; Lizenztexte liegen neben den
  Dateien in `fonts/*.OFL.txt` (Cinzel, JetBrains Mono, Plus Jakarta Sans).
- Aenderungen: Auswahl der Zustandsbilder, Rollenportraets, Raumfassungen
  (Buehnen- und Vollfassung), Requisiten, FX-Dateien, WAV-Klangbausteine und
  Schriften; Umbenennung der Unterordner und Ablage als Vite-Public-Assets.
  Die Bildinhalte selbst sind unveraendert.

## Verwendung

`factory/app/assetMap.mjs` ist die einzige Pfadwahrheit. Die Kernfiguren
(`shinon`, `vannon`, `lhytaria`, `lillith`, `jenova`) tragen echte Zustaende
(`idle`, `active`, `review`, `waiting`, `failed`, `done`); alle anderen Rollen
mit Portraet zeigen ihr Rollenbild, fehlende Rollen einen ehrlichen Fallback
ohne geliehenes Gesicht. Keine erfundenen Zustaende, Posen oder Bilder.

## FX-Bausteine (neu)

Die neuen FX-Overlays `fx-shards`, `fx-bolt`, `fx-bloom`, `fx-smoke`,
`fx-rune`, `fx-crown`, `fx-ember`, `fx-frost` und `fx-ward` sind eigene, mit
Freepi `generate_image` erzeugte Bausteine (768x768 PNG, Luminanz-Alpha,
Hintergrund transparent). Sie sind frei weiterverarbeitbar (eigene Erzeugung,
keine fremden Rechte) und werden ueber `factory/app/assetMap.mjs`
(`fxSrcByName`) und den FX-Baustein-Pool (`factory/app/client/fx-pool.mjs`)
als kombinierbare Mutatoren/Bausteine referenziert.

## Sound-Bausteine (neu)

Die WAV-Dateien `tone-info`, `tone-good`, `tone-warn`, `tone-bad`,
`tone-loot`, `tone-level`, `tone-skill`, `mob-spawn` und `mob-defeat` sind
prozedural erzeugte 16-Bit-Mono-WAVs (44,1 kHz, deterministische Synthese in
Node, keine fremden Rechte). Sie werden ueber `factory/app/assetMap.mjs`
(`audioSrcByName`), `factory/app/client/sound-pool.mjs` (Tonlage -> Datei,
Gegner-Spawn/Defeat) und `sound-player.mjs`/`use-sound.mjs` abgespielt; der
Schalter „Ton an/aus" in der Kopfzeile (Standard aus) steuert sie.
