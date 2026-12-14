// Katalog- und Anzeigedaten des Skill-Layers: Domaenen, Rollen-Affinitaeten,
// Skill-Katalog, Fusionsrezepte, Keyword-Tabellen und Animations-Presets.
// Reine Daten, keine Funktion, kein DB-Zugriff.

export const DOMAIN_META = Object.freeze({
  frontend: Object.freeze({ id: 'frontend', label: 'UI & Layout', short: 'UI', icon: '⊞' }),
  backend: Object.freeze({ id: 'backend', label: 'Backend & API', short: 'API', icon: '⬡' }),
  debugging: Object.freeze({ id: 'debugging', label: 'Debugging & Fix', short: 'Debug', icon: '⌖' }),
  testing: Object.freeze({ id: 'testing', label: 'Tests & Prüfung', short: 'Test', icon: '✓' }),
  planning: Object.freeze({ id: 'planning', label: 'Planung & Schnitt', short: 'Plan', icon: '❖' }),
  review: Object.freeze({ id: 'review', label: 'Review & Kritik', short: 'Review', icon: '✧' }),
  architecture: Object.freeze({ id: 'architecture', label: 'Architektur', short: 'Arch', icon: '◈' }),
  release: Object.freeze({ id: 'release', label: 'Release & Ops', short: 'Ops', icon: '★' }),
})

export const ROLE_AFFINITIES = Object.freeze({
  orchestrator: Object.freeze({ preferred: ['planning', 'architecture', 'review'], defaultDomain: 'planning', bonusMult: 1.35 }),
  'department-manager': Object.freeze({ preferred: ['planning', 'architecture', 'review'], defaultDomain: 'architecture', bonusMult: 1.35 }),
  'team-lead': Object.freeze({ preferred: ['planning', 'review', 'testing'], defaultDomain: 'planning', bonusMult: 1.3 }),
  thinker: Object.freeze({ preferred: ['planning', 'architecture', 'debugging'], defaultDomain: 'planning', bonusMult: 1.35 }),
  atomizer: Object.freeze({ preferred: ['planning', 'architecture', 'testing'], defaultDomain: 'planning', bonusMult: 1.35 }),
  editor: Object.freeze({ preferred: ['frontend', 'backend', 'debugging'], defaultDomain: 'frontend', bonusMult: 1.35 }),
  crosscheck: Object.freeze({ preferred: ['review', 'testing', 'debugging'], defaultDomain: 'review', bonusMult: 1.35 }),
  'static-analyst': Object.freeze({ preferred: ['testing', 'review', 'debugging'], defaultDomain: 'testing', bonusMult: 1.35 }),
  'test-agent': Object.freeze({ preferred: ['testing', 'debugging', 'frontend'], defaultDomain: 'testing', bonusMult: 1.4 }),
  'red-team': Object.freeze({ preferred: ['review', 'testing', 'debugging'], defaultDomain: 'review', bonusMult: 1.35 }),
  harden: Object.freeze({ preferred: ['debugging', 'testing', 'backend'], defaultDomain: 'debugging', bonusMult: 1.35 }),
  'code-researcher': Object.freeze({ preferred: ['architecture', 'debugging', 'backend'], defaultDomain: 'architecture', bonusMult: 1.3 }),
  'code-searcher': Object.freeze({ preferred: ['architecture', 'debugging', 'frontend'], defaultDomain: 'architecture', bonusMult: 1.3 }),
  basher: Object.freeze({ preferred: ['testing', 'release', 'debugging'], defaultDomain: 'testing', bonusMult: 1.3 }),
  distill: Object.freeze({ preferred: ['release', 'planning', 'review'], defaultDomain: 'release', bonusMult: 1.35 }),
  gate: Object.freeze({ preferred: ['release', 'testing', 'review'], defaultDomain: 'release', bonusMult: 1.35 }),
  publish: Object.freeze({ preferred: ['release', 'backend', 'testing'], defaultDomain: 'release', bonusMult: 1.35 }),
})

