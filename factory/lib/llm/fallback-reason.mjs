// Warum steht eine andere Route vorn als der Pin? Diese Datei antwortet aus
// Fakten: Schluesselzahl des Pins, ob er in der Rangfolge vorkommt, ob ein
// Modellwunsch woanders liegt. Vorher stand im Trace fest 'no_key', auch wenn
// der Pin zwei gueltige Schluessel hatte — eine Behauptung ohne Messung.
import { getProvider } from '../providers.mjs'
import { keyCount } from '../router.mjs'

/**
 * @param {object} input
 * @param {string} input.pinnedProvider Provider, auf den der Aufruf gepinnt war
 * @param {Array} input.routes Rangfolge, die der Executor bekommt
 * @param {string|null} input.wantedModel Modellwunsch des Aufrufs
 * @param {string|null} input.given Grund, den der Aufrufer schon kennt
 * @returns {Promise<object>} `grund` plus die Zahlen, die ihn stuetzen
 */
export function fallbackReasonFor({ pinnedProvider, routes, wantedModel = '', given = null }) {
  const von = String(pinnedProvider || '')
  const nach = routes?.[0]?.providerId || null
  const schluessel = von ? keyCount(von) : 0
  const inRoutes = Boolean(von) && (routes || []).some((route) => route.providerId === von)
  const reihenfolge = (routes || []).slice(0, 4).map((route) => `${route.providerId}/${route.model?.id || '-'}`)
  if (given) {
    // Der Aufrufer weiss es besser (Contract-Advance, Wartezeit): sein Grund
    // bleibt, die Zahlen kommen dazu.
    return { grund: given, schluessel, inRoutes, reihenfolge }
  }
  const provider = von ? getProvider(von) : null
  let grund = 'route_ranked'
  if (!provider) grund = 'unknown_provider'
  else if (schluessel === 0) grund = 'no_key'
  else if (!inRoutes) grund = wantedModel ? 'pin_elsewhere' : 'not_routable'
  return { grund, schluessel, inRoutes, reihenfolge, nach }
}
