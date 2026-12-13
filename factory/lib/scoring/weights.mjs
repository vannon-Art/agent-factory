// Gewichte je Scope: die persistierte Zeile ist ein Override, keine Kopie der
// Code-Defaults. Reine Auslagerung aus model-router.mjs.
import { get, run, withGlobal } from '../db.mjs'
import { resolveWeights } from '../routing-policy.mjs'

const WEIGHT_META = 'routing_weights'
const WEIGHT_CACHE_MS = 2000
let weightCache = { raw: undefined, value: null, at: 0 }

// Die persistierte Zeile ist ein Override, keine Kopie der Code-Defaults.
// Wuerde sie SCOPE_WEIGHTS mitschreiben, waere jedes spaetere Tuning im Code
// fuer immer eingefroren. Sie startet deshalb leer und waechst nur durch
// ausdrueckliche Betreiber-Aenderungen.
export function weightsFor(scope) {
  const cached = weightCache.raw !== undefined && Date.now() - weightCache.at < WEIGHT_CACHE_MS
  if (!cached) {
    // Runtime-Gewichte sind gelernt und gelten fuer alle Projekte. Der
    // explizite globale Kontext verhindert eine Kopie je Workspace.
    withGlobal(() => {
      let raw = ''
      try {
        raw = get('SELECT value FROM meta WHERE key = ?', WEIGHT_META)?.value || ''
      } catch {
        raw = ''
      }
      if (!raw) {
        raw = JSON.stringify({ base: null, scopes: {} })
        try {
          run(
            'INSERT INTO meta(key, value) VALUES (?, ?) ON CONFLICT(key) DO NOTHING',
            WEIGHT_META,
            raw,
          )
          raw = get('SELECT value FROM meta WHERE key = ?', WEIGHT_META)?.value || raw
        } catch {
          raw = ''
        }
      }
      let parsed = null
      try { parsed = raw ? JSON.parse(raw) : null } catch { parsed = null }
      weightCache = { raw, value: parsed, at: Date.now() }
    })
  }
  return resolveWeights(scope, weightCache.value)
}
