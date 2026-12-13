// Projekt-Contract-Adapter: findet den Vertrag eines Workspaces, parst ihn und
// validiert ihn gegen ein versioniertes JSON-Schema. Der Factory-eigene
// `contracts/output.json` ist nur der Fallback, kein zweiter Sonderpfad.
//
// Konvention (bewusst klein und pruefbar):
//   <workspace>/contracts/project.contract.json
//   {
//     "schemaVersion": 2,
//     "schema": "./schemas/project.v2.schema.json",
//     "catalog": { ... Vertragskatalog ... }
//   }
// `schemaVersion` und `schema.version` muessen uebereinstimmen. Der Katalog
// enthaelt dieselben Felder wie der Factory-Fallback (version, allowedStatus,
// boardStates, requiredByRole, ...), damit die Runtime ihn ohne zweiten
// Validierungspfad benutzen kann. Legacy-`contracts/output.json` wird als
// Katalog gelesen, aber ebenfalls ueber den Adapter gefuehrt.
//
// Der JSON-Schema-Validator deckt den hier verwendeten Draft-Teil ab:
// type, enum/const, properties/required/additionalProperties, items/minItems/
// maxItems, minLength/maxLength/pattern, minimum/maximum, anyOf/oneOf/allOf und
// lokale $ref. Kein Netz, keine externe Abhaengigkeit, keine stille Akzeptanz.
import { existsSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url))
const FACTORY_CONTRACT = path.resolve(MODULE_DIR, '..', '..', 'contracts', 'output.json')
const SUPPORTED_SCHEMA_VERSIONS = new Set([1, 2])
// Der Validator deckt einen bewusst kleinen Draft-7-Teil ab. Ein Keyword, das
// er nicht prueft, darf nicht so tun, als waere es erfuellt — sonst ist "keine
// stille Akzeptanz" nur eine Behauptung. Anmerkungen (`title`, `description`,
// `$schema`, `definitions`) bleiben erlaubt; `format` ist in Draft-7 ohnehin
// Annotation und keine Zusicherung.
const UNSUPPORTED_KEYWORDS = new Set([
  'not', 'if', 'then', 'else',
  'patternProperties', 'propertyNames', 'additionalItems', 'contains',
  'dependencies', 'dependentRequired', 'dependentSchemas',
])
const CANDIDATES = [
  path.join('contracts', 'project.contract.json'),
  path.join('contracts', 'contract.json'),
  path.join('contracts', 'output.json'),
  path.join('.factory', 'contract.json'),
]

let factoryCatalog = null
const cache = new Map()

function readJsonFile(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch (error) {
    throw Object.assign(new Error(`Contract nicht lesbar (${file}): ${error.message}`), {
      code: 'contract_parse_error',
      source: file,
    })
  }
}

function pointer(root, ref) {
  if (!ref.startsWith('#/')) return undefined
  return ref.slice(2).split('/').reduce((node, part) => node?.[part.replace(/~1/g, '/').replace(/~0/g, '~')], root)
}

function typeOf(value) {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  return typeof value
}

