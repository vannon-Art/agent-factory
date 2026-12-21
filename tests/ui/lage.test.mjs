// Pflichtfall fuer die Lage-Leiste: gebaut aus echten Jobs, Missionen, Threads
// und dem Verbindungszustand. Sie beantwortet, was live passiert, ob etwas
// kaputt ist und was der naechste Schritt ist - ohne Code-Zitat.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk, includes } from '../helpers/harness.mjs'
import { buildLage, buildTodos, currentBlockers } from '../../factory/app/client/lage.mjs'

export const required = ['ui.lage.work_broken_and_next_steps', 'ui.lage.stale_failure_not_current']

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

// Alte Fehlschlaege sind Geschichte: sobald eine Wiederholung den Lauf
// abloest oder dieselbe Rolle in derselben Mission danach besteht, ist die
// Lage nicht mehr dauerhaft "gescheitert".
test('ui.lage.stale_failure_not_current', () => {
  const replaced = buildLage({
    jobs: [
      { id: 'j1', role: 'editor', missionId: 'm1', state: 'failed', updatedAt: 100, result: { code: 'contract_invalid' } },
      { id: 'j2', role: 'editor', missionId: 'm1', state: 'complete', replacesJobId: 'j1', updatedAt: 200 },
    ],
  })
  eq(replaced.counts.failed, 0, 'abgeloester Fehlschlag zaehlt nicht mehr als aktuell gescheitert')
  notOk(replaced.tone === 'broken', 'Lage bleibt nicht dauerhaft kaputt')
  notOk(replaced.todos.some((todo) => todo.id === 'failed'), 'kein alter Fehler als naechster Schritt')

  const succeededAfter = buildLage({
    jobs: [
      { id: 'j3', role: 'thinker', missionId: 'm2', state: 'failed', updatedAt: 100 },
      { id: 'j4', role: 'thinker', missionId: 'm2', state: 'complete_with_warnings', updatedAt: 300 },
    ],
  })
  eq(succeededAfter.counts.failed, 0)
  eq(succeededAfter.tone, 'quiet')

  const current = buildLage({
    jobs: [
      { id: 'j5', role: 'editor', missionId: 'm3', state: 'failed', updatedAt: 500, result: { code: 'provider_unavailable' } },
    ],
  })
  eq(current.counts.failed, 1, 'echter aktueller Fehlschlag bleibt sichtbar')
  eq(current.tone, 'broken')
  eq(current.todos.find((todo) => todo.id === 'failed')?.role, 'editor')
  eq(currentBlockers([
    { id: 'a', role: 'x', state: 'failed' },
    { id: 'b', role: 'x', state: 'complete', replacesJobId: 'a' },
  ]).map((job) => job.id), [])
})

test('ui.lage.work_broken_and_next_steps', () => {
  const empty = buildLage({})
  eq(empty.tone, 'attention' === empty.tone ? 'attention' : empty.tone)
  eq(empty.tone, 'quiet', 'leerer Stand ist keine Warnung')
  includes(empty.headline, 'Starte eine Quest oder Mission')
  eq(empty.todos.map((todo) => todo.id), ['start'])
  eq(empty.counts.running, 0)

  const working = buildLage({
    jobs: [{ id: 'j1', role: 'editor', state: 'running', goal: 'Baue ein Haus mit einem Dach aus Ziegeln und vielen Fenstern sowie einer Treppe zum Dachboden', missionId: 'm1' }],
    missions: [{ id: 'm1', state: 'active', stageIndex: 2, stage: 'implement' }],
    workspaceId: 'demo', workspaceLabel: 'Demo',
  })
  eq(working.tone, 'work')
  includes(working.headline, 'Lhytaria arbeitet')
  includes(working.headline, '…')
  includes(working.detail, 'Etappe 3/7')
  eq(working.counts.running, 1)
  eq(working.counts.missionsActive, 1)
  eq(working.project, 'Demo')
  includes(working.note, 'nichts tun')

  const queued = buildLage({ jobs: [{ id: 'j2', role: 'gate', state: 'queued', goal: 'Pruefen' }] })
  eq(queued.tone, 'work')
  includes(queued.headline, 'Warteschlange')

  const blocked = buildLage({ jobs: [{ id: 'j3', role: 'gate', state: 'blocked', result: { contract: { blockedReason: 'blocked braucht blockedReason' } } }] })
  eq(blocked.tone, 'attention')
  eq(blocked.counts.blocked, 1)
  includes(blocked.todos[0].text, 'braucht einen Grund fuer den Stopp')
  notOk(blocked.todos[0].text.includes('blockedReason'), 'kein Roh-Zitat')
  eq(blocked.todos[0].role, 'gate')

  const broken = buildLage({
    jobs: [{ id: 'j4', role: 'editor', state: 'failed', result: { code: 'no_key', error: 'kein Schluessel' } }],
    connected: false,
  })
  eq(broken.tone, 'broken')
  eq(broken.todos.map((todo) => todo.id), ['connection', 'failed'])
  includes(broken.todos[1].text, '.env')
  eq(broken.todos[1].tab, 'workspaces')
  const failed = buildLage({ jobs: [{ id: 'j5', role: 'crosscheck', state: 'failed', result: { code: 'provider_error', error: 'LLM weg' } }] })
  eq(failed.tone, 'broken')
  includes(failed.todos[0].text, 'LLM weg')
  notOk(failed.todos[0].text.includes('provider_error'))

  const apply = buildLage({ jobs: [{ id: 'j6', role: 'editor', state: 'complete', result: { contract: { summary: 'Fertig.' } } }], applyReady: false })
  eq(apply.tone, 'attention')
  ok(apply.todos.some((todo) => todo.id === 'apply' && todo.tab === 'workspaces'))
  const threadsOnly = buildLage({ threads: [{ id: 't1', archivedAt: 10 }] })
  ok(threadsOnly.todos.some((todo) => todo.id === 'start'), 'nur archivierte Chats zaehlen nicht als offener Chat')
  eq(buildTodos({ connected: true, applyReady: true, jobs: [{ id: 'a', state: 'complete' }] }), [])
  const bar = read('factory/app/LageBar.jsx')
  includes(bar, 'data-testid="lage-bar"')
  includes(bar, 'Naechster Schritt')
  includes(read('factory/app/App.jsx'), '<LageBar lage={lage}')
  includes(read('factory/app/App.jsx'), 'buildLage({ jobs, missions, threads, workspaceId')
  includes(read('factory/app/lage.css'), '.lage-work .lage-dot')
  ok(read('factory/app/lage.css').includes('@keyframes lage-pulse'))
})
