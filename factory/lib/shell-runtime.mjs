// Einheitliche Factory-Shell: eine Auswahl und ein Ausfuehrungspfad fuer
// Editor-Shell und Terminal-Freigaben. Bevorzugt bash auf Linux und Windows
// (Git Bash), damit dieselben Befehle meist gleich laufen. Fallbacks sind
// /bin/sh auf Unix, PowerShell und zuletzt cmd.exe auf Windows. Die
// tatsaechliche Shell-Version wird einmal je Shell ermittelt und mit jedem
// Ergebnis gemeldet, damit ein Fehlschlag nicht an einer unbekannten Version
// haengen bleibt. FACTORY_SHELL ueberschreibt die Auswahl.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'

const WINDOWS_GIT_BASH = [
  'C:\\Program Files\\Git\\bin\\bash.exe',
  'C:\\Program Files\\Git\\usr\\bin\\bash.exe',
  'C:\\Program Files (x86)\\Git\\bin\\bash.exe',
  'C:\\Windows\\System32\\bash.exe',
]

function findOnPath(name, env, platform, exists = existsSync) {
  const pathVar = String(env.PATH || env.Path || env.path || '')
  const parts = pathVar.split(platform === 'win32' ? ';' : ':').filter(Boolean)
  const candidates = platform === 'win32' ? [`${name}.exe`, `${name}.cmd`, name] : [name]
  for (const dir of parts) {
    for (const file of candidates) {
      const full = path.join(dir, file)
      if (exists(full)) return full
    }
  }
  return ''
}

function bashSpec(file) {
  return { file, name: 'bash', args: (command) => ['-c', command] }
}

function powershellSpec(file) {
  return {
    file,
    name: 'powershell',
    args: (command) => ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', command],
  }
}

function cmdSpec(file) {
  return { file, name: 'cmd', args: (command) => ['/d', '/s', '/c', command] }
}

export function resolveShell({ platform = process.platform, env = process.env, exists = existsSync } = {}) {
  const custom = String(env.FACTORY_SHELL || '').trim()
  if (custom) {
    const base = path.basename(custom.replace(/\\/g, '/')).replace(/\.exe$/i, '').toLowerCase()
    if (base === 'powershell' || base === 'pwsh') return powershellSpec(custom)
    if (base === 'cmd') return cmdSpec(custom)
    return { file: custom, name: base || 'custom', args: (command) => ['-c', command] }
  }
  if (platform === 'win32') {
    const bash = findOnPath('bash', env, platform, exists)
      || WINDOWS_GIT_BASH.find((candidate) => exists(candidate))
    if (bash) return bashSpec(bash)
    const pwsh = findOnPath('pwsh', env, platform, exists) || findOnPath('powershell', env, platform, exists)
    if (pwsh) return powershellSpec(pwsh)
    const cmd = String(env.ComSpec || env.COMSPEC || '').trim()
      || findOnPath('cmd', env, platform, exists)
      || 'cmd.exe'
    return cmdSpec(cmd)
  }
  const bash = findOnPath('bash', env, platform, exists)
    || ['/bin/bash', '/usr/bin/bash'].find((candidate) => exists(candidate))
  if (bash) return bashSpec(bash)
  return { file: '/bin/sh', name: 'sh', args: (command) => ['-c', command] }
}

const VERSION_CACHE = new Map()
const VERSION_TIMEOUT_MS = 1500

function versionArgs(shell) {
  if (shell.name === 'bash') return ['--version']
  if (shell.name === 'powershell') {
    return ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', '$PSVersionTable.PSVersion.ToString()']
  }
  if (shell.name === 'cmd') return ['/d', '/c', 'ver']
  return ['--version']
}

function parseVersionLine(name, raw) {
  const line = String(raw || '').split(/\r?\n/).map((part) => part.trim()).find(Boolean) || ''
  if (!line) return ''
  if (name === 'bash' || /\bbash\b/i.test(line)) {
    const match = line.match(/version\s+([^\s]+)/i)
    if (match) return match[1]
  }
  if (name === 'cmd') {
    const match = line.match(/version\s+([0-9][0-9.()\-]*)/i)
    if (match) return match[1]
  }
  return line.slice(0, 160)
}

