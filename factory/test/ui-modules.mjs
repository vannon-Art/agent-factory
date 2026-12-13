// UI-Struktur: ein Einstieg, ein PNG-Manifest, eine Registry, keine Altlast.
//
// Der Lauf ersetzt die frueheren ID-Pruefungen des klassischen Leitstands: die
// Datei, die sie prueften, existiert nicht mehr. Geprueft wird hier, was die
// neue Struktur traegt — dass jede Buehnendatei im Baum liegt, dass das
// Manifest keine toten Pfade kennt, dass die Registry doppelte Slots ablehnt
// und dass die Shell ihre Panels wirklich aus der Registry nimmt.
import fs from 'node:fs'
import path from 'node:path'
import { register } from 'node:module'
import { fileURLToPath } from 'node:url'

register(new URL('./ui-app-loader.mjs', import.meta.url))

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const UI_DIR = path.join(ROOT, 'factory', 'ui')
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8')
const exists = (rel) => fs.existsSync(path.join(ROOT, rel))

let failed = 0
let checks = 0
const ok = (name, condition, detail = '') => {
  checks += 1
  if (condition) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else { failed += 1; console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`) }
}

// --- 1. Kein Legacy-Einstieg mehr ----------------------------------------
const LEGACY = [
  'factory/ui/index.html', 'factory/ui/app.js', 'factory/ui/panels.js',
  'factory/ui/boot.js', 'factory/ui/theme.css', 'factory/ui/studio.js',
  'factory/ui/webgl-room.js', 'factory/ui/bridges.js', 'factory/ui/buehne.js',
  'factory/ui/scene.js', 'factory/ui/graph.js', 'factory/ui/graph-scene.js',
  'factory/ui/canvas-edges.js', 'factory/ui/projection.js',
  'factory/ui/performance.js', 'factory/ui/drawer.js', 'factory/ui/chats.js',
  'factory/ui/jobtable.js', 'factory/ui/jobform.js', 'factory/ui/team.js',
  'factory/ui/history.js', 'factory/ui/release.js', 'factory/ui/ambient.js',
]
const stillThere = LEGACY.filter(exists)
ok('ui.legacy_removed', stillThere.length === 0, stillThere.length ? stillThere.join(', ') : `${LEGACY.length} Dateien entfernt`)

// Jedes verbliebene UI-Modul muss ohne die geloeschten Module auskommen.
// Drei Pfade sind absichtlich keine Dateien, sondern Alias-Routen des Daemons
// (/ui/domain.js, /ui/release-domain.js, /ui/weights.js liefern Servermodule).
const ALIASES = new Set(['domain', 'release-domain', 'weights'])
const uiModules = fs.readdirSync(UI_DIR).filter((name) => name.endsWith('.js'))
const danglingImports = []
for (const name of uiModules) {
  const source = read('factory/ui/' + name)
  for (const match of source.matchAll(/from '\/ui\/([a-z0-9-]+)\.js'/g)) {
    if (ALIASES.has(match[1])) continue
    if (!exists('factory/ui/' + match[1] + '.js')) danglingImports.push(`${name} -> ${match[1]}.js`)
  }
}
ok('ui.no_dangling_ui_imports', danglingImports.length === 0, danglingImports.join(', ') || `${uiModules.length} Module geprueft`)

// --- 2. Ein HTML-Einstieg, eine Stylesheet-Kette -------------------------
const htmlFiles = fs.readdirSync(UI_DIR).filter((name) => name.endsWith('.html'))
ok('ui.single_html_entry', htmlFiles.length === 1 && htmlFiles[0] === 'l4.html', htmlFiles.join(', '))
const html = read('factory/ui/l4.html')
ok('ui.html_links_fonts_and_theme',
  /<link[^>]+href="\/ui\/fonts\.css"/.test(html) && /<link[^>]+href="\/ui\/theme-l4\.css"/.test(html) && /\/ui\/l4-boot\.js/.test(html),
  'fonts.css + theme-l4.css + l4-boot.js')
const themeL4 = read('factory/ui/theme-l4.css')
ok('ui.theme_chain',
  themeL4.startsWith('@import url("/ui/theme-base.css");') && themeL4.includes('@import url("/ui/stage-room.css");'),
  'theme-base + stage-room')

// --- 3. Das PNG-Manifest ist die einzige Pfadwahrheit -------------------
// Die Dateien selbst liegen nicht im Paket; sie kommen aus dem Asset-Store.
// Hier zaehlt der Pfadvertrag, nicht der Besitz. `assets-check.mjs` prueft die
// Dateien nach dem Abruf.
const assets = await import('../web/ui/assets.js')
const stagePaths = assets.stageAssetPaths()
const badPaths = stagePaths.filter((url) => !/^\/ui\/[a-z0-9-]+\.png$/.test(url))
ok('ui.stage_asset_paths', badPaths.length === 0,
  badPaths.length ? badPaths.join(', ') : `${stagePaths.length} Pfade`)
ok('ui.stage_assets_complete',
  assets.SITUATIONS.length === 6 && assets.STAGE_PROPS.length === 5 &&
  assets.CORE_STATE_AGENTS.length === 4 && assets.STAGE_STATES.length === 9 &&
  stagePaths.length === 6 + 6 + 5 + 36 + assets.guildAssetPaths().length,
  `${assets.SITUATIONS.length} Situationen · ${assets.STAGE_PROPS.length} Requisiten · ${stagePaths.length} Pfade`)

// --- 4. Uhr und Fallback sind deterministisch ---------------------------
const at = (hour) => new Date(2026, 11, 8, hour, 30, 0)
const hourCases = [
  [2, 'deepnight'], [6, 'morning'], [12, 'midday'], [18, 'dusk'], [22, 'night'],
]
const wrongHour = hourCases.filter(([hour, expected]) => assets.situationFor(at(hour), []) !== expected)
ok('ui.situation_follows_clock', wrongHour.length === 0,
  wrongHour.map(([hour, expected]) => `${hour}h!==${expected}`).join(', ') || '5 Uhrzeiten')
const noon = at(12).getTime()
const storm = assets.situationFor(at(12), [{ finishedAt: new Date(noon - 30_000).toISOString(), exit: 1 }])
const calm = assets.situationFor(at(12), [{ finishedAt: new Date(noon - 600_000).toISOString(), exit: 1 }])
ok('ui.situation_storm_only_recent', storm === 'storm' && calm === 'midday', `${storm}/${calm}`)
ok('ui.situation_normalizes_unknown', assets.normalizeSituation('nope') === 'morning' && assets.roomSrc('nope').endsWith('room-morning-stage.png'), 'morning')

// --- 5. Registry-Vertrag ------------------------------------------------
const { createUiRegistry } = await import('../web/ui/registry.js')
const registry = createUiRegistry()
registry.add('rail', { id: 'b', label: 'B', mount: () => null, order: 20 })
registry.add('rail', { id: 'a', label: 'A', mount: () => null, order: 10 })
registry.add('rail', { id: 'group', label: 'G', group: true, subnav: true, order: 30 })
const ordered = registry.list('rail').map((entry) => entry.id).join(',')
ok('ui.registry_orders_by_order', ordered === 'a,b,group', ordered)
const duplicates = (() => { try { registry.add('rail', { id: 'a', mount: () => null }); return false } catch { return true } })()
ok('ui.registry_rejects_duplicate_id', duplicates, 'doppelte id wirft')
const unknownArea = (() => { try { registry.add('nope', { id: 'x', mount: () => null }); return false } catch { return true } })()
ok('ui.registry_rejects_unknown_area', unknownArea, 'fremder Bereich wirft')
const missingMount = (() => { try { registry.add('rail', { id: 'x' }); return false } catch { return true } })()
ok('ui.registry_requires_mount', missingMount, 'Panel ohne mount wirft')
const doubleTopbar = (() => {
  try { createUiRegistry().set('topbar', { id: 'a', mount: () => null }); return false } catch { return true }
})()
ok('ui.registry_single_slot', doubleTopbar === false, 'Topbar einmal setzbar')

// --- 6. Die Shell nimmt ihre Teile aus der Registry ---------------------
const app = read('factory/web/App.jsx')
ok('ui.shell_uses_registry',
  app.includes("from './ui/panels.jsx'") && app.includes("ui.list('rail')") && app.includes("ui.list('stage')") && app.includes("ui.list('overlay')"),
  'App.jsx liest rail/stage/overlay aus der Registry')
ok('ui.shell_has_no_hardcoded_panels',
  !app.includes('OrchestratorChatPanel') && !app.includes('SmartRouterGraph') && !app.includes('WorkspaceSidebar'),
  'keine Panel-Importe in der Shell')
const panels = read('factory/web/ui/panels.jsx')
const railIds = [...panels.matchAll(/ui\.add\('rail',\s*\{\s*id: '([a-z-]+)'/g)].map((match) => match[1])
const monitorIds = [...panels.matchAll(/ui\.add\('monitor',\s*\{\s*id: '([a-z-]+)'/g)].map((match) => match[1])
ok('ui.registry_covers_store_tabs',
  ['chat', 'mission', 'monitor'].every((id) => railIds.includes(id)) &&
  ['ledger', 'trace', 'sessions'].every((id) => monitorIds.includes(id)),
  `rail=${railIds.join(',')} · monitor=${monitorIds.join(',')}`)
const stages = [...panels.matchAll(/ui\.add\('stage',\s*\{\s*id: '([a-z-]+)'/g)].map((match) => match[1])
ok('ui.registry_covers_stage_views', ['swarm', 'bureau', 'router'].every((id) => stages.includes(id)), stages.join(','))
const stageIsland = read('factory/web/StageIsland.jsx')
ok('ui.stage_host_is_generic',
  /active\.mount\(\{ store, stageBridge/.test(stageIsland) && !stageIsland.includes('renderGraph'),
  'StageIsland mountet den Registry-Eintrag')
const bureauWorkspace = read('factory/web/ui/stage/BureauWorkspace.jsx')
const bureauStage = read('factory/web/ui/stage/BureauStage.jsx')
ok('ui.bureau_modules_split',
  bureauWorkspace.includes('BureauStage') && bureauWorkspace.includes('BureauContext') &&
  bureauStage.includes('BureauCanvas') && bureauStage.includes('BureauWebGL') &&
  exists('factory/ui/bureau-layout.js') && exists('factory/ui/bureau-motion.js') && exists('factory/ui/bureau-canvas.js') && exists('factory/ui/bureau-webgl.js'),
  'Projektion, Layout, Bewegung, Canvas, WebGL getrennt')
ok('ui.bureau_render_layers',
  read('factory/ui/bureau.css').includes('.bureau-canvas') && read('factory/ui/bureau.css').includes('.bureau-webgl') &&
  app.includes('data-stage={stageView}'),
  'Canvas/WebGL im Stylesheet, Stage am Root')

// --- 7. Die Buehne ist PNG-first ---------------------------------------
const swarm = read('factory/web/ui/stage/SwarmStage.jsx')
const room = read('factory/web/ui/stage/RoomStage.jsx')
ok('ui.stage_renders_room_png',
  room.includes('roomSrc(current)') && room.includes("className=\"pn-room-props\"") && room.includes('pn-room-wipe'),
  'Raum, Requisiten, Wipe')
const agentFace = read('factory/web/ui/agent/AgentFace.jsx')
ok('ui.stage_renders_faces',
  agentFace.includes('resolveAgentVisual') && agentFace.includes('stateCutForPool') && agentFace.includes('AgentIcon') && swarm.includes('<AgentFace') && swarm.includes('png-plate') === false && swarm.includes('pn-plate'),
  'Gesichtskette im Modul, Namensschild auf der Buehne')
ok('ui.agent_modules_separate',
  !/from ['"]react/.test(read('factory/ui/agent-visuals.js')) && !agentFace.includes('buildScene') && read('factory/web/ui/agent/AgentPager.jsx').includes('onPage'),
  'Darstellungs-Vertrag ohne React, Gesicht ohne Szenenlogik, Pager ohne Zustand')
ok('ui.stage_has_no_second_renderer',
  !exists('factory/ui/studio.js') && !exists('factory/ui/webgl-room.js') && !swarm.includes('webgl') && !swarm.includes('renderGraph'),
  'kein Studio/WebGL-Pfad')

// --- 9. Werkbericht: Ton, Struktur und saubere Prosa -------------------
const { AGENT_REPORT_PROFILES, MAIN_REPORT_PROFILES, agentProfileFor, buildJobReport, normalizeReportSettings } = await import('../ui/job-report.js')
const reportFixture = {
  id: 'job-report-test', role: 'editor', state: 'complete', status: 'complete', exit: 0,
  task: 'Die Datei factory/lib/status.mjs prüfen', model: 'test/model',
  createdAt: '2026-12-09T10:00:00.000Z', finishedAt: '2026-12-09T10:02:30.000Z',
  contract: {
    role: 'editor', status: 'complete', summary: 'Die Datei ist geprüft und die Ausgabe stimmt.',
    evidence: ['factory/lib/status.mjs:1'], acceptance: 'Die Ausgabe stimmt.',
    board: { checked: ['orchestrator'], knownIssues: [] },
  },
  usage: { prompt_tokens: 120, completion_tokens: 30 },
}
const report = buildJobReport(reportFixture, { tone: 'sachlich', note: 'Kurz an das Team.' })
// Neuer Anspruch: keine Struktur-Auswahl mehr. Eine feste Fassung in der
// Stimme des Agenten (Lhytaria: knapp), Abschnitte ergebnis/fokus/belege/notiz.
ok('ui.report_has_tone_and_structure',
  report.settings.tone === 'knapp' && !('structure' in report.settings) &&
  report.sections.some((section) => section.id === 'ergebnis' || section.id === 'verlauf') &&
  report.sections.some((section) => section.id === 'belege') && report.sections.some((section) => section.id === 'notiz'),
  report.sections.map((section) => section.id).join(','))
ok('ui.report_has_five_agent_profiles',
  MAIN_REPORT_PROFILES.length === 5 &&
  new Set(MAIN_REPORT_PROFILES.map((profile) => profile.layout)).size === 5 &&
  new Set(MAIN_REPORT_PROFILES.map((profile) => profile.aspect)).size === 5 &&
  ['orchestrator', 'main', 'editor', 'evil-twin', 'crosscheck'].every((role) => AGENT_REPORT_PROFILES[role]),
  MAIN_REPORT_PROFILES.map((profile) => `${profile.name}:${profile.layout}`).join(' · '))
const canonical = { orchestrator: 'Shinon', main: 'Vannon', editor: 'Lhytaria', 'evil-twin': 'Lillith', crosscheck: 'Jenova' }
ok('ui.report_profiles_are_canonical',
  MAIN_REPORT_PROFILES.every((profile) => canonical[profile.id] === profile.name) &&
  MAIN_REPORT_PROFILES.every((profile) => profile.roleTitle && profile.perspective && profile.portraitRole === profile.role) &&
  MAIN_REPORT_PROFILES.every((profile) => profile.image && !profile.outputs && !profile.neverSay) &&
  AGENT_REPORT_PROFILES['legacy-shinon'] === undefined && agentProfileFor('legacy-lhytaria').id === 'editor',
  MAIN_REPORT_PROFILES.map((profile) => `${profile.name}:${profile.roleTitle}:${profile.portraitRole}`).join(' · '))
const roleReports = ['orchestrator', 'main', 'editor', 'evil-twin', 'crosscheck'].map((role) => buildJobReport({ ...reportFixture, id: 'job-' + role, role }))
ok('ui.report_voice_follows_the_agent',
  roleReports.every((entry) => entry.settings.tone === entry.profile.tone && entry.lead.includes(entry.name)) &&
  report.name === 'Lhytaria' && report.profileId === 'editor' && report.lead.includes('Lhytaria'),
  roleReports.map((entry) => `${entry.name}:${entry.voice}`).join(' · '))
ok('ui.report_layouts_are_distinct',
  roleReports.every((entry) => entry.layout === entry.profile.layout && entry.sections.some((section) => section.id.startsWith('fokus-'))),
  roleReports.map((entry) => `${entry.name}:${entry.layout}:${entry.sections.map((section) => section.id).join('/')}`).join(' · '))
const reportPopup = read('factory/web/JobReportPopup.jsx')
ok('ui.report_typography_not_technical',
  !/var\(--mono\)|monospace|font-mono/i.test(reportPopup) &&
  themeL4.includes('.jr-window.is-layout-uhrwerk .jr-section p') &&
  themeL4.includes('font-family: var(--serif)') &&
  themeL4.includes('.jr-window.is-layout-pruefblatt .jr-hero h2'),
  'Fließtext in Serif/Sans, kein Mono im Bericht')
const interimFixture = buildJobReport({
  ...reportFixture, id: 'job-interim-test', role: 'evil-twin', state: 'running', status: 'running', exit: null,
  compression: {
    id: 'compression-test', level: 'agent', levelLabel: 'Agent', method: 'evidence-sieve',
    beforeBytes: 2400, afterBytes: 900, savedBytes: 1500, reason: 'turn_round', hasSubstance: true,
    substanceReasons: ['failed_check'],
    substanceLines: ['Die Prüfung ist gekippt, weil ein Zugang mit fehlender Berechtigung abgewiesen wurde.'],
    digest: '[KONTEXT VERDICHTET · Agent · evidence-sieve]\n3 ältere Nachrichten zusammengefasst.\nBelege und Entscheidungen:\n- factory/lib/status.mjs:1',
    evidence: ['factory/lib/status.mjs:1'], summary: 'Der Kontext wurde für die nächste Runde verdichtet.',
  },
})
// Neuer Anspruch: kein Bericht an jeder Kompression, keine Zähler/Pfade,
// Haltung vom Berichterstatter (Lillith verwirft die bequeme Richtung).
ok('ui.interim_report_at_every_compression',
  interimFixture.kind === 'compression' && interimFixture.compressionId === 'compression-test' &&
  interimFixture.hasSubstance === true &&
  interimFixture.sections.some((section) => section.id === 'verlauf' && section.body.includes('Prüfung ist gekippt')) &&
  interimFixture.sections.some((section) => section.id === 'fokus-evil-twin') &&
  interimFixture.stamp === 'Prüfung gekippt' &&
  !/factory\/|\d+\s*Beleg|Ausgabe:|\d[\d.,]*\s*kB/.test(JSON.stringify(interimFixture.sections)) &&
  buildJobReport(interimFixture.job).sections.some((section) => section.id === 'verlauf'),
  interimFixture.sections.map((section) => section.id).join(',') + ' :: ' + interimFixture.lead.slice(0, 80))
const jenovaInterim = buildJobReport({
  ...reportFixture, id: 'job-jenova-test', role: 'crosscheck', state: 'running', status: 'running', exit: null,
  compression: {
    id: 'compression-jenova', level: 'turn', levelLabel: 'Turn', hasSubstance: true,
    substanceReasons: ['acceptance'],
    substanceLines: ['Die Abnahme ist erreicht und durch Belege gedeckt.'],
    digest: '', evidence: [], summary: '',
  },
})
ok('ui.jenova_voice_doubts_unbacked_claim',
  jenovaInterim.name === 'Jenova' && jenovaInterim.lead.includes('Zeugenstand') &&
  jenovaInterim.sections.some((s) => s.id.startsWith('fokus-') && /anzweifeln|nicht belegt/.test(s.body || '')),
  jenovaInterim.lead.slice(0, 100))
ok('ui.no_sixth_voice',
  agentProfileFor('team-lead').id === 'orchestrator' && agentProfileFor('agent').id === 'main' &&
  agentProfileFor('unbekannt').id === 'main',
  'Unbekannte Rollen erben eine der fuenf Stimmen, keine Werkstatt-Stimme')
const vannonBlocked = buildJobReport({
  ...reportFixture, role: 'main', state: 'blocked', status: 'blocked', exit: 1,
  contract: { ...reportFixture.contract, acceptance: '' },
})
ok('ui.vannon_stamp_follows_acceptance',
  vannonBlocked.stamp === 'Nicht abgenommen',
  `blockiert:${vannonBlocked.stamp}`)
ok('ui.report_writes_clean_sentences',
  /\.$/.test(report.lead) && /\.$/.test(report.quote) && !report.lead.includes('CONTRACT') && !report.lead.includes('{'),
  report.lead.slice(0, 90))
ok('ui.report_normalizes_settings',
  normalizeReportSettings({ tone: 'unbekannt', structure: 'auch-neu', note: '  zu   lang  ' }).tone === 'sachlich' &&
  !('structure' in normalizeReportSettings({ structure: 'auch-neu' })) &&
  normalizeReportSettings({ note: '  zu   lang  ' }).note === 'zu lang',
  'Fallback sachlich, Struktur ignoriert, Notiz normalisiert')
ok('ui.report_no_menu_or_palette',
  !read('factory/web/JobReportPopup.jsx').includes('REPORT_STRUCTURES') &&
  !read('factory/web/JobReportPopup.jsx').includes('Ausgabe:') &&
  !read('factory/web/ReportShelf.jsx').includes('bei jeder Verdichtung'),
  'Kein Struktur-Menue, keine Ausgabe-Palette, kein Verdichtungs-Automatismus')

if (failed) {
  console.log(`UI-Struktur rot: ${failed} von ${checks} FAIL`)
  process.exitCode = 1
} else {
  console.log(`UI-Struktur gruen (${checks} Pruefungen)`)
}
