// Darstellungs-Vertrag fuer Agenten. Diese Datei weiss, welche Rolle ein
// Gesicht hat und welche Variante gezeichnet wird — aber nicht, wie das
// aussieht. React, DOM und CSS bleiben draussen.
//
// Varianten:
//   auto      Zustandsbild -> eigenes Portraet -> Rollenzeichen
//   portrait  eigenes Portraet -> Rollenzeichen (kein Posenbild)
//   icon      nur Rollenzeichen
//
// Der Vertrag ist absichtlich klein: eine Rolle, ein optionaler Pool, eine
// Variante hinein; Name, Akzent, Gesicht und Zeichen heraus.
import { identity } from './characters.js'
import { iconForRole } from './agent-icons.js'
import { poolIdFor, portraitById } from './cast.js'
import { PORTRAIT_ASSETS } from './asset-presence.js'

// Keine Wunschliste: nur importierte Portraets gelten. Ist die Liste leer,
// zeigt jeder Agent sein Zeichen — ehrlicher als vier 404-Bilder.
export const PORTRAIT_ART_POOLS = PORTRAIT_ASSETS

// Ein Ort für die Regel „vorhandenes Porträt oder kein Bild“. Ohne diese
// Prüfung würde jede fehlende Pool-Datei als 404 im Browser landen.
export function portraitArtSrc(poolId) {
  const pool = String(poolId || '')
  return PORTRAIT_ART_POOLS.includes(pool) ? portraitById(pool) : null
}

export const AGENT_VISUAL_VARIANTS = Object.freeze(['auto', 'portrait', 'icon'])

const VARIANT_SET = new Set(AGENT_VISUAL_VARIANTS)

export function resolveAgentVisual(role, poolId = null, variant = 'auto') {
  const selected = VARIANT_SET.has(String(variant)) ? String(variant) : 'auto'
  const ident = identity(role, poolId)
  const ownPool = String(poolIdFor(role))
  // Ein fremdes Portraet ist kein Ersatz. Nur der eigene Pool der Rolle darf
  // ein Gesicht tragen; eine zweite Instanz derselben Rolle bekommt ihr
  // Zeichen, nicht das Gesicht einer anderen Figur.
  const pool = String(poolId || ownPool)
  const hasArt = pool === ownPool && PORTRAIT_ART_POOLS.includes(pool)
  const face = selected === 'icon' || !hasArt ? null : portraitById(pool)
  // Kein `...ident`: dessen `portrait` zeigt immer den Rollen-Pool und wuerde
  // bei einer zweiten Instanz wieder ein fremdes Gesicht durchreichen.
  return {
    role: ident.role,
    name: ident.name,
    glyph: ident.glyph,
    accent: ident.accent,
    variant: selected,
    pool,
    face,
    icon: iconForRole(role),
  }
}
