// Pflichtfall: Ein Contract-Snapshot gehoert zu genau einer Mission. Eine
// neue Mission darf mit ihrem baseContractId nicht den Snapshot einer alten
// Mission ueberschreiben; derselbe Job/Mission darf fortschreiben.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test, eq, ok, includes } from '../helpers/harness.mjs'
import { saveContractSnapshot, listContractSnapshots, getContractSnapshot } from '../../factory/runtime/contract-snapshots.mjs'

export const required = ['runtime.contracts.cross_mission_base_id_gets_fresh_snapshot']

const contract = (over = {}) => ({
  role: 'orchestrator', status: 'complete', summary: 'Plan steht.',
  scope: 'Mission umsetzen', acceptance: 'Tests gruen', tests: [], changeReasons: {},
  board: { state: 'done', summary: 'Fertig.', openTasks: [], knownIssues: [], checked: [], handoff: '' },
  ...over,
})

test('runtime.contracts.cross_mission_base_id_gets_fresh_snapshot', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'factory-snap-mission-'))
  try {
    const first = saveContractSnapshot({
      workspaceRoot: dir,
      job: { id: 'job-m1', role: 'orchestrator', missionId: 'mission-1' },
      contract: contract({ summary: 'Mission eins.' }), now: 1000,
    })
    eq(first.id, 'contract-job-m1')
    const second = saveContractSnapshot({
      workspaceRoot: dir,
      job: { id: 'job-m2', role: 'orchestrator', missionId: 'mission-2' },
      contract: contract({ summary: 'Mission zwei.', baseContractId: first.id }), now: 2000,
    })
    eq(second.id, 'contract-job-m2', 'neue Mission bekommt einen eigenen Snapshot')
    eq(second.revision, 1)
    eq(second.source.missionId, 'mission-2')
    ok(second.id !== first.id)
    const old = getContractSnapshot({ workspaceRoot: dir, id: first.id })
    eq(old.revision, 1, 'alter Missions-Snapshot bleibt unveraendert')
    eq(old.source.missionId, 'mission-1')
    includes(old.contract.summary, 'Mission eins')
    eq(listContractSnapshots({ workspaceRoot: dir }).length, 2)
    const sameMission = saveContractSnapshot({
      workspaceRoot: dir,
      job: { id: 'job-m2b', role: 'orchestrator', missionId: 'mission-2' },
      contract: contract({ summary: 'Mission zwei nachgeschaerft.', baseContractId: second.id }), now: 3000,
    })
    eq(sameMission.id, second.id, 'innerhalb derselben Mission wird fortgeschrieben')
    eq(sameMission.revision, 2)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
