// Rendert den Katalog und die Doku-Marker deterministisch. Keine Zeitstempel,
// POSIX-Pfade, feste Zeilenenden: Windows und Linux erzeugen dieselben Bytes.
export const MARKER_START = '<!-- testkatalog:start -->'
export const MARKER_END = '<!-- testkatalog:end -->'

export function renderMarker(catalog) {
  const t = catalog.totals
  const k = catalog.kennzahlen || {}
  const v = (value) => (value === null || value === undefined ? '—' : value)
  return [
    MARKER_START,
    'Automatisch erzeugt aus dem Baum (Tests, Manifeste, Code, CI). Nicht von Hand aendern.',
    '',
    `- Testdateien: ${t.testFiles} (fast: ${catalog.tests.filter((x) => x.tier === 'fast').length}, hard: ${catalog.tests.filter((x) => x.tier === 'hard').length})`,
    `- Faelle: ${t.cases}, Pflichtfaelle: ${t.required}`,
    `- Mutation: ${t.manifests} Manifeste, ${t.mutants} Mutanten, ${t.scopes} Scopes`,
    `- Produktdateien: ${t.productFiles}, erreichbar: ${t.reachable}, begruendet ausgenommen: ${t.exempt}`,
    `- Umfang: ${t.productFiles} Produktdateien mit ${t.productLines} Zeilen; ${t.toolFiles} Werkzeug-/Testdateien mit ${t.toolLines} Zeilen; ${t.legacyFiles} Legacy-Ausnahmen`,
    `- Bestand: Event-Typen: ${v(k.events)}; Leitstand-Tabs: ${v(k.tabs)}; Rollen: ${v(k.roles)}; Skill-Dateien: ${v(k.skills)}; Anbieter: ${v(k.providers)}; Missionsstufen: ${v(k.stages)}; Store-Schema: v${v(k.schemaVersion)}; Fehlercodes: ${v(k.errorCodes)}; Migrationspfade: ${v(k.migrationPaths)}; Assets: ${v(k.png)} PNG, ${v(k.woff2)} WOFF2, ${v(k.wav)} WAV`,
    `- Grenzen: LOC-Cap: ${v(k.locProduct)}/${v(k.locTooling)}; Workspaces max: ${v(k.maxWorkspaces)}; Delegationen max: ${v(k.delegationLimit)}; Effort-Generationen: ${v(k.effortCaps)}; Archiv-Tage: ${v(k.archiveDays)}; History-Tage: ${v(k.historyDays)}; Prompt-Budget-Messwerte: ${v(k.budgetRounds)}; CI-Mutationsshards: ${v(k.shards)}; Node-Pin: ${v(k.nodePin)}`,
    '- Details: docs/TESTKATALOG.md und docs/FEHLERINDEX.md',
    MARKER_END,
  ].join('\n')
}

export function renderMarkdown(catalog) {
  const t = catalog.totals
  const lines = [
    '# Testkatalog',
    '',
    'Automatisch erzeugt durch `node devtools/catalog/catalog-gate.mjs --write`.',
    'Nicht von Hand bearbeiten; das Gate prueft Bytegleichheit.',
    '',
    '## Summen',
    '',
    `- Testdateien: ${t.testFiles}`,
    `- Faelle: ${t.cases}`,
    `- Pflichtfaelle: ${t.required}`,
    `- Mutationsmanifeste: ${t.manifests}`,
    `- Mutanten: ${t.mutants}`,
    `- Mutations-Scopes: ${t.scopes}`,
    `- Produktdateien: ${t.productFiles} (erreichbar: ${t.reachable}, ausgenommen: ${t.exempt})`,
    `- Produktzeilen: ${t.productLines}; Werkzeug-/Testdateien: ${t.toolFiles} mit ${t.toolLines} Zeilen; Legacy-Ausnahmen: ${t.legacyFiles}`,
    '',
    '## Testdateien',
    '',
    '| Datei | Tier | Faelle | Pflichtfaelle |',
    '|---|---|---|---|',
  ]
  for (const test of catalog.tests) {
    lines.push(`| ${test.file} | ${test.tier} | ${test.cases.length} | ${test.required.length} |`)
  }
  lines.push('', '## Mutationsmanifeste', '', '| Manifest | Mutanten | Scopes | Ziele |', '|---|---|---|---|')
  for (const manifest of catalog.manifests) {
    lines.push(`| ${manifest.manifest} | ${manifest.mutants} | ${manifest.scopes.join(', ')} | ${manifest.targets.join(', ')} |`)
  }
  const exempt = catalog.coverage.filter((entry) => entry.exempt)
  lines.push('', '## Begruendet ausgenommene Produktdateien', '')
  if (exempt.length === 0) lines.push('Keine.')
  else {
    lines.push('| Datei | Grund | Owner |', '|---|---|---|')
    for (const entry of exempt) lines.push(`| ${entry.file} | ${entry.reason || ''} | ${entry.owner || ''} |`)
  }
  lines.push('')
  return lines.join('\n')
}

export function replaceMarker(text, marker) {
  const start = text.indexOf(MARKER_START)
  const end = text.indexOf(MARKER_END)
  if (start === -1 || end === -1 || end < start) return null
  const before = text.slice(0, start)
  const after = text.slice(end + MARKER_END.length)
  return `${before}${marker}${after}`
}
