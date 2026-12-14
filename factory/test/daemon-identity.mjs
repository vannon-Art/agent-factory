// Der Waechter muss selbst beweisbar sein. `daemon-identity.mjs` entscheidet,
// ob ein Test gegen den eigenen Daemon laeuft oder gegen einen fremden; ohne
// eigene Pruefungen ist diese Entscheidung eine Behauptung. Geprueft werden die
// fuenf Lagen, die im Betrieb vorkommen: Port frei, Port belegt, eigener
// Daemon, fremder Daemon, kein Daemon.
import http from 'node:http'
import { assureOwnDaemon, describeHealth, healthOf, portHold } from './lib/daemon-identity.mjs'

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

const listen = (server) => new Promise((resolve) => {
  server.once('error', (error) => resolve({ ok: false, error }))
  server.listen(0, '127.0.0.1', () => resolve({ ok: true, port: server.address().port }))
})
const close = (server) => new Promise((resolve) => server.close(() => resolve()))

// Ein freier Port: einmal binden, Port merken, schliessen. Die kurze Luecke
// zwischen Schliessen und Pruefen ist der einzige Fall, den der Test nicht
// kontrolliert; er wuerde als "belegt" auffallen und nicht als falsches Gruen.
const probe = http.createServer(() => {})
const bound = await listen(probe)
const port = bound.port
await close(probe)

const free = await portHold(port)
ok('identity.port_free', free === null, `${port} frei`)

const open = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'application/json' })
  // Der Port steht in der Antwort, wie bei `/api/health` des Daemons: die
  // Identitaet ist PID plus Port plus DB, nicht die PID allein.
  res.end(JSON.stringify({ ok: true, pid: process.pid, port: open.address().port, db: 'identity.db' }))
})
const opened = await listen(open)
const taken = await portHold(opened.port)
ok('identity.port_taken', typeof taken === 'string' && taken.includes('EADDRINUSE'), `${taken}`)

const base = `http://127.0.0.1:${opened.port}`
const health = await healthOf(base)
ok('identity.health_read', health.pid === process.pid && health.port === opened.port, describeHealth(health))

const own = await assureOwnDaemon(base, process.pid)
ok('identity.own_daemon', own.ok === true && own.health?.pid === process.pid, describeHealth(own.health))

// Ein fremder Prozess antwortet mit einer anderen PID: das ist kein
// Umgebungsfall, sondern ein Test, der nicht gegen die eigene DB laeuft.
const foreign = await assureOwnDaemon(base, process.pid + 1)
ok('identity.foreign_named',
  foreign.ok === false && foreign.foreign === true &&
    foreign.reason.includes(`Port ${opened.port}`) && foreign.reason.includes(`PID ${process.pid + 1}`) &&
    /fremden Daemon/.test(foreign.reason),
  foreign.reason)

await close(open)
const gone = await assureOwnDaemon(base, process.pid)
ok('identity.silent_daemon',
  gone.ok === false && gone.foreign === false && /antwortet nicht/.test(gone.reason),
  gone.reason)

if (failed) {
  console.error(`${failed} Daemon-Identitaets-Pruefung(en) rot`)
  process.exit(1)
}
console.log('Daemon-Identitaet: eigener Prozess erkannt, fremder benannt')
