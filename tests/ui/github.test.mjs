import fs from 'node:fs'
// Pflichtfall fuer die GitHub-Panel-Helfer: ehrliche Statusbeschriftung,
// gleiche Eingaberegeln wie der Server und lesbare Pipeline-Schritte.
import { test, eq, ok, notOk, includes } from '../helpers/harness.mjs'
import {
  branchNameError, commitMessageError, factoryBranchName, githubStateLabel, githubView, pipelineSummary,
} from '../../factory/app/client/github.mjs'

export const required = ['ui.github.view_labels_and_pipeline_summary', 'ui.github.default_factory_branch']

// Die UI schlaegt denselben Wegwerf-Branch vor wie der Server und laesst
// eigene Branch-Namen weiter zu; main bleibt der Standard nur, wenn nichts kam.
test('ui.github.default_factory_branch', () => {
  const stamp = Date.UTC(2026, 11, 21, 6, 15)
  eq(factoryBranchName({ workspaceId: 'AutoCheese', now: stamp }), 'factory/autocheese-20261221-0615')
  eq(factoryBranchName({ now: stamp }), 'factory/werkstatt-20261221-0615')
  const panel = fs.readFileSync(new URL('../../factory/app/GitHubPanel.jsx', import.meta.url), 'utf8')
  includes(panel, 'factoryBranchName({ workspaceId })')
  includes(panel, 'Wegwerf-Branch')
  includes(panel, 'Arbeitsbranch')
})

test('ui.github.view_labels_and_pipeline_summary', () => {
  eq(branchNameError(''), 'Branch-Name fehlt.')
  eq(branchNameError('feature/bericht'), '')
  notOk(branchNameError('-x') === '')
  notOk(branchNameError('a..b') === '')
  includes(branchNameError('x'.repeat(81)), 'zu lang')
  eq(commitMessageError('Ein Satz.'), '')
  includes(commitMessageError('a\nb'), 'Zeile')
  const empty = githubView(null)
  eq(empty.available, false)
  includes(githubStateLabel(empty), 'git ist nicht installiert')
  const noRepo = githubView({ git: { available: true, repository: false } })
  includes(githubStateLabel(noRepo), 'Kein Git-Repository')
  const noRemote = githubView({ git: { available: true, repository: true, branch: 'sammel', remote: null } })
  includes(githubStateLabel(noRemote), 'Kein origin-Remote')
  const noGh = githubView({ git: { available: true, repository: true, branch: 'sammel', remote: 'git@github.com:o/r.git', remoteHost: 'github.com', dirty: false }, gh: { installed: false, authenticated: false } })
  includes(githubStateLabel(noGh), 'gh ist nicht installiert')
  const notLogged = githubView({ git: { available: true, repository: true, branch: 'sammel', remote: 'git@github.com:o/r.git', dirty: true }, gh: { installed: true, authenticated: false } })
  includes(githubStateLabel(notLogged), 'nicht angemeldet')
  eq(notLogged.dirty, true)
  const connected = githubView({
    git: { available: true, repository: true, branch: 'sammel', remote: 'git@github.com:o/r.git', remoteHost: 'github.com' },
    gh: { installed: true, authenticated: true, user: 'octocat' },
    github: { connected: true, owner: 'o', repo: 'r', host: 'github.com', reason: null },
  })
  eq(connected.connected, true)
  eq(connected.slug, 'o/r')
  eq(connected.ghUser, 'octocat')
  includes(githubStateLabel(connected), 'Mit GitHub verbunden: o/r')
  const summary = pipelineSummary({
    ok: false, branch: 'feature/x',
    steps: [
      { id: 'repo', label: 'Repository pruefen', ok: true, detail: '/tmp/ws' },
      { id: 'auth', label: 'GitHub-Verbindung pruefen', ok: false, detail: 'gh ist nicht angemeldet' },
      { kaputt: true }, null,
    ],
  })
  eq(summary.ok, false)
  eq(summary.branch, 'feature/x')
  eq(summary.total, 2, 'kaputte Eintraege werden verworfen')
  eq(summary.passed, 1)
  eq(summary.steps[1].ok, false)
  eq(pipelineSummary(null).steps, [])
  ok(summary.steps.every((entry) => typeof entry.label === 'string' && entry.label.length > 0))
})
