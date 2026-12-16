// Bereichsabhängige Prüfung: aus den geänderten Dateien die betroffenen
// Bereiche ableiten, aus den Bereichen die Suiten.
//
// Zwei Quellen, in dieser Reihenfolge:
//  1. Pfad → Bereich (Tabelle unten). Ein Pfad darf in mehrere Bereiche
//     fallen; die Vereinigung gilt.
//  2. Import-Graph → abhängige Module. Wer ein geändertes Modul importiert
//     (auch über Umwege), liegt im selben Bereich.
//
// Eine Datei ohne Bereich ist kein „dann eben alles“: der Lauf nennt sie und
// bricht ab. Alles laufen zu lassen, was niemand zuordnen kann, wäre der volle
// Lauf mit einem schöneren Namen.
//
// Ausnahme sind die Suiten in `ALWAYS_SUITES`: sie prüfen den ganzen Baum und
// gehören deshalb keinem Bereich allein. Sie laufen in jedem Bereichslauf mit.
import fs from 'node:fs'
import path from 'node:path'

// Bereich → Suite-Schlüssel aus `suites.mjs`. Die Liste ist bewusst explizit:
// ein neuer Bereich muss genannt werden, statt sich aus einem Präfix zu
// erraten. `gate-budget-scope.mjs` prüft, dass jede Gate-Suite mindestens
// einem Bereich gehört.
export const AREAS = Object.freeze({
  orchestrator: {
    prefixes: [
      'factory/lib/orchestrator/', 'factory/lib/orchestrator.mjs', 'factory/lib/dispatch.mjs',
      'factory/lib/job-queue.mjs', 'factory/lib/mission.mjs', 'factory/lib/mission/',
      'factory/lib/self-repair.mjs',       'factory/lib/agent-state.mjs', 'factory/lib/agent-repo.mjs', 'factory/lib/domain/hierarchy.mjs',
      'factory/lib/intake.mjs', 'factory/lib/intake/', 'factory/lib/job-exit.mjs',
      'factory/lib/loop.mjs', 'factory/lib/inbox.mjs', 'factory/lib/escalations.mjs',
      'factory/lib/job-rules.mjs', 'factory/lib/last-run.mjs', 'factory/lib/permissions-store.mjs',
      'factory/lib/swarm-service.mjs', 'factory/lib/self-repair/',
    ],
    // `battleMandatory` steht hier, weil die Battle-Dateien unter
    // `factory/lib/mission/` liegen: aendert sie jemand, muss der Test, der die
    // Pflicht-Abstimmung belegt, im selben Lauf mitlaufen.
    suites: ['gapsOrchestrator', 'orchestratorModule', 'externalRoles', 'loopDecide', 'loopChar', 'stageRuntime', 'delegation', 'jobContract', 'outbox', 'transitions', 'inbox', 'pumpGuard', 'hierarchy', 'scheduler', 'intake', 'exitCodes', 'providerOutage', 'restartResume', 'lastRun', 'handoffIntegrity', 'battleMandatory', 'resultEvidence', 'factoryTurns', 'resultEscalationE2e'],
  },
  router: {
    prefixes: [
      'factory/lib/router.mjs', 'factory/lib/llm.mjs', 'factory/lib/llm/', 'factory/lib/providers.mjs',
      'factory/lib/provider-', 'factory/providers/', 'factory/lib/model-router.mjs', 'factory/lib/weighting.mjs',
      'factory/lib/capability-store.mjs', 'factory/lib/router/', 'factory/lib/routing/', 'factory/lib/routing-policy.mjs',
      // Browser-taugliche Haelfte der Gewichte: `weighting.mjs` laedt daraus.
      // Eine Aenderung hier ist eine Aenderung an der Gewichtung.
      'factory/lib/weighting-core.mjs',
      // Die Env-/Key-Schicht: provider-keys, provider-catalog, model-router
      // und routing/keystore lesen ihre Keys daraus. Wer env.mjs aendert,
      // aendert die Key-Wahrheit aller Provider.
      'factory/lib/env.mjs', 'factory/lib/capability-cache.mjs', 'factory/lib/model-capabilities.mjs', 'factory/lib/model-catalog.mjs', 'factory/lib/model-policy.mjs', 'factory/lib/keycheck.mjs', 'factory/lib/keys.mjs', 'factory/lib/reasoning.mjs',
    ],
    suites: ['weights', 'fallback', 'keyless', 'cooldown', 'ledger', 'routingMetrics', 'rpmWindow', 'rpmWave', 'rpmCalibration', 'exhausted', 'routeProvenance', 'poolKeys', 'llmAuth', 'models', 'llmBudget', 'catalogDrift', 'agnesFlash', 'reasoning', 'routingPolicy', 'routingMatrix', 'routingDb', 'routingLive', 'capabilities', 'statusTable', 'keystoreCorrupt', 'externalProviders'],
  },
  ui: {
    // `factory/shared/` steht hier, weil die Ereignis-Sprache den sichtbaren
    // Satz der Oberflaeche liefert; ein Fehler dort ist ein UI-Fehler. Der
    // Daemon liefert die Datei unter /ui/ aus, also ist sie UI-Flaeche.
    // `artifacts/` sind die Belege der UI-Laeufe (Screenshots); ohne Zuordnung
    // wuerde ein lokaler Lauf mit untracked Bildern den Planer abbrechen.
    prefixes: ['factory/web/', 'factory/ui/', 'factory/ui-dist/', 'factory/shared/', 'artifacts/', 'vite.config.js'],
    suites: ['uiBundleFresh', 'browserPin', 'poolUi', 'responsive', 'uiEvidence', 'portraits', 'uiRuntimeContract', 'ereignisSprache', 'signalBatch', 'uiScheduler'],
  },
  mission: {
    prefixes: ['factory/lib/contract', 'factory/lib/domain/contract.mjs', 'factory/lib/review-independence.mjs', 'factory/lib/atomizer/', 'factory/lib/atomizer.mjs', 'factory/contracts/'],
    suites: ['mission', 'missionMarkers', 'missionOrphan', 'battlePath', 'battleMandatory', 'contractPlan', 'contractAdvance', 'gate', 'contractSchema', 'contractFields', 'plan', 'rightsGuard', 'escalationClose'],
  },
  db: {
    prefixes: ['factory/lib/db.mjs', 'factory/lib/db/', 'factory/lib/records.mjs', 'factory/lib/trace.mjs', 'factory/lib/events/', 'factory/lib/job-ledger.mjs'],
    suites: ['schema', 'events', 'recovery', 'contextRecovery', 'jobInput', 'ledgerOrphans', 'cancelLedger'],
  },
  tools: {
    prefixes: [
      'factory/lib/tools.mjs', 'factory/lib/tools/', 'factory/lib/factory-tool.mjs', 'factory/lib/safe-env.mjs', 'factory/mcp.mjs',
      'factory/lib/hooks.mjs', 'factory/lib/paths.mjs',
      // Die Editor-Shell und ihre Runtime/Policy sind Werkzeuge, keine
      // Orchestrator-Logik; ihre Rechte und Testlaeufe pruefen hooks,
      // tool-calls und preflight.
      'factory/lib/shell-',
      // Die Schreibgrenze: tools.mjs und hooks.mjs pruefen jeden Schreibziel
      // dagegen. Ein Fehler hier ist ein Tool-Fehler, kein Orchestrator.
      'factory/lib/write-guard.mjs',
      // Capability je Agentenidentitaet (FACTORY_CAPABLE_AGENTS) und die
      // lesenden Git-Befehle der Shell: Rechte der Werkzeugschicht.
      'factory/lib/capabilities.mjs', 'factory/lib/git-guard.mjs',
    ],
    suites: ['tools', 'toolCalls', 'safeEnv', 'pathsGuard', 'editRequired', 'editApproval', 'mcpSchemas', 'hooks', 'preflight'],
  },
  patches: {
    prefixes: ['factory/lib/patch', 'factory/lib/patches/', 'factory/lib/paths-guard.mjs', 'factory/patch.mjs', 'factory/patches/'],
    suites: ['patches', 'patchCrash', 'patchesApi', 'locLimit'],
  },
  session: {
    prefixes: ['factory/lib/session-repo.mjs', 'factory/lib/session/', 'factory/lib/context-compression.mjs', 'factory/lib/compression/', 'factory/lib/context-recovery.mjs', 'factory/lib/chat/', 'factory/lib/workspaces.mjs', 'factory/lib/workspaces-tree.mjs', 'factory/workspaces/'],
    suites: ['sessionApi', 'sessionLifecycle', 'idleChannel', 'contextLifecycle', 'compression', 'contextGamma', 'sessions'],
  },
  release: {
    prefixes: ['factory/lib/release', 'factory/lib/domain/release.mjs', 'factory/release.json'],
    suites: ['release', 'releaseLocal', 'releaseApi', 'releaseLock', 'releaseApprove'],
  },
  github: {
    prefixes: ['factory/lib/github', 'factory/lib/git-'],
    // `fremdRepo` prueft den Fabrik-Klon: Zweig, Push-Ziel, Loeschen, Schreib-
    // Grenze. Er gehoert zum Konnektor, nicht zu den Missionsstufen.
    suites: ['github', 'fremdRepo'],
  },
  skills: {
    // `factory/skill/` sind die Markdown-Anleitungen; die Laufzeit-Skripte
    // lesen sie als Eingabe. Ein Tippfehler dort ist ein Skill-Fehler.
    prefixes: ['factory/lib/skills', 'factory/lib/guild.mjs', 'factory/lib/guild/', 'factory/lib/progression/', 'factory/lib/progression.mjs', 'factory/lib/progression/coins.mjs', 'factory/lib/autonomy.mjs', 'factory/lib/relation', 'factory/lib/project-intelligence/', 'factory/lib/habit-patterns.mjs', 'factory/lib/gacha.mjs', 'factory/lib/skill-quality.mjs', 'factory/lib/skill-telemetry.mjs', 'skill/', 'factory/skill/'],
    suites: ['skills', 'skillsFusion', 'skillsSpecialization', 'guild', 'relation', 'progression', 'skillPackages', 'autonomy', 'skillQuality', 'skillScripts', 'rankingQualityRisk', 'rankingCostRisk'],
  },
  analytics: {
    prefixes: ['factory/lib/analytics/', 'factory/lib/scoring/', 'factory/lib/review-', 'factory/lib/run-summary.mjs', 'factory/bench/', 'factory/benchmark-live.mjs', 'factory/benchmark-runtime.mjs', 'factory/benchmark-', 'factory/report-weights.mjs', 'factory/lib/report-substance.mjs'],
    suites: ['analyticsRisk', 'analyticsTail', 'gammaCalibration', 'weightsDecay', 'runSummary', 'analyticsCusum', 'contextGammaGuard', 'benchmarkMetric'],
  },
  config: {
    prefixes: ['factory/config.json', 'factory/server/', 'factory/server.mjs', 'factory/shared/', 'shared/', 'factory/lib/runtime-metrics.mjs', 'factory/lib/store.mjs', 'factory/lib/config-view.mjs', 'factory/lib/http.mjs', 'factory/lib/debug-status.mjs', 'factory/lib/debug/', 'factory/server/debug.mjs', 'factory/server/debug-page.mjs', 'factory/server/routes/debug.mjs'],
    suites: ['runtimeMode', 'auth', 'authRead', 'controlPlaneE2e', 'hooks', 'daemonIdentity', 'rpmClock', 'ereignisSprache', 'workspaceRegistry', 'workspaceIsolation', 'baselineGate', 'debugInterface'],
  },
  debug: {
    // Der zweite Listener und seine Bausteine: Recorder/Parser/Puffer unter
    // lib/debug, Statusbericht, Debug-CLI und die /api/debug-Routen. Ohne
    // Eintrag bricht jeder Bereichslauf mit "Datei ohne Bereich" ab.
    prefixes: ['factory/lib/debug/', 'factory/lib/debug-status.mjs', 'factory/tools/debug-status.mjs', 'factory/server/debug.mjs', 'factory/server/debug-page.mjs', 'factory/server/routes/debug.mjs'],
    suites: ['debugInterface'],
  },
  // Doku und Inventar: kein Fachverhalten, aber Gate 0 misst genau ihre
  // Bytes. Ein Doku-Commit ohne diesen Bereich liefe nie durch eine Pruefung.
  docs: {
    // `.github/agents/`, `.github/skills/` und `.vscode/` sind Prozess-/Editor-
    // Konfiguration der Oberfläche (Agenten-Definition, Repo-Skills,
    // Live-Preview). Sie ändern kein Fachverhalten, gehören aber benannt
    // hierher, statt den Lauf zu brechen.
    prefixes: ['docs/', 'factory/docs-dataflow/', 'factory/README.md', 'factory/hooks/', 'README.md', 'ROADMAP.md', 'CHANGELOG.md', 'CONTRIBUTING.md', 'CITATION.cff', 'INVENTAR.csv', 'INVENTAR.md', 'PHASE4-VORBEREITUNG.md', 'AGENTS.md', 'LICENSE', '.github/agents/', '.github/skills/', '.vscode/', 'THIRD-PARTY.md'],
    suites: ['baselineGate'],
  },
  identity: {
    // `factory/roles/` sind die Rollen-Prompts selbst; `promptPlan` misst ihre
    // Bytes, also gehoeren sie hierher und nicht zum Orchestrator.
    prefixes: ['factory/lib/identities.mjs', 'factory/identities.csv', 'factory/lib/roles.mjs', 'factory/lib/forum/', 'factory/lib/prompt', 'factory/lib/legacy-team.mjs', 'factory/lib/board-context.mjs', 'factory/lib/board-repo.mjs', 'factory/lib/role-truth.mjs', 'factory/lib/review-independence.mjs', 'factory/roles/'],
    suites: ['identities', 'legacyTeam', 'forum', 'promptPlan', 'reviewIndependence', 'preflight'],
  },
  domain: {
    prefixes: ['factory/lib/domain/'],
    suites: ['domain', 'resultEvidence', 'factoryTurns', 'resultEscalationE2e'],
  },
  // Die Testkette selbst: Skripte, Hooks, Zeilenenden. `package.json` und
  // `.gitattributes` aendern kein Fachverhalten, aber das Gate, das es prueft.
  tests: {
    // `uiBundleFresh` steht hier, weil `.gitattributes` und der Build die Bytes
    // der UI pruefen; die uebrigen UI-Suiten brauchen diesen Anlass nicht.
    // `factory/lib/version/` ist die Regel selbst: sie entscheidet ueber ein CI-Gate,
    // kein Fachverhalten. Aendert sie jemand, laeuft `versionGate` im selben Lauf.
    prefixes: ['factory/test/', 'factory/tools/', 'factory/jobs/', 'factory/experiments/', 'factory/lib/version/', 'package.json', 'package-lock.json', '.gitattributes', '.gitignore', '.npmrc', '.github/workflows/', '.gitlab-ci.yml', '.githooks/', 'factory/.env.'],
    suites: ['catchHygiene', 'gateBudgetScope', 'harnessE2e', 'uiBundleFresh', 'ciPlan', 'benchmarkMetric', 'commitGate', 'versionGate'],
  },
  metrics: {
    // `factory/metrics/sync.mjs` schreibt nach `factory/data/metrics/`.
    prefixes: ['factory/metrics/', 'factory/lib/metrics.mjs'],
    suites: ['metricsSync'],
  },
})

