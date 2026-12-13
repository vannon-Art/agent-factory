// Reine Ableitungen der Leitstand-Panels. Kein DOM, kein Store, kein Netz:
// der Test hält die Entscheidungen fest, die sonst nur in JSX stecken.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  bumpUnread,
  composeIntakeText,
  connectionLabel,
  formatRisk,
  intakeActionHint,
  isNearBottom,
  matchesAllTokensLower,
  primaryActionLabel,
  tokenizeQuery,
  truncationLabel,
} from '../web/panel-logic.js'
import {
  WORKSPACE_PARENT_KEY,
  WORKSPACE_STALE_NOTICE,
  condenseStatusText,
  missionHeadline,
  readRememberedParent,
  rememberParent,
  sessionViewReset,
  workspaceDialogAction,
  workspaceStartFallback,
  workspaceStartPath,
} from '../ui/ui-state.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const checks = []

function check(name, fn) {
  fn()
  checks.push(name)
}

check('label.mission', () => assert.equal(primaryActionLabel({ lane: 'mission' }), 'Mission starten'))
check('label.chat', () => assert.equal(primaryActionLabel({ lane: 'chat' }), 'Frage senden'))
check('label.quick', () => assert.equal(primaryActionLabel({ lane: 'quick' }), 'Job senden'))
check('label.live_gewinnt', () => assert.equal(primaryActionLabel({ lane: 'mission', live: true }), 'Nachricht senden'))
check('label.fallback', () => assert.equal(primaryActionLabel({}), 'Mission starten'))
check('hint.quick', () => assert.equal(intakeActionHint('quick'), 'Ein einzelner Job'))
check('hint.leer', () => assert.equal(intakeActionHint(null), ''))

check('scroll.nah', () => assert.equal(isNearBottom({ scrollHeight: 1000, scrollTop: 904, clientHeight: 96 }), true))
check('scroll.fern', () => assert.equal(isNearBottom({ scrollHeight: 1000, scrollTop: 100, clientHeight: 600 }), false))
check('scroll.ohne_element', () => assert.equal(isNearBottom(null), true))

check('unread.addiert', () => assert.equal(bumpUnread(2, 3), 5))
check('unread.ignoriert_negativ', () => assert.equal(bumpUnread(2, -3), 2))

check('text.task', () => assert.equal(composeIntakeText('  Auftrag  ', ''), 'Auftrag'))
check('text.kontext', () => assert.equal(composeIntakeText('Auftrag', '  Datei X  '), 'Auftrag\n\nKontext: Datei X'))
check('text.leer', () => assert.equal(composeIntakeText('', '   '), ''))

check('suche.token', () => {
  const tokens = tokenizeQuery('  Routing   Fehler ')
  assert.equal(tokens.length, 2)
  assert.equal(tokens[0], 'routing')
})
check('suche.und_treffer', () => assert.equal(matchesAllTokensLower('ein routing fehler im fallback', tokenizeQuery('routing fehler')), true))
check('suche.und_miss', () => assert.equal(matchesAllTokensLower('routing ohne problem', tokenizeQuery('routing fehler')), false))
check('suche.leer', () => assert.equal(matchesAllTokensLower('egal', []), true))

check('liste.alle', () => assert.equal(truncationLabel(false, 14), 'Alle anzeigen · 14'))
check('liste.weniger', () => assert.equal(truncationLabel(true, 14), 'Weniger anzeigen'))

check('conn.kurz', () => assert.equal(connectionLabel('live', { short: true }), 'live'))
check('conn.lang', () => assert.equal(connectionLabel('live'), 'Verbunden'))
check('conn.leer', () => assert.equal(connectionLabel('', { short: true }), 'rufe'))
check('conn.unbekannt', () => assert.equal(connectionLabel('wartet'), 'wartet'))