export const SKILL_CATALOG = Object.freeze({
  frontend: [
    { key: 'grid-balance', name: 'Grid-Balance', shortLabel: 'Grid', icon: '⊞', origin: 'UI-Layout', keywords: ['layout', 'grid', 'ui', 'css', 'panel', 'responsive', 'design', 'flex'] },
    { key: 'state-flow', name: 'State-Fluss', shortLabel: 'State', icon: '◈', origin: 'UI-Zustand', keywords: ['state', 'store', 'react', 'drawer', 'panel', 'modal', 'interakt', 'button'] },
    { key: 'stage-polish', name: 'Bühnen-Schliff', shortLabel: 'Bühne', icon: '✦', origin: 'Netzwerk-Bühne', keywords: ['svg', 'graph', 'node', 'bühne', 'canvas', 'visual', 'ring', 'avatar'] },
  ],
  backend: [
    { key: 'api-bridge', name: 'API-Brücke', shortLabel: 'API', icon: '⬡', origin: 'Server-Routen', keywords: ['api', 'route', 'server', 'http', 'endpoint', 'request', 'post', 'fetch'] },
    { key: 'schema-anchor', name: 'Schema-Anker', shortLabel: 'Schema', icon: '⬢', origin: 'Datenbank-Schema', keywords: ['sqlite', 'db', 'schema', 'table', 'sql', 'migrate', 'ledger', 'persist'] },
    { key: 'stream-pulse', name: 'Stream-Takt', shortLabel: 'Stream', icon: '◈', origin: 'Event-Pipeline', keywords: ['sse', 'event', 'stream', 'trace', 'worker', 'queue', 'daemon', 'pool'] },
  ],
  debugging: [
    { key: 'diff-focus', name: 'Diff-Fokus', shortLabel: 'Diff', icon: '⌖', origin: 'Code-Diagnose', keywords: ['diff', 'patch', 'fix', 'bug', 'repair', 'fehler', 'broken', 'glatt'] },
    { key: 'root-cause', name: 'Root-Cause-Spürsinn', shortLabel: 'Cause', icon: '⚙', origin: 'Ursachen-Analyse', keywords: ['root', 'cause', 'trace', 'crash', 'timeout', 'stack', 'warum', 'exit'] },
    { key: 'guard-rail', name: 'Störungs-Schild', shortLabel: 'Schild', icon: '◈', origin: 'Fehlertoleranz', keywords: ['guard', 'fallback', 'retry', 'harden', 'block', 'recover', 'safe'] },
  ],
  testing: [
    { key: 'test-net', name: 'Test-Netz', shortLabel: 'Test', icon: '✓', origin: 'Test-Suite', keywords: ['test', 'spec', 'assert', 'unit', 'suite', 'regression', 'coverage'] },
    { key: 'contract-lock', name: 'Contract-Siegel', shortLabel: 'Gate', icon: '⬢', origin: 'Contract-Prüfung', keywords: ['contract', 'gate', 'valid', 'abnahme', 'schema', 'verify', 'check'] },
    { key: 'smoke-probe', name: 'Rauch-Sonde', shortLabel: 'Probe', icon: '⌖', origin: 'Laufzeit-Prüfung', keywords: ['smoke', 'probe', 'e2e', 'health', 'live', 'browser', 'ssr'] },
  ],
  planning: [
    { key: 'plan-cut', name: 'Plan-Schnitt', shortLabel: 'Plan', icon: '❖', origin: 'Aufgaben-Planung', keywords: ['plan', 'zerlege', 'schritt', 'paket', 'atom', 'aufteil', 'roadmap'] },
    { key: 'delegation-pulse', name: 'Delegations-Takt', shortLabel: 'Deleg', icon: '⇄', origin: 'Orchestrierung', keywords: ['deleg', 'team', 'manager', 'schwarm', 'verteil', 'lead', 'orchestr'] },
    { key: 'scope-radar', name: 'Scope-Radar', shortLabel: 'Scope', icon: '◎', origin: 'Ziel-Ausrichtung', keywords: ['scope', 'ziel', 'priorit', 'mission', 'replan', 'anpass', 'fokus'] },
  ],
  review: [
    { key: 'review-edge', name: 'Review-Schärfe', shortLabel: 'Review', icon: '✧', origin: 'Code-Review', keywords: ['review', 'crosscheck', 'kritik', 'finding', 'prüf', 'inspect'] },
    { key: 'risk-scan', name: 'Risiko-Scanner', shortLabel: 'Risiko', icon: '△', origin: 'Risiko-Analyse', keywords: ['risk', 'risiko', 'security', 'adversarial', 'red-team', 'lücke', 'edge'] },
    { key: 'evidence-eye', name: 'Evidenz-Blick', shortLabel: 'Beleg', icon: '◈', origin: 'Beleg-Prüfung', keywords: ['evidenz', 'beleg', 'receipt', 'proof', 'audit', 'trace'] },
  ],
  architecture: [
    { key: 'module-seam', name: 'Modul-Naht', shortLabel: 'Modul', icon: '⬡', origin: 'System-Struktur', keywords: ['modul', 'architekt', 'komponent', 'struktur', 'refactor', 'evolution'] },
    { key: 'context-sieve', name: 'Kontext-Sieb', shortLabel: 'Kontext', icon: '❖', origin: 'Kontext-Pflege', keywords: ['kontext', 'context', 'kompress', 'digest', 'memory', 'token', 'suche'] },
    { key: 'signal-spine', name: 'Signal-Achse', shortLabel: 'Achse', icon: '◈', origin: 'Datenfluss', keywords: ['pipeline', 'flow', 'contract', 'bus', 'sync', 'modell'] },
  ],
  release: [
    { key: 'release-seal', name: 'Release-Härte', shortLabel: 'Rel', icon: '★', origin: 'Release-Freigabe', keywords: ['release', 'commit', 'push', 'pr', 'approve', 'branch', 'git'] },
    { key: 'distill-core', name: 'Destill-Kern', shortLabel: 'Dest', icon: '✦', origin: 'Self-Improvement', keywords: ['distill', 'self', 'improv', 'learn', 'konsolid', 'retro', 'note'] },
    { key: 'clean-sweep', name: 'Putz-Takt', shortLabel: 'Clean', icon: '✓', origin: 'System-Hygiene', keywords: ['clean', 'cleanup', 'prune', 'redundan', 'tidy', 'hygiene'] },
  ],
})