// Suiten, die keinem Bereich gehoeren duerfen, weil sie die ganze Runtime
// brauchen: ein echter Browser und ein echter Provider-Key. Sie laufen im
// vollen Lauf und im Tiefenlauf, nicht in einem Bereichslauf. Die Liste ist
// explizit, damit die Luecke eine Entscheidung bleibt und kein Versehen wird.
export const FULL_RUN_ONLY = Object.freeze(['e2e', 'e2eLive'])

// Suiten, die den ganzen Baum pruefen: Zeilenwaechter, stumme Catches, Gate 0
// (Inventar-Bytes, Pfade, Store-Integritaet) und der eingecheckte UI-Build.
// Ihr Ergebnis kippt durch jede Datei, egal welchem Bereich sie zugeordnet ist
// — im MR-Lauf aber nicht durch eine Datei aus einem fremden Bereich.
//
// Genau so kam es: der Zeilenwaechter gehoerte nur zum Bereich `patches` und
// lief deshalb in einem MR nicht, der `factory/lib/llm.mjs` anfasste. Der MR
// war gruen, `main` danach rot. Deshalb laufen diese Suiten in jedem
// Bereichslauf mit, unabhaengig von den geaenderten Pfaden.
export const ALWAYS_SUITES = Object.freeze(['baselineGate', 'catchHygiene', 'locLimit', 'uiBundleFresh'])

