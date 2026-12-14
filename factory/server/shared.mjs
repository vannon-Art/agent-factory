// Gemeinsame Ableitungen des Daemons: Bindung, Token-Gate, Same-Origin,
// PID-Datei und DB-Label. Der Einstieg bleibt factory/server.mjs; hier stehen
// nur die Werte, die mehr als eine Route-Gruppe braucht.
import path from 'node:path'
import { timingSafeEqual } from 'node:crypto'
import { config, ROOT } from '../lib/store.mjs'
import { dbInfo } from '../lib/db.mjs'
import { insecureBindAllowed } from '../shared/runtime-mode.mjs'

// Ein Port ist eine ganze Zahl von 1 bis 65535. `0` ist KEIN gueltiger Wert: es
// bedeutet bei Hosting-Plattformen "vergib irgendeinen Port", und ein Daemon
// auf einem Zufallsport ist unter 7717 nicht erreichbar — `--ensure` wartet
// dann auf 7717 und meldet "startet nicht", obwohl der Prozess laeuft. Genau
// das passiert, wenn die Umgebung `PORT=0` setzt: `Number('0')` ist 0, der Wert
// ist truthy, und die config wird nie gelesen. Deshalb gilt eine Quelle nur,
// wenn sie einen benutzbaren Port nennt; sonst faellt die Aufloesung auf die
// naechste zurueck. Die Quelle steht in `PORT_SOURCE`, damit ein stiller
// Override im Trace sichtbar ist statt nur im Prozessbaum.
export function resolvePort({ factoryPort, port, configPort } = {}) {
  const sources = [
    ['FACTORY_PORT', factoryPort],
    ['PORT', port],
    ['config.port', configPort],
  ]
  for (const [source, value] of sources) {
    const number = Number(value)
    if (Number.isInteger(number) && number > 0 && number <= 65535) return { port: number, source }
  }
  return { port: 7717, source: 'default' }
}

const portChoice = resolvePort({
  factoryPort: process.env.FACTORY_PORT,
  port: process.env.PORT,
  configPort: config.port,
})
export const PORT = portChoice.port
export const PORT_SOURCE = portChoice.source
export const HOST = process.env.FACTORY_HOST || config.host || '127.0.0.1'
// Auth fuer mutierende Routen. Bisher schuetzte nur der Same-Origin-Guard, und
// der steigt ohne Origin-Header sofort aus: `curl` auf denselben Host schrieb
// Keys, Jobs und Releases ohne jede Pruefung. Ein Token schliesst genau diese
// Luecke; auf Loopback bleibt es optional, weil dort nur die eigene Maschine
// zugreift.
export const TOKEN = String(process.env.FACTORY_TOKEN || '').trim()
const LOOPBACK_HOSTS = new Set(['127.0.0.1', '::1', 'localhost'])
// Platzhalter-Bindungen sind keine Adresse: sie taugen weder als Origin noch
// als Vergleichswert. `0.0.0.0` in einer Origin ist immer falsch, auch wenn
// der Prozess genau darauf lauscht.
export const WILDCARD_HOSTS = new Set(['0.0.0.0', '::', '[::]', ''])
export const EXPOSED_BIND = !LOOPBACK_HOSTS.has(String(HOST))
// Der Token wird erzwungen, wo er etwas schuetzt: auf einer exponierten
// Bindung. Auf Loopback bleibt er freiwillig, weil die UI keinen Token
// mitsendet und ein erzwungener Token dort nur die eigene Oberflaeche
// aussperrt. Wer ihn auch lokal will, setzt FACTORY_TOKEN_REQUIRED=1.
const TOKEN_REQUIRED = String(process.env.FACTORY_TOKEN_REQUIRED || '') === '1'
export const TOKEN_ENFORCED = Boolean(TOKEN) && (EXPOSED_BIND || TOKEN_REQUIRED)
// Test-Ausnahme, absichtlich laut und nicht still: nur fuer Suiten, die einen
// exponierten Bind brauchen, ohne Auth zu testen. In Produktion ist sie
// stumm: ein offener Bind ist dort ein offenes Schreibrecht, kein Testkomfort.
export const ALLOW_INSECURE_BIND = insecureBindAllowed()

// Pfade relativ zu diesem Modul: es liegt in factory/server/, die Assets
// weiterhin in factory/ui/ und factory/lib/. Die URLs bleiben absolut, damit
// readFile sie ohne Zwischenschritt nimmt. Es gibt einen HTML-Einstieg; der
// fruehere zweite Leitstand ist entfernt.
export const UI_L4 = new URL('../ui/l4.html', import.meta.url)
export const RELEASE_DOMAIN_JS = new URL('../lib/domain/release.mjs', import.meta.url)
// Der Browser bekommt die reine Haelfte: `weighting.mjs` importiert `store.mjs`
// (node:url, node:fs) und ist im Browser nicht ladbar. Genau dieser Import hat
// L4 mit `fileURLToPath is not a function` beendet.
export const WEIGHTING_JS = new URL('../lib/weighting-core.mjs', import.meta.url)
export const SHARED_DOMAIN_JS = new URL('../shared/domain.mjs', import.meta.url)
// `domain.mjs` importiert die Ereignis-Sprache relativ (`./ereignis-sprache.mjs`).
// Der Browser loest das gegen /ui/domain.js auf und fragt /ui/ereignis-sprache.mjs;
// ohne eigene Route war das ein 404 und der Boot brach vor dem ersten Knoten ab.
export const SHARED_EREIGNIS_SPRACHE_JS = new URL('../shared/ereignis-sprache.mjs', import.meta.url)

