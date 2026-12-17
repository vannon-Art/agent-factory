// Statische Pflichtfaelle fuer den UI-Hausputz: tote Zustandslabels und
// CSS-Reste duerfen nicht zurueckkehren, echte Zustaende bleiben gelabelt.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, eq, ok, notOk, includes } from '../helpers/harness.mjs'

export const required = [
  'ui.cleanup.dead_state_labels_removed',
  'ui.cleanup.real_state_styles_kept',
]

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const views = fs.readFileSync(path.join(ROOT, 'factory/app/views.jsx'), 'utf8')
const css = fs.readFileSync(path.join(ROOT, 'factory/app/style.css'), 'utf8')

test('ui.cleanup.dead_state_labels_removed', () => {
  notOk(/\bcompleted\s*:/.test(views), 'totes Label completed darf nicht in STATE_LABEL stehen')
  includes(views, "complete: 'fertig'")
  includes(views, "complete_with_warnings: 'fertig mit Hinweis'")
  includes(views, "failed: 'gescheitert'")
  includes(views, "queued: 'wartet'")
  notOk(css.includes('.state-completed'), 'tote CSS-Regel .state-completed muss weg sein')
})

test('ui.cleanup.real_state_styles_kept', () => {
  ok(css.includes('.state-complete'), 'echter Zustand complete braucht eine Badge-Regel')
  ok(css.includes('.state-complete_with_warnings'), 'Warn-Abschluss braucht eine Badge-Regel')
  ok(css.includes('.state-failed'), 'failed braucht eine Fehlerfarbe')
  eq(css.includes('.state-completed'), false)
})