const AREA_KEYS = Object.keys(AREAS)

// Alle Bereiche eines Pfads. Ein Pfad, der zwei Präfixe trifft, gehört beiden:
// die Vereinigung der Suiten ist die ehrliche Antwort, nicht der erste Treffer.
export function areasForFile(file) {
  // `..` wird aufgeloest, sonst umgeht ein Pfad wie `factory/test/../lib` jede
  // Zuordnung. Kein `path.resolve`: der Pfad bleibt relativ zum Repo.
  const clean = path.posix.normalize(String(file || '').replace(/\\/g, '/'))
  return AREA_KEYS.filter((key) => AREAS[key].prefixes.some((prefix) => clean === prefix || clean.startsWith(prefix)))
}

export function areasForFiles(files = []) {
  const areas = new Set()
  const unknown = []
  for (const file of files) {
    const keys = areasForFile(file)
    if (!keys.length) unknown.push(String(file))
    for (const key of keys) areas.add(key)
  }
  return { areas: [...areas].sort(), unknown }
}

export function suitesForAreas(areas = []) {
  const suites = new Set()
  for (const area of areas) {
    for (const suite of AREAS[area]?.suites || []) suites.add(suite)
  }
  return [...suites].sort()
}

// Import-Graph: wer importiert eine geänderte Datei? Relativ-Auflösung reicht
// für diesen Baum; Pakete und Node-Builtins sind keine Kante.
const IMPORT_PATTERN = /(?:from\s+|import\s*\(\s*)['"](\.[^'"]+)['"]/g
const SOURCE_EXT = new Set(['.mjs', '.js', '.jsx'])

function listSources(root) {
  const files = []
  const walk = (dir) => {
    let entries = []
    try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
    for (const entry of entries) {
      if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (SOURCE_EXT.has(path.extname(entry.name))) files.push(full)
    }
  }
  for (const part of ['factory/lib', 'factory/ui', 'factory/web', 'factory/shared']) walk(path.join(root, part))
  return files
}

function resolveImport(fromFile, spec, root) {
  const base = path.resolve(path.dirname(fromFile), spec)
  const candidates = [base, `${base}.mjs`, `${base}.js`, `${base}.jsx`, path.join(base, 'index.mjs')]
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return candidate
  }
  return null
}

