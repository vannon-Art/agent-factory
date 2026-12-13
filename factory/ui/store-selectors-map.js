// Reine UI-Selektoren (Modularisierung 07.12.2026): jede Projektion nimmt
// ausschliesslich den Zustand entgegen. Aus store.js ausgelagert; store.js
// re-exportiert dieselbe Signatur, Aufrufer aendern sich nicht.
export function buildSelectors() {
  return {
  topbar: (s) => ({
    status: s.status,
    routing: s.routing,
    rpmHist: s.rpmHist,
    connection: s.connection,
    // `false` bis die erste Antwort da ist: die Kennzahlen zeigen dann eine
    // Ladeflaeche statt einer erfundenen Null.
    booted: Boolean(s.booted),
  }),
  stage: (s) => ({
    status: s.status,
    routing: s.routing,
    board: s.board,
    focusAgent: s.focusAgent,
    focusKey: s.focusKey,
    healthFilter: s.healthFilter,
    qualityTier: s.qualityTier,
    reducedMotion: s.reducedMotion,
    connection: s.connection,
    recentEvents: s.recentEvents,
    projectionHints: s.projectionHints,
    projectionBatchKey: s.projectionBatchKey,
    teamSlots: s.teamSlots,
    progression: s.progression,
    schedulerActive: s.schedulerActive,
  }),
  sessions: (s) => ({
    sessions: s.sessions,
    jobs: s.status?.jobs || [],
    selectedSessionId: s.selectedSessionId,
  }),
  mission: (s) => ({
    missions: s.status?.missions || null,
    jobs: s.status?.jobs || [],
    progression: s.progression || null,
    // Ohne dieses Feld kann der Missionskopf "keine Mission" nicht von "noch
    // nicht gelesen" unterscheiden — beides ist `null`.
    booted: Boolean(s.booted),
  }),
  ledger: (s) => ({
    jobs: s.status?.jobs || [],
    progression: s.progression || null,
  }),
  board: (s) => ({
    threads: s.board?.threads || [],
    statuses: s.board?.statuses || [],
  }),
  trace: (s) => ({
    events: s.events,
    filter: s.filter,
    paused: s.paused,
    connection: s.connection,
    lastEventId: s.lastEventId,
    traceError: s.traceError,
  }),
  stageView: (s) => s.stageView || 'swarm',
  routes: (s) => ({
    routing: s.routing,
    recentRoutingEvents: s.recentRoutingEvents || [],
    recentEvents: s.recentEvents || [],
    status: s.status,
    stageView: s.stageView || 'swarm',
    focusKey: s.focusKey || null,
    qualityTier: s.qualityTier,
    reducedMotion: s.reducedMotion,
  }),
  composer: (s) => ({
    entryMode: s.entryMode,
    roles: s.roles,
    sessions: s.sessions,
    workspaces: s.workspaces,
    selectedSessionId: s.selectedSessionId,
    selectedWorkspace: s.selectedWorkspace,
    projectLabel: s.projectLabel,
    jobs: s.status?.jobs || [],
    intakePreview: s.intakePreview || null,
  }),
  orchestratorChat: (s) => ({
    status: s.status,
    jobs: s.status?.jobs || [],
    missions: s.status?.missions || null,
    events: s.events || [],
    recentEvents: s.recentEvents || [],
    sessions: s.sessions || [],
    selectedSessionId: s.selectedSessionId,
    entryMode: s.entryMode,
    optimisticChat: s.optimisticChat || [],
    progression: s.progression || null,
    intakePreview: s.intakePreview || null,
  }),
  layout: (s) => ({
    activeRailTab: s.activeRailTab || 'chat',
    activeMonitorTab: s.activeMonitorTab || 'ledger',
    stageView: s.stageView || 'swarm',
  }),
  drawer: (s) => s.drawer,
  report: (s) => s.report,
  reportArchive: (s) => s.reportArchive || [],
  release: (s) => s.release,
  toast: (s) => s.toast,
  }
}
