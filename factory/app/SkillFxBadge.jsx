import { fxGlyphFor, skillFxSignature } from './client/fx-pool.mjs'

// Skill-Baustein mit echtem FX-Effekt: Glyph, Shader, Linse, Animation und
// Mutatoren kommen deterministisch aus der Skill-ID (fx-pool). Keine
// erfundenen Werte: unbekannte/leere IDs bleiben beim neutralen Badge.
export default function SkillFxBadge({ skillId }) {
  const sig = skillFxSignature(skillId)
  if (!sig) return <span className="evo-badge">{skillId || 'Skill'}</span>
  const block = sig.blocks[0] || ''
  const title = `FX ${sig.animation} · Shader ${sig.shader} · Linse ${sig.lens} · ${sig.mutators.join(' + ')}`
  return (
    <span
      className={`evo-skill-fx tone-${sig.tone}`}
      data-shader={sig.shader}
      data-lens={sig.lens}
      data-animation={sig.animation}
      data-mutators={sig.mutators.join(',')}
      title={title}
    >
      <span className="evo-skill-glyph" aria-hidden="true">{fxGlyphFor(block) || '✦'}</span>
      <span className="evo-skill-id">{skillId}</span>
    </span>
  )
}