// Liefert den ersten Fehler oder null. Ein Array aller Fehler waere fuer den
// Job-Kontext nur Rauschen; die erste konkrete Stelle ist die Abnahme.
export function validateJsonSchema(schema, value, root = schema, at = '$') {
  if (!schema || typeof schema !== 'object' || Array.isArray(schema)) return `${at}: Schema ist kein Objekt`
  for (const key of Object.keys(schema)) {
    if (UNSUPPORTED_KEYWORDS.has(key)) return `${at}: Keyword ${key} wird nicht unterstuetzt`
  }
  if (schema.$ref) {
    const target = pointer(root, schema.$ref)
    if (!target) return `${at}: unbekannter $ref ${schema.$ref}`
    return validateJsonSchema(target, value, root, at)
  }
  if (schema.anyOf) {
    const ok = schema.anyOf.some((entry) => validateJsonSchema(entry, value, root, at) === null)
    if (!ok) return `${at}: passt zu keiner anyOf-Variante`
  }
  if (schema.oneOf) {
    const hits = schema.oneOf.filter((entry) => validateJsonSchema(entry, value, root, at) === null).length
    if (hits !== 1) return `${at}: passt zu ${hits} oneOf-Varianten, erwartet genau 1`
  }
  if (schema.allOf) {
    for (const entry of schema.allOf) {
      const problem = validateJsonSchema(entry, value, root, at)
      if (problem) return problem
    }
  }
  if (schema.const !== undefined && value !== schema.const) {
    return `${at}: erwartet ${JSON.stringify(schema.const)}, erhalten ${JSON.stringify(value)}`
  }
  if (Array.isArray(schema.enum) && !schema.enum.some((entry) => entry === value)) {
    return `${at}: ${JSON.stringify(value)} ist nicht in ${JSON.stringify(schema.enum)}`
  }
  if (schema.enumFrom) {
    const list = schema.enumFrom.split('.').reduce((node, part) => node?.[part], root)
    if (!Array.isArray(list)) return `${at}: enumFrom ${schema.enumFrom} ist keine Liste`
    if (!list.includes(value)) return `${at}: ${JSON.stringify(value)} ist nicht in ${schema.enumFrom}`
  }
  if (schema.type) {
    const allowed = Array.isArray(schema.type) ? schema.type : [schema.type]
    const actual = typeOf(value)
    const integerOk = actual === 'number' && Number.isInteger(value)
    const matches = allowed.some((type) => type === actual || (type === 'integer' && integerOk) || (type === 'number' && actual === 'number'))
    if (!matches) return `${at}: erwartet ${allowed.join('|')}, erhalten ${actual}`
  }
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) return `${at}: ${value} < minimum ${schema.minimum}`
    if (schema.maximum !== undefined && value > schema.maximum) return `${at}: ${value} > maximum ${schema.maximum}`
    if (schema.exclusiveMinimum !== undefined && value <= schema.exclusiveMinimum) return `${at}: ${value} <= exclusiveMinimum ${schema.exclusiveMinimum}`
    if (schema.exclusiveMaximum !== undefined && value >= schema.exclusiveMaximum) return `${at}: ${value} >= exclusiveMaximum ${schema.exclusiveMaximum}`
    if (schema.multipleOf !== undefined) {
      // Ein Divisor <= 0 ist kein gueltiges Schema. Das als "kein Vielfaches"
      // zu melden, waere ein falscher Befund am falschen Objekt.
      if (!(schema.multipleOf > 0)) return `${at}: multipleOf muss > 0 sein`
      const quotient = value / schema.multipleOf
      if (!Number.isFinite(quotient) || Math.abs(quotient - Math.round(quotient)) > 1e-9) {
        return `${at}: ${value} ist kein Vielfaches von ${schema.multipleOf}`
      }
    }
  }
  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) return `${at}: Laenge ${value.length} < minLength ${schema.minLength}`
    if (schema.maxLength !== undefined && value.length > schema.maxLength) return `${at}: Laenge ${value.length} > maxLength ${schema.maxLength}`
    if (schema.pattern !== undefined && !new RegExp(schema.pattern).test(value)) return `${at}: passt nicht zu ${schema.pattern}`
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) return `${at}: ${value.length} < minItems ${schema.minItems}`
    if (schema.maxItems !== undefined && value.length > schema.maxItems) return `${at}: ${value.length} > maxItems ${schema.maxItems}`
    if (schema.uniqueItems === true) {
      // Vergleich ueber die JSON-Darstellung: fuer Skalare und Enums exakt,
      // fuer Objekte mit anderer Schluesselreihenfolge bewusst streng.
      const seen = new Set(value.map((entry) => JSON.stringify(entry)))
      if (seen.size !== value.length) return `${at}: Array enthaelt Duplikate (uniqueItems)`
    }
    if (schema.items) {
      for (let index = 0; index < value.length; index += 1) {
        const problem = validateJsonSchema(schema.items, value[index], root, `${at}[${index}]`)
        if (problem) return problem
      }
    }
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    if (schema.minProperties !== undefined && Object.keys(value).length < schema.minProperties) {
      return `${at}: ${Object.keys(value).length} < minProperties ${schema.minProperties}`
    }
    if (schema.maxProperties !== undefined && Object.keys(value).length > schema.maxProperties) {
      return `${at}: ${Object.keys(value).length} > maxProperties ${schema.maxProperties}`
    }
    if (Array.isArray(schema.required)) {
      for (const key of schema.required) {
        if (!Object.prototype.hasOwnProperty.call(value, key)) return `${at}.${key}: Pflichtfeld fehlt`
      }
    }
    if (schema.properties) {
      for (const [key, subSchema] of Object.entries(schema.properties)) {
        if (!Object.prototype.hasOwnProperty.call(value, key)) continue
        const problem = validateJsonSchema(subSchema, value[key], root, `${at}.${key}`)
        if (problem) return problem
      }
    }
    // `additionalProperties: false` heisst: ausser den deklarierten Feldern
    // ist nichts erlaubt. Ohne `properties` ist damit jedes Feld unbekannt —
    // ein Guard nur auf `schema.properties` wuerde hier still akzeptieren.
    if (schema.additionalProperties === false) {
      for (const key of Object.keys(value)) {
        if (!schema.properties || !Object.prototype.hasOwnProperty.call(schema.properties, key)) {
          return `${at}.${key}: unbekanntes Feld`
        }
      }
    }
    if (schema.additionalProperties && typeof schema.additionalProperties === 'object') {
      for (const [key, entry] of Object.entries(value)) {
        if (schema.properties && Object.prototype.hasOwnProperty.call(schema.properties, key)) continue
        const problem = validateJsonSchema(schema.additionalProperties, entry, root, `${at}.${key}`)
        if (problem) return problem
      }
    }
  }
  return null
}

function factoryFallback() {
  if (!factoryCatalog) factoryCatalog = readJsonFile(FACTORY_CONTRACT)
  return {
    catalog: factoryCatalog,
    source: 'factory/contracts/output.json',
    schemaVersion: Number(factoryCatalog.version) || 1,
    schemaPath: null,
    fallback: true,
  }
}

