// Parser-Adaptervertrag: ein Adapter erkennt ein Profil ueber match()
// und erzeugt daraus einen sicheren Ausfuehrungsplan ueber plan().
// Beginn ist Node; weitere Sprachen kommen als neue Adapter dazu, ohne
// die Runtime zu aendern. Die Factory-Bereiche aus scope.mjs werden
// hiervon nicht ersetzt, sondern bleiben die interne Wahrheit der
// Factory selbst.

import path from 'node:path'
import { isTestFile } from './profile.mjs'

const SHELL_META = /[;|&$`<>(){}\n\r]/

export function argvForCommand(command) {
  const text = String(command || '').trim()
  if (!text || SHELL_META.test(text)) return null
  return text.split(/\s+/).filter(Boolean)
}

function candidatesFor(file, testSet) {
  const normalized = String(file || '').replace(/\\/g, '/')
  if (isTestFile(normalized)) return testSet.has(normalized) ? [normalized] : []
  const ext = path.posix.extname(normalized)
  const base = path.posix.basename(normalized, ext)
  const dir = path.posix.dirname(normalized)
  const stem = ext ? `${base}` : base
  const candidates = [
    dir === '.' ? `${stem}.test${ext}` : `${dir}/${stem}.test${ext}`,
    dir === '.' ? `${stem}.spec${ext}` : `${dir}/${stem}.spec${ext}`,
    `test/${stem}.test${ext}`,
    `tests/${stem}.test${ext}`,
    `test/${stem}${ext}`,
    `tests/${stem}${ext}`,
  ]
  return candidates.filter((candidate) => testSet.has(candidate))
}

export const nodeAdapter = Object.freeze({
  id: 'node',
  match: (profile) => profile?.language === 'node',
  plan(profile, changedFiles = []) {
    const testSet = new Set(profile.testFiles || [])
    // Testdateien jenseits der Profil-Kappung (200) sind dem Planer
    // unbekannt; betroffene Tests werden dann ehrlich als ungemappt
    // gemeldet statt geraten.
    const affected = new Set()
    const unmapped = []
    for (const file of changedFiles) {
      const hits = candidatesFor(file, testSet)
      if (hits.length) hits.forEach((hit) => affected.add(hit))
      else unmapped.push(file)
    }
    const notes = []
    const argv = profile.scripts?.test ? argvForCommand(profile.scripts.test) : null
    if (profile.scripts?.test && !argv) notes.push('test-command-shell-unsafe')
    if (!profile.scripts?.test) notes.push('no-test-command')
    let coverage
    if (!argv) coverage = 'unknown'
    else if (!changedFiles.length || !unmapped.length) coverage = 'full'
    else coverage = 'partial'
    return {
      adapter: 'node',
      coverage,
      affectedTests: [...affected].sort(),
      commands: argv ? [{ argv, kind: 'project-test' }] : [],
      unmapped,
      notes,
    }
  },
})

export const ADAPTERS = Object.freeze([nodeAdapter])

export function planForProfile(profile, changedFiles = []) {
  const adapter = ADAPTERS.find((entry) => entry.match(profile))
  if (!adapter) {
    return {
      adapter: null,
      coverage: 'unknown',
      affectedTests: [],
      commands: [],
      unmapped: [...changedFiles],
      notes: ['no-adapter-for-language'],
    }
  }
  return adapter.plan(profile, changedFiles)
}