// Risiko in der Teamzeile: eine fehlende Zahl ist kein Messwert. Bei zu kleiner
// Stichprobe steht die Menge gegen die Mindestmenge, niemals "0 %".
check('risiko.zu_wenig', () => {
  const risk = formatRisk({
    cvar: null, cvarReason: 'n=5 < 37', cvarSamples: 5, cvarMinSamples: 37,
    wilsonLower: null, wilsonReason: 'keine abgeschlossenen oder fehlgeschlagenen Jobs', wilsonSamples: 0,
  })
  assert.match(risk.text, /zu wenig Messungen \(5\/37\)/)
  assert.doesNotMatch(risk.text, /0 %/)
  assert.equal(risk.measured, false)
})
check('risiko.messwert', () => {
  const risk = formatRisk({ cvar: 0.1543, cvarSamples: 24, cvarMinSamples: 37, cvarAlpha: 0.1, wilsonLower: 0.4902, wilsonReason: null, wilsonSamples: 10 })
  assert.match(risk.text, /CVaR 15 %/)
  assert.match(risk.text, /Wilson 49 %/)
  assert.match(risk.text, /n 24/)
})
check('risiko.wilson_leer', () => {
  const risk = formatRisk({ cvar: 0.2, cvarSamples: 21, cvarMinSamples: 37, wilsonLower: null, wilsonReason: 'keine abgeschlossenen oder fehlgeschlagenen Jobs', wilsonSamples: 0 })
  assert.match(risk.text, /Wilson keine Jobs/)
})
check('risiko.ohne_wert', () => assert.equal(formatRisk(null).text, 'Risiko nicht gemessen'))
// Ein alter Snapshot ohne `cvarMinSamples` faellt auf dieselbe Schwelle zurueck,
// die der Server misst (37). 36 war die alte, zirkulaere Zahl.
check('risiko.fallback_ist_serverwert', () => {
  const risk = formatRisk({ cvar: null, cvarSamples: 0, wilsonLower: null })
  assert.match(risk.text, /\(0\/37\)/)
})
check('risiko.keine_nachkommastellen', () => {
  const texts = [
    formatRisk({ cvar: null, cvarSamples: 5, cvarMinSamples: 20, wilsonLower: null }).text,
    formatRisk({ cvar: 0.1543, cvarSamples: 24, cvarMinSamples: 37, wilsonLower: 0.4902 }).text,
  ]
  for (const text of texts) assert.doesNotMatch(text, /\d+[.,]\d/)
})
check('risiko.titel_nennt_grund', () => {
  const risk = formatRisk({ cvar: null, cvarReason: 'n=3 < 37', cvarSamples: 3, cvarMinSamples: 37, wilsonLower: null, wilsonReason: 'keine abgeschlossenen oder fehlgeschlagenen Jobs' })
  assert.match(risk.title, /n=3 < 37/)
})

// --- Bedienfaelle aus dem Betrieb -----------------------------------------
// Erwartung jeweils vorab notiert; der Test haelt die Entscheidung fest, nicht
// die Pixel. Die Klick-/Ziehprobe selbst laeuft im Browser.

// Erwartung vorab: ein Druck auf ein zentriertes Symbol darf seine Lage nicht
// veraendern. Das globale button:active darf deshalb keine transform-Regel
// setzen (sie wuerde .pn-node zentrieren aufheben), sondern das additive
// translate. Sonst springt das Symbol beim Druecken und der Klick landet im
// Leeren — der Fehler aus dem Betrieb.
check('klick.druck_verschiebt_zentriertes_symbol_nicht', () => {
  const css = fs.readFileSync(path.join(ROOT, 'factory/ui/theme-base.css'), 'utf8')
  const activeRule = css.match(/button:active\s*\{([^}]*)\}/)?.[1] || ''
  assert.ok(!/transform\s*:/.test(activeRule), `button:active setzt transform: ${activeRule.trim()}`)
  assert.match(activeRule, /translate\s*:/, 'button:active nutzt translate')
  const stage = fs.readFileSync(path.join(ROOT, 'factory/ui/stage-room.css'), 'utf8')
  assert.match(stage, /\.pn-node\s*\{[^}]*transform:\s*translate\(-50%,\s*-50%\)/, '.pn-node zentriert per transform')
})

// Erwartung vorab: ein Druck auf den Hintergrund schliesst, ein Ziehen, das
// innen beginnt (auch ueber den Rand hinaus), schliesst nicht. Escape
// schliesst, Tab nicht.
check('auswahl.druck_auf_hintergrund_schliesst', () =>
  assert.equal(workspaceDialogAction({ kind: 'press', onBackdrop: true }), 'close'))
check('auswahl.ziehen_innen_schliesst_nicht', () =>
  assert.equal(workspaceDialogAction({ kind: 'press', onBackdrop: false }), null))
check('auswahl.escape_schliesst', () =>
  assert.equal(workspaceDialogAction({ kind: 'key', key: 'Escape' }), 'close'))
check('auswahl.tab_schliesst_nicht', () =>
  assert.equal(workspaceDialogAction({ kind: 'key', key: 'Tab' }), null))

// Erwartung vorab: der Startpfad ist der zuletzt gewaehlte Elternpfad, ein
// gezogener Ordner gewinnt, und beides ueberlebt einen Neustart der Oberflaeche
// (neuer Aufruf, gleicher Speicher).
const fakeStorage = (map = new Map()) => ({
  getItem: (key) => (map.has(key) ? map.get(key) : null),
  setItem: (key, value) => map.set(key, String(value)),
  map,
})
check('pfad.gemerkter_elternpfad_startet_voraus', () => {
  const storage = fakeStorage()
  rememberParent(storage, 'C:/work/kunden')
  assert.equal(workspaceStartPath({ remembered: readRememberedParent(storage) }), 'C:/work/kunden')
})
check('pfad.neustart_erhaelt_erinnerung', () => {
  const storage = fakeStorage()
  rememberParent(storage, 'C:/work/kunden')
  const afterRestart = fakeStorage(storage.map)
  assert.equal(readRememberedParent(afterRestart), 'C:/work/kunden')
})
check('pfad.gezogener_ordner_gewinnt', () =>
  assert.equal(workspaceStartPath({ seed: 'D:/neu', remembered: 'C:/work/kunden' }), 'D:/neu'))
