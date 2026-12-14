// Mechanische Autofix-Kette. Kein LLM. Nur Regex gegen Trace, Rezept dagegen,
// Commit raus. Jeder Lauf trägt einen Zähler `autofix-attempt=N` im Commit;
// bei N>=3 bricht die Kette ab und öffnet ein Issue. So kann die Kette sich
// selbst schließen (self-closing), ohne in eine Endlosschleife zu laufen.
//
// Aufruf:
//   node factory/tools/ci-autofix.mjs --pipeline $CI_PIPELINE_ID \
//                                     --project $CI_PROJECT_ID \
//                                     --branch  $CI_COMMIT_REF_NAME \
//                                     --sha     $CI_COMMIT_SHA
//
// Umgebung:
//   CI_PUSH_TOKEN  Project Access Token mit api+write_repository.
//                  Fehlt der Token, endet der Job mit exit 0 und einer
//                  Lognote — bremsen ist nicht die Aufgabe.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const MAX_ATTEMPTS = 3
const API = process.env.CI_API_V4_URL || 'https://gitlab.com/api/v4'
const TOKEN = process.env.CI_PUSH_TOKEN || ''

const arg = (name, fallback = '') => {
  const at = process.argv.indexOf(name)
  if (at !== -1 && process.argv[at + 1]) return process.argv[at + 1]
  return process.env[name.replace(/^--/, '').toUpperCase()] || fallback
}

const log = (line) => console.log(`[autofix] ${line}`)

if (!TOKEN) {
  log('CI_PUSH_TOKEN fehlt — Kette kann nicht schreiben. Exit 0.')
  process.exit(0)
}

async function api(method, pathname, body = null) {
  const url = `${API}${pathname}`
  const headers = { 'PRIVATE-TOKEN': TOKEN, 'Content-Type': 'application/json' }
  const init = { method, headers }
  if (body) init.body = JSON.stringify(body)
  const res = await fetch(url, init)
  if (!res.ok) throw new Error(`API ${method} ${pathname} → ${res.status}: ${await res.text().catch(() => '')}`)
  return res.status === 204 ? null : res.json()
}

// Klassifikatoren: Regex → Rezept. Reihenfolge ist wichtig, der erste Treffer
// gewinnt. Jedes Rezept ist ein reiner Patch in genau einer Datei.
const CLASSIFIERS = [
  {
    name: 'node-sqlite-missing',
    pattern: /Cannot find module 'node:sqlite'|ERR_UNKNOWN_BUILTIN_MODULE.*node:sqlite|GLIBC_2\.\d+.*not found/i,
    fix: () => patchCiYaml((yaml) => yaml.replace(/node:\d+-bookworm-slim/g, 'node:26-bookworm')),
    note: 'Node-Image auf 26-bookworm (voll) gehoben, slim bringt node:sqlite nicht sauber.',
  },
  {
    name: 'chromium-missing',
    pattern: /Executable doesn't exist at.*chromium|browserType\.launch.*Failed|playwright.*install/i,
    fix: () => patchCiYaml((yaml) => {
      if (yaml.includes('playwright-core install --with-deps chromium')) return yaml
      return yaml.replace(
        /(before_script:\n    - npm ci --prefer-offline --no-audit --no-fund)(\n)/g,
        '$1\n    - npx --no-install playwright-core install --with-deps chromium$2',
      )
    }),
    note: 'Playwright/Chromium-Install in before_script aller Jobs nachgezogen.',
  },
  {
    name: 'port-in-use',
    pattern: /EADDRINUSE.*:(\d+)|listen EADDRINUSE/i,
    fix: () => null, // kein mechanischer Fix ohne Suite-Kontext
    note: 'Port-Konflikt — kein mechanischer Fix ohne manuelle Suite-Analyse.',
  },
  {
    name: 'timeout-estMs-exceeded',
    pattern: /GATE fail: testzeit|Suite \S+ (?:ueber|über) Budget|timeout after \d+ms/i,
    fix: () => null, // Verschieben in separated braucht weitere Prüfung
    note: 'Suite über Budget — Vorschlag: Eintrag in suites.mjs auf separated:true.',
  },
]

function patchCiYaml(transform) {
  const file = path.join(ROOT, '.gitlab-ci.yml')
  const before = fs.readFileSync(file, 'utf8')
  const after = transform(before)
  if (after === before) return null
  fs.writeFileSync(file, after, 'utf8')
  return ['.gitlab-ci.yml']
}

async function fetchFailedJobs(projectId, pipelineId) {
  const jobs = await api('GET', `/projects/${projectId}/pipelines/${pipelineId}/jobs?scope[]=failed&per_page=100`)
  return jobs || []
}

async function fetchTrace(projectId, jobId) {
  const url = `${API}/projects/${projectId}/jobs/${jobId}/trace`
  const res = await fetch(url, { headers: { 'PRIVATE-TOKEN': TOKEN } })
  if (!res.ok) return ''
  return res.text()
}

function attemptFromBranch(branch) {
  const match = /autofix-attempt-(\d+)/.exec(branch || '')
  return match ? Number.parseInt(match[1], 10) : 0
}

async function ensureLabel(projectId, name, color = '#D9534F') {
  try {
    await api('POST', `/projects/${projectId}/labels`, { name, color })
    log(`Label ${name} angelegt.`)
  } catch (error) {
    // 409 = existiert bereits, das ist der Normalfall ab dem 2. Lauf.
    if (!/409|already exists|has already been taken/i.test(error.message)) {
      log(`Label ${name} nicht anlegbar: ${error.message} — weiter.`)
    }
  }
}

