// Pflichtfaelle fuer die Hub-Anzeigehelfer: ehrliche Normalisierung,
// Level-Titel, Fortschritt, Fehlertexte, Figuren-Karten aus echten Daten und
// kein Durchreichen unbekannter Felder.
import { test, eq, ok, notOk, includes } from '../helpers/harness.mjs'
import {
  hubError,
  hubFigureCards,
  hubKindLabel,
  hubLevelTitle,
  hubUpgradeProgress,
  normalizeHub,
} from '../../factory/app/client/hub.mjs'

export const required = [
  'ui.hub.normalize_snapshot',
  'ui.hub.labels_and_progress',
  'ui.hub.error_messages',
  'ui.hub.figure_cards_merge_real_progress',
  'ui.hub.no_raw_fields_leak',
]

test('ui.hub.normalize_snapshot', () => {
  const empty = normalizeHub(null)
  eq(empty.xp, 0)
  eq(empty.level, 1)
  eq(empty.nextLevelXp, null)
  eq(empty.progress, 0)
  eq(empty.upgrades, [])
  eq(empty.figures, {})
  eq(empty.stats.completedJobs, 0)

  const direct = normalizeHub({
    xp: 42, level: 2, nextLevelXp: 140, levelFloor: 50, progress: 150,
    stats: { completedJobs: 2, deliveries: 1, evolutionRuns: 3, kaputt: -4 },
    upgrades: [
      { id: 'handoff-schmiede', kind: 'prompt', title: 'Handoff', lore: 'L', effect: 'E', requirementLabel: '1 Quest', current: 2, target: 1, eligible: true, unlocked: true },
      { id: '', title: 'ohne ID' }, null, { title: 'ohne ID' }, { id: 'weitblick', kind: 'unbekannt', current: -1, target: 'x' },
    ],
    figures: {
      editor: { xp: 12, level: 1, skills: { 'diff-guard': { xp: 12, level: 2 }, kaputt: null } },
      leer: null,
    },
  })
  eq(direct.xp, 42)
  eq(direct.level, 2)
  eq(direct.progress, 100)
  eq(direct.stats.completedJobs, 2)
  eq(direct.stats.deliveries, 1)
  eq(direct.stats.evolutionRuns, 3)
  eq(direct.stats.promptBlocks, 0)
  eq(direct.stats.kaputt, undefined)
  eq(direct.upgrades.length, 2)
  eq(direct.upgrades[0].unlocked, true)
  eq(direct.upgrades[0].eligible, true)
  eq(direct.upgrades[1].current, 0)
  eq(direct.upgrades[1].target, 0)
  eq(direct.upgrades[1].eligible, false)
  eq(direct.upgrades[1].unlocked, false)
  eq(direct.figures.editor.xp, 12)
  eq(direct.figures.editor.skills['diff-guard'], { xp: 12, level: 2 })
  eq(Object.keys(direct.figures.editor.skills), ['diff-guard'])
  eq(direct.figures.leer, undefined)

  const nested = normalizeHub({ hub: { xp: 5, upgrades: [], figures: {} } })
  eq(nested.xp, 5)
  const invalid = normalizeHub({ xp: -3, level: 'zwei', progress: -9, stats: null, upgrades: {} })
  eq(invalid.xp, 0)
  eq(invalid.level, 1)
  eq(invalid.progress, 0)
})

test('ui.hub.labels_and_progress', () => {
  eq(hubKindLabel('prompt'), 'Prompt')
  eq(hubKindLabel('skill'), 'Skill')
  eq(hubKindLabel('config'), 'Konfiguration')
  eq(hubKindLabel('quatsch'), 'Verbesserung')
  eq(hubLevelTitle(1), 'Neuankoemmling')
  eq(hubLevelTitle(2), 'Lehrling')
  eq(hubLevelTitle(3), 'Gesellin')
  eq(hubLevelTitle(4), 'Meisterin')
  eq(hubLevelTitle(5), 'Veteranin')
  eq(hubLevelTitle(6), 'Legende')
  eq(hubLevelTitle(99), 'Legende')
  eq(hubLevelTitle('x'), 'Neuankoemmling')

  eq(hubUpgradeProgress({ current: 1, target: 3 }), { current: 1, target: 3, percent: 33, label: '1/3' })
  eq(hubUpgradeProgress({ current: 5, target: 2 }), { current: 5, target: 2, percent: 100, label: '2/2' })
  eq(hubUpgradeProgress({ current: -1, target: 0 }), { current: 0, target: 0, percent: 0, label: '0/0' })
  eq(hubUpgradeProgress(null), { current: 0, target: 0, percent: 0, label: '0/0' })
})

test('ui.hub.error_messages', () => {
  includes(hubError({ code: 'hub_disabled' }), 'Evolution')
  includes(hubError({ code: 'hub_upgrade_locked', message: 'Voraussetzung fehlt: 1 Quest' }), 'Voraussetzung fehlt')
  eq(hubError({ code: 'hub_upgrade_unknown' }), 'Diese Verbesserung kennt der Hub nicht.')
  includes(hubError({ code: 'unauthorized' }), 'Token')
  includes(hubError({ status: 500 }), 'Server')
  ok(hubError({ code: 'netz', message: 'kaputt' }).includes('kaputt'))
  eq(hubError(null), 'Hub konnte nicht geladen werden.')
})

test('ui.hub.figure_cards_merge_real_progress', () => {
  const cast = [
    { id: 'lhytaria', role: 'editor', name: 'Lhytaria', accent: '#c29bff', perspective: 'Die Edit-Expertin' },
    { id: 'vannon', role: 'main', name: 'Vannon', accent: '#ffae82', perspective: 'Der Schmiedemeister' },
  ]
  const figures = {
    editor: { xp: 20, level: 1, skills: { 'diff-guard': { xp: 20, level: 2 } } },
    tester: { xp: 8, level: 1, skills: { 'test-plan': { xp: 8, level: 1 } } },
    leer: { xp: 'kaputt', level: null, skills: {} },
  }
  const cards = hubFigureCards(figures, cast)
  eq(cards.length, 3)
  eq(cards[0].role, 'editor')
  eq(cards[0].known, true)
  eq(cards[0].progress.hasProgress, true)
  eq(cards[0].progress.xp, 20)
  eq(cards[0].progress.skills, [{ id: 'diff-guard', level: 2, xp: 20 }])
  eq(cards[1].role, 'main')
  eq(cards[1].known, true)
  eq(cards[1].progress.hasProgress, false)
  eq(cards[2].role, 'tester')
  eq(cards[2].known, false)
  eq(cards[2].name, '')
  eq(cards[2].progress.hasProgress, true)
  const none = hubFigureCards(null, null)
  eq(none.length, 0)
})

test('ui.hub.no_raw_fields_leak', () => {
  const normalized = normalizeHub({
    xp: 10,
    apiKey: 'secret-key',
    stats: { completedJobs: 1, geheim: 'secret-key' },
    upgrades: [{ id: 'handoff-schmiede', title: 'T', geheim: 'secret-key' }],
    figures: { editor: { xp: 5, level: 1, skills: { a: { xp: 5, level: 1, geheim: 'secret-key' } }, geheim: 'secret-key' } },
  })
  const text = JSON.stringify(normalized)
  notOk(text.includes('secret-key'), 'unbekannte Felder duerfen nicht durchgereicht werden')
  ok(!Object.prototype.hasOwnProperty.call(normalized, 'apiKey'))
})