// Die UI laeuft auf derselben Origin; ein fremder Browser-Tab soll keine Jobs,
// Freigaben oder Keys schreiben. Verglichen wird gegen die gebundene Adresse,
// nicht gegen den angreifbaren Host-Header (DNS-Rebinding).
export const SAME_ORIGIN_HOSTS = new Set([
  // Nur eine echte Bindungsadresse ist eine Origin. Wildcards fliegen raus.
  ...(WILDCARD_HOSTS.has(String(HOST)) ? [] : [`${HOST}:${PORT}`]),
  `127.0.0.1:${PORT}`,
  `localhost:${PORT}`,
  `[::1]:${PORT}`,
  `::1:${PORT}`,
  // Preview-/LAN-Origins kommen ausschliesslich aus einer expliziten Liste.
  // Den Host-Header liest `requireTrustedHost`, aber als Behauptung, die nur
  // gilt, wenn sie in dieser Liste steht. Ein DNS-Rebinding erlaubt sich damit
  // nichts selbst, nur weil es den Header faelscht.
  ...String(process.env.FACTORY_EXTRA_ORIGINS || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean),
])

// Zeitkonstanter Vergleich: ein Token darf nicht ueber Antwortzeiten ratbar
// werden. Laengen ungleich ist sofort falsch, das ist kein Geheimnis.
function sameSecret(given, expected) {
  const a = Buffer.from(String(given || ''))
  const b = Buffer.from(String(expected || ''))
  return a.length === b.length && a.length > 0 && timingSafeEqual(a, b)
}

export function requireToken(req) {
  if (!TOKEN_ENFORCED) return
  const header = String(req.headers.authorization || '')
  const bearer = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : ''
  const direct = String(req.headers['x-factory-token'] || '').trim()
  const given = bearer || direct
  if (!given || !sameSecret(given, TOKEN)) {
    throw Object.assign(new Error('Token fehlt oder ungueltig'), { code: 'forbidden' })
  }
}

// Der Origin-Guard schuetzt nur schreibende Browserpfade: ein GET traegt keinen
// Origin, `curl` auch nicht. Geprueft wird deshalb zusaetzlich der `Host`
// gegen dieselbe Allowlist. Das faengt den fremden Namen, der auf 127.0.0.1
// zeigt (DNS-Rebinding), und den Proxy, der einen fremden Host durchreicht.
// Der Vergleichswert ist die Bindung, nicht eine Behauptung des Clients; wer
// hinter einem Proxy laeuft, traegt seinen Host in FACTORY_EXTRA_ORIGINS ein.
const TRUSTED_HOSTS = new Set([...SAME_ORIGIN_HOSTS].map((value) => String(value).toLowerCase()))

export function requireTrustedHost(req) {
  const host = String(req.headers.host || '').trim().toLowerCase()
  // HTTP/1.1 verlangt den Header. Fehlt er, ist die Anfrage keinem Namen
  // zuzuordnen; ein Loopback-Client setzt ihn immer.
  if (!host) throw Object.assign(new Error('Host fehlt'), { code: 'forbidden' })
  if (WILDCARD_HOSTS.has(host) || !TRUSTED_HOSTS.has(host)) {
    throw Object.assign(new Error('Host nicht erlaubt'), { code: 'forbidden' })
  }
}

export function requireSameOrigin(req) {
  const origin = req.headers.origin
  if (!origin) return
  if (String(req.headers['sec-fetch-site'] || '').toLowerCase() === 'cross-site') {
    throw Object.assign(new Error('Origin nicht erlaubt'), { code: 'forbidden' })
  }
  let host = null
  let hostname = null
  try {
    const parsed = new URL(origin)
    host = parsed.host
    hostname = parsed.hostname
  // Bestand: eine unlesbare Zeile wird uebersprungen; die Antwort bleibt lesbar.
  } catch {}
  // Eine Wildcard ist keine Origin, egal was in der Allowlist steht.
  if (WILDCARD_HOSTS.has(String(hostname)) || WILDCARD_HOSTS.has(String(host))) {
    throw Object.assign(new Error('Origin nicht erlaubt'), { code: 'forbidden' })
  }
  if (!host || !SAME_ORIGIN_HOSTS.has(host)) {
    throw Object.assign(new Error('Origin nicht erlaubt'), { code: 'forbidden' })
  }
}

// Die PID-Datei liegt neben der DB. Sie wird erst beim Listen bzw. beim Signal
// geschrieben, deshalb ist der Pfad eine Funktion und keine Konstante: zum
// Importzeitpunkt hat init() die DB noch nicht geoeffnet.
export function pidFile() {
  return path.join(path.dirname(dbInfo().file), 'pid.json')
}

export function dbLabel() {
  const rel = path.relative(ROOT, dbInfo().file)
  return rel.startsWith('..') ? dbInfo().file : rel
}
