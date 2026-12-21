// Pool-API: die Provider- und key-uebergreifende Sicht fuer die UI.
// Jeder Key ist eine eigene Budget-Einheit (totalKeys); die Live-Zaehler
// kommen aus dem Key-Router. Antworten tragen keine Key-Werte.
import { requireMethod, sendJson } from './http.mjs'
import { listAvailableProviders } from '../runtime/providers.mjs'

export function handlePool({ req, res, runtime } = {}) {
  requireMethod(req, ['GET'])
  const pools = listAvailableProviders({
    providers: runtime.settings?.providers,
    env: runtime.settings?.env,
    root: runtime.settings?.root,
    getValues: runtime.settings?.getValues,
  })
  const live = typeof runtime.keyPool?.snapshot === 'function' ? runtime.keyPool.snapshot() : []
  sendJson(res, 200, { pool: pools, live })
}
