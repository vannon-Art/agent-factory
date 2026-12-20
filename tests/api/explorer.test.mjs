// Pflichtfaelle fuer das Oeffnen eines Workspace-Ordners im Dateimanager:
// fester Befehl je Plattform, kein Start fuer fehlende/relative Pfade, und ein
// Startfehler bleibt ein ehrlicher Code statt einer Ausnahme.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test, eq, ok, notOk, includes } from '../helpers/harness.mjs'
import { canRevealDirectory, explorerLaunch, openInExplorer } from '../../factory/api/explorer.mjs'

export const required = [
  'api.explorer.platform_command_is_fixed',
  'api.explorer.guard_rejects_missing_and_relative',
  'api.explorer.spawn_detached_and_errors_safe',
]

test('api.explorer.platform_command_is_fixed', () => {
  eq(explorerLaunch('win32', '/tmp/w'), { command: 'explorer.exe', args: ['/tmp/w'] })
  eq(explorerLaunch('darwin', '/tmp/w'), { command: 'open', args: ['/tmp/w'] })
  eq(explorerLaunch('linux', '/tmp/w'), { command: 'xdg-open', args: ['/tmp/w'] })
  const unknown = explorerLaunch('freebsd', '/tmp/w')
  eq(unknown.command, 'xdg-open')
})

test('api.explorer.guard_rejects_missing_and_relative', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-explorer-'))
  try {
    const dir = path.join(base, 'ws')
    fs.mkdirSync(dir)
    ok(canRevealDirectory(dir))
    notOk(canRevealDirectory(path.join(base, 'fehlt')))
    notOk(canRevealDirectory('relative/pfad'))
    notOk(canRevealDirectory(''))
    const file = path.join(base, 'datei.txt')
    fs.writeFileSync(file, 'x')
    notOk(canRevealDirectory(file))
    notOk(canRevealDirectory(dir, { exists: () => { throw new Error('kaputt') } }))
  } finally {
    fs.rmSync(base, { recursive: true, force: true })
  }
})

test('api.explorer.spawn_detached_and_errors_safe', () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-explorer-'))
  try {
    const dir = path.join(base, 'ws')
    fs.mkdirSync(dir)
    const calls = []
    const fakeSpawn = (command, args, options) => {
      calls.push({ command, args, options })
      return { on() {}, unref() { calls[calls.length - 1].unref = true } }
    }
    const opened = openInExplorer(dir, { platform: 'linux', spawnFn: fakeSpawn })
    ok(opened.ok)
    eq(opened.command, 'xdg-open')
    eq(calls.length, 1)
    eq(calls[0].args, [dir])
    eq(calls[0].options.detached, true)
    eq(calls[0].options.stdio, 'ignore')
    ok(calls[0].unref, 'Kind wird vom Prozess geloest')
    const missing = openInExplorer(path.join(base, 'weg'), { platform: 'linux', spawnFn: fakeSpawn })
    notOk(missing.ok)
    eq(missing.code, 'workspace_unavailable')
    eq(calls.length, 1, 'fehlender Ordner startet nichts')
    const broken = openInExplorer(dir, { platform: 'linux', spawnFn: () => { throw new Error('kein Dateimanager') } })
    notOk(broken.ok)
    eq(broken.code, 'explorer_failed')
    includes(String(broken.code), 'explorer')
  } finally {
    fs.rmSync(base, { recursive: true, force: true })
  }
})
