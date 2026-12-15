// Einheitliche Shell-Auswahl fuer die Editor-Shell: bevorzugt bash auf Linux
// und Windows (Git Bash), damit dieselben Befehle auf beiden Systemen laufen.
// Fallbacks: /bin/sh auf Unix, PowerShell/cmd auf Windows.
import { existsSync } from 'node:fs'
import path from 'node:path'

const WINDOWS_GIT_BASH = [
  'C:\\Program Files\\Git\\bin\\bash.exe',
  'C:\\Program Files\\Git\\usr\\bin\\bash.exe',
  'C:\\Program Files (x86)\\Git\\bin\\bash.exe',
  'C:\\Windows\\System32\\bash.exe',
]

function findOnPath(name, env, platform) {
  const pathVar = String(env.PATH || env.Path || '')
  const parts = pathVar.split(platform === 'win32' ? ';' : ':').filter(Boolean)
  const candidates = platform === 'win32' ? [`${name}.exe`, `${name}.cmd`, name] : [name]
  for (const dir of parts) {
    for (const file of candidates) {
      const full = path.join(dir, file)
      if (existsSync(full)) return full
    }
  }
  return ''
}

function bashSpec(file) {
  return {
    file,
    name: 'bash',
    args: (command) => ['-c', command],
  }
}

export function resolveShell({ platform = process.platform, env = process.env, exists = existsSync } = {}) {
  const custom = String(env.FACTORY_SHELL || '').trim()
  if (custom) {
    const name = path.basename(custom).replace(/\.exe$/i, '').toLowerCase()
    return {
      file: custom,
      name: name === 'powershell' || name === 'pwsh' ? 'powershell' : name || 'custom',
      args: (command) => (name === 'powershell' || name === 'pwsh'
        ? ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', command]
        : ['-c', command]),
    }
  }
  if (platform === 'win32') {
    const onPath = findOnPath('bash', env, platform)
    if (onPath) return bashSpec(onPath)
    for (const candidate of WINDOWS_GIT_BASH) {
      if (exists(candidate)) return bashSpec(candidate)
    }
    const powershell = findOnPath('pwsh', env, platform) || findOnPath('powershell', env, platform) || 'powershell.exe'
    return {
      file: powershell,
      name: 'powershell',
      args: (command) => ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', command],
    }
  }
  const bash = findOnPath('bash', env, platform) || ['/bin/bash', '/usr/bin/bash'].find((candidate) => exists(candidate))
  if (bash) return bashSpec(bash)
  return { file: '/bin/sh', name: 'sh', args: (command) => ['-c', command] }
}