check('pfad.startwert_wenn_nichts_gemerkt', () =>
  assert.equal(workspaceStartPath({}), ''))
// Erwartung vorab: ein gemerkter Pfad, der nicht mehr existiert, faellt sauber
// auf den Startwert und nennt den Grund, statt in einen Fehler zu laufen.
check('pfad.weg_faellt_auf_startwert', () => {
  const fallback = workspaceStartFallback({ remembered: 'C:/weg', failed: true })
  assert.equal(fallback.path, '')
  assert.equal(fallback.notice, WORKSPACE_STALE_NOTICE)
  assert.equal(fallback.retry, true)
  assert.match(fallback.notice, /nicht mehr erreichbar/)
})
check('pfad.erreichbar_bleibt_stehen', () => {
  const kept = workspaceStartFallback({ remembered: 'C:/da', failed: false })
  assert.equal(kept.path, 'C:/da')
  assert.equal(kept.notice, '')
})
check('pfad.schluessel_stabil', () =>
  assert.equal(WORKSPACE_PARENT_KEY, 'factory.workspace.parentPath.v1'))

// Erwartung vorab: ein Sessionwechsel setzt Sicht, Filter, offene Akte und
// Formularreste zurueck, laesst aber Voreinstellungen (Projektlabel,
// Workspace-Wahl) und den gemerkten Elternpfad unberuehrt.
check('session.sicht_wird_zurueckgesetzt', () => {
  const patch = sessionViewReset()
  assert.equal(patch.healthFilter, null)
  assert.equal(patch.focusAgent, null)
  assert.equal(patch.focusKey, null)
  assert.equal(patch.drawer.open, false)
  assert.deepEqual(Object.keys(patch).sort(), ['drawer', 'focusAgent', 'focusKey', 'healthFilter'])
})
check('session.voreinstellungen_bleiben', () => {
  const before = { projectLabel: 'Mein-Projekt', selectedWorkspace: 'ws-1' }
  const after = { ...before, ...sessionViewReset() }
  assert.equal(after.projectLabel, 'Mein-Projekt')
  assert.equal(after.selectedWorkspace, 'ws-1')
  assert.equal(after.healthFilter, null)
})

// Erwartung vorab: zwei Saetze statt eines Absatzes; Feldnamen und Zahlen-
// kolonnen verschwinden aus dem Fliesstext, aber der Code, der eine
// Entscheidung traegt (exit 95), bleibt als Fakt sichtbar. Der rohe Text
// bleibt vollstaendig erhalten.
check('text.zwei_saetze', () =>
  assert.equal(condenseStatusText('Erster Satz. Zweiter Satz. Dritter Satz.').text, 'Erster Satz. Zweiter Satz.'))
check('text.feldnamen_raus_fakt_bleibt', () => {
  const result = condenseStatusText('Stufe plan fehlgeschlagen (Job exit 95, Baumfehler 1, Gatefehler 1, ok). Plan liegt vor. Der Rest steht im Bericht.')
  assert.equal(result.text, 'Stufe plan fehlgeschlagen. Plan liegt vor.')
  assert.ok(result.facts.join(' ').includes('exit 95'), result.facts.join(' | '))
  assert.equal(result.truncated, true)
  assert.ok(result.raw.includes('Gatefehler 1'), 'Rohdaten bleiben erhalten')
})
check('text.job_id_raus', () => {
  const result = condenseStatusText('Der Delegierte hat geliefert (job-mxh5m8eg-b414bc).')
  assert.equal(result.text, 'Der Delegierte hat geliefert.')
  assert.equal(result.facts[0], 'job-mxh5m8eg-b414bc')
})
check('text.leer', () => assert.deepEqual(condenseStatusText('   '), { text: '', facts: [], raw: '', truncated: false }))
check('text.deckel', () => {
  const long = condenseStatusText('Ein sehr langer Satz ohne Punkt ' + 'x'.repeat(400))
  assert.ok(long.text.length <= 220, String(long.text.length))
})
check('kopf.ein_satz', () =>
  assert.equal(missionHeadline({ state: 'blocked', index: 0, total: 7, replanPending: true }), 'Blockiert in Stufe 1 von 7 — die Neuplanung läuft.'))
check('kopf.fertig', () =>
  assert.equal(missionHeadline({ state: 'complete', index: 3, total: 4 }), 'Abgeschlossen nach 4 Stufen.'))
check('kopf.ohne_stufen', () => assert.equal(missionHeadline({}), ''))

console.log(`panel-logic: ${checks.length} Prüfungen grün`)
