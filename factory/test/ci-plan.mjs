// Der CI-Planer ist die Stelle, an der ein Diff zu Jobs wird. Ein Fehler hier
// ist still: die Pipeline laeuft, nur eben die falschen Suiten. Deshalb prueft
// dieser Test die reine Funktion, ohne Git und ohne Netz.
import {
  BROWSER_IMAGE, NODE_IMAGE, changedFiles, planFor, renderPipeline, resolveBase,
} from '../tools/ci-plan.mjs'
import { FAST_SUITES } from '../tools/ci-plan.mjs'

let failed = 0
const ok = (name, condition, detail = '') => {
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

const libPlan = planFor(['factory/lib/router.mjs'])
ok('ci.router_area', JSON.stringify(libPlan.areas) === JSON.stringify(['router']), libPlan.areas.join(','))
const graphPlan = planFor(['factory/lib/router.mjs'], { includeDependents: true, fast: true })
ok('ci.dependents_optional', graphPlan.areas.length > libPlan.areas.length,
  `${graphPlan.areas.length} statt ${libPlan.areas.length} Bereiche`)
ok('ci.router_suites', libPlan.suites.includes('keyless'), `${libPlan.suites.length} Suiten`)
const providerPlan = planFor(['factory/providers/index.json'])
ok('ci.provider_template_area', providerPlan.areas.includes('router'), providerPlan.areas.join(','))

const uiPlan = planFor(['factory/web/neu/Home.jsx'], { includeDependents: false })
const uiYaml = renderPipeline(uiPlan)
ok('ci.ui_browser_image', uiPlan.areas.includes('ui') && uiYaml.includes(BROWSER_IMAGE),
  `${uiPlan.areas.join(',')} · ${BROWSER_IMAGE}`)

const docsPlan = planFor(['factory/docs-dataflow/06-runtime-status.md'], { includeDependents: false })
ok('ci.docs_area', docsPlan.areas.includes('docs') && docsPlan.suites.includes('baselineGate'),
  `${docsPlan.areas.join(',')} · ${docsPlan.suites.join(',')}`)
const docsYaml = renderPipeline(docsPlan)
ok('ci.docs_node_image', docsYaml.includes('scope-docs:') && docsYaml.includes(NODE_IMAGE))

const inventoryPlan = planFor(['INVENTAR.csv'], { includeDependents: false })
ok('ci.inventory_is_docs', inventoryPlan.areas.includes('docs'), inventoryPlan.areas.join(','))

const rootDocsPlan = planFor(
  ['README.md', 'CHANGELOG.md', 'CONTRIBUTING.md', 'CITATION.cff'],
  { includeDependents: false },
)
ok('ci.root_docs_are_docs',
  rootDocsPlan.areas.includes('docs') && rootDocsPlan.suites.includes('baselineGate'),
  `${rootDocsPlan.areas.join(',')} · ${rootDocsPlan.suites.join(',')}`)

const toolsPlan = planFor(['factory/tools/ci-plan.mjs'], { includeDependents: false })
ok('ci.tools_area', toolsPlan.areas.includes('tests') && toolsPlan.suites.includes('ciPlan'),
  `${toolsPlan.areas.join(',')} · ${toolsPlan.suites.join(',')}`)

const unknownPlan = planFor(['nonsense.txt'], { includeDependents: false })
ok('ci.unknown_is_error', unknownPlan.unknown.length === 1 && unknownPlan.unknown[0] === 'nonsense.txt',
  unknownPlan.unknown.join(','))

const fastPlan = planFor(['factory/lib/router.mjs'], { fast: true, includeDependents: false })
ok('ci.fast_only', fastPlan.suites.length > 0 && fastPlan.suites.every((key) => FAST_SUITES.has(key)),
  `${fastPlan.suites.length} von ${libPlan.suites.length}`)

const emptyYaml = renderPipeline({ areas: [], suites: [] })
ok('ci.empty_is_docs_job', emptyYaml.includes('scope-docs:') && emptyYaml.includes('npm run test:docs'))

const routerYaml = renderPipeline(libPlan)
const jobs = routerYaml.split('\n').filter((line) => /^scope-[a-z]+:$/.test(line))
ok('ci.yaml_job_count', jobs.length === libPlan.areas.length, `${jobs.length}/${libPlan.areas.length}`)
ok('ci.yaml_structure',
  jobs.length > 0 && routerYaml.includes('stage: test') && routerYaml.includes('npm ci') &&
  routerYaml.includes(`node factory/test/verify.mjs --scope router`),
  jobs.join(' '))
// GitLab erzeugt eine Child-Pipeline aus einem MR-Parent nur, wenn deren
// YAML eine Workflow-Regel hat; sonst greift das implizite `only: branches,tags`.
ok('ci.child_pipeline_workflow',
  routerYaml.includes('workflow:\n  rules:') && routerYaml.includes('parent_pipeline'),
  'Workflow-Regel fuer parent_pipeline')
ok('ci.child_pipeline_docs_workflow',
  docsYaml.includes('workflow:\n  rules:') && docsYaml.includes('parent_pipeline'),
  'auch der Doku-Job')

const fastYaml = renderPipeline(fastPlan, { fast: true })
ok('ci.yaml_fast_flag', fastYaml.includes('--scope router --fast'), 'Flag steht im Skript')

const nullSha = '0'.repeat(40)
const fakeGit = (refs) => (_command, args) => {
  const ref = String(args[args.length - 1]).replace(/\^\{commit\}$/, '')
  return { status: refs.includes(ref) ? 0 : 1, stdout: '', stderr: '' }
}
ok('ci.resolve_base_skips_null_sha',
  resolveBase('', { CI_COMMIT_BEFORE_SHA: nullSha }, fakeGit(['HEAD~1'])) === 'HEAD~1')
ok('ci.resolve_base_prefers_mr',
  resolveBase('', { CI_MERGE_REQUEST_DIFF_BASE_SHA: 'mr-base' }, fakeGit(['mr-base', 'HEAD~1'])) === 'mr-base')

let excludesIgnoredFiles = false
const fakeDiff = (command, args) => {
  if (args.includes('--others')) {
    excludesIgnoredFiles = args.includes('--exclude-standard')
    return { status: 0, stdout: 'b.mjs\nc.mjs\n' }
  }
  if (args.includes('--diff-filter')) return { status: 0, stdout: '' }
  if (args[0] === 'diff') return { status: 0, stdout: 'a.mjs\nb.mjs\n' }
  return { status: 1, stdout: '' }
}
const files = changedFiles('HEAD', fakeDiff)
ok('ci.changed_files_untracked',
  JSON.stringify(files) === JSON.stringify(['a.mjs', 'b.mjs', 'c.mjs']), files.join(','))
ok('ci.changed_files_excludes_ignored', excludesIgnoredFiles,
  'git ls-files --others muss --exclude-standard verwenden')

if (failed) {
  console.log(`${failed} Pruefung(en) rot`)
  process.exit(1)
}
console.log('CI-Planer gruen (Bereiche, Bilder, Doku-Job, Grenzen)')
