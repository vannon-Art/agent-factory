#!/usr/bin/env node
// CLI fuer die atomare Patch-Schnittstelle. Dieselbe Engine wie die HTTP-API.
//
//   node factory/patch.mjs list
//   node factory/patch.mjs plan --all
//   node factory/patch.mjs apply --all
//   node factory/patch.mjs verify <id>
//   node factory/patch.mjs journals
//   node factory/patch.mjs rollback --last
//
// Standard-Root ist dieses Checkout, Standard-Verzeichnis factory/patches.
// `--root` und `--dir` existieren fuer Tests und fuer einen zweiten Checkout,
// nicht als bequemer Weg, fremde Verzeichnisse zu patchen.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  applyBundle, configuredPatchRoot, listJournals, loadBundles, planBundle, planSeries,
  rollbackJournal, verifyBundle, PATCH_DIR,
} from './lib/patcher.mjs'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(HERE, '..')

function parseArgs(argv) {
  const options = { root: REPO_ROOT, dir: path.join(REPO_ROOT, PATCH_DIR), json: false, all: false, last: false, plan: '' }
  const rest = []
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--json') options.json = true
    else if (arg === '--all') options.all = true
    else if (arg === '--last') options.last = true
    else if (arg === '--root') options.root = path.resolve(String(argv[++i] || ''))
    else if (arg === '--dir') options.dir = path.resolve(String(argv[++i] || ''))
    else if (arg === '--plan') options.plan = String(argv[++i] || '')
    else rest.push(arg)
  }
  return { options, command: rest[0] || 'list', ids: rest.slice(1) }
}

function print(value, json) {
  if (json) process.stdout.write(`${JSON.stringify(value, null, 2)}\n`)
  return json
}

function pick(bundles, ids, all) {
  if (all) return bundles
  const wanted = new Set(ids)
  if (!wanted.size) throw new Error('ID fehlt (oder --all)')
  const found = bundles.filter((bundle) => wanted.has(bundle.id))
  const missing = [...wanted].filter((id) => !found.some((bundle) => bundle.id === id))
  if (missing.length) throw new Error(`Unbekannte Patch-ID: ${missing.join(', ')}`)
  return found
}

function humanPlan(plan) {
  const lines = [`${plan.id}  ${plan.status}  ${plan.fingerprint.slice(0, 12)}`]
  for (const file of plan.files) {
    const size = file.state === 'apply'
      ? ` ${file.bytesBefore}->${file.bytesAfter} B`
      : ''
    lines.push(`  ${file.state.padEnd(8)} ${file.path}${size}${file.reason ? `  (${file.reason})` : ''}`)
  }
  return lines.join('\n')
}

const { options, command, ids } = parseArgs(process.argv.slice(2))
const json = options.json

try {
  if (command === 'list') {
    const bundles = loadBundles(options.dir)
    if (!print(bundles.map(({ id, title, reason, file, files }) => ({
      id, title, reason, file, files: files.map((entry) => entry.path),
    })), json)) {
      for (const bundle of bundles) {
        console.log(`${bundle.id}  ${bundle.title}`)
        for (const file of bundle.files) console.log(`  ${file.path}`)
      }
    }
  } else if (command === 'plan' || command === 'apply' || command === 'verify') {
    const bundles = loadBundles(options.dir)
    const selected = pick(bundles, ids, options.all)
    const results = []
    for (const bundle of selected) {
      if (command === 'plan') {
        // Bei --all sammelt planSeries weiter unten die sequenzielle Sicht.
        if (options.all && selected.length > 1) continue
        const plan = planBundle(options.root, bundle)
        results.push(plan)
        if (!json) console.log(humanPlan(plan))
      } else if (command === 'verify') {
        const result = verifyBundle(options.root, bundle)
        results.push(result)
        if (!json) {
          console.log(`${result.id}  ${result.ok ? 'ok' : 'NICHT angewendet'}`)
          for (const file of result.files) {
            console.log(`  ${file.ok ? 'ok     ' : 'fehlt  '} ${file.path}${file.reason ? ` (${file.reason})` : ''}`)
          }
        }
        if (!result.ok) process.exitCode = 1
      } else {
        // Sequenziell: Bundle N+1 wird erst geplant, wenn N geschrieben ist.
        // Eine Vorabplanung aller Bundles wuerde bei aufeinander aufbauenden
        // Hashes faelschlich Konflikte melden.
        const result = applyBundle(options.root, bundle, { expectFingerprint: options.plan })
        results.push(result)
        if (!json) {
          console.log(`${result.id}  ${result.status}${result.written?.length ? `  ${result.written.length} Datei(en)` : ''}`)
          if (result.journal) console.log(`  journal ${result.journal}`)
        }
      }
    }
    if (command === 'plan' && options.all && selected.length > 1) {
      const series = planSeries(options.root, selected)
      results.push(...series.plans)
      if (!json) {
        console.log('Sequenzieller Plan: Bundle N+1 wird gegen den simulierten Stand nach N geprueft.')
        for (const plan of series.plans) console.log(humanPlan(plan))
      }
    }
    print(results, json)
  } else if (command === 'journals') {
    const journals = listJournals(options.root)
    if (!print(journals, json)) {
      if (!journals.length) console.log('keine Journale')
      for (const journal of journals) console.log(`${journal.state.padEnd(12)} ${journal.at || '—'}  ${journal.id}`)
    }
  } else if (command === 'rollback') {
    const journals = listJournals(options.root)
    let file = ids[0] || ''
    if (options.last || !file) {
      if (!journals.length) throw new Error('kein Journal vorhanden')
      file = journals[0].file
    }
    const result = rollbackJournal(options.root, file)
    if (!print(result, json)) console.log(`zurueckgerollt: ${result.restored.join(', ') || 'nichts'}`)
  } else if (command === 'root') {
    const info = configuredPatchRoot()
    if (!print(info, json)) console.log(info.configured ? `${info.root} ${info.reasonCode}` : 'nicht konfiguriert')
  } else {
    console.error(`Unbekannter Befehl: ${command}`)
    console.error('Befehle: list, plan, apply, verify, journals, rollback, root')
    process.exitCode = 2
  }
} catch (error) {
  if (json) {
    process.stdout.write(`${JSON.stringify({ error: error.message, code: error.code || null, detail: error.detail || null }, null, 2)}\n`)
  } else {
    console.error(`FEHLER  ${error.message}`)
  }
  process.exitCode = 1
}