export const CROSS_FUSION_RECIPES = [
  { domains: ['frontend', 'architecture'], key: 'sp-studio-architect', name: 'Studio-Architekt', shortLabel: 'Studio⚡', icon: '⚡', domain: 'frontend' },
  { domains: ['frontend', 'testing'], key: 'sp-pixel-guardian', name: 'Pixel-Wächter', shortLabel: 'Pixel⚡', icon: '⚡', domain: 'frontend' },
  { domains: ['frontend', 'debugging'], key: 'sp-ui-surgeon', name: 'UI-Chirurg', shortLabel: 'UI-Op⚡', icon: '⚡', domain: 'frontend' },
  { domains: ['backend', 'debugging'], key: 'sp-root-anchor', name: 'Root-Cause-Anker', shortLabel: 'Anker⚡', icon: '⚡', domain: 'backend' },
  { domains: ['backend', 'architecture'], key: 'sp-system-core', name: 'System-Kern', shortLabel: 'Kern⚡', icon: '⚡', domain: 'backend' },
  { domains: ['backend', 'release'], key: 'sp-zero-downtime', name: 'Null-Ausfall-Brücke', shortLabel: 'Brücke⚡', icon: '⚡', domain: 'backend' },
  { domains: ['testing', 'review'], key: 'sp-zero-gap-shield', name: 'Null-Lücken-Schild', shortLabel: 'Schild⚡', icon: '⚡', domain: 'testing' },
  { domains: ['planning', 'architecture'], key: 'sp-swarm-conductor', name: 'Schwarm-Dirigent', shortLabel: 'Dirig⚡', icon: '⚡', domain: 'planning' },
  { domains: ['planning', 'review'], key: 'sp-strategy-compass', name: 'Strategie-Kompass', shortLabel: 'Komp⚡', icon: '⚡', domain: 'planning' },
  { domains: ['debugging', 'testing'], key: 'sp-fault-immunity', name: 'Fehler-Immunisierung', shortLabel: 'Immun⚡', icon: '⚡', domain: 'debugging' },
  { domains: ['review', 'release'], key: 'sp-gate-crystal', name: 'Abnahme-Kristall', shortLabel: 'Krist⚡', icon: '⚡', domain: 'release' },
  { domains: ['planning', 'release'], key: 'sp-self-evolution', name: 'Evolutions-Takt', shortLabel: 'Evol⚡', icon: '⚡', domain: 'release' },
]

export const SAME_DOMAIN_FUSION = Object.freeze({
  frontend: { key: 'sp-ui-mastery', name: 'UI-Meisterschaft', shortLabel: 'UI-Max⚡', icon: '⚡' },
  backend: { key: 'sp-server-mastery', name: 'Server-Meisterschaft', shortLabel: 'API-Max⚡', icon: '⚡' },
  debugging: { key: 'sp-debug-mastery', name: 'Diagnose-Meisterschaft', shortLabel: 'Dbg-Max⚡', icon: '⚡' },
  testing: { key: 'sp-test-mastery', name: 'Prüf-Meisterschaft', shortLabel: 'Tst-Max⚡', icon: '⚡' },
  planning: { key: 'sp-plan-mastery', name: 'Taktik-Meisterschaft', shortLabel: 'Pln-Max⚡', icon: '⚡' },
  review: { key: 'sp-review-mastery', name: 'Audit-Meisterschaft', shortLabel: 'Rev-Max⚡', icon: '⚡' },
  architecture: { key: 'sp-arch-mastery', name: 'Struktur-Meisterschaft', shortLabel: 'Arc-Max⚡', icon: '⚡' },
  release: { key: 'sp-ops-mastery', name: 'Betriebs-Meisterschaft', shortLabel: 'Ops-Max⚡', icon: '⚡' },
})

