import { useState } from 'react'
import { nameFor } from '/ui/cast.js'
import { resolveAgentVisual } from '/ui/agent-visuals.js'
import { rarityForLevel } from '/ui/leitstand-scene.js'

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

// Ziehung: echte Rolle aus dem Gildensitz, echter Agent in der Laufzeit.
// Die Seltenheit kommt aus dem Rollen-Level, nicht aus einem Würfel.
export function useGachaPull({ store, guild, progression, gachaRef }) {
  const [pulling, setPulling] = useState(false)

  const pull = async () => {
    if (pulling) return
    const seats = Array.isArray(guild?.identities) ? guild.identities : []
    if (!seats.length) {
      store.showToast?.('Kein Gildensitz vorhanden — Ziehung braucht echte Sitze.')
      return
    }
    setPulling(true)
    const seat = seats[Math.floor(Math.random() * seats.length)]
    try {
      const res = await fetch('/api/agents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: seat.role, owner: 'main', parallel: true }),
      })
      const created = await res.json()
      if (!res.ok) throw new Error(created?.error || `HTTP ${res.status}`)
      const level = Number(progression?.roles?.[seat.role]?.level) || 1
      const visual = resolveAgentVisual(seat.role)
      const face = visual.face ? new Image() : null
      if (face) face.src = visual.face
      gachaRef.current = {
        phase: 'reveal',
        durationMs: PULL_MS,
        startedAt: performance.now(),
        ageMs: 0,
        card: {
          face,
          role: seat.role,
          roleLabel: seat.roleLabel || seat.role,
          name: seat.name || nameFor(seat.role) || seat.role,
          level,
          rarity: rarityForLevel(level),
          note: created?.id ? `im Team · ${created.id}` : 'im Team',
        },
      }
      store.refreshAll?.().catch?.(() => {})
    } catch (error) {
      store.showToast?.('Ziehung fehlgeschlagen: ' + (error?.message || 'unbekannt'))
    } finally {
      setPulling(false)
    }
  }

  return { pulling, pull }
}
