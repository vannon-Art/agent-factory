// Der Drift-Test: eine Menge, vier Buecher, ein Abgleich.
//
// Rollen stehen heute an sechs Stellen: als Datei unter `factory/roles/`, als
// Baum in `domain/hierarchy.mjs`, als Pruefrollen in `lib/role-truth.mjs`, als
// Vertrag in `contracts/output.json`, als Sitz in `guild/cast.mjs` und als
// Klasse in `routing-policy.mjs`/`skills/specializations.mjs`. Jede Stelle
// fuehrt ihre eigene Liste. Genau dort entstehen Rollen ohne Auftraggeber und
// Pruefrollen ohne Datei.
//
// Dieser Test vergleicht die Listen gegeneinander. Er ist als reine Funktion
// gebaut (`driftProblems`), damit er sich selbst beweisen kann: der Test
// schiebt eine absichtliche Abweichung hinein und verlangt, dass sie benannt
// wird. Kein Wegwerfzweig, keine Umgebungsvariable, kein Skip.
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { EXTERNAL_ROLES, HIERARCHY } from '../lib/domain/hierarchy.mjs'
import { SEAT_ROLES } from '../lib/guild/cast.mjs'
import { REVIEW_ROLES } from '../lib/role-truth.mjs'
import { ROLE_CLASSES } from '../lib/routing-policy.mjs'
import { SPECIALIZATION_ROLES } from '../lib/skills/specializations.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

// Eine Abweichung ist ein Satz mit Ort, Rolle und Grund. Kein Zaehler ohne
// Namen: wer den FAIL liest, soll die Datei finden, ohne zu suchen.
export function driftProblems(input = {}) {
  const {
    roleFiles = [], hierarchy = {}, externalRoles = {}, castRoles = [],
    seatRoles = [], roleClasses = {}, reviewRoles = [], output = null,
    specializationRoles = [], castTableRoles = [],
  } = input
  const problems = []
  const add = (where, role, problem) => problems.push(`${where}: ${role} — ${problem}`)
  const files = new Set(roleFiles)
  const reachable = new Set([...Object.keys(hierarchy), ...Object.values(hierarchy).flat()])
  const external = new Set(Object.keys(externalRoles))

  // 1. Eine Rolle ist erreichbar oder extern, nie beides.
  for (const role of reachable) {
    if (external.has(role)) add('domain/hierarchy.mjs', role, 'steht im Baum und in EXTERNAL_ROLES')
  }
  // 2. Jede Rollendatei hat einen Auftraggeber oder einen benannten Grund.
  for (const role of files) {
    if (!reachable.has(role) && !external.has(role)) {
      add('factory/roles', role, 'weder im HIERARCHY-Baum noch in EXTERNAL_ROLES')
    }
  }
  // 3. Keine tote Referenz: Baum und Ausnahmen nennen nur echte Rollen.
  for (const role of [...reachable, ...external]) {
    if (!files.has(role)) add('domain/hierarchy.mjs', role, 'keine Rollendatei unter factory/roles')
  }
  // 4. Jeder Charakter mit Portraet hat einen Auftraggeber.
  for (const role of castRoles) {
    if (!reachable.has(role)) add('factory/identities.csv', role, 'Charakter ohne Manager im Baum')
  }
  // 5. Jeder Gilden-Sitz ist eine echte, dispatchbare Rolle.
  for (const role of seatRoles) {
    if (!files.has(role)) add('guild/cast.mjs', role, 'Sitz ohne Rollendatei')
    else if (!reachable.has(role)) add('guild/cast.mjs', role, 'Sitz ohne Manager im Baum')
  }
  // 6. Keine zweite Fassung der Pruefrollen im Vertrag.
  const contractRoles = output?.reviewIndependence?.roles
  if (Array.isArray(contractRoles) && contractRoles.length) {
    add('contracts/output.json', 'reviewIndependence.roles', `zweite Liste (${contractRoles.join(', ')}); die Quelle ist lib/role-truth.mjs`)
  }
  // 7. Pruefrollen sind echte Rollen.
  for (const role of reviewRoles) {
    if (!files.has(role)) add('lib/role-truth.mjs', role, 'Pruefrolle ohne Rollendatei')
  }
  // 8. Befundrollen sind eine Teilmenge der Pruefrollen.
  for (const role of output?.rolesWithFindings || []) {
    if (!reviewRoles.includes(role)) add('contracts/output.json', role, 'traegt Befunde, ist aber keine Pruefrolle')
  }
  // 9. Jede Stufe nennt nur echte Rollen.
  for (const stage of output?.stagePlan || []) {
    for (const role of stage.roles || []) {
      if (!files.has(role)) add(`contracts/output.json#${stage.id}`, role, 'Stufe nennt eine Rolle ohne Datei')
    }
  }
  // 10. Rollenklasse und Spezialisierung kennen nur echte Rollen.
  for (const role of Object.keys(roleClasses)) {
    if (!files.has(role)) add('lib/routing-policy.mjs', role, 'Rollenklasse ohne Rollendatei')
  }
  for (const role of specializationRoles) {
    if (!files.has(role)) add('lib/skills/specializations.mjs', role, 'Spezialisierung ohne Rollendatei')
  }
  // 11. Der Cast nennt nur echte Rollen. `runner` stand hier als "Reserve" und
  // hatte nie eine Rollendatei. Die Legacy-Charaktere stehen im Cast unter
  // ihrem Namen (`shinon`), die Rollendatei heisst `legacy-shinon`.
  for (const role of castTableRoles) {
    if (!files.has(role) && !files.has(`legacy-${role}`)) {
      add('factory/identities.csv', role, 'Cast-Zeile ohne Rollendatei')
    }
  }
  return problems
}

