# Roadmap

Diese Roadmap hält offene Punkte und mögliche nächste Schritte fest. Sie ist keine Zusage über Termine, Versionen oder Reihenfolge. Erledigte Arbeit steht im [CHANGELOG](CHANGELOG.md). Die Version ist laut `factory/release.json` derzeit eingefroren; ein Release wird mit `npm run release:thaw` geöffnet.

## Zuletzt erledigt (15.12.2026)

- Event-Pipeline-Suite wieder lauffähig: fehlender Browser-Event-Client `factory/ui/events-client.js` wiederhergestellt; Vertrag für Envelope, Dedupe, Lücken-Recovery, Reconnect, Herzschlag, Truncation und Vertragsversion getestet.
- Dogfood-Evidenztabelle korrigiert: `factory_patches` mit `action: "apply"` ist die MCP-Sperre für `FACTORY_PATCH_MCP_APPLY`, nicht `dispatch_jobs`. Auf geschlossener Session liefern Schwarm und Mission HTTP 409; der Job-Eingang liefert HTTP 400. Die Archiv-Route liefert 409 nur bei aktiven Aufträgen.
- Doku-Struktur neu geordnet: README als Präsentation mit erzeugten Bannern, neue Systemarchitektur, diese Roadmap, entschlackte AGENTS.md, sauberer CHANGELOG, stale Docs umgestellt oder als historisch markiert. Die UI-Doku ist auf `docs/UI-ARCHITECTURE.md` gekürzt; frühere UI-Design-, Bühnen-, Desktop- und Asset-Inventar-Dokumente sind entfernt.
- Laufende UI-Arbeit auf `sammel` vollständig einbezogen: Visual-Novel-Idle-Stil, alle Figuren und lesbare Technik-Daten, Auftragskante umgeht ruhende Nachbarfiguren, Technik-Panel als Karte mit lesbaren Kanten, Bühne spricht mit Aufgabe, Farbe und Richtung.

## Offene Punkte und mögliche nächste Schritte

- **Events im Tiefenlauf:** Die events-Suite ist nicht Teil des schnellen Gates. Eine Einbindung in einen regelmäßigen CI-Lauf oder einen eigenen Bereichslauf ist offen.
- **Event-Client in der Oberfläche:** Die aktuelle Oberfläche pollt über `api.js`. Ob die Bühne SSE für Zustandswechsel nutzt, ist offen und kann gegen den Polling-Pfad gemessen werden; der Client bleibt über `events-pipeline` geprüft.
- **Assets:** Der Store [vannon-Art/factory-assets](https://github.com/vannon-Art/factory-assets) bleibt eine optionale Bezugsquelle für Figuren, Requisiten und Hintergründe; die Nutzung ist freiwillig. Aktuelle Store-Dateien und Prototyp-Porträts stehen in [ASSET-CREDITS.md](factory/ui/ASSET-CREDITS.md) und [ASSET-SOURCES.json](factory/ui/ASSET-SOURCES.json). Offen ist, ob und welche Prototyp-Porträts später durch andere Bilder oder Store-Assets ersetzt werden; Jenova hat weiterhin keinen Character-Lock im Store.
- **Bühne und Bedienung:** Mögliche Verbesserungen sind Zustandsposen aus echten Signalen, klare Kanten und Labels, Tastaturbedienung, Kontraste, reduzierte Bewegung und ehrliche Leerzustände. Screenshots oder Messungen können im Demo-Bericht belegt werden.
- **Live-Nachweise:** Die Workflows für Live-Benchmark und Live-E2E sind eingecheckt und an Schlüssel und Freigabe gebunden. Ohne Schlüssel bleibt der Status experimentell.
- **Doku-Pflege:** Links und Pfade in lebenden Dokumenten können in Gate 0 geprüft werden; Bestandszahlen kommen weiter aus maschinellen Quellen wie `INVENTAR.csv`.

## Später / Backlog

- WebGL-Shader-Schicht für Effekte mit echtem Datenbezug; Canvas 2D bleibt die Grundlage mit Fallback.
- Sprite-Atlas oder komprimierte Zustandsbilder, falls die Ladezeit der Einzelposen messbar stört.
- Kampf-Szene für Battles mit echten Stimmen und Zuständen; dekorative Animation ohne Ereignis ist derzeit nicht geplant.
- Sound-Dateien statt der jetzigen WebAudio-Synthese, falls sich ein messbarer Qualitätsgewinn zeigt; Sound bleibt hinter einer Nutzergeste und abschaltbar.
- Pinch-Zoom und Gesten auf echten Mobilgeräten prüfen.
- Weitere Provider- und Modellprofile, sobald ein Provider mit Schlüssel und messbarer Qualität belegt ist.

## Aktuell nicht im Fokus

- Automatischer Versionsbump bei normalen Merges.
- Eine zweite Oberfläche, eine zweite Stage-Registry oder eine Rückkehr zur entfernten Bureau-Szene sind derzeit nicht vorgesehen.
- Erfundene Agenten, Jobs, XP, Drops, Character-Locks oder Platzhalterbilder als angeblich echte Daten.
- Handgepflegte Bestandszahlen in lebenden Dokumenten.
- Release- oder Deploy-Automatik ohne ausdrückliche Betreiberfreigabe.
