// Der Contract-Validator darf nicht so tun, als haette er ein Keyword geprueft,
// das er nicht kennt. Diese Suite nagelt beides fest: fail-closed bei
// strukturellen Keywords, echte Pruefung bei den billigen Zusicherungen.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { loadContractCatalog, validateJsonSchema } from '../lib/domain/project-contract.mjs'

let passed = 0
const failures = []

function check(name, fn) {
  try {
    fn()
    passed += 1
    console.log(`PASS  ${name}`)
  } catch (error) {
    failures.push(`${name}: ${error.message}`)
    console.log(`FAIL  ${name} — ${error.message}`)
  }
}

function expectOk(schema, value, name) {
  const problem = validateJsonSchema(schema, value)
  if (problem) throw new Error(`${name}: unerwarteter Fehler: ${problem}`)
}

function expectProblem(schema, value, needle) {
  const problem = validateJsonSchema(schema, value)
  if (!problem) throw new Error(`erwartet: Fehler mit "${needle}", erhalten: null`)
  if (!problem.includes(needle)) throw new Error(`erwartet "${needle}", erhalten "${problem}"`)
}

check('not wird abgelehnt statt ignoriert', () => {
  expectProblem({ not: { type: 'string' } }, 'x', 'Keyword not')
})

check('if/then wird abgelehnt statt ignoriert', () => {
  expectProblem({ if: { type: 'string' }, then: { minLength: 3 } }, 'x', 'Keyword if')
})

check('patternProperties wird abgelehnt statt ignoriert', () => {
  expectProblem({ type: 'object', patternProperties: { '^x': { type: 'number' } } }, { x: 'nein' }, 'Keyword patternProperties')
})

check('uniqueItems prueft Duplikate', () => {
  expectProblem({ type: 'array', uniqueItems: true }, ['a', 'a'], 'uniqueItems')
  expectOk({ type: 'array', uniqueItems: true }, ['a', 'b'], 'uniqueItems')
})

check('multipleOf prueft ohne Fließkomma-Luege', () => {
  expectProblem({ type: 'number', multipleOf: 0.5 }, 1.2, 'Vielfaches')
  expectOk({ type: 'number', multipleOf: 0.5 }, 1.5, 'multipleOf')
  // Divisor <= 0 ist ein ungueltiges Schema, kein "kein Vielfaches".
  expectProblem({ type: 'number', multipleOf: 0 }, 1, 'multipleOf muss > 0 sein')
})

check('minProperties/maxProperties/additionalProperties pruefen', () => {
  expectProblem({ type: 'object', minProperties: 1 }, {}, 'minProperties')
  expectProblem({ type: 'object', maxProperties: 1 }, { a: 1, b: 2 }, 'maxProperties')
  expectOk({ type: 'object', minProperties: 1, maxProperties: 2 }, { a: 1 }, 'properties')
  // Ohne `properties` ist bei additionalProperties:false jedes Feld unbekannt.
  expectProblem({ type: 'object', additionalProperties: false }, { a: 1 }, 'unbekanntes Feld')
  expectOk({ type: 'object', additionalProperties: false }, {}, 'leeres Objekt')
})

check('minLength prueft die Laenge wirklich', () => {
  const tooShort = validateJsonSchema({ type: 'string', minLength: 5 }, 'ok')
  if (!tooShort) throw new Error('erwartet: Fehler fuer zu kurzen String, erhalten: null')
  expectOk({ type: 'string', minLength: 2 }, 'ok', 'minLength')
})

check('Anmerkungen bleiben erlaubt', () => {
  expectOk({
    $schema: 'http://json-schema.org/draft-07/schema#',
    title: 'Demo',
    description: 'Nur Prosa',
    format: 'email',
    type: 'string',
  }, 'a@b.de', 'annotation')
})

check('$ref und anyOf funktionieren weiter', () => {
  const schema = {
    definitions: { id: { type: 'string', pattern: '^[a-z]+$' } },
    type: 'object',
    required: ['id'],
    properties: {
      id: { $ref: '#/definitions/id' },
      note: { anyOf: [{ type: 'string' }, { type: 'null' }] },
    },
    additionalProperties: false,
  }
  expectOk(schema, { id: 'abc', note: null }, '$ref')
  expectProblem(schema, { id: 'ABC' }, 'passt nicht zu')
  expectProblem(schema, { id: 'abc', extra: 1 }, 'unbekanntes Feld')
})

check('enumFrom bleibt eigene Erweiterung', () => {
  const schema = {
    definitions: { states: ['open', 'done'] },
    type: 'object',
    properties: { state: { enumFrom: '#/definitions/states' } },
  }
  // enumFrom erwartet einen Pfad ohne fuehrendes '#/' — dokumentiertes Verhalten.
  expectProblem(schema, { state: 'other' }, 'enumFrom')
})

check('Adapter eskaliert bei nicht unterstuetztem Keyword statt zu validieren', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'factory-contract-'))
  mkdirSync(path.join(root, 'contracts', 'schemas'), { recursive: true })
  writeFileSync(path.join(root, 'contracts', 'project.contract.json'), JSON.stringify({
    schemaVersion: 1,
    schema: './schemas/s.json',
    catalog: { version: 1 },
  }))
  writeFileSync(path.join(root, 'contracts', 'schemas', 's.json'), JSON.stringify({
    version: 1,
    type: 'object',
    not: { type: 'string' },
  }))
  let failed = null
  try {
    loadContractCatalog(root)
  } catch (error) {
    failed = error
  }
  rmSync(root, { recursive: true, force: true })
  if (!failed) throw new Error('Adapter haette werfen muessen')
  if (failed.code !== 'contract_invalid') throw new Error(`Fehlercode: ${failed.code}`)
  if (!failed.message.includes('Keyword not')) throw new Error(`Meldung: ${failed.message}`)
})

console.log(`\nContract-Schema: ${passed} PASS, ${failures.length} FAIL`)
if (failures.length) process.exit(1)
