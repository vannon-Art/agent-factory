#!/usr/bin/env node
// Bereitet den getrennten E2E-Lauf reproduzierbar vor: Ziel-Repo, Agenten-
// Workspace und Datenverzeichnis. Nur Pfade unter root/factory/... sind
// erlaubt; der Name wird streng geprueft, damit nichts ausserhalb des
// vorgesehenen Bereichs angefasst wird. Keine Keys, kein Netz, keine Secrets.
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const NAME_RE = /^[a-z0-9][a-z0-9-]*$/
const BASE_FILE = 'greeting.txt'
const BASE_CONTENT = 'Hallo Welt\n'

function inside(base, target) {
  return target === base || target.startsWith(base + path.sep)
}

function pathsFor({ root, name } = {}) {
  const base = path.resolve(root || ROOT)
  const cleanName = String(name ?? 'e2e-run').trim()
  if (!NAME_RE.test(cleanName)) throw new Error(`ungueltiger Name: ${JSON.stringify(cleanName)}`)
  const factoryDir = path.join(base, 'factory')
  const target = path.resolve(factoryDir, 'targets', cleanName)
  const workspace = path.resolve(factoryDir, 'workspaces', cleanName)
  const data = path.resolve(factoryDir, 'data', cleanName)
  for (const dir of [target, workspace, data]) {
    if (!inside(path.join(factoryDir, 'targets'), dir)
      && !inside(path.join(factoryDir, 'workspaces'), dir)
      && !inside(path.join(factoryDir, 'data'), dir)) {
      throw new Error(`Pfad verlaesst den vorgesehenen Bereich: ${dir}`)
    }
  }
  const expected = {
    target: path.join(factoryDir, 'targets', cleanName),
    workspace: path.join(factoryDir, 'workspaces', cleanName),
    data: path.join(factoryDir, 'data', cleanName),
  }
  if (target !== expected.target || workspace !== expected.workspace || data !== expected.data) {
    throw new Error('Pfadpruefung fehlgeschlagen')
  }
  return { id: cleanName, target, workspace, data }
}

function git(args, cwd) {
  const result = spawnSync('git', args, { cwd, encoding: 'utf8' })
  if (result.error) throw new Error(`git nicht ausfuehrbar: ${result.error.message}`)
  if (result.status !== 0) throw new Error(`git ${args.join(' ')} fehlgeschlagen: ${(result.stderr || '').trim()}`)
  return (result.stdout || '').trim()
}

export function prepareRun({ root = ROOT, name = 'e2e-run' } = {}) {
  const paths = pathsFor({ root, name })
  for (const dir of [paths.target, paths.workspace, paths.data]) {
    fs.rmSync(dir, { recursive: true, force: true })
    fs.mkdirSync(dir, { recursive: true })
  }
  fs.writeFileSync(path.join(paths.target, BASE_FILE), BASE_CONTENT, 'utf8')
  fs.writeFileSync(path.join(paths.workspace, BASE_FILE), BASE_CONTENT, 'utf8')
  git(['init', '-q'], paths.target)
  git(['add', BASE_FILE], paths.target)
  git(['-c', 'user.name=Factory E2E', '-c', 'user.email=factory-e2e@example.invalid', 'commit', '-q', '-m', 'Basisstand greeting.txt'], paths.target)
  const commit = git(['rev-parse', '--short', 'HEAD'], paths.target)
  return { ...paths, baseFile: BASE_FILE, commit }
}

function parseArgs(argv) {
  const options = { root: ROOT, name: 'e2e-run', help: false }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--help' || arg === '-h') options.help = true
    else if (arg === '--name' || arg === '--root') {
      const value = argv[index + 1]
      if (!value || value.startsWith('--')) throw new Error(`${arg} braucht einen Wert`)
      index += 1
      if (arg === '--name') options.name = value
      else options.root = path.resolve(value)
    } else throw new Error(`unbekannte Option: ${arg}`)
  }
  return options
}

const HELP = `Aufruf: node devtools/e2e/prepare-run.mjs [--name <name>] [--root <dir>]
Legt factory/targets/<name>, factory/workspaces/<name> und factory/data/<name>
neu an, schreibt ${BASE_FILE} als Basisstand und initialisiert ein Git-Repo im Ziel.`

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isMain) {
  try {
    const options = parseArgs(process.argv.slice(2))
    if (options.help) {
      console.log(HELP)
      process.exit(0)
    }
    const result = prepareRun(options)
    console.log(`Ziel:      ${result.target}`)
    console.log(`Workspace: ${result.workspace}`)
    console.log(`Daten:     ${result.data}`)
    console.log(`Basis:     ${result.baseFile} (Commit ${result.commit})`)
  } catch (error) {
    console.error(`prepare-run: ${error?.message || error}`)
    process.exit(2)
  }
}
