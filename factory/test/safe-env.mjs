// `safeEnv` ist eine Whitelist, keine Blacklist. Der Test prueft beide Seiten:
// was ein Kindprozess erbt und was nicht. Ein Test gegen eine Namensliste
// (KEY|TOKEN) waere wieder eine Blacklist und wuerde DATABASE_URL, FACTORY_*
// und *_PROXY durchlassen — genau der Fehler, der hier behoben wurde.
//
// Die zweite Haelfte prueft den Terminalpfad selbst: kein Benutzer-HOME, keine
// Git-Konfiguration aus dem Baum, keine Credentials. Der Textfilter in
// `hooks.mjs` ist der Guertel; die Wand ist die Umgebung des Kindes.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import { tmpdir } from 'node:os'
import path from 'node:path'

// `factory-tool.mjs` zieht die DB ueber den Import mit. Der Test arbeitet gegen
// eine eigene Datei, damit die Live-DB unberuehrt bleibt.
const TMP = mkdtempSync(path.join(tmpdir(), 'factory-safe-env-'))
process.env.FACTORY_DB = path.join(TMP, 'factory.db')
const { safeEnv, runTerminal } = await import('../lib/factory-tool.mjs')
const { closeDb } = await import('../lib/db.mjs')

// Windows legt diese Systemnamen beim Erzeugen eines Prozesses selbst an,
// unabhaengig vom uebergebenen `env` (gemessen: env -i und spawnSync mit nur
// PATH liefern dieselbe Liste). Sie tragen keinen Wert aus dem Elternprozess
// und sind deshalb keine Vererbung — der Test duldet sie nur dort.
const WINDOWS_SYSTEM = ['HOMEDRIVE', 'HOMEPATH', 'LOGONSERVER', 'SYSTEMDRIVE', 'USERDOMAIN', 'USERNAME', 'WINDIR']

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

// Erwartung: genau diese Namen und nichts weiter. Die Liste steht hier
// absichtlich als Literal, damit ein neuer Eintrag in `factory-tool.mjs` den
// Test rot macht statt still mitzufliegen. `HOME` und `USERPROFILE` stehen
// drin, weil das Kind sie bekommt — aber nur aus dem leeren Verzeichnis, nie
// aus dem Elternprozess.
const ERWARTET = [
  'COMSPEC', 'GIT_CONFIG_GLOBAL', 'GIT_CONFIG_NOSYSTEM', 'GIT_CONFIG_SYSTEM',
  'HOME', 'LANG', 'LC_ALL', 'LC_TIME', 'PATHEXT', 'PATH',
  'SYSTEMROOT', 'TEMP', 'TERM', 'TMP', 'USERPROFILE',
]

const quelle = {
  PATH: '/usr/bin:/bin',
  HOME: '/home/kind',
  USERPROFILE: 'C:/Users/kind',
  SYSTEMROOT: 'C:/Windows',
  COMSPEC: 'C:/Windows/system32/cmd.exe',
  PATHEXT: '.EXE;.CMD;.BAT',
  TEMP: '/tmp',
  TMP: '/tmp',
  LANG: 'de_DE.UTF-8',
  LC_ALL: 'de_DE.UTF-8',
  LC_TIME: 'C',
  TERM: 'xterm-256color',
  // Alles hierunter darf das Kind nie sehen.
  DATABASE_URL: 'postgres://user:secret@host/db',
  FACTORY_TOKEN: 'token',
  FACTORY_DB: 'factory.db',
  FACTORY_PROVIDER: 'nvidia',
  OPENAI_API_KEY: 'sk-test',
  NVIDIA_API_KEY: 'nvapi-test',
  AGNES_API_KEY: 'agnes-test',
  GITHUB_TOKEN: 'ghp-test',
  HTTPS_PROXY: 'http://proxy:3128',
  HTTP_PROXY: 'http://proxy:3128',
  SSH_AUTH_SOCK: '/tmp/agent.sock',
  GIT_ASKPASS: '/usr/bin/askpass',
  GIT_SSH_COMMAND: 'ssh -i /home/kind/.ssh/id_ed25519',
  RANDOM_THING: 'x',
}

const safe = safeEnv(quelle, { home: '/tmp/kind-home' })
const namen = Object.keys(safe).sort()
// Die Erwartung wird ebenfalls sortiert: `PATH` ist ein Praefix von `PATHEXT`
// und steht deshalb davor. Die Reihenfolge im Literal ist lesbar, nicht Sortierregel.
ok('safeenv.exact_whitelist', JSON.stringify(namen) === JSON.stringify([...ERWARTET].sort()), namen.join(','))
ok('safeenv.keeps_values', safe.PATH === '/usr/bin:/bin' && safe.LANG === 'de_DE.UTF-8' && safe.LC_TIME === 'C')
ok('safeenv.lc_prefix', namen.includes('LC_ALL') && namen.includes('LC_TIME'))

// Das HOME des Kindes ist das uebergebene, nicht das geerbte.
ok('safeenv.home_override', safe.HOME === '/tmp/kind-home' && safe.USERPROFILE === '/tmp/kind-home',
  `HOME=${safe.HOME} statt ${quelle.HOME}`)

