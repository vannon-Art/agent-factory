// Chromium ohne root: fehlende Shared Libraries als .deb holen, entpacken, per
// LD_LIBRARY_PATH einbinden. Keine Systeminstallation, kein `apt install`.
//
// Warum das existiert: auf einer nackten Kiste liegt `playwright install
// chromium` da, und der Start stirbt trotzdem mit
//   error while loading shared libraries: libglib-2.0.so.0
// Sobald `apt` ohne root gesperrt ist, bleibt die Suite UNVERIFIED — und eine
// Zahl, die nie gemessen wurde, ist keine Zahl. Dieses Skript holt nur die
// Pakete, entpackt sie in ein Verzeichnis im Baum und haengt dieses Verzeichnis
// vor den Suchpfad des Prozesses.
//
// Idempotenz: erst wird geprobt, ob die Bibliotheken schon reichen. Reichen
// sie, endet das Skript ohne Netz und ohne Schreibvorgang. Erst danach wird
// geladen. Ein zweiter Lauf ist damit ein Lesevorgang.
//
// Aufruf: `npm run test:ui:libs`. Die Suiten importieren `applyBrowserLibs()`
// und bekommen denselben Pfad ohne eigenen Aufruf.
//
// Zielverzeichnis: `factory/test/.browser-libs` (gitignoriert). Ueberschreiben
// mit `FACTORY_BROWSER_LIBS=<pfad>`; ein relativer Pfad gilt ab Repo-Wurzel.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import { ensureGh } from './gh-bin.mjs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

// Eine Wahrheit fuer den Ablageort. `root/` ist die Wurzel der entpackten
// Pakete, `debs/` der Download-Cache, `apt/` der private apt-Zustand (ohne
// root schreibbar, kein Zugriff auf /var/lib/apt).
export const LIBS_DIR = (() => {
  const override = String(process.env.FACTORY_BROWSER_LIBS || '').trim()
  return override ? path.resolve(ROOT, override) : path.join(ROOT, 'factory', 'test', '.browser-libs')
})()
export const LIB_ROOT = path.join(LIBS_DIR, 'root')
const DEB_DIR = path.join(LIBS_DIR, 'debs')
const APT_DIR = path.join(LIBS_DIR, 'apt')

// Die Abhaengigkeitsliste des Chromium-Starts auf Debian/Ubuntu. Direkte
// Sonames stehen in `SONAME_PACKAGES`, die Pakete hier sind die aufgeloeste
// Huelle (inklusive der Bibliotheken, die diese Pakete selbst brauchen).
// `apt-get download` loest Abhaengigkeiten zusaetzlich selbst auf; die Liste
// ist die Grundlage, wenn der Index fehlt oder unvollstaendig ist.
export const PACKAGES = Object.freeze([
  // glib/gobject/gio
  'libglib2.0-0t64',
  // NSS/NSPR (TLS fuer die Seite)
  'libnspr4', 'libnss3',
  // Bedienhilfen und Bruecke
  'libatk1.0-0t64', 'libatk-bridge2.0-0t64', 'libatspi2.0-0t64',
  // IPC
  'libdbus-1-3',
  // Fenstersystem
  'libx11-6', 'libxcomposite1', 'libxdamage1', 'libxext6', 'libxfixes3',
  'libxrandr2', 'libxcb1', 'libxau6', 'libxdmcp6',
  // Compositor/GPU
  'libgbm1', 'libdrm2',
  // Tastatur
  'libxkbcommon0',
  // Ton (Chromium verlangt die Bibliothek, auch stumm)
  'libasound2t64',
  // Text und Schrift
  'libfreetype6', 'libfontconfig1', 'fontconfig', 'fontconfig-config',
  'fonts-dejavu-core', 'libpng16-16t64', 'libbrotli1', 'libbsd0',
  'libcairo2', 'libpixman-1-0', 'libpango-1.0-0', 'libpangocairo-1.0-0',
  'libxrender1', 'libxi6', 'libfribidi0', 'libthai0',
  // xcb-Erweiterungen, die der Compositor-Pfad nachlaedt
  'libxcb-render0', 'libxcb-shm0',
  // Namensdienst fuer die Druckschnittstelle (libcups)
  'libavahi-client3', 'libavahi-common3',
])