export function detectShellVersion(shell, { env = process.env, cwd = process.cwd(), timeoutMs = VERSION_TIMEOUT_MS } = {}) {
  if (!shell?.file) return Promise.resolve('')
  const key = `${shell.file}\0${shell.name}`
  if (VERSION_CACHE.has(key)) return VERSION_CACHE.get(key)
  const promise = new Promise((resolve) => {
    const args = versionArgs(shell)
    let stdout = ''
    let stderr = ''
    let settled = false
    let child
    const finish = (value, failed = false) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(failed ? '' : (parseVersionLine(shell.name, stdout || stderr) || value || ''))
    }
    const timer = setTimeout(() => {
      // Aufraeumen: eine haengende Versionsabfrage darf den Lauf nicht halten.
      try { child?.kill('SIGKILL') } catch {}
      finish('')
    }, timeoutMs)
    try {
      child = spawn(shell.file, args, { cwd, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
    } catch {
      // Keine Version ermittelbar: der Name der Shell bleibt trotzdem im Ergebnis.
      finish('')
      return
    }
    child.stdout.on('data', (chunk) => { stdout = (stdout + chunk.toString('utf8')).slice(0, 1200) })
    child.stderr.on('data', (chunk) => { stderr = (stderr + chunk.toString('utf8')).slice(0, 1200) })
    child.on('error', () => finish('', true))
    child.on('close', (code) => finish('', code !== 0))
  }).catch(() => '')
  VERSION_CACHE.set(key, promise)
  return promise
}

function clipOutput(text, maxOutput) {
  return text.length > maxOutput ? `${text.slice(0, maxOutput)}\n[... gekuerzt, ${text.length} Zeichen]` : text
}

export async function runShellCommand({
  command,
  cwd,
  env = process.env,
  timeoutMs = 180000,
  maxOutput = 30000,
  shell = resolveShell(),
} = {}) {
  const versionPromise = detectShellVersion(shell, { env, cwd })
  const result = await new Promise((resolve) => {
    const started = Date.now()
    let stdout = ''
    let stderr = ''
    let settled = false
    let child
    const finish = (value) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve({ durationMs: Date.now() - started, ...value })
    }
    const timer = setTimeout(() => {
      // Aufraeumen: das Kind kann beim Timeout schon beendet sein. Auf POSIX
      // laeuft die Shell in eigener Prozessgruppe (`detached` unten): der
      // Kill trifft die Gruppe, nicht nur die Shell-PID — sonst ueberleben
      // Enkelprozesse (`bash -c 'sleep 999 & …'`) den Timeout.
      try {
        if (process.platform !== 'win32' && child?.pid) process.kill(-child.pid, 'SIGKILL')
        else child?.kill('SIGKILL')
      } catch {
        // Kind evtl. schon beendet; ein zweiter Kill ist kein Fehler.
        try { child?.kill('SIGKILL') } catch { /* schon beendet */ }
      }
      finish({
        ok: false, exit: null, timedOut: true,
        stdout: clipOutput(stdout, maxOutput),
        stderr: clipOutput(`${stderr}\n[Timeout ${timeoutMs} ms]`.trim(), maxOutput),
      })
    }, timeoutMs)
    try {
      child = spawn(shell.file, shell.args(command), {
        cwd,
        env,
        windowsHide: true,
        detached: process.platform !== 'win32',
        stdio: ['ignore', 'pipe', 'pipe'],
      })
    } catch (error) {
      finish({ ok: false, exit: null, timedOut: false, error: error.message, stdout: '', stderr: '' })
      return
    }
    const cap = maxOutput * 2 + 100
    child.stdout.on('data', (chunk) => { stdout = (stdout + chunk.toString('utf8')).slice(0, cap) })
    child.stderr.on('data', (chunk) => { stderr = (stderr + chunk.toString('utf8')).slice(0, cap) })
    child.on('error', (error) => finish({
      ok: false, exit: null, timedOut: false, error: error.message,
      stdout: clipOutput(stdout, maxOutput), stderr: clipOutput(stderr, maxOutput),
    }))
    child.on('close', (code) => finish({
      ok: code === 0, exit: code, timedOut: false,
      stdout: clipOutput(stdout, maxOutput), stderr: clipOutput(stderr, maxOutput),
    }))
  })
  const shellVersion = await versionPromise.catch(() => '')
  return { ...result, shell: shell.name, shellFile: shell.file, shellVersion: shellVersion || '' }
}
