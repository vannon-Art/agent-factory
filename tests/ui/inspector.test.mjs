// Pflichtfaelle fuer die Root-Cause-Karte (genau ein echter Blocker mit Grund
// und naechster Aktion) und den Inspector-Drawer (Knoten-Details als Dialog).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk, includes } from '../helpers/harness.mjs'
import { rootCauseFor, rootCauseAction, ROOT_CAUSE_ACTIONS } from '../../factory/app/client/root-cause.mjs'

export const required = [
  'ui.inspector.root_cause_from_real_blocker',
  'ui.inspector.root_cause_actions_by_code',
  'ui.inspector.drawer_and_wiring',
]

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')

test('ui.inspector.root_cause_from_real_blocker', () => {
  eq(rootCauseFor({}), null)
  eq(rootCauseFor({ jobs: [{ id: 'j1', state: 'complete' }] }), null)
  const jobs = [
    { id: 'j-old', state: 'blocked', role: 'gate', goal: 'Tests', updatedAt: 100, result: { error: 'Wartet auf Freigabe' } },
    {
      id: 'j-new', state: 'failed', role: 'editor', goal: 'Modul laden', updatedAt: 300, missionId: 'm1',
      result: { code: 'contract_invalid', error: 'Antwort enthaelt keinen gueltigen Ergebnisvertrag', steps: 12 },
    },
  ]
  const missions = [{ id: 'm1', goal: 'Leitstand', state: 'active', stage: 'implement', stageIndex: 2 }]
  const cause = rootCauseFor({ jobs, missions })
  eq(cause.jobId, 'j-new', 'neuester Blocker gewinnt')
  eq(cause.state, 'failed')
  eq(cause.stateLabel, 'ist gescheitert')
  eq(cause.code, 'contract_invalid')
  includes(cause.reason, 'Ergebnisvertrag')
  eq(cause.steps, 12)
  includes(cause.where, 'Leitstand')
  includes(cause.where, 'Etappe 3/7')
  includes(cause.where, 'Umsetzung')
  eq(cause.missionId, 'm1')
  eq(cause.roleLabel, 'Lhytaria')
  ok(typeof cause.glyph === 'string' && cause.glyph.length > 0)
  const stale = rootCauseFor({
    jobs: [
      { id: 'old-fail', state: 'failed', updatedAt: 100, result: { error: 'kaputt' } },
      { id: 'new-ok', state: 'complete', updatedAt: 200 },
    ],
  })
  eq(stale, null, 'aelterer Blocker nach neuem Erfolg ist keine aktuelle Stoerung')
  const fresh = rootCauseFor({
    jobs: [
      { id: 'old-ok', state: 'complete', updatedAt: 100 },
      { id: 'new-fail', state: 'failed', updatedAt: 200, result: { error: 'kaputt' } },
    ],
  })
  eq(fresh.jobId, 'new-fail')
  const blocked = rootCauseFor({ jobs: [jobs[0]] })
  eq(blocked.code, 'blocked')
  eq(blocked.where, 'Job j-old')
  eq(blocked.steps, null)
  eq(blocked.stateLabel, 'kommt nicht weiter')
  const source = read('factory/app/client/root-cause.mjs')
  notOk(source.includes('Math.random'), 'Root-Cause wuerfelt nicht')
  notOk(source.includes('Date.now'), 'Root-Cause erfindet keine Zeitstempel')
})

test('ui.inspector.root_cause_actions_by_code', () => {
  ok(Object.keys(ROOT_CAUSE_ACTIONS).length >= 6)
  eq(rootCauseAction('contract_invalid'), ROOT_CAUSE_ACTIONS.contract_invalid)
  eq(rootCauseAction('loop_guard'), ROOT_CAUSE_ACTIONS.loop_guard)
  eq(rootCauseAction(' CONTRACT_INVALID '), ROOT_CAUSE_ACTIONS.contract_invalid)
  eq(rootCauseAction('blocked'), 'Antwort oder Freigabe geben, damit der Lauf weitergeht')
  eq(rootCauseAction('toller-neuer-code'), 'Ursache pruefen und den Auftrag erneut senden')
  eq(rootCauseAction(''), 'Ursache pruefen und den Auftrag erneut senden')
})

test('ui.inspector.drawer_and_wiring', () => {
  const card = read('factory/app/RootCauseCard.jsx')
  const drawer = read('factory/app/InspectorDrawer.jsx')
  const column = read('factory/app/StageColumn.jsx')
  const subpanels = read('factory/app/StageSubpanels.jsx')
  const css = read('factory/app/inspector.css')
  const detail = read('factory/app/StageDetail.jsx')
  includes(card, 'rootCauseFor(')
  includes(card, 'data-testid="root-cause"')
  includes(card, 'data-code={cause.code}')
  includes(drawer, 'createPortal')
  includes(drawer, 'role="dialog"')
  includes(drawer, 'aria-modal="true"')
  includes(drawer, 'stageFocusContext(')
  includes(drawer, 'overlayKeyAction')
  includes(drawer, 'data-testid="inspector-drawer"')
  includes(drawer, 'data-node-id={node.id}')
  includes(column, '<RootCauseCard')
  includes(column, '<InspectorDrawer')
  includes(column, "selectedNodeId.startsWith('role:')")
  notOk(subpanels.includes("setTab('context')"), 'Knoten-Klick springt nicht mehr auf den Kontext-Tab')
  includes(detail, 'Fremdprüfung')
  includes(detail, 'ohne Fremdmodell:')
  includes(css, '.root-cause')
  includes(css, '.inspector-drawer')
  includes(css, 'prefers-reduced-motion: reduce')
})