// Rückwärts vom geänderten Modul: alle Dateien, die es (transitiv) importieren.
// Tiefe begrenzt, damit ein Zyklus den Lauf nicht aufhängt.
export function dependentsOf(seeds = [], { root = process.cwd(), maxDepth = 6 } = {}) {
  const wanted = new Set(seeds.map((file) => path.resolve(root, file)))
  const sources = listSources(root)
  const importers = new Map()
  for (const file of sources) {
    let text = ''
    try { text = fs.readFileSync(file, 'utf8') } catch { continue }
    for (const match of text.matchAll(IMPORT_PATTERN)) {
      const target = resolveImport(file, match[1], root)
      if (!target) continue
      if (!importers.has(target)) importers.set(target, [])
      importers.get(target).push(file)
    }
  }
  const found = new Set()
  let frontier = [...wanted]
  for (let depth = 0; depth < maxDepth && frontier.length; depth += 1) {
    const next = []
    for (const file of frontier) {
      for (const importer of importers.get(file) || []) {
        if (found.has(importer) || wanted.has(importer)) continue
        found.add(importer)
        next.push(importer)
      }
    }
    frontier = next
  }
  return [...found].map((file) => path.relative(root, file).replace(/\\/g, '/'))
}

// Der Plan ist eine reine Funktion: Pfade rein, Bereiche/Suiten/Unbekanntes
// raus. `npm test -- --scope <bereich>` fährt genau die Suiten.
export function planScope({ files = [], areas = [], includeDependents = true, root = process.cwd() } = {}) {
  const direct = areas.length ? { areas: [...areas].sort(), unknown: [] } : areasForFiles(files)
  const dependents = includeDependents && files.length ? dependentsOf(files, { root }) : []
  const viaGraph = areasForFiles(dependents)
  const merged = [...new Set([...direct.areas, ...viaGraph.areas])].sort()
  // Die Baum-Suiten zuerst dazu: sie haengen an keiner Bereichsliste, sonst
  // waere der Bereichslauf wieder nur ein Ausschnitt des Gates.
  const suites = [...new Set([...ALWAYS_SUITES, ...suitesForAreas(merged)])].sort()
  return {
    areas: merged,
    suites,
    unknown: direct.unknown,
    dependents,
  }
}
