// Stabile Rollen-Identitaet, unabhaengig von der Agenten-Instanz. Zwei
// Instanzen derselben Rolle teilen Gesicht und Glyph, bleiben aber getrennte
// Knoten. Kein Math.random: derselbe Reload zeigt dieselbe Identitaet.
import { PORTRAIT_MARKS, ROLE_PORTRAIT, accentFor, canonicalRole, nameFor, portraitById, portraitSrc } from '/ui/cast.js'

// Monogramme, die aus dem Charakterblatt stammen: Shinon und Aoi behalten ihre
// zwei Buchstaben, alle anderen Rollen nehmen die ersten zwei Zeichen.
const GLYPH = { orchestrator: 'SH', 'department-manager': 'AO' }

// `portraitId` kommt aus der Instanz-Zuweisung (cast.js assignPortraits).
// Ohne Angabe traegt die Rolle ihr Standardgesicht; mit Angabe traegt die
// Instanz ihr eigenes. Name und Ring bleiben rollenfest.
export function identity(role, portraitId = null) {
  const key = String(role || '')
  const compact = key.replace(/[^a-z0-9]/gi, '')
  return {
    role: key,
    // Shinon und Aoi sind Namen, keine zweite Farbe. Alle anderen Rollen tragen
    // ihren eigenen Namen nur, wenn das Charakterblatt einen kennt.
    name: nameFor(key),
    glyph: GLYPH[key] || (compact.slice(0, 2) || '??').toUpperCase(),
    accent: accentFor(key),
    portrait: portraitId ? portraitById(portraitId) : portraitSrc(key),
  }
}

// Die Gattung der Figur, unabhaengig vom Personennamen. Die Buehne zeigt sie
// im Titel, weil eine Rolle mehrfach stehen darf: „Hana · Sitz 2, Runenleserin“
// bleibt lesbar, drei gleiche „Hana“ nicht.
export function archetypeFor(role) {
  return PORTRAIT_MARKS[ROLE_PORTRAIT[canonicalRole(role)]]?.archetype || ''
}