// Soname -> Paket. Nur fuer den zweiten Durchgang: wenn nach dem Entpacken
// weiterhin etwas fehlt (andere Distribution, aeltere Basis), wird hier
// nachgeschlagen statt geraten. Ein unbekannter Name ist ein harter Fehler mit
// Namen, kein stiller Abbruch.
export const SONAME_PACKAGES = Object.freeze({
  'libglib-2.0.so.0': 'libglib2.0-0t64', 'libgobject-2.0.so.0': 'libglib2.0-0t64',
  'libgio-2.0.so.0': 'libglib2.0-0t64', 'libgmodule-2.0.so.0': 'libglib2.0-0t64',
  'libgthread-2.0.so.0': 'libglib2.0-0t64',
  'libnspr4.so': 'libnspr4', 'libplc4.so': 'libnspr4', 'libplds4.so': 'libnspr4',
  'libnss3.so': 'libnss3', 'libnssutil3.so': 'libnss3', 'libsmime3.so': 'libnss3',
  'libssl3.so': 'libnss3',
  'libatk-1.0.so.0': 'libatk1.0-0t64', 'libatk-bridge-2.0.so.0': 'libatk-bridge2.0-0t64',
  'libatspi.so.0': 'libatspi2.0-0t64', 'libdbus-1.so.3': 'libdbus-1-3',
  'libX11.so.6': 'libx11-6', 'libXcomposite.so.1': 'libxcomposite1',
  'libXdamage.so.1': 'libxdamage1', 'libXext.so.6': 'libxext6',
  'libXfixes.so.3': 'libxfixes3', 'libXrandr.so.2': 'libxrandr2',
  'libxcb.so.1': 'libxcb1', 'libXau.so.6': 'libxau6', 'libXdmcp.so.6': 'libxdmcp6',
  'libgbm.so.1': 'libgbm1', 'libdrm.so.2': 'libdrm2',
  'libxkbcommon.so.0': 'libxkbcommon0', 'libasound.so.2': 'libasound2t64',
  'libfreetype.so.6': 'libfreetype6', 'libfontconfig.so.1': 'libfontconfig1',
  'libpng16.so.16': 'libpng16-16t64', 'libbrotlidec.so.1': 'libbrotli1',
  'libbrotlicommon.so.1': 'libbrotli1', 'libbsd.so.0': 'libbsd0',
  'libcairo.so.2': 'libcairo2', 'libcairo-gobject.so.2': 'libcairo2',
  'libpixman-1.so.0': 'libpixman-1-0', 'libpango-1.0.so.0': 'libpango-1.0-0',
  'libpangocairo-1.0.so.0': 'libpangocairo-1.0-0',
  'libpangoft2-1.0.so.0': 'libpango-1.0-0',
  'libXrender.so.1': 'libxrender1', 'libXi.so.6': 'libxi6',
  'libcups.so.2': 'libcups2t64', 'libexpat.so.1': 'libexpat1',
  'libuuid.so.1': 'libuuid1', 'libffi.so.8': 'libffi8',
  'libpcre2-8.so.0': 'libpcre2-8-0', 'libselinux.so.1': 'libselinux1',
  'libmount.so.1': 'libmount1', 'libzstd.so.1': 'libzstd1', 'liblzma.so.5': 'liblzma5',
  'libharfbuzz.so.0': 'libharfbuzz0b', 'libgraphite2.so.3': 'libgraphite2-3',
  'libsqlite3.so.0': 'libsqlite3-0', 'libxtst.so.6': 'libxtst6',
  'libxshmfence.so.1': 'libxshmfence1', 'libwayland-client.so.0': 'libwayland-client0',
  'libavahi-client.so.3': 'libavahi-client3', 'libavahi-common.so.3': 'libavahi-common3',
  'libfribidi.so.0': 'libfribidi0', 'libthai.so.0': 'libthai0',
  'libxcb-render.so.0': 'libxcb-render0', 'libxcb-shm.so.0': 'libxcb-shm0',
  'libxcb-shape.so.0': 'libxcb-shape0', 'libxcb-xfixes.so.0': 'libxcb-xfixes0',
  'libxcb-randr.so.0': 'libxcb-randr0', 'libdatrie.so.1': 'libdatrie1',
  'libsystemd.so.0': 'libsystemd0', 'libudev.so.1': 'libudev1',
  'libstdc++.so.6': 'libstdc++6',
})

const BINARIES = ['chrome-headless-shell', 'chrome']

