import { useState } from 'react'
import { nameFor } from '/ui/cast.js'
import { resolveAgentVisual } from '/ui/agent-visuals.js'
import { rarityForLevel } from '/ui/leitstand-scene.js'
import { pickPullCard } from './gacha-logic.js'

const PULL_MS = 2600

// Ein Schritt in der Sprechblase: erst den ganzen Satz zeigen, dann weiter.
export function advanceDialogue(activeRef) {
  const active = activeRef.current
  if (!active) return
  if (!active.done) {
    active.revealed = active.text.length
    active.done = true
    active.holdMs = 900
    return
  }
  activeRef.current = null
}

// Ziehung: eine Enthuellung, kein Wurf. Die Karte kommt aus pickPullCard und
// damit aus echten Zaehlern; dieselbe Lage ergibt dieselbe Karte. Hier gibt es
// kein fetch, kein POST und keinen neuen Agenten — auch nicht als Nebenwirkung
// der Animation.
export function useGachaPull({ store, guild, agents, progression, gachaRef }) {
  const [pulling, setPulling] = useState(false)

  const pull = () => {
    if (pulling) return
    const { kind, card } = pickPullCard({ guild, agents, progression })
    if (kind === 'empty') {
      store.showToast?.('Kein Gildensitz vorhanden — /api/guild liefert keine Sitze.')
      return
    }
    const visual = card.locked ? { face: null } : resolveAgentVisual(card.role)
    const face = visual.face ? new Image() : null
    if (face) face.src = visual.face
    gachaRef.current = {
      phase: 'reveal',
      durationMs: PULL_MS,
      startedAt: performance.now(),
      ageMs: 0,
      card: {
        ...card,
        face,
        rarity: rarityForLevel(card.level),
        roleLabel: card.roleLabel || card.role,
        name: card.name || nameFor(card.role) || card.role,
      },
    }
    setPulling(true)
    setTimeout(() => setPulling(false), PULL_MS)
  }

  return { pulling, pull }
}
