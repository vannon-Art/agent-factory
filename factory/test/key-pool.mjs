// Key-Pool: providerweiter Cap (10), add/remove einzelner Overlay-Keys und die
// Trennung von Overlay-Liste und effektiver Prozesssicht. Der Test laeuft auf
// einem isolierten Server mit eigenem DATA_DIR; echte Projekt-Keys bleiben
// unangetastet, es werden keine Jobs gestartet.
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'

const dir = mkdtempSync(join(tmpdir(), 'factory-keys-'))
const port = 7931
const proc = spawn(process.execPath, ['factory/server.mjs'], {
  env: {
    ...process.env,
    FACTORY_PORT: String(port),
    FACTORY_HOST: '127.0.0.1',
    FACTORY_DATA_DIR: dir,
    FACTORY_DB: join(dir, 'factory.db'),
    FACTORY_WORKERS: '1',
    MISTRAL_API_KEY: '',
    AGNES_API_KEY: '',
    AGNES_API_KEY_2: '',
  },
  stdio: 'ignore',
})
const base = `http://127.0.0.1:${port}`
const post = (path, body) => fetch(base + path, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Origin: base },
  body: JSON.stringify(body),
})
const get = async (path) => (await fetch(base + path)).json()
const keyOf = (cfg, name) => (cfg.keys || []).find((entry) => entry.name === name) || {}

async function ready() {
  for (let i = 0; i < 100; i += 1) {
    try {
      if ((await fetch(`${base}/api/status`)).ok) return
    // Testaufbau: Fehler absichtlich ignoriert
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw new Error('Server nicht bereit')
}

try {
  await ready()

  // 1) Ein Slot: zehn Keys, elfter 409, Komma 400, remove/add.
  for (let i = 1; i <= 10; i += 1) {
    const res = await post('/api/config/key/add', { name: 'MISTRAL_API_KEY', value: `mistral-test-${String(i).padStart(4, '0')}` })
    assert.equal(res.status, 200, `add ${i}`)
  }
  assert.equal((await post('/api/config/key/add', { name: 'MISTRAL_API_KEY', value: 'mistral-test-0011' })).status, 409, 'elfter Key')
  assert.equal((await post('/api/config/key/add', { name: 'MISTRAL_API_KEY', value: 'a,b' })).status, 400, 'Komma im Feld')
  assert.equal((await post('/api/config/key/remove', { name: 'MISTRAL_API_KEY', index: 0 })).status, 200, 'remove')
  assert.equal((await post('/api/config/key/add', { name: 'MISTRAL_API_KEY', value: 'mistral-test-0012' })).status, 200, 'add nach remove')

  // 2) Overlay-Chips bleiben sichtbar, auch wenn eine leere Prozessvariable
  //    die effektive Sicht blockiert. Genau diese Trennung verhindert, dass
  //    die UI fremde Shell-Keys als Overlay ausgibt.
  const cfg = await get('/api/config')
  const mistral = keyOf(cfg, 'MISTRAL_API_KEY')
  assert.equal(mistral.overlayCount, 10, 'Overlay-Count 10')
  assert.equal(mistral.count, 0, 'effektive Sicht bleibt durch leeren Prozesswert blockiert')

  // 3) Zwei Slots: 5 + 5 = 10, elfter 409, saveKey-Cap, remove/add.
  for (let i = 1; i <= 5; i += 1) {
    const res = await post('/api/config/key/add', { name: 'AGNES_API_KEY', value: `agnes-test-${String(i).padStart(4, '0')}` })
    assert.equal(res.status, 200, `agnes add ${i}`)
  }
  for (let i = 1; i <= 5; i += 1) {
    const res = await post('/api/config/key/add', { name: 'AGNES_API_KEY_2', value: `agnes-two-${String(i).padStart(4, '0')}` })
    assert.equal(res.status, 200, `agnes slot2 add ${i}`)
  }
  assert.equal((await post('/api/config/key/add', { name: 'AGNES_API_KEY_2', value: 'agnes-test-0011' })).status, 409, 'agnes elfter')
  assert.equal((await post('/api/config/key', { name: 'AGNES_API_KEY_2', value: 'a,b,c,d,e,f,g' })).status, 409, 'saveKey cap')
  assert.equal((await post('/api/config/key/remove', { name: 'AGNES_API_KEY', index: 0 })).status, 200, 'agnes remove')
  assert.equal((await post('/api/config/key/add', { name: 'AGNES_API_KEY', value: 'agnes-test-0013' })).status, 200, 'agnes add nach remove')

  const after = await get('/api/config')
  assert.equal(keyOf(after, 'AGNES_API_KEY').overlayCount, 5, 'agnes overlay 5')
  assert.equal(keyOf(after, 'AGNES_API_KEY_2').overlayCount, 5, 'agnes slot2 overlay 5')

  // 4) Slot leeren schreibt eine leere Overlay-Zeile, statt sie zu entfernen:
  //    ein Projekt-Key darf dadurch nicht wieder auftauchen.
  const cleared = await fetch(`${base}/api/config/key/AGNES_API_KEY`, { method: 'DELETE' })
  assert.equal(cleared.status, 200, 'clear slot')
  const clearedCfg = await get('/api/config')
  assert.equal(keyOf(clearedCfg, 'AGNES_API_KEY').overlayCount, 0, 'overlay leer')
  assert.equal(keyOf(clearedCfg, 'AGNES_API_KEY_2').overlayCount, 5, 'anderer Slot unberuehrt')
  console.log('key-pool: ok')
} finally {
  proc.kill('SIGTERM')
  await new Promise((resolve) => {
    if (proc.exitCode !== null) return resolve()
    proc.once('exit', resolve)
    setTimeout(resolve, 2000)
  })
  // Windows haelt die SQLite-Datei kurz nach dem Exit noch; Aufraeumen ist
  // best effort und kein Testergebnis.
  try { rmSync(dir, { recursive: true, force: true }) } catch {}
}
