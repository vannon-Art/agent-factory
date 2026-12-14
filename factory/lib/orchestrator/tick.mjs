// Taktgeber des Daemons: Keepalive, Missions-/Release-Advance und Reconciler.
// Der Heartbeat ist kein LLM-Call; er haelt den Management-Zustand sichtbar
// und stoesst die Queue an. Die Manager-Arbeit liegt in orchestrator/manager/.
import { config, nowIso } from '../store.mjs'
import { get, mapStores, run, tx } from '../db.mjs'
import { trace } from '../trace.mjs'
import { ensureAgent } from '../agent-repo.mjs'
import { advanceMissions } from '../mission.mjs'
import { advanceReleases } from '../release-service.mjs'
import { enqueue } from '../job-queue.mjs'
import { messageJob } from './api.mjs'
import { managerHeartbeat } from './heartbeat.mjs'
import { reconcile } from './recovery.mjs'
import { pump } from './pool.mjs'
import { state, work } from './state.mjs'

// Der Orchestrator ist der einzige Dauerlaeufer. Der Heartbeat ist bewusst
// kein LLM-Call: er haelt den Management-Zustand sichtbar und prueft die Queue.
// Denker/Atomizer bleiben optionale Rollen mit eigenem Modell.
function heartbeat() {
  // Der synchrone Teil des Takts (Agent, Zaehler, Pump-Anstoss, Meta) laeuft
  // im Timer ohne await: ein Wurf daraus waere eine unbehandelte Ausnahme und
  // wuerde den Daemon beenden, statt einen Takt zu ueberspringen. Der Fehler
  // gehoert in den Trace; der naechste Takt versucht es erneut.
  try {
    heartbeatSync()
  } catch (error) {
    void trace('heartbeat.error', { error: error.message }).catch(() => {})
  }
}

function heartbeatSync() {
  state.heartbeatAt = nowIso()
  // Default B: Der Orchestrator ist die persistente Instanz und wird auch nach
  // einem manuellen Retirement vom Heartbeat wieder als aktive Rolle gesichert.
  const lead = ensureAgent('orchestrator')
    const queued = mapStores(() => get(`SELECT COUNT(*) AS n FROM jobs_active WHERE state = 'queued'`).n)
    .reduce((sum, hit) => sum + Number(hit.value || 0), 0)

  const running = mapStores(() => get(`SELECT id FROM jobs_active WHERE state = 'running' LIMIT 1`)?.id)
    .find((hit) => hit.value)?.value || null
  // Management, nicht nur Monitoring: ein haengender/leerer Worker wird angestossen.
  if (queued && work.active === 0) pump()
  // Keepalive + Wake: der persistente Manager bleibt aktiv, wartende Manager
  // stehen idle und werden bei Aktivitaet aus idle geholt.
  void managerHeartbeat(lead, heartbeatHooks()).catch((error) => trace('manager.heartbeat_error', { error: error.message }).catch(() => {}))
  // Der Heartbeat ist der Taktgeber der autonomen Mission, nicht nur ein Ping.
  void advanceMissions().catch((error) => trace('mission.advance_error', { error: error.message }).catch(() => {}))
  // Der Reconciler laeuft im selben Takt wie die Mission, bounded und ohne
  // await: ein haengender Sweep darf den Heartbeat nicht blockieren.
  void reconcile().catch((error) => trace('recovery.error', { error: error.message }).catch(() => {}))
  void advanceReleases().catch((error) => trace('release.advance_error', { error: error.message }).catch(() => {}))
  tx(() => {
    run(
      `INSERT INTO meta(key, value) VALUES ('heartbeat', ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      JSON.stringify({ at: state.heartbeatAt, queued, running, orchestrator: lead.id }),
    )
  })
}

// Der Worker-Zaehler liegt im geteilten Zustand; der Heartbeat liest ihn, ohne
// den Pump zu importieren und damit einen zweiten Pfad zu bauen.
export function startHeartbeat() {
  if (state.heartbeatTimer) return
  heartbeat()
  // Explizit gesetzte Werte gelten (die Testdaemons fahren 500 ms); die
  // Untergrenze schuetzt nur vor versehentlichem Dauerfeuer. Ohne gesetzten
  // Wert bleibt der Produktionswert 30000 unberuehrt.
  const every = Math.max(250, Number(config.heartbeatMs || 30000))
  state.heartbeatTimer = setInterval(heartbeat, every)
  state.heartbeatTimer.unref?.()
}

// Testbarer Einzelbeat ohne Timer. Der Heartbeat selbst bleibt bewusst ein
// duenner Taktgeber; diese Funktion macht nur den Keepalive/Wake-Schritt
// wiederholbar und ohne auf 30 Sekunden zu warten.
export async function heartbeatNow() {
  state.heartbeatAt = nowIso()
  const lead = ensureAgent('orchestrator')
  return managerHeartbeat(lead, heartbeatHooks())
}

// Der Manager-Heartbeat bekommt seine Ausgaenge explizit; manager/ und
// heartbeat.mjs duerfen den Orchestrator nicht importieren (Zyklus).
export function heartbeatHooks() {
  return { messageJob, enqueue, heartbeatAt: () => state.heartbeatAt }
}