export const DOMAIN_KEYWORDS = Object.freeze({
  frontend: ['ui', 'layout', 'css', 'svg', 'react', 'jsx', 'drawer', 'panel', 'grid', 'design', 'bühne', 'graph', 'node', 'badge', 'visual', 'frontend', 'komponente'],
  backend: ['api', 'server', 'sqlite', 'db', 'route', 'endpoint', 'http', 'sse', 'stream', 'worker', 'daemon', 'token', 'auth', 'backend', 'schema', 'query'],
  debugging: ['bug', 'fix', 'fehler', 'error', 'debug', 'diagnose', 'crash', 'timeout', 'repair', 'glatt', 'patch', 'diff', 'exit', 'broken'],
  testing: ['test', 'spec', 'assert', 'verify', 'check', 'audit', 'smoke', 'gate', 'contract', 'prüf', 'abnahme'],
  planning: ['plan', 'zerlege', 'scope', 'atom', 'roadmap', 'strategie', 'deleg', 'mission', 'schritt', 'koordin'],
  review: ['review', 'crosscheck', 'kritik', 'adversarial', 'red-team', 'finding', 'risiko', 'inspect'],
  architecture: ['architekt', 'struktur', 'modul', 'refactor', 'evolution', 'pipeline', 'system', 'kontext', 'kompress', 'search', 'research'],
  release: ['release', 'git', 'commit', 'push', 'pr', 'distill', 'cleanup', 'self-improvement', 'self improvement', 'publish', 'merge'],
})

export const ANIMATION_PRESETS = Object.freeze([
  'arc-pulse',
  'ember-burst',
  'crystal-orbit',
  'prism-wave',
  'rune-flash',
  'void-ripple',
])

export const ANIMATION_SHAPES = Object.freeze([
  'ring',
  'hex',
  'star',
  'wave',
  'spark',
  'shield',
])

export const ANIMATION_TRAILS = Object.freeze([
  'dashed',
  'dotted',
  'solid',
  'orbit',
])

export const DEFAULT_DOMAIN_ANIMATIONS = Object.freeze({
  frontend: Object.freeze({ preset: 'prism-wave', auraShape: 'hex', primaryColor: '#38bdf8', secondaryColor: '#a855f7', durationMs: 1800, particleCount: 4, intensity: 2, trailStyle: 'orbit', label: 'UI-Aura' }),
  backend: Object.freeze({ preset: 'arc-pulse', auraShape: 'hex', primaryColor: '#22d3ee', secondaryColor: '#10b981', durationMs: 1650, particleCount: 5, intensity: 2, trailStyle: 'dashed', label: 'API-Impuls' }),
  debugging: Object.freeze({ preset: 'ember-burst', auraShape: 'spark', primaryColor: '#fb923c', secondaryColor: '#facc15', durationMs: 1350, particleCount: 6, intensity: 3, trailStyle: 'dashed', label: 'Fix-Funken' }),
  testing: Object.freeze({ preset: 'rune-flash', auraShape: 'shield', primaryColor: '#34d399', secondaryColor: '#38bdf8', durationMs: 1700, particleCount: 4, intensity: 2, trailStyle: 'solid', label: 'Gate-Schild' }),
  planning: Object.freeze({ preset: 'crystal-orbit', auraShape: 'star', primaryColor: '#818cf8', secondaryColor: '#c084fc', durationMs: 2100, particleCount: 5, intensity: 2, trailStyle: 'orbit', label: 'Plan-Orbit' }),
  review: Object.freeze({ preset: 'rune-flash', auraShape: 'ring', primaryColor: '#f472b6', secondaryColor: '#a855f7', durationMs: 1750, particleCount: 4, intensity: 2, trailStyle: 'dotted', label: 'Audit-Blick' }),
  architecture: Object.freeze({ preset: 'crystal-orbit', auraShape: 'hex', primaryColor: '#60a5fa', secondaryColor: '#f59e0b', durationMs: 2000, particleCount: 6, intensity: 2, trailStyle: 'orbit', label: 'Kern-Gitter' }),
  release: Object.freeze({ preset: 'void-ripple', auraShape: 'star', primaryColor: '#fbbf24', secondaryColor: '#c084fc', durationMs: 1600, particleCount: 6, intensity: 3, trailStyle: 'solid', label: 'Release-Stern' }),
})