const roleFiles = readdirSync(path.join(ROOT, 'factory', 'roles'))
  .filter((name) => name.endsWith('.txt'))
  .map((name) => name.slice(0, -4))
  .sort()
const castRoles = readFileSync(path.join(ROOT, 'factory', 'identities.csv'), 'utf8')
  .split('\n').slice(1).map((line) => line.split(',')[0].trim()).filter(Boolean)
const output = JSON.parse(readFileSync(path.join(ROOT, 'factory', 'contracts', 'output.json'), 'utf8'))
const castTableRoles = castRoles

const input = {
  roleFiles, hierarchy: HIERARCHY, externalRoles: EXTERNAL_ROLES, castRoles,
  seatRoles: SEAT_ROLES, roleClasses: ROLE_CLASSES, reviewRoles: REVIEW_ROLES,
  output, specializationRoles: SPECIALIZATION_ROLES, castTableRoles,
}

const problems = driftProblems(input)
ok('drift.repo_clean', problems.length === 0, problems.length ? problems.join(' | ') : `${roleFiles.length} Rollen, ${castRoles.length} Charaktere, ${SEAT_ROLES.length} Sitze`)

const reachable = new Set([...Object.keys(HIERARCHY), ...Object.values(HIERARCHY).flat()])
const external = Object.keys(EXTERNAL_ROLES)
const uncovered = roleFiles.filter((role) => !reachable.has(role) && !external.includes(role))
ok('drift.roles_covered',
  uncovered.length === 0 && reachable.size + external.length === roleFiles.length,
  `${roleFiles.length} Dateien = ${reachable.size} erreichbar + ${external.length} extern${uncovered.length ? ` · offen: ${uncovered.join(', ')}` : ''}`)

const castWithoutManager = castRoles.filter((role) => !reachable.has(role))
ok('drift.cast_reachable', castWithoutManager.length === 0, `${castRoles.length} Charaktere${castWithoutManager.length ? ` · ohne Manager: ${castWithoutManager.join(', ')}` : ''}`)

const seatProblems = SEAT_ROLES.filter((role) => !roleFiles.includes(role) || !reachable.has(role))
ok('drift.seats_reachable', seatProblems.length === 0, `${SEAT_ROLES.length} Sitze${seatProblems.length ? ` · offen: ${seatProblems.join(', ')}` : ''}`)

ok('drift.review_single_source',
  Array.isArray(output.reviewIndependence?.roles) && output.reviewIndependence.roles.length === 0,
  `output.json nennt ${output.reviewIndependence?.roles?.length ?? 'keine'} Rollen; Quelle: lib/role-truth.mjs (${REVIEW_ROLES.length})`)

const reviewWithoutFile = REVIEW_ROLES.filter((role) => !roleFiles.includes(role))
ok('drift.review_roles_have_files', reviewWithoutFile.length === 0, `${REVIEW_ROLES.length} Pruefrollen${reviewWithoutFile.length ? ` · ohne Datei: ${reviewWithoutFile.join(', ')}` : ''}`)

const castTableWithoutFile = castTableRoles.filter((role) => !roleFiles.includes(role) && !roleFiles.includes(`legacy-${role}`))
ok('drift.cast_table_roles', castTableWithoutFile.length === 0, `${castTableRoles.length} Cast-Zeilen${castTableWithoutFile.length ? ` · ohne Datei: ${castTableWithoutFile.join(', ')}` : ''}`)

// Der Test muss zaehlen: vier absichtliche Abweichungen, jede muss mit Rolle
// und Ort benannt werden. Ohne diese vier Faelle waere "0 Probleme" nur eine
// Behauptung ueber eine Funktion, die vielleicht immer 0 liefert.
const withoutArt = { ...HIERARCHY, orchestrator: HIERARCHY.orchestrator.filter((role) => role !== 'art-director') }
const unreachable = driftProblems({ ...input, hierarchy: withoutArt })
ok('drift.injected_unreachable',
  unreachable.some((entry) => entry.includes('art-director') && entry.includes('weder im HIERARCHY-Baum')),
  unreachable.find((entry) => entry.includes('art-director')) || 'nicht erkannt')

const phantom = driftProblems({ ...input, hierarchy: { ...HIERARCHY, 'team-lead': [...HIERARCHY['team-lead'], 'ghost'] } })
ok('drift.injected_phantom',
  phantom.some((entry) => entry.includes('ghost') && entry.includes('keine Rollendatei')),
  phantom.find((entry) => entry.includes('ghost')) || 'nicht erkannt')

const seat = driftProblems({ ...input, seatRoles: [...SEAT_ROLES, 'ghost'] })
ok('drift.injected_seat',
  seat.some((entry) => entry.includes('ghost') && entry.includes('Sitz ohne Rollendatei')),
  seat.find((entry) => entry.includes('ghost')) || 'nicht erkannt')

const copy = driftProblems({ ...input, output: { ...output, reviewIndependence: { ...output.reviewIndependence, roles: ['reviewer'] } } })
ok('drift.injected_review_copy',
  copy.some((entry) => entry.includes('reviewIndependence.roles') && entry.includes('zweite Liste')),
  copy.find((entry) => entry.includes('reviewIndependence.roles')) || 'nicht erkannt')

if (failed) {
  console.error(`${failed} Drift-Pruefung(en) rot`)
  process.exit(1)
}
console.log('Katalog-Drift: Rollen, Baum, Vertrag, Sitze und Klassen nennen dieselbe Menge')
