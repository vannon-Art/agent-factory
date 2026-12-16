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
Bild. Die UI zeigt auf ausdrückliche Entscheidung des Eigentümers
(2026-12-15) ihr vorhandenes Prototyp-Porträt `agent-jenova.png`
(Store-Prototyp `proto/proto-cast-jenova-stylefill.png`, Status
`prototype`) statt des neutralen Glyphs — sichtbar wie bis gestern,
bis der Store sie freigibt.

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

Jenova hat keinen Store-Lock. Die Oberfläche zeigt ihr Prototyp-Porträt
(siehe oben, Eigentümer-Entscheidung 2026-12-15); der Status `prototype`
bleibt unverändert und wird hier geführt, statt ihn zu verschweigen.
Für die README wird dasselbe Bild
(`proto/proto-cast-jenova-stylefill.png`, 512×512, Status `prototype`) genutzt
und dort sichtbar als Prototyp geführt.

Die Ganzkörper-Cuts (`agent-<rolle>-cut.png` fuer alle Pool-Rollen) und
Jenovas Zustands-Cuts (`state-jenova-*-cut.png`) stammen aus dem
Schwester-Repo `vannon091118/agent-factory` (AGPLv3) und wurden am
2026-12-15 auf Entscheidung des Eigentuemers hierher uebernommen.
`ASSET-SOURCES.json` fuehrt die Store-Importe aus `factory-assets` mit ihren
Hashes; diese zusaetzlichen Cuts sind hier dokumentiert.

Details und Hashes der Store-Importe: `ASSET-SOURCES.json`.