const verboten = [
  'DATABASE_URL', 'FACTORY_TOKEN', 'FACTORY_DB', 'FACTORY_PROVIDER',
  'OPENAI_API_KEY', 'NVIDIA_API_KEY', 'AGNES_API_KEY', 'GITHUB_TOKEN',
  'HTTPS_PROXY', 'HTTP_PROXY', 'RANDOM_THING',
  'SSH_AUTH_SOCK', 'GIT_ASKPASS', 'GIT_SSH_COMMAND',
]
const leck = verboten.filter((name) => name in safe)
ok('safeenv.no_blacklist_leak', leck.length === 0, leck.join(',') || 'keine')

// Ein fehlender Wert erbt nicht: `undefined` ist kein leerer String. Ohne
// `home` gibt es kein HOME, und die drei Git-Namen bleiben gesetzt.
const mitLeer = safeEnv({ PATH: '/bin', DATABASE_URL: undefined })
ok('safeenv.skips_undefined',
  !('DATABASE_URL' in mitLeer) && !('HOME' in mitLeer) &&
  Object.keys(mitLeer).every((name) => name === 'PATH' || name.startsWith('GIT_CONFIG_')),
  Object.keys(mitLeer).join(','))

// Prozess-Ebene: der echte Prozess traegt Verbotenes, das Kind darf es nicht
// sehen. `node` wird ueber PATH gefunden — das beweist, dass PATH wirkt.
const vorher = { DATABASE_URL: process.env.DATABASE_URL, FACTORY_DB: process.env.FACTORY_DB }
process.env.DATABASE_URL = 'postgres://echt:geheim@host/db'
process.env.FACTORY_DB = 'factory/data/factory.db'
try {
  const kind = spawnSync(process.execPath, ['-e', 'process.stdout.write(JSON.stringify(process.env))'], {
    env: safeEnv(),
    encoding: 'utf8',
    timeout: 20000,
    windowsHide: true,
  })
  let gesehen = {}
  // Testaufbau: Fehler absichtlich ignoriert
  try { gesehen = JSON.parse(kind.stdout || '{}') } catch {}
  ok('safeenv.child_runs', kind.status === 0, `status=${kind.status} ${String(kind.stderr || '').slice(0, 120)}`)
  ok('safeenv.child_has_path', Boolean(gesehen.PATH), String(gesehen.PATH || '').slice(0, 60))
  ok('safeenv.child_no_database_url', !('DATABASE_URL' in gesehen), String(gesehen.DATABASE_URL || 'fehlt'))
  ok('safeenv.child_no_factory_db', !('FACTORY_DB' in gesehen), String(gesehen.FACTORY_DB || 'fehlt'))
  // Praefixe zaehlen wie in der Whitelist selbst: `LC_` ist eine Regel, kein
  // Einzelname. Git setzt in seiner Umgebung `LC_CTYPE`; ein Test, der nur
  // Literale kennt, wird dort rot, obwohl nichts durchgelassen wurde, was die
  // Whitelist verbietet.
  const fremd = Object.keys(gesehen).filter((name) => !ERWARTET.includes(name) &&
    !name.startsWith('LC_') &&
    !(process.platform === 'win32' && WINDOWS_SYSTEM.includes(name)))
  ok('safeenv.child_only_whitelist', fremd.length === 0, fremd.join(',') || 'nur Whitelist')
} finally {
  if (vorher.DATABASE_URL === undefined) delete process.env.DATABASE_URL
  else process.env.DATABASE_URL = vorher.DATABASE_URL
  if (vorher.FACTORY_DB === undefined) delete process.env.FACTORY_DB
  else process.env.FACTORY_DB = vorher.FACTORY_DB
}

// Der Terminalpfad selbst: `safeEnv()` wird ohne Argument benutzt, also muss
// die Funktion auch mit dem echten Prozess umgehen koennen.
ok('safeenv.default_source', typeof safeEnv() === 'object' && Boolean(safeEnv().PATH),
  Object.keys(safeEnv()).length ? `${Object.keys(safeEnv()).length} Namen` : 'leer')

// --- Die Wand: der Kindprozess sieht kein Benutzer-HOME ----------------------
const USER_HOME = process.env.HOME || ''
const probeFile = path.join(TMP, 'env-probe.mjs')
writeFileSync(probeFile, [
  'import { readdirSync } from "node:fs"',
  'process.stdout.write(JSON.stringify({',
  '  home: process.env.HOME, userprofile: process.env.USERPROFILE,',
  '  files: process.env.HOME ? readdirSync(process.env.HOME) : null,',
  '  gitGlobal: process.env.GIT_CONFIG_GLOBAL, gitSystem: process.env.GIT_CONFIG_SYSTEM,',
  '  nosystem: process.env.GIT_CONFIG_NOSYSTEM, ssh: process.env.SSH_AUTH_SOCK,',
  '  askpass: process.env.GIT_ASKPASS, sshCommand: process.env.GIT_SSH_COMMAND,',
  '}))',
].join('\n'))