const scripted = () => Boolean(process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))

// Alle Bibliotheksverzeichnisse, die im Baum liegen koennen. Nur vorhandene
// Pfade werden zurueckgegeben; ein leeres Ergebnis heisst "nichts eingerichtet".
export function browserLibDirs() {
  const candidates = [
    path.join(LIB_ROOT, 'usr', 'lib', 'x86_64-linux-gnu'),
    path.join(LIB_ROOT, 'lib', 'x86_64-linux-gnu'),
    path.join(LIB_ROOT, 'usr', 'lib64'),
    path.join(LIB_ROOT, 'usr', 'lib'),
  ]
  return candidates.filter((dir) => {
    try { return fs.statSync(dir).isDirectory() } catch { return false }
  })
}

// libfontconfig aus dem Baum findet `/etc/fonts/fonts.conf` nicht und stirbt
// beim ersten Text mit `FATAL SkFontMgr_FontConfigInterface`. Also bekommt die
// entpackte Schrift-Konfiguration eine eigene Datei: Schriftverzeichnis und
// Cache liegen im selben Baum, kein Schreibrecht ausserhalb noetig.
export function fontConfigFile() {
  const fontsDir = path.join(LIB_ROOT, 'usr', 'share', 'fonts')
  if (!fs.existsSync(fontsDir)) return null
  const file = fontConfigPath()
  const cache = path.join(LIBS_DIR, 'fontcache')
  const content = [
    '<?xml version="1.0"?>',
    '<!DOCTYPE fontconfig SYSTEM "urn:fontconfig:fonts.dtd">',
    '<fontconfig>',
    `  <dir>${fontsDir}</dir>`,
    `  <cachedir>${cache}</cachedir>`,
    `  <include ignore_missing="yes">${path.join(LIB_ROOT, 'etc', 'fonts', 'conf.d')}</include>`,
    '</fontconfig>',
    '',
  ].join('\n')
  try {
    if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== content) fs.writeFileSync(file, content)
    fs.mkdirSync(cache, { recursive: true })
  } catch {
    return null
  }
  return file
}

// Nur der Pfad, ohne Schreiben. Der Testpfad darf nichts anlegen: ein Test, der
// im Baum schreibt, ist ein Test, der den Baum veraendert.
export const fontConfigPath = () => path.join(LIBS_DIR, 'fonts.conf')

// Der eine Einstieg fuer Suiten und Runner: haengt die entpackten Verzeichnisse
// vor den bestehenden Suchpfad. Ohne eingerichtetes Verzeichnis passiert
// nichts — kein Verhalten aendert sich, wo nichts eingerichtet ist.
export function applyBrowserLibs() {
  const dirs = browserLibDirs()
  if (dirs.length === 0) return null
  const current = String(process.env.LD_LIBRARY_PATH || '').split(':').filter(Boolean)
  const merged = [...dirs, ...current.filter((dir) => !dirs.includes(dir))]
  process.env.LD_LIBRARY_PATH = merged.join(path.delimiter)
  // Nur lesen, nie schreiben: `fonts.conf` legt `npm run test:ui:libs` an.
  const fonts = fontConfigPath()
  if (fs.existsSync(fonts)) {
    if (!process.env.FONTCONFIG_FILE) process.env.FONTCONFIG_FILE = fonts
  } else if (!process.env.FONTCONFIG_FILE && !process.env.FACTORY_BROWSER_LIBS_QUIET) {
    console.error(`[browser-libs] fonts.conf fehlt (${fonts}) — \`npm run test:ui:libs\` ausfuehren, sonst stirbt der Renderer an Fontconfig.`)
  }
  return process.env.LD_LIBRARY_PATH
}

// Playwright legt seine Browser unter `PLAYWRIGHT_BROWSERS_PATH` oder
// `~/.cache/ms-playwright` ab. Beide Pfade werden gelesen, nicht geraten.
function browsersRoot() {
  const explicit = String(process.env.PLAYWRIGHT_BROWSERS_PATH || '').trim()
  if (explicit && explicit !== '0') return explicit
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Caches', 'ms-playwright')
  if (process.platform === 'win32') return path.join(os.homedir(), 'AppData', 'Local', 'ms-playwright')
  return path.join(os.homedir(), '.cache', 'ms-playwright')
}

