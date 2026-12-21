#!/usr/bin/env node
// Startpunkt des neuen Daemons: Konfiguration, Workspace-Registry, getrennte
// Stores/Event-Logs je Workspace, Skill-Engine, Runtime, Auth-Wand und Server.
// Hier werden keine Schluessel geloggt — sichtbar ist nur die Adresse.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadConfig } from '../core/config.mjs'
import { ensureFactoryHome, migrateLegacyFactoryHome } from '../core/factory-home.mjs'
import { createWorkspaceRegistry } from '../runtime/workspaces.mjs'
import { createStoreRouter, migrateLegacyData } from '../runtime/store-router.mjs'
import { createRuntime } from '../runtime/service.mjs'
import { createSkillEngine } from '../skills/index.mjs'
import { createAuthWall } from './auth.mjs'
import { createApiServer } from './server.mjs'
import { createDaemonTicker, tickIntervalFromEnv } from './daemon-ticker.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

export async function startDaemon({ root = ROOT, env = process.env } = {}) {
  const config = loadConfig({ env, root })
  const { layout } = migrateLegacyFactoryHome({ root, env })
  ensureFactoryHome({ layout })
  const dataDir = layout.dataDir
  const workspaceRoot = env.FACTORY_WORKSPACE
    ? path.resolve(root, env.FACTORY_WORKSPACE)
    : layout.defaultWorkspaceDir
  fs.mkdirSync(workspaceRoot, { recursive: true })
  // Getrenntes Anwendungsziel: nie der Agenten-Workspace. Ein explizit
  // gesetztes Ziel wird nicht angelegt; der Operator liefert dort den Basisstand.
  const configuredApply = String(env.FACTORY_APPLY_DIR ?? '').trim()
  const applyDir = configuredApply
    ? path.resolve(root, configuredApply)
    : layout.defaultTargetDir
  // Alte Einzel-DB wird einmalig in den Default-Workspace verschoben, nie
  // ueberschrieben; Registry und Workspace-Stores bleiben getrennt.
  migrateLegacyData({ dataDir })
  const registry = createWorkspaceRegistry({
    file: layout.registryFile,
    rootDir: root, dataDir, applyDir, workspaceRoot, env,
    managedRoot: layout.workspacesDir,
  })
  const router = createStoreRouter({ dataDir, registry })
  const skillEngine = createSkillEngine({
    libraryDir: path.join(root, 'factory', 'skill'),
    rolesDir: path.join(root, 'factory', 'roles'),
  })
  const runtime = createRuntime({
    router,
    config,
    skillEngine,
    env,
    root,
    applyDir,
    rolesDir: path.join(root, 'factory', 'roles'),
    evolution: true,
  })
  const auth = createAuthWall({ token: env.FACTORY_AUTH_TOKEN, host: config.host })
  const api = createApiServer({
    runtime, auth, staticDir: path.join(root, 'factory', 'ui-dist'),
    allowedHosts: env.FACTORY_ALLOWED_HOSTS, allowedOrigins: env.FACTORY_ALLOWED_ORIGINS,
  })
  await api.start({ port: config.port, host: config.host })
  // Der Wecker haelt die Warteschlange in Bewegung: sofort nach dem Start und
  // danach regelmaessig, damit wartende Jobs nicht auf den naechsten Klick warten.
  const ticker = createDaemonTicker({
    tick: () => runtime.tick(),
    intervalMs: tickIntervalFromEnv(env),
    onError: (error) => console.error(`Hintergrund-Tick fehlgeschlagen: ${error?.message || error}`),
  })
  ticker.start()
  return {
    api, runtime, ticker, store: runtime.store, eventLog: runtime.eventLog,
    router, registry, config, workspaceRoot, applyDir,
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  startDaemon()
    .then(({ api, router, registry, ticker }) => {
      console.log(`Factory laeuft auf ${api.url}`)
      let stopping = false
      const stop = async () => {
        if (stopping) return
        stopping = true
        ticker?.stop?.()
        await api.close()
        router?.close?.()
        registry?.close?.()
        process.exit(0)
      }
      process.on('SIGINT', stop)
      process.on('SIGTERM', stop)
    })
    .catch((error) => {
      console.error(`Factory konnte nicht starten: ${error?.message || error}`)
      process.exit(1)
    })
}
