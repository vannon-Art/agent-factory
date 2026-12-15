// Deterministisches Projektprofil: liest nur Dateisystem und
// Paket-Manifest, ohne jeden Modellaufruf. Die Factory-Testbereiche in
// factory/test/scope.mjs bleiben Factory-intern; dieses Profil beschreibt
// ein beliebiges registriertes Repository ueber dieselbe Adaptergrenze.

import fs from 'node:fs'
import path from 'node:path'

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'coverage', '.next', 'build', 'vendor', '.venv', '__pycache__'])
const MAX_DEPTH = 4
const MAX_FILES = 2000

export function isTestFile(relPath) {
  const normalized = String(relPath || '').replace(/\\/g, '/')
  return /(^|\/)(test|tests|__tests__)\//i.test(normalized)
    || /\.(test|spec)\.[cm]?[jt]sx?$/i.test(normalized)
    || /(^|\/)test_[^/]*\.py$/i.test(normalized)
}

function walk(root, dir, depth, out) {
  if (depth > MAX_DEPTH || out.length >= MAX_FILES) return
  let entries
  try { entries = fs.readdirSync(dir, { withFileTypes: true }) } catch { return }
  entries.sort((a, b) => a.name.localeCompare(b.name))
  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue
      walk(root, path.join(dir, entry.name), depth + 1, out)
    } else if (entry.isFile()) {
      out.push(path.relative(root, path.join(dir, entry.name)).replace(/\\/g, '/'))
      if (out.length >= MAX_FILES) return
    }
  }
}

export function buildProjectProfile(rootInput) {
  const root = path.resolve(String(rootInput || ''))
  const files = []
  walk(root, root, 0, files)
  let pkg = null
  try { pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) } catch { pkg = null }
  const deps = { ...(pkg?.dependencies || {}), ...(pkg?.devDependencies || {}) }
  const frameworks = []
  for (const name of ['vitest', 'jest', '@jest/core', 'mocha', 'ava', 'tap']) {
    if (deps[name]) frameworks.push(name.replace('@jest/core', 'jest'))
  }
  const testScript = typeof pkg?.scripts?.test === 'string' ? pkg.scripts.test : null
  if (testScript && testScript.includes('node --test')) frameworks.push('node:test')
  const testFiles = files.filter(isTestFile)
  const ciFiles = files.filter((file) => file.startsWith('.github/workflows/'))
  return Object.freeze({
    root,
    language: pkg ? 'node' : 'unknown',
    packageName: typeof pkg?.name === 'string' ? pkg.name : null,
    type: typeof pkg?.type === 'string' ? pkg.type : null,
    scripts: {
      test: testScript,
      build: typeof pkg?.scripts?.build === 'string' ? pkg.scripts.build : null,
    },
    frameworks: [...new Set(frameworks)],
    testFiles: testFiles.slice(0, 200),
    testFileCount: testFiles.length,
    ciFiles,
    hasReadme: files.includes('README.md'),
    hasAgentsMd: files.includes('AGENTS.md'),
    fileCount: files.length,
    truncated: files.length >= MAX_FILES,
    generatedAt: new Date().toISOString(),
  })
}
