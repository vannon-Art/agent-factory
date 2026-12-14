// Fachliche Spezialisierungen ueber dem generischen Domain-Katalog:
// ein Editor mit React/Canvas braucht andere Kerne als einer mit SQLite/Worker-Pool.
// Reine Daten plus deterministische Erkennung aus Rolle und Auftragstext.
// Die Kataloge verleihen keine Rechte; sie waehlen nur passendere Start-Skills.
const DESIGN_EDITOR_KEYWORDS = ['canvas', 'react', 'jsx', 'svg', 'ui', 'css', 'design', 'layout', 'component', 'komponente', 'bühne', 'buehne', 'animation', 'typography', 'render', 'dom', 'drawer', 'panel', 'hud', 'visual']
const ENGINE_EDITOR_KEYWORDS = ['engine', 'physics', 'physik', 'tick', 'loop', 'scheduler', 'sqlite', 'orchestrator', 'runtime', 'state-machine', 'ecs', 'simulation', 'worker', 'daemon', 'pool', 'cache', 'backend', 'api', 'server', 'algorithm', 'collision', 'queue', 'database', 'sql']

export const SPECIALIZATION_CATALOGS = Object.freeze({
  'design-editor': {
    id: 'design-editor', label: 'Design-Editor (Canvas & React)', defaultDomain: 'frontend',
    coreSkills: [
      { key: 'react-best-practice', name: 'React-Kompositions-Meister', shortLabel: 'React', icon: '⚛', domain: 'frontend', origin: 'Design-Editor · React Best Practice', keywords: ['react', 'jsx', 'component', 'hooks', 'memo', 'state', 'drawer'], directive: 'Halte Komponenten rein, isoliere Hooks und pruefe Prop-Stabilitaet vor dem Abschluss.' },
      { key: 'canvas-svg-precision', name: 'Canvas & SVG Praezision', shortLabel: 'Canvas', icon: '◫', domain: 'frontend', origin: 'Design-Editor · Canvas & Buehne', keywords: ['canvas', 'svg', 'webgl', 'stage', 'buehne', 'graph', 'dpr', 'animation'], directive: 'Beachte DevicePixelRatio, saubere Draw-Zyklen und kollisionsfreie Bounding-Boxes.' },
      { key: 'design-hierarchy', name: 'Design-System & Hierarchie', shortLabel: 'Design', icon: '✦', domain: 'frontend', origin: 'Design-Editor · UI-Design', keywords: ['design', 'css', 'layout', 'typography', 'grid', 'theme', 'responsive', 'spacing'], directive: 'Wende Design-Tokens, klare Typografie, Kontrast und ueberlappungsfreie Abstaende konsequent an.' },
    ],
  },
  'engine-editor': {
    id: 'engine-editor', label: 'Engine-Editor (Runtime & State)', defaultDomain: 'architecture',
    coreSkills: [
      { key: 'engine-tick-determinism', name: 'Engine Tick-Determinismus', shortLabel: 'Engine', icon: '⚙', domain: 'architecture', origin: 'Engine-Editor · Engine-Kern', keywords: ['engine', 'tick', 'loop', 'physics', 'simulation', 'state-machine', 'ecs', 'collision', 'scheduler'], directive: 'Sichere deterministische Update-Zyklen, feste Zustaende und geringe Allokation im Hot-Loop.' },
      { key: 'sqlite-cache-stability', name: 'Speicher- & Cache-Stabilitaet', shortLabel: 'Cache', icon: '⬢', domain: 'backend', origin: 'Engine-Editor · Persistenz', keywords: ['sqlite', 'db', 'sql', 'cache', 'memory', 'schema', 'transaction'], directive: 'Schuetze Zustand ueber atomare Transaktionen, begrenzte Puffer und konsistente Cache-Invalidierung.' },
      { key: 'pool-backpressure', name: 'Worker- & Pool-Mechanik', shortLabel: 'Pool', icon: '⬡', domain: 'backend', origin: 'Engine-Editor · Laufzeit-Pool', keywords: ['worker', 'pool', 'queue', 'orchestrator', 'daemon', 'timeout', 'retry', 'backpressure'], directive: 'Regle Backpressure, idempotente Wiederaufnahme, Timeouts und vollstaendigen Teardown.' },
    ],
  },
  'orchestrator-command': {
    id: 'orchestrator-command', label: 'Orchestrator (Delegation & Spawn)', defaultDomain: 'planning',
    coreSkills: [
      { key: 'delegation-precision', name: 'Praezisions-Delegation', shortLabel: 'Deleg', icon: '⇄', domain: 'planning', origin: 'Orchestrator · Delegation', keywords: ['deleg', 'dispatch', 'department', 'scope', 'handoff', 'contract'], directive: 'Delegiere mit klaren Scope-Grenzen, Abnahmekriterien und ohne ueberlappende Doppelauftraege.' },
      { key: 'spawn-logic-control', name: 'Adaptive Spawn-Logik', shortLabel: 'Spawn', icon: '❖', domain: 'architecture', origin: 'Orchestrator · Spawn-Logik', keywords: ['spawn', 'parallel', 'queue', 'worker', 'fan-out', 'wait', 'capacity'], directive: 'Steuere Fan-Out anhand echter Worker-/RPM-Kapazitaet und vermeide verwaiste Parent-Waits.' },
      { key: 'bottleneck-replan', name: 'Schwarm-Engpass-Steuerung', shortLabel: 'Replan', icon: '◎', domain: 'planning', origin: 'Orchestrator · Fluss', keywords: ['replan', 'block', 'stagn', 'mission', 'priority', 'bottleneck'], directive: 'Erkenne blockierte Kind-Baeume frueh, priorisiere kritische Pfade und justiere Zuschnitte.' },
    ],
  },
  'team-lead-design': {
    id: 'team-lead-design', label: 'Team-Lead · Design', defaultDomain: 'frontend',
    coreSkills: [
      { key: 'design-review-cut', name: 'Design-Review-Schnitt', shortLabel: 'D-Review', icon: '✧', domain: 'review', origin: 'Team-Lead · Design-Review', keywords: ['review', 'design', 'ui', 'layout', 'accessibility'], directive: 'Pruefe Hierarchie, Kontrast, Interaktion und responsive Brueche gegen die Abnahme.' },
      { key: 'visual-regression-eye', name: 'Visueller Regressionsblick', shortLabel: 'Visual', icon: '◈', domain: 'testing', origin: 'Team-Lead · Visuelle Pruefung', keywords: ['screenshot', 'visual', 'regression', 'browser', 'overflow'], directive: 'Vergleiche gerenderte Zustaende, nicht nur Code; benenne fehlende Browser-Belege offen.' },
    ],
  },
  'team-lead-engine': {
    id: 'team-lead-engine', label: 'Team-Lead · Engine', defaultDomain: 'architecture',
    coreSkills: [
      { key: 'runtime-invariant-review', name: 'Runtime-Invarianten-Review', shortLabel: 'Runtime', icon: '⚙', domain: 'review', origin: 'Team-Lead · Engine-Review', keywords: ['runtime', 'invariant', 'state', 'race', 'timeout'], directive: 'Pruefe Vor-/Nachbedingungen, Races, Timeouts und Cleanup entlang der Laufzeitpfade.' },
      { key: 'capacity-proof', name: 'Kapazitaets-Beleg', shortLabel: 'Kapaz', icon: '⬢', domain: 'testing', origin: 'Team-Lead · Last', keywords: ['capacity', 'load', 'queue', 'rpm', 'pool', 'backpressure'], directive: 'Belege Kapazitaet mit Messung oder benenne die fehlende Lastmessung als Grenze.' },
    ],
  },
  'team-lead-qa': {
    id: 'team-lead-qa', label: 'Team-Lead · Pruefung', defaultDomain: 'testing',
    coreSkills: [
      { key: 'gate-completeness', name: 'Gate-Vollstaendigkeit', shortLabel: 'Gate', icon: '✓', domain: 'testing', origin: 'Team-Lead · QA', keywords: ['test', 'qa', 'gate', 'contract', 'verify', 'abnahme'], directive: 'Pruefe jede Abnahmebedingung einzeln; ein Exit 0 ohne Beleg ist keine Abnahme.' },
      { key: 'adversarial-gap-scan', name: 'Gegenbeispiel-Scan', shortLabel: 'Gegen', icon: '△', domain: 'review', origin: 'Team-Lead · Gegenpruefung', keywords: ['adversarial', 'edge', 'failure', 'security', 'regression'], directive: 'Suche aktiv nach Gegenbeispielen, Fehlerpfaden und ungetesteten Grenzen.' },
    ],
  },
  'atomizer-role': {
    id: 'atomizer-role', label: 'Atomizer (Schnitt)', defaultDomain: 'planning',
    coreSkills: [
      { key: 'atomic-package-cut', name: 'Atomarer Paketschnitt', shortLabel: 'Atom', icon: '❖', domain: 'planning', origin: 'Atomizer · Schnitt', keywords: ['atom', 'package', 'scope', 'slice', 'dependency'], directive: 'Schneide Arbeit in unabhaengig pruefbare Pakete mit klarer Grenze und Reihenfolge.' },
      { key: 'dependency-order', name: 'Abhaengigkeits-Reihenfolge', shortLabel: 'Order', icon: '⇄', domain: 'architecture', origin: 'Atomizer · Reihenfolge', keywords: ['dependency', 'order', 'parallel', 'blocker'], directive: 'Trenne echte Abhaengigkeiten von Parallelitaet und markiere Blocker vor dem Start.' },
    ],
  },
  'compress-role': {
    id: 'compress-role', label: 'Compressor (Kontext)', defaultDomain: 'architecture',
    coreSkills: [
      { key: 'lossless-condense', name: 'Verlustfreie Verdichtung', shortLabel: 'Lossless', icon: '❖', domain: 'architecture', origin: 'Compressor · Verdichtung', keywords: ['compress', 'context', 'digest', 'summary', 'token'], directive: 'Verdichte ohne Entscheidungen, Belege oder offene Risiken zu entfernen.' },
      { key: 'context-density-sieve', name: 'Kontext-Dichte-Sieb', shortLabel: 'Dichte', icon: '◈', domain: 'architecture', origin: 'Compressor · Auswahl', keywords: ['context', 'memory', 'priority', 'drop', 'budget'], directive: 'Priorisiere tragende Entscheidungen und markiere Verdraengtes nachvollziehbar.' },
    ],
  },
  'distill-role': {
    id: 'distill-role', label: 'Distill (Destillat)', defaultDomain: 'release',
    coreSkills: [
      { key: 'evidence-distill', name: 'Evidenz-Destillat', shortLabel: 'Evidenz', icon: '✦', domain: 'review', origin: 'Distill · Evidenz', keywords: ['evidence', 'audit', 'trace', 'proof', 'retro'], directive: 'Trenne belegte Befunde von Behauptungen und halte die Quelle jedes Befunds fest.' },
      { key: 'learning-transfer', name: 'Lern-Transfer', shortLabel: 'Transfer', icon: '★', domain: 'release', origin: 'Distill · Lernen', keywords: ['learn', 'distill', 'self-improvement', 'note', 'retro'], directive: 'Formuliere wiederverwendbare Lehren nur aus beobachteten Laeufen, nicht aus Vermutungen.' },
    ],
  },
  'git-qa': {
    id: 'git-qa', label: 'Git-QA (Branch & Integration)', defaultDomain: 'release',
    coreSkills: [
      { key: 'branch-inventory', name: 'Branch-Inventar', shortLabel: 'Branch', icon: '⎇', domain: 'release', origin: 'Git-QA · Inventar', keywords: ['branch', 'ahead', 'behind', 'diff', 'commit'], directive: 'Lies Branch, Basis, ahead/behind, Dateien und Loeschungen, bevor du einen Plan baust.' },
      { key: 'rebase-safety', name: 'Rebase-Sicherheit', shortLabel: 'Rebase', icon: '⤺', domain: 'release', origin: 'Git-QA · Rebase', keywords: ['rebase', 'worktree', 'conflict', 'abort'], directive: 'Arbeite nur im Wegwerf-Worktree; bei Konflikt abbrechen, nicht raten.' },
      { key: 'conflict-triage', name: 'Konflikt-Triage', shortLabel: 'Konflikt', icon: '⚑', domain: 'review', origin: 'Git-QA · Konflikt', keywords: ['conflict', 'merge', 'deleted', 'semantic'], directive: 'Trenne Format- von Semantikkonflikten und markiere Datenverlust als Eskalation.' },
      { key: 'integration-order', name: 'Integrations-Reihenfolge', shortLabel: 'Order', icon: '⇥', domain: 'release', origin: 'Git-QA · Reihenfolge', keywords: ['order', 'wave', 'push', 'pr', 'parallel'], directive: 'Bilde Wellen von hoechstens drei Branches und prüfe jede gegen die aktuelle Basis.' },
    ],
  },
})