const probe = await runTerminal('node env-probe.mjs', TMP)
let gesehen = {}
// Testaufbau: ein kaputter Kindoutput ist ein roter Fall, keine Ausnahme.
try { gesehen = JSON.parse(probe.stdout || '{}') } catch {}
const eigenesHome = Boolean(gesehen.home) && gesehen.home !== USER_HOME &&
  !(USER_HOME && `${gesehen.home}/`.startsWith(`${USER_HOME}/`))
ok('terminal.env_no_user_home',
  probe.exit === 0 && eigenesHome && gesehen.userprofile === gesehen.home &&
  Array.isArray(gesehen.files) && gesehen.files.length === 0 && !existsSync(gesehen.home),
  `HOME=${gesehen.home || 'fehlt'} · Benutzer-HOME=${USER_HOME || 'fehlt'} · ${(gesehen.files || []).length} Dateien · danach ${gesehen.home && existsSync(gesehen.home) ? 'noch da' : 'entfernt'}`)

// Eine echte `~/.gitconfig` im Elternprozess darf im Kind nicht ankommen. Der
// Marker steht in einer temporaeren HOME des Tests, nicht im echten `~`.
const fakeHome = mkdtempSync(path.join(tmpdir(), 'factory-user-home-'))
writeFileSync(path.join(fakeHome, '.gitconfig'), '[user]\n\temail = marker@example.invalid\n[credential]\n\thelper = store\n')
const homeVorher = process.env.HOME
process.env.HOME = fakeHome
let gitProbe
try {
  gitProbe = await runTerminal('git config --global --list', TMP)
} finally {
  if (homeVorher === undefined) delete process.env.HOME
  else process.env.HOME = homeVorher
}
const gitText = `${gitProbe.stdout}${gitProbe.stderr}`
// `git config --global --list` gegen `/dev/null` ist leer und Exit 0. Ein
// Treffer — Marker oder Helper — waere die echte `~/.gitconfig` des Nutzers.
ok('terminal.git_config_global_empty',
  gitText.trim() === '' && !gitText.includes('marker@example.invalid') && !gitText.includes('helper'),
  `exit=${gitProbe.exit} · ${gitText.trim().slice(0, 90) || 'keine Ausgabe'}`)

// Ein Push gegen ein Ziel, das Basic-Auth verlangt, kann nicht gelingen: das
// Kind hat keinen Credential-Helper, keine SSH-Agent-Sockel und kein HOME mit
// Key. Kein Filtertext, sondern die Umgebung. Der Server ist lokal, damit der
// Fall ohne Netz reproduzierbar bleibt.
mkdirSync(path.join(TMP, 'push'), { recursive: true })
const deny = http.createServer((request, response) => {
  response.writeHead(401, { 'WWW-Authenticate': 'Basic realm="factory"' })
  response.end('nein')
})
await new Promise((resolve) => deny.listen(0, '127.0.0.1', resolve))
let push
try {
  const port = deny.address().port
  push = await runTerminal(
    `git init -q -b main repo && git -C repo -c user.email=a@b -c user.name=t commit --allow-empty -q -m x && git -C repo push http://127.0.0.1:${port}/repo.git main`,
    path.join(TMP, 'push'))
} finally {
  await new Promise((resolve) => deny.close(resolve))
}
const pushText = `${push.stdout}${push.stderr}`
ok('terminal.push_has_no_credentials',
  push.exit !== 0 && /could not read Username|Authentication failed|terminal prompts disabled|401/i.test(pushText),
  `exit=${push.exit} · ${pushText.trim().split('\n').slice(-1)[0].slice(0, 110) || 'keine Ausgabe'}`)

// Die Wand darf den Alltag nicht mitnehmen.
mkdirSync(path.join(TMP, 'daily'), { recursive: true })
await runTerminal('git init -q statusrepo', path.join(TMP, 'daily'))
const plainNode = await runTerminal('node -e "console.log(1)"', TMP)
const gitStatus = await runTerminal('git -C statusrepo status --short', path.join(TMP, 'daily'))
ok('terminal.normal_command_still_works',
  plainNode.exit === 0 && plainNode.stdout.trim() === '1' && gitStatus.exit === 0,
  `node exit=${plainNode.exit} "${plainNode.stdout.trim()}" · git status exit=${gitStatus.exit}`)

// Erst die DB schliessen, dann raeumen: ein offenes SQLite-Handle haelt die
// Datei auf Windows fest (EPERM).
try { closeDb() } catch {}
// Testaufbau: Fehler absichtlich ignoriert
try { rmSync(TMP, { recursive: true, force: true }) } catch {}
// Testaufbau: die temporaere Benutzer-HOME gehoert dem Test, nicht dem System.
try { rmSync(fakeHome, { recursive: true, force: true }) } catch {}

if (failed) {
  console.log(`${failed} Pruefung(en) rot — die Umgebung des Terminalkindes ist offen.`)
  process.exit(1)
}
console.log('Safe-Env-Pruefungen gruen (nur Whitelist, leeres HOME, keine Git-Konfiguration, kein Credential im Kind).')
