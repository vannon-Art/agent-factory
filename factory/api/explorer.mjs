// "Im Explorer oeffnen": startet den Dateimanager des Systems fuer einen echten
// Workspace-Ordner. Der Pfad kommt ausschliesslich aus der Registry, nie aus
// dem Request-Body; ohne existierenden Ordner wird nichts gestartet.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const LAUNCHERS = Object.freeze({
  win32: Object.freeze({ command: 'explorer.exe', args: (dir) => [dir] }),
  darwin: Object.freeze({ command: 'open', args: (dir) => [dir] }),
  linux: Object.freeze({ command: 'xdg-open', args: (dir) => [dir] }),
})

// Der Aufruf ist pro Plattform fest; kein Shell, keine Argumente aus der
// Eingabe, damit ein Workspace-Name nie zu einem Kommando werden kann.
export function explorerLaunch(platform, dir) {
  const launcher = LAUNCHERS[platform] || LAUNCHERS.linux
  return { command: launcher.command, args: launcher.args(String(dir)) }
}

export function canRevealDirectory(dir, { exists = fs.existsSync, stat = fs.statSync } = {}) {
  if (typeof dir !== 'string' || !dir.trim() || !path.isAbsolute(dir)) return false
  try {
    return exists(dir) && stat(dir).isDirectory()
  } catch {
    return false
  }
}

export function openInExplorer(dir, {
  platform = process.platform, spawnFn = spawn, exists = fs.existsSync, stat = fs.statSync,
} = {}) {
  if (!canRevealDirectory(dir, { exists, stat })) return { ok: false, code: 'workspace_unavailable' }
  const { command, args } = explorerLaunch(platform, dir)
  try {
    const child = spawnFn(command, args, { detached: true, stdio: 'ignore' })
    // Ein Startfehler darf den Daemon nicht toeten; er bleibt als Event stumm.
    if (child && typeof child.on === 'function') child.on('error', () => {})
    if (child && typeof child.unref === 'function') child.unref()
  } catch {
    return { ok: false, code: 'explorer_failed' }
  }
  return { ok: true, command }
}
