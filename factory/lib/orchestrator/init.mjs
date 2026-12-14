// Start des Daemons: Datenbankintegritaet, Vertragskatalog, Rollen, Rollen-
// Whitelist und die Wiederaufnahme dessen, was ein Absturz hinterlassen hat.
// Alles, was der Start anfasst, steht hier; der Pump und der Heartbeat werden
// erst danach angestossen.
import path from 'node:path'
import { config, ROOT, nowIso } from '../store.mjs'
import { all, DB_FILE, startRun, integrityAll } from '../db.mjs'
import { trace } from '../trace.mjs'
import { listRoles } from '../roles.mjs'
import { ensureIdentity, syncCastIdentities } from '../identities.mjs'
import { ensureAgent, ensureLegacyTeam, ensureGitQaTeam, LEGACY_TEAM } from '../agent-repo.mjs'
import { loadContractCatalog } from '../domain/project-contract.mjs'
import { discoverStoreIds, migrateWorkspaceStores } from '../workspaces.mjs'
import { resumeAfterRestart } from './restart.mjs'
import { dispatchOutbox } from './heartbeat.mjs'
import { recoverInterruptedReleases, resumeReleaseBackground } from '../release-service.mjs'
import { state } from './state.mjs'
import { pump } from './pool.mjs'
import { startHeartbeat } from './tick.mjs'

export async function init() {
  // Erst alle Stores kennen, dann jede vorhandene Datei pruefen. Ein Check
  // nur der Haupt-DB wuerde einen kaputten Workspace-Store erst beim ersten
  // Job bemerken — mitten im Lauf.
  discoverStoreIds()
  assertIntegrity()
  // Altbestand aus der zentralen DB in die eigenen Stores ueberfuehren,
  // bevor Pump und Wiederaufnahme Jobzeilen in mehreren Dateien erwarten.
  migrateWorkspaceStores()
  // Die Migration legt Stores an und schreibt Zeilen. Geprueft wird der
  // Endzustand, nicht nur der Zustand davor.
  assertIntegrity()
  // Der Factory-Katalog ist der Fallback des Adapters, kein eigener zweiter
  // Ladepfad. Projekt-Contracts werden pro Workspace erkannt und validiert.
  state.contractSchema = loadContractCatalog(ROOT).catalog
  state.startedAt = nowIso()
  state.roleModes = Object.fromEntries(all('SELECT role, mode FROM role_modes').map((r) => [r.role, r.mode]))
  state.dynamicRoles = Object.fromEntries(all('SELECT role, prompt FROM role_extra').map((r) => [r.role, r.prompt]))
  await assertWorkerRoles()
  // Der Wiederaufnahme-Lauf liegt in `restart.mjs`: er liest die Zustaende aus
  // SQLite, setzt sie begrenzt fort und blockt, was sich nicht sicher deuten
  // laesst. Die Sperre sitzt in der Datenbank, nicht in einer Datei.
  await resumeRestart()
  await dispatchOutbox()
  await installBootstrapAgents()
  await resumeReleases()

  await trace('daemon.start', {
    pid: process.pid,
    root: ROOT,
    db: path.relative(ROOT, DB_FILE),
    run: state.runId,
  })
  startHeartbeat()
  pump()
  return state
}

function assertIntegrity() {
  const broken = integrityAll().filter((entry) => !entry.ok)
  if (!broken.length) return
  const detail = broken.map((entry) => `${entry.file}: ${entry.error || entry.integrity}`).join('; ')
  throw new Error(`Datenbank beschaedigt (${DB_FILE}): ${detail}`)
}

async function assertWorkerRoles() {
  if (config.workerRoles !== undefined && !Array.isArray(config.workerRoles)) {
    throw new Error('config.workerRoles muss ein Array sein')
  }
  const knownRoles = await listRoles(state.dynamicRoles)
  const unknownWorkerRoles = (config.workerRoles || []).filter((role) => !knownRoles.includes(role))
  if (unknownWorkerRoles.length) throw new Error(`config.workerRoles nennt unbekannte Rollen: ${unknownWorkerRoles.join(', ')}`)
}

// Der Lauf beginnt nach der Wiederaufnahme: ein neuer `runs`-Eintrag ist die
// neue Sitzung, nicht die Fortsetzung der alten. Was nicht fortgesetzt werden
// konnte, steht danach als `blocked` mit Grund in der Datenbank.
async function resumeRestart() {
  const restart = await resumeAfterRestart({ owner: `pid:${process.pid}` })
  state.runId = startRun(process.env.FACTORY_RUN_SOURCE || 'host')
  if (restart.locked) await trace('recovery.restart_locked', { owner: restart.owner })
}

async function installBootstrapAgents() {
  const lead = ensureAgent('orchestrator')
  await trace('orchestrator.persistent', { agentId: lead.id, role: lead.role, entry: 'B' })
  // Ein bestehender Datenbestand traegt noch den alten Namen (Kuro, Yui, Nao).
  // Die Reparatur zieht ihn auf die Cast-Quelle, bevor die Buehne liest.
  syncCastIdentities()
  // Die Vision-Rolle steht ab dem Start auf der Buehne. Ohne Vision-Modell im
  // Pool bleibt `model` null; die UI zeigt dann eine sichtbare Luecke statt
  // eines stillen Textmodells.
  ensureIdentity('art-director')
  const director = ensureAgent('art-director')
  await trace('art_director.persistent', { agentId: director.id, model: director.model || null, vision: Boolean(director.model) })
  // Die fuenf Legacy-Identitaeten stehen ab dem Start in derselben
  // Agentenregistrierung. Sie werden nie pensioniert; das Modell bleibt eine
  // austauschbare Ausfuehrungsbindung.
  for (const spec of LEGACY_TEAM) ensureIdentity(spec.role)
  const legacyTeam = ensureLegacyTeam()
  await trace('legacy.team', {
    agents: legacyTeam.map((row) => ({ id: row.id, key: row.agent_key, role: row.role, model: row.model || null })),
  })
  // Die vier Git-QA-Spezialisten existieren nur fuer die optionale Pipeline.
  // Sie sind trotzdem echte Agenten mit stabilem Key und eigenem Skillset.
  const gitQaTeam = ensureGitQaTeam()
  await trace('gitqa.team', {
    agents: gitQaTeam.map((row) => ({ id: row.id, key: row.agent_key, role: row.role, model: row.model || null })),
  })
}

async function resumeReleases() {
  const resumedReleases = await resumeReleaseBackground()
  if (resumedReleases) await trace('release.background_resume', { releases: resumedReleases })
  const interrupted = recoverInterruptedReleases()
  if (interrupted) await trace('release.interrupted', { releases: interrupted })
}
