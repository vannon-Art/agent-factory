// Reine Ableitungen für die Leitstand-Panels. Kein React, kein DOM, keine
// Store-Bindung: die Entscheidungen (Aktionslabel, Nähe zum Ende, Suche)
// bleiben damit prüfbar, während die Panels nur noch zeichnen.

export const NEAR_BOTTOM_PX = 96

// Die Eingangsleiter entscheidet serverseitig zwischen Direktantwort,
// Einzeljob und Mission. Das Label sagt vorher, was passieren wird, statt
// drei verschiedene Bedeutungen hinter einem „Einreihen“ zu verstecken.
export const INTAKE_ACTION_LABELS = {
  chat: 'Frage senden',
  quick: 'Job senden',
  mission: 'Mission starten',
}

export function primaryActionLabel({ lane, live = false } = {}) {
  if (live) return 'Nachricht senden'
  return INTAKE_ACTION_LABELS[String(lane || '')] || 'Mission starten'
}

// Der Name kommt vom Aufrufer (aus cast.js); die reine Logik kennt keinen Cast.
export function intakeActionHint(lane, name = '') {
  if (lane === 'chat') return name ? `${name} antwortet direkt` : 'Der Orchestrator antwortet direkt'
  if (lane === 'quick') return 'Ein einzelner Job'
  if (lane === 'mission') return 'Startet eine Mission'
  return ''
}

// Eine Quelle für den Text, der im Feld steht, in der Vorschau landet und
// genau so gesendet wird. Dock und Chat dürfen nicht getrennt basteln.
export function composeIntakeText(task, context) {
  const cleanTask = String(task || '').trim()
  const cleanContext = String(context || '').trim()
  return [cleanTask, cleanContext ? `Kontext: ${cleanContext}` : ''].filter(Boolean).join('\n\n')
}

// Kurzform für das Topbar-Badge, Langform für die Sidebar. Eine Map verhindert,
// dass die beiden Anzeigen auseinanderlaufen.
const CONNECTION_LABELS = {
  live: { short: 'live', long: 'Verbunden' },
  stale: { short: 'veraltet', long: 'Veraltet' },
  reconnecting: { short: 'verbinde', long: 'Verbinde …' },
  offline: { short: 'offline', long: 'Offline' },
}

export function connectionLabel(state, { short = false } = {}) {
  const key = String(state || '')
  const entry = CONNECTION_LABELS[key]
  if (entry) return short ? entry.short : entry.long
  return key || (short ? 'rufe' : 'Unbekannt')
}

export function isNearBottom(el, threshold = NEAR_BOTTOM_PX) {
  if (!el) return true
  const distance = Number(el.scrollHeight) - Number(el.scrollTop) - Number(el.clientHeight)
  if (!Number.isFinite(distance)) return true
  return distance <= threshold
}

export function bumpUnread(unread, added) {
  const extra = Math.max(0, Number(added) || 0)
  return Math.max(0, Number(unread) || 0) + extra
}

export function tokenizeQuery(query) {
  return String(query || '')
    .toLowerCase()
    .split(/\s+/)
    .map((token) => token.trim())
    .filter(Boolean)
}

// Jedes Wort muss irgendwo im Thread vorkommen; die Reihenfolge ist egal.
// So findet „Routing Fehler“ auch einen Kommentar, der beide Wörter nennt.
// Der Index ist bereits kleingeschrieben; diese Variante kopiert den Text
// deshalb nicht bei jedem Tastendruck neu.
export function matchesAllTokensLower(haystackLower, tokens) {
  if (!tokens || !tokens.length) return true
  const hay = String(haystackLower || '')
  return tokens.every((token) => hay.includes(token))
}

export function truncationLabel(expanded, total) {
  if (!expanded) return `Alle anzeigen · ${total}`
  return 'Weniger anzeigen'
}





// Risikokennzahlen als Text. Eine fehlende Zahl ist keine Null: bei zu kleiner
// Stichprobe steht die Zahl der Messungen gegen die Mindestmenge da, und der
// Prozentwert erscheint gar nicht. Prozente sind ganzzahlig, damit keine
// Nachkommastelle eine Genauigkeit vortaeuscht, die die Stichprobe nicht hat.
const WILSON_EMPTY = 'keine abgeschlossenen oder fehlgeschlagenen Jobs'

function percentLabel(value) {
  // `Number(null)` ist 0. Ein fehlender Wert darf deshalb niemals als Messwert
  // durchrutschen; nur echte Zahlen ergeben einen Prozenttext.
  if (value === null || value === undefined || value === '') return null
  const number = Number(value)
  return Number.isFinite(number) ? `${Math.round(number * 100)} %` : null
}

export function formatRisk(risk) {
  if (!risk || typeof risk !== 'object') {
    return {
      text: 'Risiko nicht gemessen',
      title: 'Der Snapshot liefert für diese Identität keine Risikowerte.',
      measured: false,
      cvar: null,
      wilsonLower: null,
      samples: 0,
    }
  }
  // Fallback 37: der gemessene Mindestwert aus `analytics/risk.mjs`
  // (`CVAR_MIN_SAMPLES`). Ein alter Snapshot ohne das Feld soll nicht ploetzlich
  // eine kleinere Schwelle zeigen als der Server.
  const minSamples = Math.max(1, Number(risk.cvarMinSamples) || 37)
  const samples = Math.max(0, Number(risk.cvarSamples) || 0)
  const cvar = percentLabel(risk.cvar)
  const wilson = percentLabel(risk.wilsonLower)
  const cvarText = cvar || `zu wenig Messungen (${samples}/${minSamples})`
  const wilsonText = wilson || (String(risk.wilsonReason || '') === WILSON_EMPTY ? 'keine Jobs' : 'zu wenig Jobs')
  const title = [
    `CVaR (schlechtester Tail, ${Math.round(Number(risk.cvarAlpha || 0.1) * 100)} %): ${cvar || risk.cvarReason || 'zu wenig Messungen'}`,
    `Wilson-Untergrenze: ${wilson || risk.wilsonReason || 'zu wenig Jobs'}`,
    `Messungen: ${samples} (Mindestmenge ${minSamples})`,
  ].join('\n')
  return {
    text: `CVaR ${cvarText} · Wilson ${wilsonText} · n ${samples}`,
    title,
    measured: Boolean(cvar || wilson),
    cvar: risk.cvar,
    wilsonLower: risk.wilsonLower,
    samples,
  }
}