function findBinaries() {
  const root = browsersRoot()
  const found = []
  let entries = []
  try { entries = fs.readdirSync(root, { withFileTypes: true }) } catch { return found }
  for (const entry of entries) {
    if (!entry.isDirectory() || !entry.name.startsWith('chromium')) continue
    const base = path.join(root, entry.name)
    const subdirs = ['']
    try {
      for (const sub of fs.readdirSync(base, { withFileTypes: true })) if (sub.isDirectory()) subdirs.push(sub.name)
    // Sonde: ein optionales Verzeichnis darf fehlen; die Suche geht weiter.
    } catch {}
    for (const sub of subdirs) {
      for (const name of BINARIES) {
        const candidate = path.join(base, sub, name)
        // Sonde: ein Kandidat ohne Datei wird uebersprungen; der naechste Pfad zaehlt.
        try { if (fs.statSync(candidate).isFile()) found.push(candidate) } catch {}
      }
    }
  }
  return found
}

// `ldd` nennt jede Soname, die der Loader nicht aufloest. Genau diese Liste
// entscheidet, ob das Verzeichnis reicht — nicht die Existenz der Datei.
export function missingLibs(binaries, env = process.env) {
  const missing = new Set()
  for (const binary of binaries) {
    const probe = spawnSync('ldd', [binary], { encoding: 'utf8', env })
    const text = `${probe.stdout || ''}${probe.stderr || ''}`
    for (const line of text.split('\n')) {
      const match = line.match(/^\s*(\S+)\s*=>\s*not found/) || line.match(/^\s*(\S+):\s*cannot open shared object file/)
      if (match) missing.add(match[1])
    }
  }
  return [...missing].sort()
}

