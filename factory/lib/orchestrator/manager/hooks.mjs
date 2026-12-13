// Hooks des Managers: der Orchestrator setzt seine Ausgaenge hier ein, statt
// dass dieses Paket ihn importiert (Zyklus). Eigene Datei, weil `wakeParent`
// und `isAgentAuthor` dieselbe Instanz brauchen — ein Import des Barrels
// `manager.mjs` waere ein Rueckimport.
const hooks = {
  pump: () => {},
  messageJob: async () => { throw new Error('manager: messageJob nicht konfiguriert') },
  enqueue: async () => { throw new Error('manager: enqueue nicht konfiguriert') },
  heartbeatAt: () => null,
  dynamicRoles: () => ({}),
}

export function configureManager(next = {}) {
  Object.assign(hooks, next)
}

export function managerHooks() {
  return hooks
}
