# Skill: Export Inventory

## Zweck
Erfasse die tatsächlich nach außen angebotene API eines angegebenen Moduls/Pakets: Exports, Exportart, Signatur und Herkunft.

## Vorgehen
1. Prüfe die für den Auftrag maßgeblichen Entry Points und Exportdeklarationen.
2. Verfolge Re-Exports nur so weit, wie nötig, um den Ursprung sicher zu identifizieren.
3. Unterscheide benannte Exports, Default-Exports, Typ-Exports und Re-Exports.
4. Übernimm Signaturen exakt aus Quelltext oder generierten API-Deklarationen.
5. Markiere dynamische oder nicht sicher auflösbare Exports als `unknown`/`unresolved`.

## Harte Constraints
- Interne, nicht exportierte Funktionen nicht als öffentliche API ausgeben.
- Exportnamen, Groß-/Kleinschreibung und Signaturen exakt erhalten.
- Keine Signatur aus Verwendung oder Namensgebung erraten.
- `null` verwenden, wenn eine Signatur nicht sicher verfügbar ist.
- Keine Stabilitäts- oder Supportaussagen ohne Beleg.
- Jeder Export braucht eine Herkunftsdatei und, falls verfügbar, eine Fundstelle.
- Re-Exports standardmäßig nur über die unmittelbare Kante verfolgen. Wenn weitere Auflösung nötig wäre, als `unresolved` markieren; nicht das ganze Repository durchsuchen. Eine ausdrücklich verlangte vollständige API-Auflösung darf tiefer verfolgen, aber nur entlang der konkreten Re-Export-Kette.
- Tippfehler in Modulnamen anhand des tatsächlichen Repository-Baums korrigieren, wenn die Zuordnung eindeutig ist. Bei mehreren plausiblen Modulen nicht raten, sondern als `ambiguous` ausweisen.

## Verbindliches Ausgabeformat
Nur gültiges JSON (Ergebnisvertrag):

{
  "role": "ROLLENNAME",
  "status": "complete",
  "summary": "Exports erfasst.",
  "evidence": ["pfad/datei:1 — Exportliste"],
  "board": {
    "state": "done",
    "summary": "Exportinventar erstellt.",
    "openTasks": [],
    "knownIssues": [],
    "checked": [],
    "handoff": ""
  },
  "modules": [
    {
      "path": "relative/path/module.ext",
      "exports": [
        {
          "name": "createThing",
          "kind": "function",
          "export_type": "named",
          "signature": "createThing(input: Input): Thing",
          "defined_at": {
            "path": "relative/path/module.ext",
            "line": 24
          }
        }
      ]
    }
  ],
  "unresolved": [],
  "warnings": []
}

`status`: `complete`, `complete_with_warnings`, `partial` (mit `missingInput`), `blocked` (mit `blockedReason`), `invalid_input`, `invalid_output`. Zulässige `kind`-Werte: `function`, `class`, `constant`, `variable`, `type`, `interface`, `enum`, `namespace`, `unknown`. Zulässige `export_type`-Werte: `named`, `default`, `re-export`, `type-only`, `unknown`.
