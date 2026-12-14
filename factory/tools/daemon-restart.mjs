// Neustart des Daemons auf dem geholten `origin/main`, ohne den Hauptbaum
// anzufassen.
//
// Vorher war das Handarbeit: eigenes `git worktree add`, `pid.json` putzen,
// Prozess mit gesetzten Umgebungsvariablen losgeloest starten, dann von Hand
// gegen `/api/health` und `/api/status` pruefen. Jeder Schritt ist eine
// Gelegenheit, den falschen Baum oder die falsche Datenbank zu treffen. Dieses
// Skript macht genau diese Kette reproduzierbar:
//
//   1. Ein laufender Lauf wird nicht abgeschossen. Laufen Missionen, endet der
//      Befehl mit Exit 2 und nennt sie.
//   2. Der Arbeitsbaum liegt unter dem System-Temp, nicht im Projekt. Er wird
//      auf den Commit gestellt, den `origin/main` gerade nennt.
//   3. Der Daemon bindet 127.0.0.1:<port>, benutzt die bestehende
//      `factory/data/factory.db` und schreibt sein Log nach `artifacts/`.
//   4. Der Prozess ist losgeloest: er ueberlebt das Ende dieses Aufrufs.
//   5. Belegt wird mit Antworten, nicht mit Absichten: `/api/health` und
//      `/api/status` muessen antworten, PID und Commit werden daneben gedruckt.
//
// Aufruf: `npm run daemon:restart`. Optionen: `--port 7717`, `--ref origin/main`,
// `--worktree <pfad>`, `--timeout 180`, `--no-fetch`, `--force`.
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const args = process.argv.slice(2)
const option = (name, fallback) => {
  const index = args.indexOf(name)
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback
}
const flag = (name) => args.includes(name)

const PORT = Number(option('--port', '7717'))
const REF = option('--ref', 'origin/main')
const TIMEOUT_S = Number(option('--timeout', '180'))
const BASE = `http://127.0.0.1:${PORT}`
const DATA_DIR = path.join(ROOT, 'factory', 'data')
const DB_FILE = path.join(DATA_DIR, 'factory.db')
const PID_FILE = path.join(DATA_DIR, 'pid.json')
const ARTIFACTS = path.join(ROOT, 'artifacts')

const info = (line) => console.log(`[daemon:restart] ${line}`)
const fail = (line, code = 1) => {
  console.error(`[daemon:restart] ${line}`)
  process.exit(code)
}
const git = (cwd, ...argv) => {
  const result = spawnSync('git', argv, { cwd, encoding: 'utf8' })
  if (result.status !== 0) fail(`git ${argv.join(' ')}: ${String(result.stderr || '').trim()}`)
  return result.stdout.trim()
}
// Eine Sonde, zwei Ausgaenge. Ein Netzfehler waehrend des Starts ist normal und
// darf keinen Abbruch ausloesen; nur eine Antwort zaehlt.
const probe = async (route, timeoutMs = 2500) => {
  try {
    const response = await fetch(`${BASE}${route}`, { signal: AbortSignal.timeout(timeoutMs) })
    const body = await response.json().catch(() => null)
    return { ok: response.ok, status: response.status, body }
  } catch (error) {
    return { ok: false, status: 0, body: null, error: error.message }
  }
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) fail(`Port unbrauchbar: ${option('--port', '7717')}`)
if (!fs.existsSync(DB_FILE)) fail(`Datenbank fehlt: ${DB_FILE}. Dieses Skript setzt einen bestehenden Bestand voraus.`)

// --- 1. Laeuft schon einer? Dann nur, wenn er uns gehoert und nichts arbeitet.
const running = await probe('/api/health')
let oldPid = null
if (running.ok && running.body?.pid) {
  oldPid = running.body.pid
  // Die PID-Datei daneben ist der Ausweis. Stimmt sie nicht ueberein, lauscht
  // hier ein fremder Prozess, und der bleibt unangetastet.
  let record = null
  try {
    record = fs.existsSync(PID_FILE) ? JSON.parse(fs.readFileSync(PID_FILE, 'utf8')) : null
  } catch {
    // Eine unlesbare pid.json ist kein Ausweis. Sie zaehlt als fremd.
  }
  const ours = record && Number(record.pid) === oldPid && Number(record.port) === PORT
  if (!ours && !flag('--force')) {
    fail(`Auf ${PORT} laeuft ein fremder Prozess (pid ${oldPid}); ${PID_FILE} nennt ${record ? record.pid : 'niemanden'}. Ich fasse ihn nicht an. Mit --force uebernehmen.`)
  }
  const status = await probe('/api/status')
  const active = Number(status.body?.missions?.running ?? 0)
  if (active > 0 && !flag('--force')) {
    fail(`Ein Lauf ist aktiv: ${active} laufende Missionen. Nichts beendet. Erst abschliessen, dann neu starten (oder --force).`, 2)
  }
  info(`beende Daemon pid ${oldPid} auf ${PORT}`)
  try {
    process.kill(oldPid, 'SIGTERM')
  } catch (error) {
    fail(`pid ${oldPid} laesst sich nicht beenden: ${error.message}`)
  }
  let gone = false
  for (let i = 0; i < 40; i += 1) {
    await sleep(250)
    if (!(await probe('/api/health', 800)).ok) { gone = true; break }
  }
  if (!gone) {
    process.kill(oldPid, 'SIGKILL')
    await sleep(500)
    if ((await probe('/api/health', 800)).ok) fail(`pid ${oldPid} haelt ${PORT} weiter.`)
  }
} else {
  info(`kein Listener auf ${PORT}`)
}
// Eine pid.json ohne Prozess dahinter ist kein Zustand, sondern Rest. Sie
// wuerde den naechsten Start als fremd erscheinen lassen.
if (fs.existsSync(PID_FILE)) {
  fs.rmSync(PID_FILE, { force: true })
  info('verwaiste pid.json entfernt')
}

