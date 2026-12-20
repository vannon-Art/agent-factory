// Pflichtfaelle fuer die Missions-CLI auf frischem FACTORY_HOME: der Start legt
// das Default-Anwendungsziel an (--apply scheitert nicht an apply_target_missing),
// und --json zeigt budgetLower/budgetUpper im promptPlan.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk } from '../helpers/harness.mjs'
import { runMission } from '../../factory/cli/mission.mjs'
import { contract, scriptedLlm, toolCall } from '../runtime/fake.mjs'

export const required = [
  'cli.mission.fresh_home_apply_creates_target',
]

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const GOAL = 'Schreibe neu.txt neu mit einer kurzen Begruessung.'

function board() {
  return { state: 'done', summary: 'Schritt abgeschlossen.', openTasks: [], knownIssues: [], checked: ['neu.txt'], handoff: '' }
}

function stageContract(role, over = {}) {
  return { role, status: 'complete', summary: 'Die Stufe wurde sauber abgeschlossen.', evidence: ['neu.txt:1'], board: board(), ...over }
}

const reply = (value) => ({ content: JSON.stringify(value) })

function missionReplies() {
  return [
    reply(stageContract('orchestrator', { scope: 'neu.txt anlegen', acceptance: 'Datei liegt im Ziel.' })),
    reply(stageContract('crosscheck', { verdict: 'pass', findings: [] })),
    toolCall('write_file', { path: 'neu.txt', content: 'Neu im Ziel.\n' }),
    reply(contract({
      tests: [{ name: 'Schreibkontrolle', status: 'passed', evidence: 'neu.txt gelesen' }],
      changeReasons: { 'neu.txt': 'Neue Datei laut Auftrag.' },
      summary: 'Die neue Datei wurde geschrieben.',
    })),
    reply(stageContract('evil-twin', { verdict: 'pass', findings: [] })),
    reply(stageContract('test-agent')),
    reply(stageContract('gate')),
    reply(stageContract('publish')),
  ]
}

test('cli.mission.fresh_home_apply_creates_target', async () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-cli-home-'))
  const workspace = path.join(base, 'workspace')
  const dataDir = path.join(base, 'data')
  const home = path.join(base, 'home')
  const expected = path.join(home, 'targets', 'default')
  fs.mkdirSync(workspace, { recursive: true })
  try {
    notOk(fs.existsSync(expected), 'frisches Zuhause hat noch kein Anwendungsziel')
    const summary = await runMission({
      goal: GOAL, root: ROOT, workspaceDir: workspace, dataDir, apply: true,
      env: { FACTORY_PROVIDER: 'ollama', FACTORY_MODEL: 'test-model', FACTORY_HOME: home },
      llm: scriptedLlm(missionReplies()),
    })
    eq(summary.ok, true)
    eq(summary.deliverables.length, 1)
    eq(summary.deliverables[0].applied, true)
    eq(summary.deliverables[0].appliedTo, expected)
    eq(summary.applyErrors, [])
    ok(fs.existsSync(expected), 'ensureFactoryHome legt das Default-Anwendungsziel an')
    eq(fs.readFileSync(path.join(expected, 'neu.txt'), 'utf8'), 'Neu im Ziel.\n')
    const plans = summary.jobs.map((job) => job.promptPlan).filter(Boolean)
    ok(plans.length > 0, 'promptPlan ist im JSON sichtbar')
    for (const plan of plans) {
      ok('budgetLower' in plan, 'budgetLower fehlt im promptPlan')
      ok('budgetUpper' in plan, 'budgetUpper fehlt im promptPlan')
      ok(plan.budgetLower === null || Number.isInteger(plan.budgetLower))
      ok(plan.budgetUpper === null || Number.isInteger(plan.budgetUpper))
    }
  } finally {
    fs.rmSync(base, { recursive: true, force: true })
  }
})