// Rollen mit eigener Spezialisierung. Der Drift-Test prueft, dass jede davon
// eine Rollendatei besitzt. `compressor` ist ein Alias in der Erkennung, keine
// Rolle, und steht deshalb nicht in dieser Liste.
export const SPECIALIZATION_ROLES = Object.freeze([
  'editor', 'orchestrator', 'department-manager', 'team-lead', 'atomizer',
  'compress', 'kontext', 'distill', 'harvest', 'synthesize',
  'git-scout', 'git-rebaser', 'git-conflict-thinker', 'git-integrator',
])

export function detectWorkSpecialization({ role = '', task = '', context = '', contract = null } = {}) {
  const r = String(role || '').toLowerCase()
  const contractText = contract && typeof contract === 'object'
    ? [contract.summary, ...(Array.isArray(contract.evidence) ? contract.evidence : [])].filter(Boolean).join(' ')
    : ''
  const haystack = `${task} ${context} ${contractText}`.toLowerCase()
  const hits = (words) => words.reduce((sum, word) => sum + (haystack.includes(word) ? 1 : 0), 0)

  if (r === 'editor') {
    return hits(ENGINE_EDITOR_KEYWORDS) > hits(DESIGN_EDITOR_KEYWORDS)
      ? SPECIALIZATION_CATALOGS['engine-editor']
      : SPECIALIZATION_CATALOGS['design-editor']
  }
  if (r === 'orchestrator' || r === 'department-manager') return SPECIALIZATION_CATALOGS['orchestrator-command']
  if (r === 'team-lead') {
    const design = hits(DESIGN_EDITOR_KEYWORDS)
    const engine = hits(ENGINE_EDITOR_KEYWORDS)
    const qa = hits(['test', 'qa', 'review', 'crosscheck', 'audit', 'harden', 'gate', 'security'])
    if (qa > 0 && qa >= design && qa >= engine) return SPECIALIZATION_CATALOGS['team-lead-qa']
    return engine > design ? SPECIALIZATION_CATALOGS['team-lead-engine'] : SPECIALIZATION_CATALOGS['team-lead-design']
  }
  if (r === 'atomizer') return SPECIALIZATION_CATALOGS['atomizer-role']
  if (r === 'compress' || r === 'compressor' || r === 'kontext') return SPECIALIZATION_CATALOGS['compress-role']
  if (r === 'distill' || r === 'harvest' || r === 'synthesize') return SPECIALIZATION_CATALOGS['distill-role']
  if (['git-scout', 'git-rebaser', 'git-conflict-thinker', 'git-integrator'].includes(r)) return SPECIALIZATION_CATALOGS['git-qa']
  return null
}
