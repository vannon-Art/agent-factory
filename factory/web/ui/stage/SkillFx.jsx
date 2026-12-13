// Faehigkeits-Effekte auf der Buehne. Stufe 1 setzt die Form des Skills an
// seinen Anker — die Figur, die ihn aktiviert hat. Stufe 2 haengt die
// Partikelbahn und einen zweiten Ring dazu. Eine Fusion (Secret Power) nimmt
// Farbe A und Form B, verdoppelt die Partikel und legt einen Gravitationsring
// darunter. Alle Farben kommen aus der Aktivierung, keine werden erfunden.
import React, { useMemo } from 'react'
import {
  buildProgressionIndex,
  customFxShapePath,
  normalizeAnimSpec,
  resolveActiveSkillActivations,
} from '/ui/progression.js'

function dashFor(trailStyle) {
  if (trailStyle === 'dashed') return '6 4'
  if (trailStyle === 'dotted') return '2 4'
  if (trailStyle === 'orbit') return '10 5'
  return undefined
}

function SkillMark({ act, x, y, index }) {
  const spec = normalizeAnimSpec(act.animationSpec)
  const fusion = Boolean(act.isSecretPower)
  const tier = fusion ? 3 : Number(act.level) >= 2 ? 2 : 1
  const radius = 40 + index * 5 + (fusion ? 8 : 0)
  const dash = dashFor(spec.trailStyle)
  const shape = customFxShapePath(spec.auraShape, x, y, radius)
  const particleCount = fusion
    ? Math.min(10, spec.particleCount * 2)
    : Math.min(8, spec.particleCount)

  return (
    <g
      className={'skill-custom-fx preset-' + spec.preset + ' shape-' + spec.auraShape +
        ' intensity-' + spec.intensity + ' sfx-tier-' + tier + (fusion ? ' is-fusion' : '')}
      data-skill-fx={act.skillKey}
      data-skill-tier={tier}
      style={{
        '--fx-c1': spec.primaryColor,
        '--fx-c2': spec.secondaryColor,
        '--fx-dur': Math.max(900, spec.durationMs) + 'ms',
      }}
    >
      {shape ? (
        <path className="skill-fx-shape" d={shape} strokeDasharray={dash} />
      ) : (
        <circle className="skill-fx-shape" cx={x} cy={y} r={radius} strokeDasharray={dash} />
      )}
      {spec.auraShape === 'wave' || fusion ? (
        <circle className="skill-fx-shape is-outer" cx={x} cy={y} r={radius + 6} strokeDasharray={dash} />
      ) : null}

      {tier >= 2 ? (
        <g
          className="sfx-orbit"
          style={{ '--sfx-cx': x + 'px', '--sfx-cy': y + 'px' }}
        >
          {Array.from({ length: particleCount }, (_, p) => {
            const angle = ((Math.PI * 2) / particleCount) * p - Math.PI / 2
            const px = (x + Math.cos(angle) * (radius + 1)).toFixed(1)
            const py = (y + Math.sin(angle) * (radius + 1)).toFixed(1)
            const delay = (p * (spec.durationMs / Math.max(2, particleCount)) * 0.45).toFixed(0)
            return (
              <circle
                key={p}
                className="skill-fx-particle"
                cx={px}
                cy={py}
                r={spec.intensity >= 3 || fusion ? 2.8 : 2.2}
                style={{ '--fx-delay': delay + 'ms' }}
              />
            )
          })}
        </g>
      ) : null}

      {fusion ? (
        <circle className="sfx-gravity" cx={x} cy={y} r={radius + 12} />
      ) : null}

      {/* Der Anker: der Effekt haengt an dieser Figur, nicht am Panel. */}
      <circle className="sfx-anchor" cx={x} cy={y + 30} r={fusion ? 2 : 1.5} />
    </g>
  )
}

export function SkillFxLayer({ nodes = [], posOf, jobs = [], progression = null, recentEvents = [], now }) {
  const progIndex = useMemo(() => buildProgressionIndex(progression), [progression])
  const marks = useMemo(() => {
    const out = []
    for (const node of nodes) {
      const pos = posOf?.get(node.id)
      if (!pos) continue
      const activations = resolveActiveSkillActivations(node, jobs, progIndex, recentEvents, now)
      if (activations.length) out.push({ id: node.id, x: pos.x, y: pos.y, activations })
    }
    return out
  }, [nodes, posOf, jobs, progIndex, recentEvents, now])

  if (!marks.length) return null
  return (
    <g className="pn-fx" aria-hidden="true">
      {marks.map((mark) => mark.activations.slice(0, 2).map((act, index) => (
        <SkillMark
          key={mark.id + ':' + (act.skillKey || index) + ':' + index}
          act={act}
          x={mark.x}
          y={mark.y}
          index={index}
        />
      )))}
    </g>
  )
}
