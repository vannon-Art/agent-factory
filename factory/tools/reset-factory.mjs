// Sauberer Leerzustand: alles Operative loeschen, Konfiguration behalten.
//
// Aufruf: `node factory/tools/reset-factory.mjs --confirm-empty`
// Voraussetzung: der Daemon ist gestoppt (pid.json ohne lebenden Prozess) —
// sonst wuerde der laufende Prozess die geleerten Tabellen sofort wieder
// beschreiben. Der Schluessel-Bestand lebt in den Env-Dateien (env.mjs) und
// wird hier nie angefasst; die DB behält nur Konfigurations-Tabellen:
// Registry (meta), Routing-Zustand (routing), Modell-Overlay/-Capabilities,
// Rollen-Modi, Gilden-Identitaeten/-Team/-Pins, Personas und die GitHub-
// Verbindungen samt registrierten Repos. Alles andere (Sessions, Jobs,
// Missionen, Forum, Events, Laeufe, Metriken, Skills, Releases) wird geleert;
// die Workspace-Stores werden als Dateien entfernt und beim naechsten Start
// frisch angelegt.
import fs from 'node:fs'
import path from 'node:path'
import { DATA_DIR, DB_FILE, storeConnection, storeIdList } from '../lib/db.mjs'
import { discoverStoreIds } from '../lib/workspaces.mjs'

const KEEP = new Set([
  'meta', 'routing', 'provider_models', 'model_capabilities',
  'role_modes', 'role_extra',
  'guild_identities', 'guild_team', 'guild_pins',
  'personas', 'persona_work_permits', 'agent_identities',
  'github_connection', 'github_repos',
])

if (!process.argv.includes('--confirm-empty')) {
  console.error('reset-factory: ohne --confirm-empty passiert nichts. Erst Daemon stoppen, dann mit --confirm-empty starten.')
  process.exit(2)
}

const pidFile = path.join(DATA_DIR, 'pid.json')
if (fs.existsSync(pidFile)) {
  try {
    const record = JSON.parse(fs.readFileSync(pidFile, 'utf8'))
    if (record?.pid) process.kill(Number(record.pid), 0)
    console.error(`reset-factory: Daemon pid ${record.pid} laeuft noch. Erst stoppen, dann resetten.`)
    process.exit(2)
  } catch (error) {
    if (error?.code !== 'ESRCH') throw error
    // ESRCH: Prozess existiert nicht — pid.json ist Rest, weiter geht es.
  }
}

function tableNames(conn) {
  return conn.prepare(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`)
    .all().map((r) => r.name)
}

function wipe(conn) {
  const removed = {}
  conn.exec('PRAGMA foreign_keys = OFF')
  conn.exec('BEGIN')
  try {
    for (const table of tableNames(conn)) {
      if (KEEP.has(table)) continue
      const before = Number(conn.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()?.n || 0)
      if (before) conn.prepare(`DELETE FROM ${table}`).run()
      removed[table] = before
    }
    conn.exec('COMMIT')
  } catch (error) {
    // Aufraeumen: ein Rollback-Fehler darf den Originalfehler nicht ersetzen.
    try { conn.exec('ROLLBACK') } catch {}
    throw error
  } finally {
    conn.exec('PRAGMA foreign_keys = ON')
  }
  return removed
}

const global = storeConnection('')
const keptBefore = {}
for (const table of KEEP) {
  if (tableNames(global).includes(table)) {
    keptBefore[table] = Number(global.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()?.n || 0)
  }
}
const envKeysBefore = Object.keys(process.env)
  .filter((key) => /^(FACTORY_|NVIDIA_|OPENAI_|ANTHROPIC_|GITHUB_)/.test(key)).length

const removedGlobal = wipe(global)

discoverStoreIds()
const storesRoot = path.join(DATA_DIR, 'stores')
const removedStores = []
for (const id of storeIdList()) {
  if (!id) continue
  const dir = path.join(storesRoot, id)
  if (fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true })
    removedStores.push(id)
  }
}

const keptAfter = {}
for (const table of Object.keys(keptBefore)) {
  keptAfter[table] = Number(global.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()?.n || 0)
}
const envKeysAfter = Object.keys(process.env)
  .filter((key) => /^(FACTORY_|NVIDIA_|OPENAI_|ANTHROPIC_|GITHUB_)/.test(key)).length

console.log(JSON.stringify({
  db: DB_FILE,
  removedGlobalRows: Object.values(removedGlobal).reduce((a, b) => a + b, 0),
  removedTables: Object.entries(removedGlobal).filter(([, n]) => n > 0).map(([t, n]) => `${t}=${n}`),
  removedWorkspaceStores: removedStores,
  keptRowsBefore: keptBefore,
  keptRowsAfter: keptAfter,
  envKeysBefore,
  envKeysAfter,
}, null, 2))
console.log('reset-factory: Leerzustand erreicht. Keys (Env-Dateien) unberuehrt.')
