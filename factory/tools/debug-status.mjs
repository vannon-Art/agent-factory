#!/usr/bin/env node
// Developer-Debug als CLI: derselbe Bericht wie GET /api/debug, ohne Server.
// Lokal per Hand aufgerufen ist das Terminal selbst der Vertrauensbereich —
// die CLI druckt daher auch ohne FACTORY_DEBUG, meldet den Zustand aber im
// Bericht (debug:false) und in den issues. Werte werden nie gedruckt.
import { buildDebugReport } from '../lib/debug-status.mjs'
import { providerStatus } from '../lib/providers.mjs'

let providers = []
try {
  providers = providerStatus()
} catch {
  // Der Status darf die Diagnose nicht selbst totmachen: ein kaputter
  // Provider-Status ist ein Befund, kein Abbruch des Berichts.
}

const report = buildDebugReport({ providers })

if (process.argv.includes('--text')) {
  const lines = [
    `debug: ${report.debug}`,
    `version: ${report.version?.name || '?'}@${report.version?.version || '?'}`,
    `mode: ${report.runtime.mode || 'unbekannt'}`,
    `db: ${report.paths.dbExists ? 'vorhanden' : 'FEHLT'} (${report.paths.dbFile || '?'})`,
    `git: ${report.git.branch || report.git.head || 'unbekannt'} hooks=${report.git.hooksActive ? 'aktiv' : 'INAKTIV'}`,
    `providers: konfiguriert=${report.providers.filter((p) => p.configured).length}/${report.providers.length}`,
    `issues: ${report.issues.length}`,
    ...report.issues.map((issue) => `  - ${issue}`),
  ]
  console.log(lines.join('\n'))
} else {
  console.log(JSON.stringify(report, null, 2))
}