function aptBaseArgs() {
  const codename = (() => {
    const release = fs.existsSync('/etc/os-release') ? fs.readFileSync('/etc/os-release', 'utf8') : ''
    const match = release.match(/^VERSION_CODENAME=(.+)$/m)
    return match ? match[1].trim().replace(/"/g, '') : ''
  })()
  const id = (() => {
    const release = fs.existsSync('/etc/os-release') ? fs.readFileSync('/etc/os-release', 'utf8') : ''
    const match = release.match(/^ID=(.+)$/m)
    return match ? match[1].trim().replace(/"/g, '') : ''
  })()
  const sources = id === 'debian'
    ? [`deb http://deb.debian.org/debian ${codename} main`, `deb http://security.debian.org/debian-security ${codename}-security main`]
    : [
        `deb http://archive.ubuntu.com/ubuntu ${codename} main universe`,
        `deb http://archive.ubuntu.com/ubuntu ${codename}-updates main universe`,
        `deb http://security.ubuntu.com/ubuntu ${codename}-security main universe`,
      ]
  return { codename, sources }
}

function aptRun(args, { cwd }) {
  const { sources } = aptBaseArgs()
  fs.mkdirSync(DEB_DIR, { recursive: true })
  fs.mkdirSync(path.join(APT_DIR, 'state', 'lists', 'partial'), { recursive: true })
  fs.mkdirSync(path.join(APT_DIR, 'cache', 'archives', 'partial'), { recursive: true })
  fs.mkdirSync(path.join(APT_DIR, 'empty'), { recursive: true })
  const sourcesFile = path.join(APT_DIR, 'sources.list')
  fs.writeFileSync(sourcesFile, `${sources.join('\n')}\n`)
  const options = [
    `-o`, `Dir::State=${path.join(APT_DIR, 'state')}`,
    `-o`, `Dir::Cache=${path.join(APT_DIR, 'cache')}`,
    `-o`, `Dir::Cache::archives=${DEB_DIR}`,
    `-o`, `Dir::Etc::sourcelist=${sourcesFile}`,
    `-o`, `Dir::Etc::sourceparts=${path.join(APT_DIR, 'empty')}`,
    `-o`, `APT::Get::List-Cleanup=0`,
    `-o`, `Debug::NoLocking=1`,
  ]
  return spawnSync('apt-get', [...options, ...args], { encoding: 'utf8', cwd, timeout: 240000 })
}

function downloadPackages(names) {
  const update = aptRun(['update'], { cwd: DEB_DIR })
  if (update.status !== 0) {
    return { ok: false, step: 'apt-get update', detail: `${update.stderr || update.stdout || 'kein Output'}`.trim().slice(-1200) }
  }
  const download = aptRun(['download', ...names], { cwd: DEB_DIR })
  if (download.status !== 0) {
    return { ok: false, step: `apt-get download ${names.join(' ')}`, detail: `${download.stderr || download.stdout || 'kein Output'}`.trim().slice(-1200) }
  }
  return { ok: true }
}

function extractDebs() {
  let debs = []
  // Sonde: fehlt das .deb-Verzeichnis, bleibt die Liste leer und meldet den Grund.
  try { debs = fs.readdirSync(DEB_DIR).filter((name) => name.endsWith('.deb')) } catch {}
  if (debs.length === 0) return { ok: false, detail: `keine .deb in ${DEB_DIR}` }
  fs.mkdirSync(LIB_ROOT, { recursive: true })
  for (const name of debs) {
    const file = path.join(DEB_DIR, name)
    const dpkg = spawnSync('dpkg-deb', ['-x', file, LIB_ROOT], { encoding: 'utf8' })
    if (dpkg.status === 0) continue
    // Rueckfallebene ohne dpkg-deb: ein .deb ist ein ar-Archiv mit data.tar.*.
    const unpack = spawnSync('bash', ['-c', `ar p "$1" data.tar.* | tar -x -C "$2"`, 'bash', file, LIB_ROOT], { encoding: 'utf8' })
    if (unpack.status !== 0) {
      return { ok: false, detail: `entpacken fehlgeschlagen: ${name} (${(dpkg.stderr || unpack.stderr || '').trim().slice(-300)})` }
    }
  }
  return { ok: true, debs }
}

// Alles, was der Start braucht, in einem Aufruf. Rueckgabe ist ein Bericht, kein
// geworfener Fehler: der Aufrufer soll entscheiden, was ein roter Lauf ist.
export function ensureBrowserLibs({ log = console.log } = {}) {
  const binaries = findBinaries()
  if (binaries.length === 0) {
    return {
      ok: false,
      message: `Kein Playwright-Chromium unter ${browsersRoot()}. Einmalig \`npx playwright install chromium\` ausfuehren — ohne Browser gibt es nichts zu reparieren.`,
    }
  }
  // Ohne `ldd` waere die Messung "keine fehlende Bibliothek" eine Luege: ein
  // fehlendes Werkzeug liefert keine Zeilen, und leer heisst hier gruen.
  if (spawnSync('ldd', ['--version'], { encoding: 'utf8' }).error) {
    return { ok: false, message: 'ldd fehlt (Paket libc-bin) — ohne Loader-Abfrage laesst sich nicht sagen, welche Bibliothek fehlt. Es wurde nichts entpackt.' }
  }
  applyBrowserLibs()
  // Einrichtung, nicht Test: hier wird `fonts.conf` geschrieben.
  const fonts = fontConfigFile()
  if (fonts) log(`[browser-libs] fonts.conf: ${fonts}`)
  const before = missingLibs(binaries)
  if (before.length === 0) {
    const dirs = browserLibDirs()
    return {
      ok: true, changed: false, binaries, missingBefore: [], missingAfter: [], debs: [],
      dirs,
      message: dirs.length > 0
        ? `bereits eingerichtet: ${dirs.join(path.delimiter)} (${binaries.length} Binaries, keine fehlende Bibliothek)`
        : `Systembibliotheken reichen (${binaries.length} Binaries, keine fehlende Bibliothek) — nichts zu entpacken`,
    }
  }
  log(`[browser-libs] ${before.length} fehlende Bibliotheken: ${before.join(', ')}`)

  for (const tool of ['apt-get', 'dpkg-deb']) {
    const probe = spawnSync(tool, ['--version'], { encoding: 'utf8' })
    if (probe.status !== 0) {
      return { ok: false, message: `${tool} fehlt — ohne Paketwerkzeug gibt es keinen Weg ohne root. Fehlend: ${before.join(', ')}` }
    }
  }

  const unresolved = before.filter((name) => !SONAME_PACKAGES[name])
  const rounds = 3
  let lastNames = [...new Set([...PACKAGES, ...before.map((name) => SONAME_PACKAGES[name]).filter(Boolean)])]
  let downloaded = []
  for (let round = 1; round <= rounds; round += 1) {
    const download = downloadPackages(lastNames)
    if (!download.ok) {
      return {
        ok: false,
        message: `Download fehlgeschlagen (${download.step}): ${download.detail} · Netz oder Paketquelle pruefen; nichts wurde installiert.`,
      }
    }
    const extract = extractDebs()
    if (!extract.ok) return { ok: false, message: extract.detail }
    downloaded = extract.debs
    applyBrowserLibs()
    const after = missingLibs(binaries)
    if (after.length === 0) {
      // Die Schrift-Konfiguration entsteht erst jetzt: beim Lauf oben gab es
      // `usr/share/fonts` noch nicht, also war `fonts.conf` nicht schreibbar.
      // Ohne diesen zweiten Aufruf stirbt der Renderer beim ersten Text.
      const fonts = fontConfigFile()
      if (fonts) log(`[browser-libs] fonts.conf: ${fonts}`)
      const dirs = browserLibDirs()
      return {
        ok: true, changed: true, binaries, missingBefore: before, missingAfter: [],
        debs: downloaded, dirs,
        message: `eingerichtet: ${dirs.join(path.delimiter)} · ${downloaded.length} Pakete entpackt`,
      }
    }
    const next = after.map((name) => SONAME_PACKAGES[name]).filter(Boolean)
    const unknown = after.filter((name) => !SONAME_PACKAGES[name])
    if (next.length === 0) {
      return {
        ok: false,
        message: `Nach ${downloaded.length} Paketen fehlen weiter: ${after.join(', ')}${unknown.length ? ` (kein Paket in SONAME_PACKAGES fuer: ${unknown.join(', ')})` : ''}. Eintrag in factory/tools/browser-libs.mjs ergaenzen.`,
      }
    }
    log(`[browser-libs] Runde ${round}: nach ${after.join(', ')} weiter`)
    lastNames = [...new Set(next)]
  }
  return { ok: false, message: `Nach ${rounds} Runden weiterhin fehlend: ${lastNames.join(', ')}${unresolved.length ? ` · ohne Paket: ${unresolved.join(', ')}` : ''}` }
}

if (scripted()) {
  const deep = process.argv.includes('--deep')
  // Zweiter Teil der Einrichtung: `gh` ohne root. Dieselbe Idempotenz.
  const gh = ensureGh()
  if (!gh.ok) console.error(`[gh-bin] ${gh.message}`)
  else console.log(`[gh-bin] ${gh.message}`)
  if (!gh.ok && !deep) process.exitCode = 1
  if (deep && !gh.ok) process.exit(1)
  if (deep) {
    // Die Tiefenabnahme prueft zusaetzlich, dass der Kopf wirklich startet.
    const report = ensureBrowserLibs()
    if (!report.ok) {
      console.error(`[browser-libs] ${report.message}`)
      process.exit(1)
    }
    console.log(`[browser-libs] ${report.message}`)
    const probe = spawnSync(report.binaries[0], ['--version'], { encoding: 'utf8', env: process.env, timeout: 30000 })
    if (probe.status !== 0) {
      console.error(`[browser-libs] Startprobe rot: ${report.binaries[0]} --version = ${probe.status} · ${(probe.stderr || '').trim()}`)
      process.exit(1)
    }
    console.log(`[browser-libs] Startprobe gruen: ${(probe.stdout || '').trim()} · FONTCONFIG_FILE=${process.env.FONTCONFIG_FILE || 'System'}`)
    process.exit(0)
  }
  const report = ensureBrowserLibs()
  if (!report.ok) {
    console.error(`[browser-libs] ${report.message}`)
    process.exit(1)
  }
  console.log(`[browser-libs] ${report.message}`)
  if (report.ok) {
    const loaded = new Set()
    for (const binary of report.binaries) {
      const probe = spawnSync('ldd', [binary], { encoding: 'utf8', env: process.env })
      for (const line of String(probe.stdout || '').split('\n')) {
        const match = line.match(/^\s*(\S+)\s*=>\s*(\/\S+)/)
        if (match && match[2].startsWith(LIB_ROOT)) loaded.add(path.basename(match[1]))
      }
    }
    if (loaded.size > 0) console.log(`[browser-libs] aus dem Baum geladen (${loaded.size}): ${[...loaded].sort().join(', ')}`)
    console.log(`[browser-libs] LD_LIBRARY_PATH=${process.env.LD_LIBRARY_PATH || ''}`)
    if (process.env.FONTCONFIG_FILE) console.log(`[browser-libs] FONTCONFIG_FILE=${process.env.FONTCONFIG_FILE}`)
  }
  process.exit(0)
}
