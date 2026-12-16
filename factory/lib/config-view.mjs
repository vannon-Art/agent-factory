// Eine Ansicht fuer UI/API: Provider, Modell, Base und Key-Zahlen.
import { activeProvider, providerStatus, allKeyNames } from './providers.mjs'
import { poolView } from './model-router.mjs'
import { dataKeyList, effectiveEnv, envSource, envStatus, envFileLabel } from './env.mjs'
import { MAX_PROVIDER_KEYS } from './keys.mjs'
import { modelConfig, rpmLimitFor } from './router.mjs'
import { config } from './store.mjs'

export function configView() {
  const provider = activeProvider()
  const model = modelConfig()
  const providers = providerStatus()
  const p = providers.find((item) => item.id === provider.id)
  if (!p) throw new Error(`Provider nicht gefunden: ${provider.id}`)
  let host = model.baseUrl
  try {
    host = new URL(model.baseUrl).host
  // Bestand: ein unbrauchbarer baseUrl faellt auf den Rohwert; die Anzeige bleibt lesbar.
  } catch {}
  // total ist die Overlay-Summe ueber alle Key-Slots eines Providers. Sie ist
  // die Zahl, gegen die add/save pruefen; effective bleibt die tatsaechliche
  // Routing-Sicht (Prozess gewinnt).
  // Stillgelegte Provider (github, retired) gehoeren nicht in die waehlbare
  // Liste: deklariert = lebend. Der Eintrag bleibt in der Registry als
  // Historie, zaehlt aber nicht als verfuegbarer Provider (Audit: 12
  // deklariert, 11 lebend).
  const providerViews = providers.filter((entry) => !entry.retired).map((entry) => {
    const rpmLimit = rpmLimitFor(entry.id)
    const effective = Math.max(0, Number(entry.keyCount) || 0)
    return {
      ...entry,
      total: Math.min(MAX_PROVIDER_KEYS, (entry.keyEnv || []).reduce((sum, keyName) => sum + dataKeyList(keyName).length, 0)),
      rpmLimit,
      expectedLimit: effective * rpmLimit,
    }
  })
  const keys = envStatus(allKeyNames()).map((entry) => ({
    ...entry,
    overlayCount: dataKeyList(entry.name).length,
  }))
  // Eine Zahl, eine Quelle: der Modelle-Drawer und `/api/pool` lesen denselben
  // Zaehler. Vorher holte die UI `/api/pool` einmal beim Oeffnen und malte die
  // Zeile nie neu; nach "+ Pool" stand "1 im Pool" neben "Pool gesamt: 0 / 0".
  const pool = poolView()
  return {
    provider: {
      id: p.id,
      name: p.name,
      free: p.free,
      retired: p.retired,
      auth: p.auth,
      docs: p.docs,
      keyUrl: p.keyUrl || null,
      notes: p.notes,
      // Die aufgeloeste Base, nicht das leere Custom-Template. Sonst geht die
      // eingegebene URL beim erneuten Oeffnen der Konfiguration verloren.
      baseUrl: model.baseUrl,
      models: p.models,
      contextWindow: model.contextWindow,
      capability: model.capability || null,
      keyCount: p.keyCount,
      source: envSource('FACTORY_PROVIDER'),
    },
    model: model.id,
    modelValid: model.valid,
    modelRequested: model.requested,
    // effectiveEnv statt process.env: der Schalter lebt im Overlay, das die UI
    // schreibt. Sonst zeigte die Konfiguration 'spread', waehrend der Router
    // laengst 'pinned' liest — oder umgekehrt.
    routeStrategy: String(effectiveEnv().FACTORY_ROUTE_STRATEGY || config.routeStrategy || 'spread'),
    expectedLimit: Math.max(0, Number(p.keyCount) || 0) * rpmLimitFor(p.id),
    rpmLimit: rpmLimitFor(p.id),
    baseUrlHost: host,
    envFile: envFileLabel(),
    keys,
    providers: providerViews,
    poolTotals: {
      ...pool.totals,
      activeProvider: p.id,
      activeProviderPool: pool.models.filter((entry) => entry.provider === p.id).length,
    },
    effective: p.keyCount,
  }
}
