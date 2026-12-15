# README-Bildquellen

Stand: 2026-12-15. Die README nutzt 17 Bilder in zwei Kategorien.

## Store-Originale

Zehn Originaldateien mit Manifest-Status `keep` und ein dokumentierter
Prototyp stammen unverändert aus `vannon-Art/factory-assets` @
`497a76c8a045113669d58f8278d0b2d52ccfbae1`, in vollständiger Auflösung und
ohne Neukompression: zwei Hintergründe, vier Figuren-Büsten in ihrer
Charakterhaltung, zwei Ganzkörperposen und zwei Requisiten (Badge,
Datenträger). Die einzige dokumentierte Ausnahme ist Jenova: Der Store führt
keinen Character-Lock und kein `keep`-Bild für sie; die README nutzt deshalb
das größte vorhandene Jenova-Bild (`proto/proto-cast-jenova-stylefill.png`,
512×512, Status `prototype`). Lizenz: CC BY 4.0, Nennung **Vannon
(vannon-Art)**.

| Datei | Store-Pfad | Maße | Bytes | SHA-256 | Status |
|---|---|---:|---:|---|---|
| `chapter-01-city.jpg` | `backgrounds/ext-window-apartment-night.jpg` | 832×624 | 101003 | `1a029e5f766f6fdc4be8ea91c0c63d491da0ab809033b16e4d22f81947e077c8` | keep |
| `chapter-06-rooftop.jpg` | `backgrounds/rooftop-night.jpg` | 832×1248 | 67085 | `51b4e4ae8e8cb1e39a2d4395c0ef99adb0aa92621565c0c42b64971796baf77c` | keep |
| `cast-shinon.png` | `cutouts/shinon-close-skeptical-v2.png` | 832×1220 | 706951 | `a6495ad552417976e436ee62ebe8339de2b34f70f96fb80982c9d875944854bb` | keep |
| `cast-vannon.png` | `cutouts/vannon-close-skeptical.png` | 832×1223 | 941461 | `aa2bbe332fc0fbfd389b6c60be892d2608405cb32407eac2962e6c00ae26ffc0` | keep |
| `cast-lhytaria.png` | `cutouts/lhytaria-close-skeptical.png` | 832×1101 | 768878 | `6537286b615ee8e19eb8de7ed8806bf827f792542dfc95769cdd6353d24c5adf` | keep |
| `cast-lillith.png` | `cutouts/lillith-close-amused.png` | 876×1206 | 1307880 | `f4a2c0b08f299271267a3fba1a5c03bbfa122c357b91319eeb8ea4a78517c2a3` | keep |
| `scene-shinon.png` | `cutouts/shinon-hero-heroic.png` | 671×1208 | 449266 | `b70bf828823a1d9bf209bc901ebb40c2019d9af7de69cd0b70008b3564bdd77d` | keep |
| `scene-vannon.png` | `cutouts/vannon-desk-full-neutral-front.png` | 506×1153 | 681279 | `5ae232b2e0d44d3def345a7754798d5a102b175d00116c45c8d5d902255455db` | keep |
| `cast-jenova.png` | `proto/proto-cast-jenova-stylefill.png` | 512×512 | 130778 | `f039e43fa881eef718d781f6bc6017a5dc8c1053915308f3b89e2dc44ea6129d` | prototype (dokumentierte Ausnahme) |
| `prop-badge.png` | `props/badge.png` | 306×975 | 126747 | `aa962a6b651a2630c4a67525c3f5a7f2e7ff0c72b0ceb74d7649b87ab77a8a89` | keep |
| `prop-data-drive.png` | `props/data-drive.png` | 625×412 | 146581 | `36716b34327415652ba266a90151ce4a59b114c7f7ae6d412bf30529892dd7e5` | keep |

## Generierte Szenenillustrationen

Sechs Szenen sind neu generiert und **keine Store-Assets**: Titelbild
(Shinon), Delegation (Shinon), Werkstatt (Vannon), Editing (Lhytaria), Review
(Lillith) und Crosschecking (Jenova). Jede Szene wurde mit der jeweiligen
Store-Büste als Bildreferenz erzeugt und visuell gegen sie geprüft, damit
Gesicht, Frisur, Augen und Kleidung über Porträt, Dialog und Szene konsistent
bleiben. Die Bilder liegen als JPEG (Qualität 88, 1392×752) in
`docs/assets/readme/generated/`; sie sind kein `keep`, kein Runtime-Screenshot
und kein Live-Nachweis. Die Charakterdesigns und Referenzbilder stammen aus
`vannon-Art/factory-assets` (CC BY 4.0, Vannon / vannon-Art).

| Datei | Szene | Referenz (Store-Pfad) | Maße | Bytes | SHA-256 |
|---|---|---|---:|---:|---|
| `generated/title-factory.jpg` | Titelbild: Orchestrierungsfläche bei Nacht | `cast-shinon.png` (`cutouts/shinon-close-skeptical-v2.png`) | 1392×752 | 191350 | `3a84160d2436e80fe0dc52b23e16840fba26f2648f81e91f1af88f28cced678a` |
| `generated/station-shinon.jpg` | Delegationszentrale bei Nacht: Missionskarte auf verzweigtem Netz | `cast-shinon.png` (`cutouts/shinon-close-skeptical-v2.png`) | 1392×752 | 189365 | `7a9979fa0850d854c00de115378f1afbdbdaf3a799361f1fb3124453b0e7b9d0` |
| `generated/station-vannon.jpg` | Werkstatt bei Nacht | `cast-vannon.png` (`cutouts/vannon-close-skeptical.png`) | 1392×752 | 179667 | `14db4a98524fff33023606bc672ff2ca5606adecd6280f25e7bb05a7d0998f6d` |
| `generated/station-lhytaria.jpg` | Editing-Tisch bei Nacht | `cast-lhytaria.png` (`cutouts/lhytaria-close-skeptical.png`) | 1392×752 | 148182 | `266cb4ea429d62c176583563207a52160758f959369a45a70189a70b0d0ca8e5` |
| `generated/station-lillith.jpg` | Review-Büro bei Nacht | `cast-lillith.png` (`cutouts/lillith-close-amused.png`) | 1392×752 | 171327 | `9e455a0784b511a750d58e0bc3b21801d50e408ad0888828e4c0a64457a0b5da` |
| `generated/station-jenova.jpg` | Crosschecking-Archiv bei Nacht | `cast-jenova.png` (`proto/proto-cast-jenova-stylefill.png`, prototype) | 1392×752 | 232454 | `f6c92b98e9cbfd10adc1e8a3ebc2393997a97a3483232539de63b9e87152aa65` |

Herkunft und Prüfung der Store-Dateien: gegen `MANIFEST.json` am
Referenz-Commit geprüft (Status, Maße, SHA-256) und unverändert nach
`docs/assets/readme/` kopiert. Die generierten Szenen wurden nach der
Bildgenerierung auf 1392×752 geprüft und als JPEG gespeichert.
