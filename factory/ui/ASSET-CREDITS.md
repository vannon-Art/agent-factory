# Asset-Credits

Figuren, Requisiten und Hintergruende: **Vannon (vannon-Art)**,
`vannon-Art/factory-assets` @ `497a76c8a045113669d58f8278d0b2d52ccfbae1`, Lizenz **CC BY 4.0**.

Die vier Kernfiguren mit Character-Lock (Shinon, Vannon, Lhytaria, Lillith)
tragen freigegebene Store-Büsten (`*-close-neutral`, bei Shinon
`close-neutral-red`), zugeschnitten auf 512×512. Lillith nutzt
`lillith-close-neutral`; ihre dunkle Kleidung bleibt im Bild. Dieselben vier
Figuren haben zusätzlich ihre neun freigegebenen Zustandsposen (36 Bilder,
Status `keep`); die Bühne wählt die Pose nach echtem Zustand, nicht nach
Zufall. Jenova hat keinen Character-Lock im Store und damit kein freigegebenes
Bild: Die UI zeigt für sie das neutrale Glyph mit Fragezeichen im Ring aus
`cast.js`. Die Proto-Datei `proto/proto-cast-jenova-stylefill.png` bleibt im Store
liegen, wird aber nicht mehr angefordert.

Die übrigen 25 Rollen der Pipeline tragen ihre Store-Template-Porträts aus
`proto/proto-cast-agent-<rolle>-cut.png` (Status `store-prototype`). Nicht
mehr verwendet: die alten Kern-Porträts im Template-Stil — sie zeigten andere
Gesichter als die freigegebenen Cutouts.

Der Bühnenhintergrund ist `backgrounds/vannon-desk-night-v2.jpg` (Status
`keep`), als `backdrop-desk-night.jpg` importiert. Er ist 2D-Anime wie die
Figuren; die isometrischen 3D-Platten der alten Bureau-Szene bleiben dort.

Die Buehnenplatte `bureau-office-plate.png` ist ein lokal generiertes
Cutaway-Panorama (Status `generated-local`, Lizenz `project-local`) und **kein**
Store-Asset. Die sieben Zonen sind im Bild angelegt. Die sechs
Raumvarianten sind Farbableitungen derselben Platte.

Jenova hat keinen Store-Lock. Das Etikett „Lock fehlt“ bleibt sichtbar; die
Oberfläche zeigt das neutrale Glyph mit Fragezeichen im Ring — kein geliehenes
Gesicht. Für die README wird das beste vorhandene Store-Bild
(`proto/proto-cast-jenova-stylefill.png`, 512×512, Status `prototype`) genutzt
und dort sichtbar als Prototyp geführt.

Details und Hashes: `ASSET-SOURCES.json`.
