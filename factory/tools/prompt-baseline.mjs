// Sollwert der Rollen-Prompts aus dem Baum berechnen, nicht von Hand fuehren.
//
// Frueher stand im Test `BASELINE_ROLES = 40` und ein Hash ueber alle Zeilen.
// Beides war eine Kopie: jede neue Rolle verlangte einen Handgriff, und ein
// gekippter Hash nannte keine Rolle, nur eine Zahl. Hier steht je Rolle ein
// Eintrag; der Test nennt die Rolle, deren Prompt sich geaendert hat.
//
// Schreibt nur mit `--grund "<warum>"`. Ohne Grund bleibt es beim Vergleich.
// Aufruf: `npm run prompt:baseline -- --grund "neuer Rollentext …"`.
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { contractReminder, listRoles, loadRole } from '../lib/roles.mjs'
import { planSystemPrompt } from '../lib/weighting.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
export const BASELINE_FILE = path.join(ROOT, 'factory', 'test', 'prompt-baseline.json')
export const BASELINE_TASK = 'BASELINE-AUFTRAG: pruefe nichts, schreibe nichts.'
const TASK_ROOT = '/tmp/ws'

const sha = (text) => createHash('sha256').update(text, 'utf8').digest('hex')

// Genau der Aufbau, den die Runtime plant: Rollentext, Skillinhalt, Contract
// hinten dran, ohne Budget. Die Gegenprobe (`legacy`) bleibt im Test.
export async function promptRows(task = BASELINE_TASK, workspaceRoot = TASK_ROOT) {
  const roles = await listRoles()
  const rows = []
  for (const role of roles) {
    const def = await loadRole(role, 'normal', {})
    const contractText = contractReminder(role)
    const planned = planSystemPrompt({
      render: def.render,
      skillText: def.skillText,
      contractText,
      taskText: task,
      workspaceRoot,
    })
    const legacy = `${def.text
      .replaceAll('{{frage}}', task)
      .replaceAll('{{auftrag}}', task)
      .replaceAll('{{aufgabe}}', task)
      .replaceAll('{{befehl}}', task)
      .replaceAll('{{muster}}', task)
      .replaceAll('{{gate}}', task)
      .replaceAll('{{verzeichnis}}', workspaceRoot)
      .replaceAll('{{hinweis}}', '')}\n${contractText}`
    rows.push({
      role,
      bytes: Buffer.byteLength(planned.text, 'utf8'),
      sha256: sha(planned.text),
      plannedText: planned.text,
      legacyText: legacy,
    })
  }
  return rows
}

export function readBaseline(file = BASELINE_FILE) {
  return JSON.parse(readFileSync(file, 'utf8'))
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const index = process.argv.indexOf('--grund')
  const reason = index > 0 ? String(process.argv[index + 1] || '').trim() : ''
  const rows = await promptRows()
  // Erster Lauf: es gibt noch keine Datei. Dann ist jede Rolle "neu", kein Fehler.
  let current = {}
  try { current = readBaseline().roles || {} } catch { current = {} }
  const changed = rows.filter((row) => current[row.role]?.sha256 !== row.sha256)
  if (!reason) {
    console.log(`Sollwert: ${Object.keys(current).length} Rollen, gemessen ${rows.length}.`)
    if (!changed.length) console.log('Kein Unterschied. Schreiben waere ein Leerlauf.')
    else console.log(`Geaendert: ${changed.map((row) => row.role).join(', ')}. Schreiben mit --grund "<warum>".`)
    process.exit(0)
  }
  const roles = Object.fromEntries(rows.map((row) => [row.role, { bytes: row.bytes, sha256: row.sha256 }]).sort(([a], [b]) => (a < b ? -1 : 1)))
  writeFileSync(BASELINE_FILE, `${JSON.stringify({
    note: 'Sollwert der Rollen-Prompts, berechnet von factory/tools/prompt-baseline.mjs. Kein Handwert.',
    grund: reason,
    roleCount: rows.length,
    roles,
  }, null, 2)}\n`)
  console.log(`WRITE ${path.relative(ROOT, BASELINE_FILE)} — ${rows.length} Rollen, Grund: ${reason}`)
}