async function openEscalationIssue(projectId, pipelineId, summary, trace) {
  await ensureLabel(projectId, 'autofix::escalated')
  const title = `autofix eskaliert: Pipeline #${pipelineId}`
  const body = [
    `Automatischer Fix fehlgeschlagen oder Fehlerklasse unbekannt.`,
    ``,
    `**Zusammenfassung**`,
    summary,
    ``,
    `**Trace-Auszug (letzte 80 Zeilen)**`,
    '```',
    trace.split('\n').slice(-80).join('\n'),
    '```',
    ``,
    `Pipeline: ${process.env.CI_PIPELINE_URL || `(id ${pipelineId})`}`,
  ].join('\n')
  await api('POST', `/projects/${projectId}/issues`, {
    title,
    description: body,
    labels: 'autofix::escalated',
  })
  log('Eskalations-Issue angelegt.')
}

function commitAndPush(branch, message, files) {
  const git = (args) => spawnSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: 'inherit' })
  git(['config', 'user.email', 'ci@factory-prerelease'])
  git(['config', 'user.name', 'factory-autofix'])
  git(['checkout', '-B', branch])
  for (const file of files) git(['add', file])
  const commit = git(['commit', '-m', message])
  if (commit.status !== 0) return false
  const remote = `https://oauth2:${TOKEN}@${process.env.CI_SERVER_HOST}/${process.env.CI_PROJECT_PATH}.git`
  const push = git(['push', '--force-with-lease', remote, `HEAD:${branch}`])
  return push.status === 0
}

async function main() {
  const projectId = arg('--project', process.env.CI_PROJECT_ID)
  const pipelineId = arg('--pipeline', process.env.CI_PIPELINE_ID)
  const originBranch = arg('--branch', process.env.CI_COMMIT_REF_NAME)
  if (!projectId || !pipelineId) {
    log('Fehlende Pipeline/Project-ID. Exit 0.')
    process.exit(0)
  }

  const attempt = attemptFromBranch(originBranch) + 1
  if (attempt > MAX_ATTEMPTS) {
    log(`Attempt ${attempt} über Limit ${MAX_ATTEMPTS} — Kette schließt, Issue öffnen.`)
    await openEscalationIssue(projectId, pipelineId, `Attempt ${attempt} erreicht, kein weiterer Versuch.`, '')
    process.exit(0)
  }

  const failed = await fetchFailedJobs(projectId, pipelineId)
  if (!failed.length) {
    log('Keine fehlgeschlagenen Jobs gefunden. Exit 0.')
    process.exit(0)
  }

  log(`${failed.length} fehlgeschlagene Jobs analysieren.`)
  let appliedClass = null
  let appliedFiles = []
  let lastTrace = ''

  for (const job of failed) {
    const trace = await fetchTrace(projectId, job.id)
    lastTrace = trace
    for (const classifier of CLASSIFIERS) {
      if (!classifier.pattern.test(trace)) continue
      log(`Job #${job.id} (${job.name}) → Klasse ${classifier.name}.`)
      const files = classifier.fix ? classifier.fix() : null
      if (files && files.length) {
        appliedClass = classifier.name
        appliedFiles = files
        break
      } else {
        log(`Klasse ${classifier.name} erkannt, aber kein mechanischer Fix — ${classifier.note}`)
      }
    }
    if (appliedClass) break
  }

  if (!appliedClass) {
    log('Keine Fehlerklasse mechanisch lösbar — Kette schließt, Issue öffnen.')
    await openEscalationIssue(
      projectId, pipelineId,
      `Attempt ${attempt}/${MAX_ATTEMPTS}: keine bekannte Klasse getroffen oder kein mechanischer Fix verfügbar.`,
      lastTrace,
    )
    process.exit(0)
  }

  const fixBranch = `autofix/${originBranch}-attempt-${attempt}`
  const message = [
    `fix(autofix): ${appliedClass} [autofix-attempt=${attempt}]`,
    ``,
    `Automatischer mechanischer Fix über factory/tools/ci-autofix.mjs.`,
    `Auslösende Pipeline: ${process.env.CI_PIPELINE_URL || pipelineId}`,
    `Betroffene Dateien: ${appliedFiles.join(', ')}`,
  ].join('\n')

  const pushed = commitAndPush(fixBranch, message, appliedFiles)
  if (!pushed) {
    log('Push fehlgeschlagen — Kette schließt, Issue öffnen.')
    await openEscalationIssue(projectId, pipelineId, `Push von ${fixBranch} fehlgeschlagen.`, lastTrace)
    process.exit(0)
  }

  // MR auf Ursprungsbranch (oder main wenn Originalbranch bereits autofix/* war)
  const target = /^autofix\//.test(originBranch) ? (process.env.CI_DEFAULT_BRANCH || 'main') : originBranch
  try {
    await api('POST', `/projects/${projectId}/merge_requests`, {
      source_branch: fixBranch,
      target_branch: target,
      title: `autofix: ${appliedClass} (attempt ${attempt})`,
      description: `Mechanischer Autofix der Klasse \`${appliedClass}\`.\n\nPipeline: ${process.env.CI_PIPELINE_URL || pipelineId}`,
      remove_source_branch: true,
    })
    log(`MR von ${fixBranch} → ${target} angelegt.`)
  } catch (error) {
    log(`MR nicht angelegt: ${error.message}`)
  }
  process.exit(0)
}

main().catch((error) => {
  console.error(`[autofix] unerwartet: ${error.message}`)
  process.exit(0) // nie bremsen
})