function findContractFile(root) {
  for (const relative of CANDIDATES) {
    const file = path.join(root, relative)
    try {
      if (existsSync(file) && statSync(file).isFile()) return file
    // Bestand: eine fehlende oder unlesbare Datei ist ein Negativtreffer, kein Fehler.
    } catch {}
  }
  return null
}

// Einheitlicher Fehlerkontext fuer den Orchestrator. Die Quelle ist der
// tatsaechliche Projektvertrag; der Factory-Katalog bleibt nur der Katalog,
// mit dem der Job notfalls weiterlaeuft. `schemaVersion` ist die angeforderte
// Version aus dem Fehler, nicht die Version des Fallbacks.
export function contractFailureContext(error, fallbackCatalog) {
  const failedSource = error?.source || error?.sourcePath || 'contracts/project.contract.json'
  return {
    catalog: fallbackCatalog,
    source: failedSource,
    schemaVersion: Number(error?.schemaVersion ?? fallbackCatalog?.version) || 0,
    fallback: true,
    error: error?.message || String(error),
    errorCode: error?.code || 'contract_invalid',
    errorSource: failedSource,
  }
}

export function loadContractCatalog(workspaceRoot = '.') {
  const root = path.resolve(String(workspaceRoot || '.'))
  if (cache.has(root)) return { ...cache.get(root) }
  const file = findContractFile(root)
  if (!file) {
    const fallback = factoryFallback()
    cache.set(root, fallback)
    return { ...fallback }
  }
  const relative = path.relative(process.cwd(), file).split(path.sep).join('/')
  const raw = readJsonFile(file)
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw Object.assign(new Error(`Contract ${relative}: Wurzel ist kein Objekt`), { code: 'contract_invalid', source: relative })
  }

  // Legacy-Katalog (version/allowedStatus/requiredByRole) ohne Wrapper.
  if (!raw.catalog && !raw.schema && raw.version !== undefined) {
    const version = Number(raw.version)
    if (!SUPPORTED_SCHEMA_VERSIONS.has(version)) {
      throw Object.assign(new Error(`Contract ${relative}: Schema-Version ${raw.version} ist unbekannt (unterstuetzt: 1, 2)`), {
        code: 'contract_schema_version_unknown',
        source: relative,
        schemaVersion: Number(raw.version),
      })
    }
    const loaded = { catalog: raw, source: relative, schemaVersion: version, schemaPath: null, fallback: false }
    cache.set(root, loaded)
    return { ...loaded }
  }

  if (!raw.schema || typeof raw.schema !== 'string') {
    throw Object.assign(new Error(`Contract ${relative}: Feld schema fehlt`), {
      code: 'contract_schema_missing',
      source: relative,
      schemaVersion: Number(raw.schemaVersion ?? raw.catalog?.version) || null,
    })
  }
  const schemaVersion = Number(raw.schemaVersion ?? raw.catalog?.version)
  if (!SUPPORTED_SCHEMA_VERSIONS.has(schemaVersion)) {
    throw Object.assign(new Error(`Contract ${relative}: Schema-Version ${raw.schemaVersion ?? 'fehlt'} ist unbekannt (unterstuetzt: 1, 2)`), {
      code: 'contract_schema_version_unknown',
      source: relative,
      schemaVersion: Number(raw.schemaVersion ?? raw.catalog?.version) || null,
    })
  }
  const schemaFile = path.resolve(path.dirname(file), raw.schema)
  if (!existsSync(schemaFile)) {
    throw Object.assign(new Error(`Contract ${relative}: Schema fehlt: ${raw.schema}`), {
      code: 'contract_schema_missing',
      source: relative,
      schemaVersion,
    })
  }
  const schema = readJsonFile(schemaFile)
  if (schema.version !== undefined && Number(schema.version) !== schemaVersion) {
    throw Object.assign(new Error(`Contract ${relative}: schemaVersion ${schemaVersion}, Schema ${schema.version}`), {
      code: 'contract_schema_version_mismatch',
      source: relative,
      schemaVersion,
    })
  }
  if (!raw.catalog || typeof raw.catalog !== 'object' || Array.isArray(raw.catalog)) {
    throw Object.assign(new Error(`Contract ${relative}: Feld catalog fehlt (Objekt erwartet)`), {
      code: 'contract_invalid',
      source: relative,
      schemaVersion,
    })
  }
  const problem = validateJsonSchema(schema, raw.catalog)
  if (problem) {
    throw Object.assign(new Error(`Contract ${relative}: ${problem} (Schema ${raw.schema})`), {
      code: 'contract_invalid',
      source: relative,
      schemaVersion,
    })
  }
  const loaded = {
    catalog: raw.catalog,
    source: relative,
    schemaVersion,
    schemaPath: path.relative(process.cwd(), schemaFile).split(path.sep).join('/'),
    fallback: false,
  }
  cache.set(root, loaded)
  return { ...loaded }
}

// Fuer Tests und lange Prozesse: eine neu geschriebene Projektdatei darf nicht
// fuer immer im Cache bleiben.
export function clearContractCatalogCache() {
  cache.clear()
  factoryCatalog = null
}