// --- 2. Commit holen: aus dem Netz, nicht aus dem Gedaechtnis.
if (!flag('--no-fetch')) {
  info(`git fetch origin`)
  git(ROOT, 'fetch', 'origin')
}
const commit = git(ROOT, 'rev-parse', REF)
const short = git(ROOT, 'rev-parse', '--short=7', REF)
info(`Ziel ${REF} = ${commit}`)

// --- 3. Arbeitsbaum. Existiert er fuer diesen Commit, wird er wiederverwendet:
// ein zweiter Baum auf denselben Stand ist nur ein zweiter Ort fuer denselben
// Fehler.
const WORKTREE = path.resolve(option('--worktree', path.join(os.tmpdir(), `af-main-${short}`)))
if (fs.existsSync(path.join(WORKTREE, '.git'))) {
  const current = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: WORKTREE, encoding: 'utf8' })
  if (current.status !== 0) fail(`${WORKTREE} ist kein Git-Arbeitsbaum. Pfad raeumen oder --worktree setzen.`)
  if (current.stdout.trim() !== commit) {
    info(`Arbeitsbaum auf ${commit.slice(0, 7)} stellen`)
    git(WORKTREE, 'checkout', '--detach', commit)
  } else {
    info(`Arbeitsbaum wiederverwendet: ${WORKTREE}`)
  }
} else {
  info(`Arbeitsbaum anlegen: ${WORKTREE}`)
  const added = spawnSync('git', ['worktree', 'add', '--detach', WORKTREE, commit], { cwd: ROOT, encoding: 'utf8' })
  if (added.status !== 0) fail(`git worktree add: ${String(added.stderr || '').trim()}`)
}
const running_commit = git(WORKTREE, 'rev-parse', 'HEAD')
if (running_commit !== commit) fail(`Arbeitsbaum steht auf ${running_commit}, erwartet ${commit}.`)

// --- 4. Start. Losgeloest, mit eigenem Log, auf der bestehenden Datenbank.
fs.mkdirSync(ARTIFACTS, { recursive: true })
const LOG = path.join(ARTIFACTS, `daemon-${PORT}-${short}.log`)
const logFd = fs.openSync(LOG, 'a')
const child = spawn(process.execPath, [path.join(WORKTREE, 'factory', 'server.mjs')], {
  cwd: WORKTREE,
  detached: true,
  windowsHide: true,
  stdio: ['ignore', logFd, logFd],
  env: {
    ...process.env,
    FACTORY_PORT: String(PORT),
    FACTORY_HOST: '127.0.0.1',
    FACTORY_MODE: 'development',
    // Absolut gesetzt: der Prozess laeuft in einem anderen Baum und darf die
    // Daten nicht dort anlegen. Eine zweite Datenbank waere ein zweiter Zustand.
    FACTORY_DB: DB_FILE,
    FACTORY_DATA_DIR: DATA_DIR,
  },
})
child.unref()
fs.closeSync(logFd)
info(`gestartet: pid ${child.pid}, Log ${path.relative(ROOT, LOG)}`)

// --- 5. Belegen. Health heisst bereit; Status heisst, was laeuft.
let health = null
for (let i = 0; i < TIMEOUT_S * 4; i += 1) {
  health = await probe('/api/health')
  if (health.ok) break
  await sleep(250)
}
if (!health?.ok) {
  const tail = fs.readFileSync(LOG, 'utf8').split('\n').slice(-20).join('\n')
  console.error(tail)
  fail(`/api/health antwortet nach ${TIMEOUT_S} s nicht. Log: ${LOG}`)
}
const status = await probe('/api/status')
if (!status.ok) fail(`/api/status antwortet nicht (${status.status || status.error}).`)
if (Number(health.body?.pid) !== child.pid) {
  fail(`/api/health nennt pid ${health.body?.pid}, gestartet wurde ${child.pid}. Ein zweiter Listener auf ${PORT}.`)
}

console.log(JSON.stringify({
  commit: running_commit,
  ref: REF,
  pid: health.body.pid,
  port: PORT,
  node: process.version,
  db: health.body.db,
  worktree: WORKTREE,
  log: path.relative(ROOT, LOG),
  status: {
    heartbeatAgeMs: status.body.heartbeatAgeMs,
    run: status.body.run,
    // Nur die Zaehler. Die volle Missionsliste macht aus einer Startmeldung
    // drei Bildschirme Zieltext und begraebt die Zeile, um die es geht.
    missions: {
      running: status.body.missions?.running ?? 0,
      blocked: status.body.missions?.blocked ?? 0,
      complete: status.body.missions?.complete ?? 0,
      current: status.body.missions?.current?.id ?? null,
    },
  },
}, null, 2))
