# Skill-Engine (Laufzeit)

Dieses Verzeichnis enthaelt die JavaScript-Engine (`loader.mjs`, `select.mjs`,
`run.mjs`, `progression.mjs`, `model.mjs`, `index.mjs`). Sie liest die
Markdown-Bibliothek aus `factory/skill/**/*.md`, die Rollen-Trigger aus
`factory/roles/*.txt` und die eingebauten Skills; `createSkillEngine()` ist die
einzige Fassade. Die Skill-Texte selbst liegen nicht hier, sondern in
`factory/skill/`.
