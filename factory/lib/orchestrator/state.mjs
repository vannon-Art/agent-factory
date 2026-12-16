// Geteilter Orchestrator-Zustand. Er liegt in einem eigenen Modul, damit
// Fassade, Pump, Init und Turn-Pfad denselben Zustand sehen, ohne sich
// gegenseitig zu importieren. Ein Untermodul liest ihn hier, nie per
// Rueckimport aus `orchestrator.mjs`.
import { nowIso } from '../store.mjs'

export const state = {
  contractSchema: null,
  startedAt: nowIso(),
  dynamicRoles: {},
  roleModes: {},
  roleStats: {},
  runId: null,
  heartbeatAt: null,
  heartbeatTimer: null,
  shuttingDown: false,
}

export const work = { active: 0 }
