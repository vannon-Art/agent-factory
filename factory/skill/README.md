# Skill-Bibliothek (Markdown)

Dieses Verzeichnis enthaelt die Skill-Texte (`*.md`), die Rollen und Skills
inhaltlich beschreiben. Die Laufzeit-Engine liegt absichtlich daneben in
`factory/skills/` (Loader, Auswahl, Validatoren, Fortschritt); der Loader liest
`factory/skill/**/*.md` und ignoriert diese README. Rollen verweisen auf Skills
ueber IDs wie `skill/output-contract.md`; `tests/skills/one-engine.test.mjs`
bewacht die Trennung.
