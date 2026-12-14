// `gh` ohne root: offizielles Release-Tarball nach `~/.local/bin`.
//
// Warum: `release.branch_binding` prueft, dass die Freigabe eines PR an einem
// gewechselten Branch blockt. Fehlt `gh`, kommt die Pruefung nie an diese
// Stelle — die Suite scheitert vorher mit "GitHub CLI (gh) ist nicht
// installiert" und das Ergebnis wird als Umgebungsluecke entschuldigt. Eine
// entschuldigte Pruefung ist keine gemessene Pruefung.
//
// Kein root, kein `apt`: Download aus den GitHub-Releases, entpackt in ein
// Verzeichnis im Benutzerhome. Idempotent: laeuft `gh --version`, passiert
// nichts und es geht nichts ins Netz.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
// Kein eigener Einstieg: die Einrichtung laeuft ueber `npm run test:ui:libs`,

// Ablage wie bei jedem anderen Handwerkszeug im Home: `~/.local/bin`.
export const GH_DIR = String(process.env.FACTORY_GH_DIR || '').trim()
  ? path.resolve(String(process.env.FACTORY_GH_DIR).trim())
  : path.join(os.homedir(), '.local', 'bin')
export const GH_BIN = path.join(GH_DIR, 'gh')

// Eine feste Version als Rueckfallebene, wenn die Release-Abfrage nicht
// antwortet. Kein "latest" aus dem Bauch: die Zahl steht hier und im Bericht.
const PINNED_VERSION = '2.83.0'
const API = 'https://api.github.com/repos/cli/cli/releases/latest'

const archName = () => (process.arch === 'arm64' ? 'arm64' : process.arch === 'x64' ? 'amd64' : '')
const platformName = () => (process.platform === 'linux' ? 'linux' : process.platform === 'darwin' ? 'macOS' : '')

function curl(args, { timeout = 240000 } = {}) {
  return spawnSync('curl', ['-fsSL', '--max-time', '120', ...args], { encoding: 'utf8', timeout })
}

export function ghVersion(env = process.env) {
  const probe = spawnSync('gh', ['--version'], { encoding: 'utf8', env })
  if (probe.status !== 0) return null
  return String(probe.stdout || '').split('\n')[0].trim() || null
}

// Der Testprozess erbt PATH. Liegt `gh` im Home-Verzeichnis und PATH kennt es
// nicht, ist die Sonde falsch-negativ — also wird der Pfad vorn angehaengt.
export function applyGhPath() {
  if (!fs.existsSync(GH_BIN)) return false
  const parts = String(process.env.PATH || '').split(path.delimiter).filter(Boolean)
  if (parts.includes(GH_DIR)) return true
  process.env.PATH = [GH_DIR, ...parts].join(path.delimiter)
  return true
}

function latestTag() {
  const response = curl(['-H', 'Accept: application/vnd.github+json', API])
  if (response.status !== 0) return { tag: null, detail: (response.stderr || '').trim().slice(-300) }
  try {
    const body = JSON.parse(response.stdout || '{}')
    const tag = String(body.tag_name || '').replace(/^v/, '')
    if (/^\d+\.\d+\.\d+/.test(tag)) return { tag, detail: 'API' }
  // Sonde: eine API-Antwort ohne tag_name ist ein Befund, kein Absturz.
  } catch {}
  return { tag: null, detail: 'API-Antwort ohne tag_name' }
}

export function ensureGh({ log = console.log } = {}) {
  applyGhPath()
  const current = ghVersion()
  if (current) return { ok: true, changed: false, version: current, message: `bereits vorhanden: ${current}` }
  if (spawnSync('curl', ['--version'], { encoding: 'utf8' }).status !== 0) {
    return { ok: false, message: 'curl fehlt — ohne Download-Werkzeug gibt es keinen Weg ohne root.' }
  }
  if (spawnSync('tar', ['--version'], { encoding: 'utf8' }).status !== 0) {
    return { ok: false, message: 'tar fehlt — das Release-Tarball laesst sich nicht entpacken.' }
  }
  const osName = platformName()
  const arch = archName()
  if (!osName || !arch) {
    return { ok: false, message: `kein offizielles gh-Release fuer ${process.platform}/${process.arch}.` }
  }

  const latest = latestTag()
  const version = latest.tag || PINNED_VERSION
  if (!latest.tag) log(`[gh-bin] Release-Abfrage ohne Ergebnis (${latest.detail}) — feste Version ${PINNED_VERSION}`)
  const asset = `gh_${version}_${osName}_${arch}.tar.gz`
  const url = `https://github.com/cli/cli/releases/download/v${version}/${asset}`
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gh-bin-'))
  try {
    const tarball = path.join(tmp, asset)
    const download = curl(['-o', tarball, url])
    if (download.status !== 0) {
      return { ok: false, message: `Download fehlgeschlagen (${url}): ${(download.stderr || '').trim().slice(-300) || `Exit ${download.status}`} · Netz pruefen; nichts wurde installiert.` }
    }
    const unpack = spawnSync('tar', ['-xzf', tarball, '-C', tmp], { encoding: 'utf8', timeout: 120000 })
    if (unpack.status !== 0) {
      return { ok: false, message: `Entpacken fehlgeschlagen (${asset}): ${(unpack.stderr || '').trim().slice(-300)}` }
    }
    const found = path.join(tmp, `gh_${version}_${osName}_${arch}`, 'bin', 'gh')
    if (!fs.existsSync(found)) {
      return { ok: false, message: `Tarball ${asset} enthaelt kein bin/gh (erwartet: ${found}).` }
    }
    fs.mkdirSync(GH_DIR, { recursive: true })
    fs.copyFileSync(found, GH_BIN)
    fs.chmodSync(GH_BIN, 0o755)
    applyGhPath()
    const installed = ghVersion()
    if (!installed) {
      return { ok: false, message: `${GH_BIN} wurde abgelegt, startet aber nicht (\`gh --version\` Exit != 0).` }
    }
    return { ok: true, changed: true, version: installed, message: `eingerichtet: ${GH_BIN} (${installed})` }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}

