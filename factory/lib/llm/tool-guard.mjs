// Werkzeuge sind keine Zutat. Ein Turn, der sie braucht, darf nicht auf ein
// Modell fallen, das keine aufrufen kann — sonst geht ein Manager-Prompt ohne
// `tools` raus, das Modell antwortet mit Text, und am Ende steht ein
// `partial` (Exit 96) im Contract, das wie ein Modellfehler aussieht.
//
// Bis hierher fiel die Liste in `request.mjs` still: `supportsTools: false`
// liess `tools` und `tool_choice` aus dem Body. Kein Trace, keine Pruefung,
// keine Spur. Genau dieser Pfad ist jetzt eine benannte Ablehnung.
import { trace } from '../trace.mjs'

export const TOOLS_UNSUPPORTED = 'tools_unsupported'

export function supportsTools(route) {
  return route?.model?.supportsTools !== false
}

const label = (route) => `${route?.providerId || '-'}/${route?.model?.id || '-'}`

/**
 * Filtert Routen, die die angebotenen Werkzeuge nicht ausfuehren koennen.
 * Ohne Werkzeugbedarf bleibt die Rangfolge unveraendert; `maxSteps: 0` fragt
 * bewusst ohne Werkzeuge und darf jedes Modell nehmen.
 */
export async function guardRouteTools({ routes, needsTools, role = '', jobId = null }) {
  if (!needsTools || !Array.isArray(routes) || !routes.length) return routes
  const usable = routes.filter(supportsTools)
  if (!usable.length) {
    const modelle = routes.map(label)
    await trace('routing.tools_required', {
      jobId,
      role,
      grund: 'modell_ohne_werkzeuge',
      modelle,
      werkzeuge: 'angefordert',
    })
    throw Object.assign(
      new Error(`Rolle ${role || '-'} braucht Werkzeuge, aber keine Route kann sie aufrufen: ${modelle.join(', ')}`),
      { code: TOOLS_UNSUPPORTED, models: modelle },
    )
  }
  if (usable.length !== routes.length) {
    await trace('routing.tools_filtered', {
      jobId,
      role,
      verworfen: routes.filter((route) => !supportsTools(route)).map(label),
      verbleibend: usable.length,
    })
  }
  return usable
}
