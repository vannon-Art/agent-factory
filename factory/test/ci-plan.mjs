// Der CI-Planer ist die Stelle, an der ein Diff zu Jobs wird. Ein Fehler hier
// ist still: die Pipeline laeuft, nur eben die falschen Suiten. Deshalb prueft
// dieser Test die reine Funktion, ohne Git und ohne Netz.
import {
  NODE_VERSION, changedFiles, planFor, renderPipeline, resolveBase,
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
const uiMatrix = JSON.parse(renderPipeline(uiPlan))
ok('ci.ui_browser_area', uiPlan.areas.includes('ui')
  && uiMatrix.include.length === 1 && uiMatrix.include[0].area === 'ui'
  && uiMatrix.include[0].browser === true && uiMatrix.include[0].node === NODE_VERSION,
  `${uiPlan.areas.join(',')} · browser=${uiMatrix.include[0]?.browser}`)

const docsPlan = planFor(['factory/docs-dataflow/06-runtime-status.md'], { includeDependents: false })
ok('ci.docs_area', docsPlan.areas.includes('docs') && docsPlan.suites.includes('baselineGate'),
  `${docsPlan.areas.join(',')} · ${docsPlan.suites.join(',')}`)
const docsMatrix = JSON.parse(renderPipeline(docsPlan))
ok('ci.docs_node_version', docsMatrix.include.length === 1
  && docsMatrix.include[0].area === 'docs' && docsMatrix.include[0].node === NODE_VERSION,
  `node=${docsMatrix.include[0]?.node}`)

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

const emptyMatrix = JSON.parse(renderPipeline({ areas: [], suites: [] }))
ok('ci.empty_is_docs_job', emptyMatrix.include.length === 1
  && emptyMatrix.include[0].area === 'docs'
  && emptyMatrix.include[0].command === 'npm run test:docs',
  emptyMatrix.include[0]?.command || 'leer')

const routerMatrix = JSON.parse(renderPipeline(libPlan))
ok('ci.matrix_job_count', routerMatrix.include.length === libPlan.areas.length,
  `${routerMatrix.include.length}/${libPlan.areas.length}`)
ok('ci.matrix_structure',
  routerMatrix.include.length > 0
  && routerMatrix.include.every((job) => job.area && job.command && typeof job.browser === 'boolean' && job.node === NODE_VERSION)
  && routerMatrix.include.some((job) => job.command.includes('node factory/test/verify.mjs --scope router')),
  routerMatrix.include.map((job) => job.area).join(' '))
ok('ci.matrix_docs_job', docsMatrix.include.length === 1 && docsMatrix.include[0].area === 'docs',
  'auch der Doku-Job ist eine Matrix-Zeile')

const fastMatrix = JSON.parse(renderPipeline(fastPlan, { fast: true }))
ok('ci.matrix_fast_flag', fastMatrix.include.some((job) => job.command.includes('--scope router --fast')),
  'Flag steht im Kommando')

const nullSha = '0'.repeat(40)
const fakeGit = (refs) => (_command, args) => {
  const ref = String(args[args.length - 1]).replace(/\^\{commit\}$/, '')
  return { status: refs.includes(ref) ? 0 : 1, stdout: '', stderr: '' }
}
ok('ci.resolve_base_skips_null_sha',
  resolveBase('', { CI_COMMIT_BEFORE_SHA: nullSha }, fakeGit(['HEAD~1'])) === 'HEAD~1')
ok('ci.resolve_base_prefers_pr_base',
  resolveBase('', { GITHUB_BASE_REF: 'main' }, fakeGit(['origin/main', 'HEAD~1'])) === 'origin/main')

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
console.log('CI-Planer gruen (Bereiche, Matrix, Doku-Job, Grenzen)')
