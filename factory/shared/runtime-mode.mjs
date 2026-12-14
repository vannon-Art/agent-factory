// Entwicklungs- und Produktionsmodus: EINE Stelle entscheidet, was sich
// unterscheidet — Datenort, Fehlerform, CORS, Testhaken, Bindung.
//
// Vorher gab es keinen Modus. Der Code kannte nur "Loopback oder nicht"
// (`server/shared.mjs`) und "Test oder nicht" (`lib/router.mjs`); das
// `NODE_ENV=production` im Image las niemand, und Container wie
// Entwicklerrechner liefen durch denselben Default `factory/data/factory.db`.
//
// `FACTORY_MODE` ist die ausdrueckliche Wahl. Fehlt sie, gilt
// `NODE_ENV=production` als Produktion, alles andere als Entwicklung. Ein
// unbekannter Wert ist ein Startfehler, kein stiller Default.
import path from 'node:path'
import { ROOT } from '../lib/store.mjs'

export const MODES = Object.freeze(['development', 'production'])

export function resolveMode(env = process.env) {
  const explicit = String(env.FACTORY_MODE || '').trim().toLowerCase()
  if (explicit) {
    if (!MODES.includes(explicit)) {
      throw new Error(`factory: FACTORY_MODE=${explicit} ist unbekannt — erlaubt sind nur ${MODES.join(', ')}`)
    }
    return explicit
  }
  return String(env.NODE_ENV || '').trim().toLowerCase() === 'production' ? 'production' : 'development'
}

export const MODE = resolveMode()
export const isProduction = MODE === 'production'

// Der Datenort ist der sichtbarste Unterschied. Entwicklung schreibt in den
// Baum (`factory/data`), Produktion nie: dort muss der Ort gesetzt sein, sonst
// legt der Start eine leere DB neben den Code. Im read-only Image ist das ein
// Fehler, den niemand bemerkt — deshalb bricht der Start hier ab, statt einen
// Default zu erfinden. Aufgeloest wird gegen ROOT, nie gegen das
// Arbeitsverzeichnis: ein Start aus einem anderen cwd darf die Daten nicht
// woandershin schieben.
export function resolveDataPaths(env = process.env, mode = MODE) {
  const dataRaw = String(env.FACTORY_DATA_DIR || '').trim()
  const dbRaw = String(env.FACTORY_DB || '').trim()
  if (mode === 'production' && !dataRaw && !dbRaw) {
    throw new Error(
      'factory: Produktionsmodus ohne FACTORY_DATA_DIR (oder FACTORY_DB) — Start verweigert. '
      + 'Produktion legt keine Datenbank im Programmbaum an: setze FACTORY_DATA_DIR auf ein '
      + 'beschreibbares Verzeichnis (Container: /data).',
    )
  }
  // Wer nur FACTORY_DB setzt, meint trotzdem ein Datenverzeichnis: Overlay-Datei,
  // PID und CSV-Export gehoeren neben die Datenbank. Ein Default in den
  // Programmbaum waere in Produktion ein Schreibzugriff auf das Image.
  const dbFile = dbRaw ? path.resolve(ROOT, dbRaw) : null
  const dataDir = dataRaw
    ? path.resolve(ROOT, dataRaw)
    : dbFile ? path.dirname(dbFile) : path.join(ROOT, 'factory', 'data')
  return { dataDir, dbFile: dbFile || path.join(dataDir, 'factory.db') }
}

// Fehlerdetails nach aussen. Ein 4xx ist ein Vertrag mit dem Client und bleibt
// in beiden Modi lesbar. Ein 5xx ist ein Defekt: in Produktion geht nur die
// Form hinaus, der echte Text bleibt im Log. Ein Entwickler sieht ihn sofort
// im Antwortkoerper, weil er dort arbeitet, wo er ihn braucht.
export const INTERNAL_ERROR = 'Interner Fehler'
export const INTERNAL_CODE = 'internal_error'

export function errorPayload(error, status) {
  const message = error?.message || 'Fehler'
  if (status < 500 || !isProduction) return { error: message, code: error?.code || null }
  return { error: INTERNAL_ERROR, code: INTERNAL_CODE }
}

export const isInternalPayload = (payload) => payload?.code === INTERNAL_CODE

// CORS nur in Entwicklung. Dort laeuft `npm run dev:ui` (Vite) auf einem
// anderen Port und braucht Preflight; Produktion liefert der Daemon seine UI
// selbst auf derselben Origin, und eine fremde Seite hat hier nichts zu
// suchen. Wildcards werden nie zurueckgespiegelt: `0.0.0.0` ist keine Origin.
const LOOPBACK_NAMES = new Set(['localhost', '127.0.0.1', '::1', '[::1]'])

export function allowedOrigin(origin, env = process.env) {
  const raw = String(origin || '').trim()
  if (!raw || isProduction) return null
  let hostname = ''
  try {
    hostname = new URL(raw).hostname
  } catch {
    return null
  }
  if (!hostname || LOOPBACK_NAMES.has(hostname) === false) {
    const extra = String(env.FACTORY_DEV_ORIGINS || '').split(',').map((v) => v.trim()).filter(Boolean)
    return extra.includes(raw) ? raw : null
  }
  return raw
}

export function corsFor(origin, env = process.env) {
  const allowed = allowedOrigin(origin, env)
  if (!allowed) return null
  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'content-type, authorization, x-factory-token',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  }
}

// Testhaken sind Entwicklungswerkzeug. In Produktion sind sie stumm, auch wenn
// jemand `FACTORY_TEST_MODE=1` in die Compose-Datei schreibt.
export function testHooksEnabled(env = process.env) {
  if (isProduction) return false
  return String(env.FACTORY_TEST_MODE || '') === '1' || String(env.NODE_ENV || '') === 'test'
}

// Die Test-Ausnahme fuer einen offenen Bind gilt nur in Entwicklung. In
// Produktion ist ein exponierter Bind ohne Token ein offenes Schreibrecht und
// wird nicht durch eine Umgebungsvariable entschuldigt.
export function insecureBindAllowed(env = process.env) {
  return !isProduction && String(env.FACTORY_ALLOW_INSECURE_BIND || '') === '1'
}

export function bindHint() {
  return isProduction
    ? 'Die Test-Ausnahme FACTORY_ALLOW_INSECURE_BIND gilt nur in Entwicklung.'
    : 'oder, ausschliesslich fuer Tests, FACTORY_ALLOW_INSECURE_BIND=1.'
}
