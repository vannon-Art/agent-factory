// Strikte Anwendung einer Lieferung auf ein echtes Verzeichnis.
//
// Erst wird alles geprueft und in Erinnerung angewendet; geschrieben wird
// erst, wenn der Patch passt und kein Pfad den Zielbaum verlaesst. Ein
// Kontextfehler laesst das Verzeichnis unveraendert. Symlinks, die aus dem
// Zielbaum zeigen, werden vor dem ersten Schreibzugriff abgewiesen.
import fs from 'node:fs'
import path from 'node:path'
import { assertSafePath } from './udiff.mjs'
import { applyUnifiedDiff, parseUnifiedDiff } from './apply.mjs'
import { validateDeliverable } from './deliverable.mjs'

function prepareRoot(rootDir) {
  if (typeof rootDir !== 'string' || !rootDir.trim()) throw new Error('Zielverzeichnis fehlt')
  const root = path.resolve(rootDir)
  let stat
  try {
    stat = fs.statSync(root)
  } catch {
    throw new Error(`Zielverzeichnis existiert nicht: ${root}`)
  }
  if (!stat.isDirectory()) throw new Error(`Zielverzeichnis ist kein Verzeichnis: ${root}`)
  return { root, realRoot: fs.realpathSync(root) }
}

function inside(base, target) {
  return target === base || target.startsWith(base + path.sep)
}

function realParent(abs) {
  let dir = path.dirname(abs)
  while (!fs.existsSync(dir)) {
    const up = path.dirname(dir)
    if (up === dir) break
    dir = up
  }
  return fs.realpathSync(dir)
}

function resolveTarget(root, realRoot, rel) {
  assertSafePath(rel)
  const abs = path.resolve(root, rel)
  if (!inside(root, abs)) throw new Error(`Pfad verlaesst das Zielverzeichnis: ${rel}`)
  if (!inside(realRoot, realParent(abs))) {
    throw new Error(`Pfad verlaesst das Zielverzeichnis ueber Symlink: ${rel}`)
  }
  if (fs.existsSync(abs)) {
    const stat = fs.lstatSync(abs)
    if (stat.isSymbolicLink()) throw new Error(`Ziel ist ein Symlink: ${rel}`)
    if (!stat.isFile()) throw new Error(`Ziel ist keine Datei: ${rel}`)
  }
  return abs
}

function rollback(touched) {
  for (const entry of [...touched].reverse()) {
    try {
      if (entry.original === null) {
        if (fs.existsSync(entry.abs)) fs.unlinkSync(entry.abs)
      } else {
        fs.mkdirSync(path.dirname(entry.abs), { recursive: true })
        fs.writeFileSync(entry.abs, entry.original, 'utf8')
      }
    } catch {
      // Rollback ist die letzte Rettung; der urspruengliche Schreibfehler zaehlt.
    }
  }
}

export function applyDeliverableToDirectory(deliverable, rootDir) {
  const { root, realRoot } = prepareRoot(rootDir)
  const check = validateDeliverable(deliverable)
  if (!check.ok) throw new Error(`Lieferung ungueltig: ${check.errors.join('; ')}`)
  const entries = parseUnifiedDiff(deliverable.patch)
  const baseline = {}
  const targets = []
  for (const entry of entries) {
    const rel = assertSafePath(entry.file)
    const abs = resolveTarget(root, realRoot, rel)
    const original = fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : null
    baseline[rel] = original
    targets.push({ rel, abs, original })
  }
  // Wirft bei Kontext- oder Zaehlerfehlern, bevor irgendeine Datei angefasst wird.
  const applied = applyUnifiedDiff(baseline, deliverable.patch)
  const written = []
  const removed = []
  const touched = []
  try {
    for (const { rel, abs, original } of targets) {
      const next = applied.files[rel]
      if (next === null) {
        if (fs.existsSync(abs)) {
          fs.unlinkSync(abs)
          removed.push(rel)
          touched.push({ rel, abs, original })
        }
        continue
      }
      fs.mkdirSync(path.dirname(abs), { recursive: true })
      fs.writeFileSync(abs, next, 'utf8')
      written.push(rel)
      touched.push({ rel, abs, original })
    }
  } catch (error) {
    rollback(touched)
    throw new Error(`Schreiben fehlgeschlagen: ${error.message}`)
  }
  return { applied: written, removed }
}
