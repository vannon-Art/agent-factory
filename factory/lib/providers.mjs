// Provider-Templates: eine Quelle fuer UI, Router, Key-Test und Doku.
// Werte werden nie nach aussen gegeben; nur Quelle und Anzahl.
//
// Die Fassade haelt nur die oeffentliche Exportliste. Der Koerper liegt nach
// Verantwortung getrennt:
//   `provider-catalog.mjs` — Template lesen, Katalog-Overlay, eine Routing-Regel.
//   `provider-keys.mjs`    — Key-Schichten, Alias, Pool-Anzahl, Status.
//   `provider-model.mjs`   — Modell aufloesen, Basis-URL, Auth-Header.
// Wer hier eine Logik einbaut, baut sie an der falschen Stelle ein: die
// Fassade existiert, damit die Importeure (`router.mjs`, `model-router.mjs`,
// `capability-store.mjs`, `llm/*`) unveraendert weiterlaufen.
export {
  activeProvider,
  activeProviderId,
  getProvider,
  isRoutableModel,
  isTemplateModel,
  modelFamily,
  pooledModelProviders,
  providers,
  reloadProviders,
  routableModels,
  templateModelIds,
} from './provider-catalog.mjs'

export {
  allKeyNames,
  providerKeys,
  providerStatus,
  routableProvider,
} from './provider-keys.mjs'

export {
  authHeaders,
  modelIsValid,
  normalizeBaseUrl,
  providerModel,
} from './provider-model.mjs'
