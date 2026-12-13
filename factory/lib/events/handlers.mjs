// Die Handler der Outbox. Ein Wake-Pfad, kein zweiter daneben:
//
// - `job.end` weckt den wartenden Parent, sobald das Kind terminal ist. Der
//   fruehere Fast Path in `runJob` ist entfallen; der Heartbeat taktet nicht
//   mehr jeden wartenden Manager, sondern stellt nur noch diese Outbox zu.
// - `manager.wait` deckt das Rennen ab: der Manager geht erst nach dem Ende
//   des letzten Kindes in `waiting`. Der Handler sieht den persistierten
//   Zustand und weckt nur, wenn kein aktives Kind mehr da ist.
// - `daemon.recover` zaehlt nach einem Neustart, was tatsaechlich noch laeuft.
//   Es schreibt keinen Job-Zustand; das ist B6 (Reconciliation).
//
// Jeder Handler ist idempotent: `wakeParent` ist ein CAS auf `waiting`.
// Der Dispatcher garantiert mindestens einmal; `dedupe_key` und der CAS
// verhindern die zweite Wirkung.
//
// Board-Pings haben absichtlich keinen Handler: sie werden ueber den
// Activity-Cursor zugestellt (siehe manager.drainBoardWakes). Zwei Wege fuer
// dieselbe Zustellung waeren genau die parallele Wahrheit, die der Plan
// verbietet. Sie werden vom Dispatcher als `ignored` geschlossen.
//
// Die Forum-Chronik haengt als zweiter Handler an denselben Ereignissen. Sie
// liest nur und schreibt hoechstens einen Post je Ereignis; fehlt die
// Datenlage, entsteht keiner. Der eine Schreibpfad liegt in
// `lib/forum/scribe.mjs`.
import { all, get } from '../db.mjs'
import { trace } from '../trace.mjs'
import { wakeParent } from '../orchestrator/manager.mjs'
import { registerHandler } from './dispatcher.mjs'
import { registerForumHandlers } from '../forum/scribe.mjs'

// Ein Wake zaehlt nur, wenn er wirklich `resume` ausgeloest hat. Der Zaehler
// gehoert dem Aufrufer (Heartbeat) und ist kein zweiter Zustand: er landet nur
// in der Heartbeat-Info.
async function wakeOnce(jobId, source, ctx) {
  if (!jobId) return { skipped: 'kein jobId' }
  const woken = await wakeParent(jobId, source)
  if (woken && ctx?.wakeCounter) ctx.wakeCounter.count += 1
  return { woken }
}

registerHandler('job.end', async (event, ctx) => {
  const jobId = event.data?.jobId
  if (!jobId) return { skipped: 'kein jobId' }
  const job = get('SELECT id, parent_id FROM jobs WHERE id = ?', jobId)
  if (!job) return { skipped: 'job unbekannt' }
  if (!job.parent_id) return { skipped: 'wurzel' }
  // `wakeParent` prueft Parent-Zustand, aktive Kinder und den CAS. Der Handler
  // entscheidet nichts zweites.
  return wakeOnce(job.parent_id, 'event.job.end', ctx)
})

registerHandler('manager.wait', async (event, ctx) => {
  const jobId = event.data?.jobId
  if (!jobId) return { skipped: 'kein jobId' }
  return wakeOnce(jobId, 'event.manager.wait', ctx)
})

registerHandler('daemon.recover', async (event) => {
  const running = Number(all(`SELECT id FROM jobs WHERE state = 'running'`).length)
  const waiting = Number(all(`SELECT id FROM jobs WHERE state = 'waiting'`).length)
  await trace('recovery.observed', {
    seq: event.seq,
    vom_start: Number(event.data?.jobs) || 0,
    running,
    waiting,
  })
  return { running, waiting }
})

// Zuletzt: die Forum-Handler kommen zu den bestehenden dazu, sie ersetzen
// keinen Wake-Pfad.
registerForumHandlers()
