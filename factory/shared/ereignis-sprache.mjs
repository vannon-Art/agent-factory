// Ereignis -> Sprache. Ein Ereignis bekommt hier seinen Satz, bevor ihn eine
// Ansicht zeigt: Wer hat was getan, warum ist das wichtig, was folgt daraus.
// Kein Rohwert, keine Kennung, kein Feldname im Text — was die Aufzeichnung
// nicht hergibt, wird als Lücke benannt und nicht als leerer Platz gerendert.
//
// Diese Datei ist die eine Verdichtungsstelle für Server und UI (Import über
// `/ui/domain.js`); die Panels kleben keine Sätze zusammen. Die Namen kommen
// aus der Besetzung (`factory/ui/cast.js`), nicht aus dem Geschmack des Autors;
// `factory/test/ereignis-sprache.mjs` prüft die Namensparität und dass jeder
// Ereignistyp aus dem Baum einen Satz bekommt.

// Besetzung: Rolle -> Name. Gleiche Quelle wie `factory/ui/cast.js`; der Test
// dort vergleicht beide Listen, damit hier keine zweite Wahrheit wächst.
const ROLE_NAMES = Object.freeze({
  orchestrator: 'Shinon',
  main: 'Vannon',
  editor: 'Lhytaria',
  'evil-twin': 'Lillith',
  crosscheck: 'Jenova',
  'department-manager': 'Aoi',
  'team-lead': 'Ren',
  thinker: 'Sora',
  atomizer: 'Mio',
  'static-analyst': 'Hana',
  'test-agent': 'Rin',
  'art-director': 'Mira',
  runner: 'Fenn',
})
// Alias-Zeilen sind dieselbe Person wie ihre Kernrolle.
const ROLE_ALIAS = Object.freeze({
  'legacy-shinon': 'orchestrator', 'legacy-vannon': 'main', 'legacy-lhytaria': 'editor',
  'legacy-lillith': 'evil-twin', 'legacy-jenova': 'crosscheck', kuro: 'orchestrator',
})

// Unbekannte Rollen zeigen ihren Rollennamen (keine erfundene Person), aber
// als Eigenname am Satzanfang — ein roher Schluessel bleibt ein Rohwert.
export function roleName(role) {
  const key = String(role || '').trim()
  if (!key) return ''
  const canonical = ROLE_ALIAS[key.toLowerCase()] || key.toLowerCase()
  const name = ROLE_NAMES[canonical] || key
  return name.charAt(0).toUpperCase() + name.slice(1)
}

// Ein fehlender Akteur ist keine Auslassung, sondern die Gilde als Ganzes.
const actor = (role, fallback = 'Die Gilde') => roleName(role) || fallback

const text = (value) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '')
// Ein Zitat traegt keinen eigenen Schlusspunkt: der Satz setzt ihn, sonst
// steht nach dem Anfuehrungszeichen ein doppeltes Satzende.
const quote = (value, max = 90) => {
  const body = text(value).replace(/[.!?,;]+$/, '')
  if (!body) return ''
  const short = body.length > max ? `${body.slice(0, max - 1).trimEnd()}…` : body
  return `„${short}“`
}
const count = (value) => (Array.isArray(value) ? value.length : Math.max(0, Math.trunc(Number(value) || 0)))
// Zahl und Wort zusammen, damit "1 Meldungen" nicht als Satz durchgeht.
const n = (value, one, many) => `${count(value)} ${count(value) === 1 ? one : many}`
const areCount = (value, one, many) => `${count(value)} ${count(value) === 1 ? one : many}`
const isAre = (value) => (count(value) === 1 ? 'ist' : 'sind')

// Arbeitsschritte heißen in der Aufzeichnung technisch; hier steht, was sie
// für den Eigentümer bedeuten.
const STAGE_WORDS = Object.freeze({
  queue_wait: 'Warten auf einen freien Platz',
  provider_call: 'Anfrage an das Modell',
  validation: 'Prüfung des Ergebnisses',
  contract: 'Prüfung der vereinbarten Form',
  tool: 'Werkzeugeinsatz',
  edit: 'Änderung an der Arbeit',
  review: 'Gegenprüfung',
  handoff: 'Übergabe an die nächste Rolle',
})
const stageWord = (stage) => STAGE_WORDS[String(stage || '')] || 'ein Arbeitsschritt'

// Werkzeuge ohne Dateipfad und ohne Befehlsnamen.
const TOOL_WORDS = Object.freeze({
  read_file: 'ein Lesewerkzeug',
  write_file: 'ein Schreibwerkzeug',
  edit_file: 'ein Schreibwerkzeug',
  list_files: 'ein Suchwerkzeug',
  search: 'ein Suchwerkzeug',
  run_test: 'den Prüfstand',
  bash: 'das Terminal',
  glob: 'ein Suchwerkzeug',
  grep: 'ein Suchwerkzeug',
})
const toolWord = (tool) => TOOL_WORDS[String(tool || '')] || 'ein Werkzeug'

// Ergebnis eines Laufs ohne Exit-Code im Text. Der Code bleibt in der
// Aufzeichnung; der Satz nennt die Folge.
const OUTCOMES = Object.freeze({
  3: ['keine Schlüssel für das Modell konfiguriert waren', 'Prüfe den Provider-Zugang, dann kann der Auftrag neu starten.'],
  89: ['die Anfrage unbrauchbar war', 'Formuliere den Auftrag klarer.'],
  90: ['das Modell nicht erreichbar war', 'Prüfe den Zugang zum Modell.'],
  91: ['der Zugang abgelehnt wurde', 'Prüfe den Zugang zum Modell.'],
  92: ['der Auftrag nicht starten durfte', 'Gib die Rolle frei, dann darf sie arbeiten.'],
  93: ['der Auftrag zu groß für das Modell war', 'Teile den Auftrag kleiner, dann passt er wieder.'],
  94: ['kein Modell verfügbar war', 'Ordne der Rolle ein Modell zu, dann kann der Auftrag neu starten.'],
  95: ['das Ergebnis nicht die vereinbarte Form hatte', 'Sieh dir das Ergebnis an, bevor du es freigibst.'],
  96: ['die Weitergabe zu tief wurde', 'Kürze die Kette der Weitergabe.'],
  97: ['während der Arbeit ein Fehler aufgetreten ist', ''],
  98: ['der Lauf abgebrochen wurde', ''],
  99: ['der Lauf unerwartet endete', 'Sieh dir den letzten Schritt dieser Rolle an.'],
})
const outcomeFor = (data) => {
  const known = OUTCOMES[Number(data.exit)]
  if (known) return { reason: known[0], next: known[1] }
  const status = text(data.status)
  if (status === 'complete' || status === 'done') return { reason: '', next: '' }
  if (status === 'blocked') return { reason: 'die Rolle gesperrt ist', next: 'Öffne die Rolle, dann darf der Auftrag starten.' }
  if (status === 'cancelled') return { reason: 'der Lauf abgebrochen wurde', next: '' }
  // failed ohne bekannten Exit-Code (null/undefined oder unbekannte Zahl):
  // ehrlich als Fehlschlag erzählen, nie als Erfolg. Sonst meldet die
  // job.end-Regel einen gescheiterten Job als abgeschlossen (gap=false).
  if (status === 'failed') return { reason: 'während der Arbeit ein Fehler aufgetreten ist', next: 'Sieh dir den letzten Schritt dieser Rolle an.' }
  return { reason: '', next: '' }
}

// Zustandsworte der Aufzeichnung, uebersetzt. Ein roher Status ist kein Satz.
const STATUS_WORDS = Object.freeze({
  active: 'im Einsatz', idle: 'bereit', waiting: 'wartend', queued: 'eingereiht',
  running: 'in Arbeit', blocked: 'blockiert', failed: 'gescheitert',
  complete: 'fertig', completed: 'fertig', done: 'fertig', cancelled: 'abgebrochen',
})
const statusWord = (value) => STATUS_WORDS[String(value || '')] || ''

const wakeReason = (data) => {
  const kind = text(data.type) || text(data.quelle)
  if (kind.startsWith('board.')) return 'im Forum eine Antwort eingetroffen ist'
  if (kind.startsWith('job.')) return 'eine zugewiesene Arbeit beendet wurde'
  if (kind.startsWith('input.') || kind.startsWith('user.')) return 'du eine Nachricht geschickt hast'
  return 'eine neue Meldung eingetroffen ist'
}

// Jede Regel liefert `was` (Satz mit Subjekt und Aussage), `warum` (Bedeutung)
// und `dann` (nächster Schritt des Eigentümers). Leere Teile entfallen; ein
// Ereignis ohne echte Handlung erfindet keine.
const RULES = [
  // --- Aufträge ----------------------------------------------------------
  {
    test: (t) => t === 'job.queued' || t === 'job.added',
    say: (d) => ({
      was: `Ein Auftrag für ${actor(d.role)} ist eingegangen und wartet auf einen freien Platz.`,
      warum: 'Erst wenn Arbeit frei wird, beginnt die Rolle.',
    }),
  },
  {
    test: (t) => t === 'job.start' || t === 'job.claim' || t === 'agent.run',
    say: (d) => ({ was: `${actor(d.role)} hat den Auftrag übernommen und arbeitet daran.` }),
  },
  {
    test: (t) => t === 'job.worktree',
    say: (d) => ({
      was: d.worktree
        ? `${actor(d.role)} arbeitet im Fabrik-Arbeitsbaum ${d.worktree}.`
        : `${actor(d.role)} hat keinen Fabrik-Arbeitsbaum; Schreiben bleibt gesperrt.`,
      warum: 'Nur ein Klon der Fabrik ist ein erlaubtes Schreibziel.',
    }),
  },
  {
    test: (t) => t === 'job.waiting',
    say: (d) => ({
      was: `${actor(d.role)} pausiert bis zur nächsten Runde.`,
      warum: 'Die Rolle sammelt erst die Antworten der anderen ein.',
    }),
  },
  {
    test: (t) => t === 'job.end' || t === 'job.finished',
    say: (d) => {
      const outcome = outcomeFor(d)
      if (!outcome.reason) {
        return { was: `${actor(d.role)} hat den Auftrag abgeschlossen und das Ergebnis abgegeben.` }
      }
      return {
        was: `${actor(d.role)} hat den Auftrag abgebrochen, weil ${outcome.reason}.`,
        warum: 'Ohne fertigen Auftrag fehlt dieser Schritt im Ergebnis.',
        dann: outcome.next,
      }
    },
  },
  {
    test: (t) => t === 'job.contract',
    say: (d) => (d.ok || d.status === 'complete'
      ? { was: `${actor(d.role)} hat ein Ergebnis in der vereinbarten Form abgegeben.` }
      : {
        was: `${actor(d.role)} hat ein Ergebnis abgegeben, das die vereinbarte Form nicht erfüllt.`,
        dann: 'Lass die Rolle nachbessern, bevor du das Ergebnis freigibst.',
      }),
  },
  {
    test: (t) => t === 'job.contract_normalized',
    say: (d) => ({ was: `${actor(d.role)} hat das Ergebnis in die vereinbarte Form gebracht.` }),
  },
  {
    test: (t) => t === 'job.contract_repair',
    say: (d) => ({
      was: `${actor(d.role)} hat ein Ergebnis mit einem unvollständigen Feld abgegeben und bekommt eine gezielte Nachbesserung.`,
      warum: `Das Feld ${d.feld || 'im Vertrag'} fehlt oder ist unbrauchbar.`,
      dann: 'Warte auf die nachgebesserte Abgabe.',
    }),
  },
  {
    test: (t) => t === 'llm.tool_call_repair',
    say: (d) => ({
      was: `Der Aufruf bei ${d.provider || 'dem Anbieter'} wurde wegen einer verwaisten Werkzeugantwort bereinigt und wiederholt.`,
      warum: 'Eine Werkzeugantwort ohne zugehörigen Aufruf nimmt der Anbieter nicht an.',
      dann: 'Kein Eingriff nötig, der Lauf geht weiter.',
    }),
  },
  {
    test: (t) => t === 'job.result_refused',
    say: (d) => ({
      was: `${actor(d.role)} hat ein Ergebnis abgegeben, das keinen Diff und keine gemessene Zahl trägt.`,
      warum: 'Ein Bericht ohne prüfbares Ergebnis ist keine Arbeit.',
      dann: 'Lass die Rolle den Diff oder die Messung nachliefern.',
    }),
  },
  {
    test: (t) => t === 'job.result_escalated',
    say: (d) => ({
      was: `Das Ergebnis von ${actor(d.role)} ist strittig; die nächste Ebene entscheidet.`,
      warum: 'Die Rolle hat kein prüfbares Ergebnis geliefert.',
      dann: 'Warte auf die Entscheidung des Panels.',
    }),
  },
  {
    test: (t) => t === 'job.inbox_delivered',
    say: (d) => ({
      was: `${actor(d.role)} hat eine neue Nachricht erhalten.`,
      warum: d.gekuerzt || d.trimmed ? 'Sie wurde gekürzt, damit sie in den Auftrag passt.' : '',
    }),
  },
  {
    test: (t) => t === 'job.resume_context',
    say: (d) => ({ was: `${actor(d.role)} nimmt die Arbeit nach einer Unterbrechung wieder auf.` }),
  },
  {
    test: (t) => t === 'job.resume_skipped',
    say: (d) => ({
      was: `${actor(d.role)} setzt die frühere Arbeit nicht fort.`,
      warum: 'Die Rolle beginnt neu, statt mit altem Stand zu raten.',
    }),
  },
  {
    test: (t) => t === 'job.workspace',
    say: (d) => ({
      was: `${actor(d.role)} arbeitet in einem eigenen Bereich.`,
      warum: d.readOnly ? 'Der Bereich ist nur lesbar; Änderungen brauchen eine Freigabe.' : '',
    }),
  },
  {
    test: (t) => t === 'job.release',
    say: (d) => ({ was: `${actor(d.role)} hat die Arbeit zur Freigabe vorgelegt.` }),
  },
  {
    test: (t) => t === 'job.priority_changed',
    say: (d) => ({
      was: `Ein Auftrag für ${actor(d.role)} wurde in der Reihenfolge nach vorn oder hinten gestellt.`,
      warum: 'Die Warteschlange arbeitet ihn jetzt früher oder später ab.',
    }),
  },
  {
    test: (t) => t === 'job.task_changed',
    say: (d) => ({
      was: 'Der Text eines wartenden Auftrags wurde geändert.',
      warum: 'Der Agent liest beim Start den neuen Text, nicht den alten.',
    }),
  },
  {
    test: (t) => t === 'job.state_refused',
    say: () => ({ was: 'Die Fabrik hat einen Wechsel des Zustands abgelehnt, weil die Regel ihn nicht erlaubt.' }),
  },
  {
    test: (t) => t === 'job.outcome_error',
    say: (d) => ({
      was: `${actor(d.role)} konnte das Ergebnis nicht festhalten.`,
      warum: 'Die Aufzeichnung dieses Auftrags ist damit unvollständig.',
    }),
  },
  {
    // Welle fehlgeschlagen, Daemon bleibt am Leben (pool.mjs faengt selbst).
    test: (t) => t === 'queue.pump_error',
    say: () => ({
      was: 'Die Fabrik konnte in diesem Takt keine neue Arbeit starten.',
      warum: 'Der Fehler steht im Ablauf; der nächste Takt versucht es erneut.',
    }),
  },
  {
    // Synchroner Teil des Heartbeat-Takts fehlgeschlagen (tick.mjs faengt selbst).
    test: (t) => t === 'heartbeat.error',
    say: () => ({
      was: 'Der Taktgeber der Fabrik hat in diesem Durchlauf gefehlt.',
      warum: 'Der Fehler steht im Ablauf; der nächste Takt versucht es erneut.',
    }),
  },

  // --- Modellaufrufe und Werkzeuge ---------------------------------------
  {
    test: (t) => t === 'llm.request',
    say: (d) => ({ was: `${actor(d.role)} hat das Modell um Rat gefragt.` }),
  },
  {
    test: (t) => t === 'llm.response' || t === 'llm.done',
    say: (d) => ({ was: `${actor(d.role)} hat eine Antwort vom Modell erhalten.` }),
  },
  {
    test: (t) => t === 'llm.fehler',
    say: (d) => ({
      was: `Die Anfrage von ${actor(d.role)} an das Modell ist gescheitert.`,
      warum: 'Die Fabrik sucht einen anderen Weg, statt den Auftrag zu verlieren.',
    }),
  },
  {
    test: (t) => t === 'llm.transport_fehler',
    say: (d) => ({
      was: `Die Verbindung zum Modell brach bei ${actor(d.role)} ab.`,
      warum: 'Die Fabrik versucht es erneut.',
    }),
  },
  {
    test: (t) => t === 'llm.finalize',
    say: (d) => ({ was: `${actor(d.role)} hat den Austausch mit dem Modell beendet.` }),
  },
  {
    test: (t) => t === 'tool.call',
    say: (d) => (d.ok === false
      ? { was: `${actor(d.role)} hat ${toolWord(d.werkzeug || d.name)} versucht; das Werkzeug hat einen Fehler gemeldet.` }
      : { was: `${actor(d.role)} hat ${toolWord(d.werkzeug || d.name)} benutzt.` }),
  },
  {
    test: (t) => t === 'capability.denied',
    say: (d) => ({
      was: `${actor(d.role)} wollte ${toolWord(d.werkzeug || d.tool)}, aber diese Vollmacht fehlt.`,
      dann: 'Vergib die Vollmacht, wenn die Rolle sie braucht.',
    }),
  },
  {
    test: (t) => t === 'capability.resolved',
    say: (d) => ({ was: `${actor(d.role)} hat ${n(d.tools, 'Vollmacht', 'Vollmachten')} für diesen Auftrag erhalten.` }),
  },
  {
    test: (t) => t.startsWith('hook.'),
    say: (d) => ({
      was: `${actor(d.role)} hat gegen eine Sperre gearbeitet; die Fabrik hat die Aktion gestoppt.`,
      warum: 'Die Sperre schützt den vereinbarten Rahmen.',
    }),
  },
  {
    test: (t) => t === 'permission.requested',
    say: (d) => ({
      was: `${actor(d.role)} braucht deine Freigabe für ${toolWord(d.commandKey)} und wartet.`,
      dann: 'Gib frei oder lehne ab, dann läuft der Auftrag weiter.',
    }),
  },
  {
    test: (t) => t === 'factory.terminal',
    say: (d) => ({ was: `${actor(d.role)} hat das Terminal im eigenen Bereich benutzt.` }),
  },
  {
    test: (t) => t === 'handoff.prepared',
    say: (d) => ({ was: `${actor(d.role)} hat die Übergabe an die nächste Rolle vorbereitet.`, warum: count(d.entries) ? `Sie trägt ${count(d.entries)} Angaben aus der bisherigen Arbeit.` : '' }),
  },
  {
    test: (t) => t === 'midturn.note',
    say: (d) => ({ was: `${actor(d.role)} hat mitten in der Arbeit eine Notiz festgehalten.` }),
  },

  // --- Weg zum Modell ----------------------------------------------------
  {
    test: (t) => t === 'routing.pick' || t === 'routing.model',
    say: (d) => ({ was: `${actor(d.role)} läuft über das gewählte Modell.` }),
  },
  {
    test: (t) => t === 'routing.fallback' || t === 'routing.bound_fallback' || t === 'routing.contract_advance',
    say: (d) => ({
      was: `${actor(d.role)} musste den Weg wechseln, weil der erste Weg nicht antwortete.`,
      warum: 'Der Auftrag läuft weiter, statt zu scheitern.',
    }),
  },
  {
    test: (t) => t === 'routing.contract_retry' || t === 'routing.retry_abort',
    say: (d) => ({
      was: `${actor(d.role)} hat einen zweiten Versuch bekommen.`,
      warum: 'Der erste Versuch hat die vereinbarte Form nicht getroffen.',
    }),
  },
  {
    test: (t) => t === 'routing.key_wait' || t === 'routing.rotation',
    say: (d) => ({ was: `${actor(d.role)} wartet, bis ein Zugang zum Modell frei wird.` }),
  },
  {
    test: (t) => t === 'routing.tools_required',
    say: (d) => ({ was: `${actor(d.role)} hat die Werkzeuge erhalten, die der Auftrag verlangt.` }),
  },
  {
    // Ein Job ohne Route endet nicht stumm: der Satz nennt den Grund, den
    // `routing/no-route.mjs` gemessen hat (Schluessel, Pool, Gewicht, Kontext).
    test: (t) => t === 'routing.no_pool_model',
    say: (d) => ({
      was: `${actor(d.role)} hat keinen Weg zum Modell gefunden.`,
      warum: d.detail ? String(d.detail) : 'Kein Kandidat im Pool.',
    }),
  },
  {
    test: (t) => t === 'routing.tools_filtered',
    say: (d) => ({ was: `Die Fabrik hat ${n(d.verworfen, 'Werkzeug', 'Werkzeuge')} aus der Auswahl genommen, weil sie nicht zum Auftrag passten.` }),
  },
  {
    test: (t) => t === 'routing.done',
    say: (d) => ({ was: `${actor(d.role)} hat den Modellaufruf abgeschlossen.` }),
  },
  {
    test: (t) => t === 'routing.score_error',
    say: () => ({ was: 'Die Bewertung des Wegs ließ sich nicht speichern; der Lauf blieb davon unberührt.' }),
  },

  // --- Routing-Ereignisse (echte Dispatches und Rollenwechsel) -----------
  {
    test: (t) => t === 'routing.dispatch',
    say: (d) => ({ was: `${actor(d.role)} hat einen Auftrag auf den Weg geschickt.` }),
  },
  {
    test: (t) => t === 'routing.agent_spawn',
    say: (d) => ({ was: `${actor(d.role)} ist neu in der Gilde und einsatzbereit.` }),
  },
  {
    test: (t) => t === 'routing.agent_retired',
    say: (d) => ({ was: `${actor(d.role)} ist aus dem Dienst geschieden.` }),
  },
  {
    test: (t) => t === 'routing.role_switch',
    say: (d) => (d.action === 'remove'
      ? { was: `Die Rolle ${actor(d.role)} ist aus der Fabrik entfernt worden.` }
      : { was: `Die Rolle ${actor(d.role)} ist neu in der Fabrik.` }),
  },
  {
    test: (t) => t === 'routing.role_mode',
    say: (d) => ({ was: `${actor(d.role)} hat ihren Arbeitsmodus gewechselt.` }),
  },

  // --- Forum -------------------------------------------------------------
  {
    test: (t) => t === 'board.post',
    say: (d) => ({ was: `${actor(d.author)} hat eine Frage im Forum geöffnet.` }),
  },
  {
    test: (t) => t === 'board.comment' || t === 'board.answered',
    say: (d) => (quote(d.body)
      ? { was: `${actor(d.author || d.role)} hat im Forum geantwortet. Der Wortlaut ist ${quote(d.body)}.` }
      : { was: `${actor(d.author || d.role)} hat im Forum geantwortet, ohne einen Text mitzugeben.` }),
  },
  {
    test: (t) => t === 'board.delivered',
    say: (d) => ({ was: `${actor(d.von || d.author)} hat ${actor(d.role, 'eine Rolle')} eine Frage geschickt.` }),
  },
  {
    test: (t) => t === 'board.seen' || t === 'board.fetch',
    say: (d) => ({ was: `${actor(d.role || d.author)} hat die Frage im Forum gelesen.` }),
  },
  {
    test: (t) => t === 'board.closed',
    say: () => ({ was: 'Eine Frage im Forum ist geschlossen.' }),
  },
  {
    test: (t) => t === 'board.midturn',
    say: (d) => ({ was: `${actor(d.role)} hat dem Forum eine Zwischenmeldung geschickt.` }),
  },

  // --- Auftrag mit Etappen ----------------------------------------------
  {
    test: (t) => t === 'mission.stage',
    say: (d) => ({ was: `Der Auftrag ist in die Etappe ${stageWord(d.stage)} gegangen.` }),
  },
  {
    test: (t) => t === 'mission.complete',
    say: () => ({ was: 'Der Auftrag ist abgeschlossen.' }),
  },
  {
    test: (t) => t === 'mission.blocked',
    say: (d) => ({
      was: `Der Auftrag steht, weil ${stageWord(d.stage)} nicht weitergeht.`,
      dann: 'Entscheide den offenen Punkt, sonst bleibt der Auftrag stehen.',
    }),
  },
  {
    test: (t) => t === 'mission.plan',
    say: (d) => ({ was: `Der Auftrag hat einen Plan mit ${n(d.steps, 'Schritt', 'Schritten')} erhalten.` }),
  },
  {
    test: (t) => t === 'mission.plan_rejected',
    say: () => ({
      was: 'Der Plan wurde abgelehnt, weil er die vereinbarte Form nicht erfüllt.',
      dann: 'Sieh dir den Plan an, bevor der Auftrag weiterläuft.',
    }),
  },
  {
    test: (t) => t === 'mission.plan_derived',
    say: (d) => ({
      was: `Die Etappe ${stageWord(d.stage)} hat die Runtime getragen. Der Plan kam aus Kind-Ergebnis, Mechanik oder fester Folge.`,
      warum: 'Delegiert wurde zuerst; den Rest liest die Runtime danach, statt ihn vom Modell im selben Zug zu verlangen.',
    }),
  },
  {
    test: (t) => t === 'mission.plan_missing',
    say: (d) => ({
      was: `Der Auftrag ist ohne lesbaren Plan in die Etappe ${stageWord(d.stage)} gegangen.`,
      warum: 'Die Prüfung trägt die feste Stufenfolge allein, bis ein Plan vorliegt.',
      dann: 'Sieh dir die Planung an, wenn der Auftrag hängen bleibt.',
    }),
  },
  {
    test: (t) => t === 'mission.stage_retry',
    say: (d) => ({
      was: `Die Etappe ${stageWord(d.stage)} startet neu (Versuch ${count(d.versuch) || 1} von ${count(d.maxVersuche) || 1}).`,
      warum: 'Der vorherige Versuch wurde nicht abgenommen; die Mission bleibt laufen.',
    }),
  },
  {
    test: (t) => t === 'mission.stage_retry_error',
    say: () => ({
      was: 'Die Etappe konnte nicht neu starten.',
      dann: 'Prüfe den Auftrag, sonst bleibt er stehen.',
    }),
  },
  {
    test: (t) => t === 'mission.revised',
    say: (d) => ({ was: `Der Auftrag wurde überarbeitet; ${count(d.affected) || count(d.betroffen)} laufende Arbeiten gelten als überholt.` }),
  },
  {
    test: (t) => t === 'mission.resumed',
    say: () => ({ was: 'Der Auftrag läuft nach einer Unterbrechung weiter.' }),
  },
  {
    test: (t) => t === 'mission.stall',
    say: (d) => ({
      was: `Der Auftrag steht seit ${Math.max(1, Math.trunc(Number(d.minutes) || 1))} Minuten still.`,
      dann: 'Prüfe, ob eine Rolle auf eine Antwort von dir wartet.',
    }),
  },
  {
    test: (t) => t === 'mission.report',
    say: (d) => ({ was: `Ein Bericht zur Etappe ${stageWord(d.stage)} ist eingegangen.` }),
  },
  {
    test: (t) => t === 'escalation.open',
    say: (d) => ({
      was: 'Ein offener Fall wartet auf dich.',
      warum: `${actor(d.owner, 'Eine Rolle')} führt ihn, entscheiden musst du.`,
      dann: 'Entscheide den Fall, sonst bleibt der Auftrag stehen.',
    }),
  },
  {
    test: (t) => t === 'escalation.resolve',
    say: (d) => (d.changed === false
      ? { was: 'Der offene Fall war bereits entschieden.' }
      : { was: 'Der offene Fall ist entschieden und die Arbeit kann weiterlaufen.' }),
  },
  {
    test: (t) => t.startsWith('escalation.'),
    say: () => ({
      was: 'Ein Fall konnte nicht weitergegeben werden und bleibt offen.',
      dann: 'Sieh dir den Fall an; ohne Entscheidung stockt der Auftrag.',
    }),
  },
  {
    test: (t) => t === 'mission.marker_skipped' || t === 'mission.complete_skipped',
    say: (d) => ({
      was: `Eine Etappe wurde nicht abgehakt, weil ${stageWord(d.stage)} noch offen ist.`,
      dann: 'Schließe die Etappe ab, sonst bleibt der Auftrag an dieser Stelle stehen.',
    }),
  },
  {
    test: (t) => t === 'mission.stage_recovered' || t === 'mission.legacy_adopted' || t === 'mission.replanned',
    say: (d) => ({ was: `Der Auftrag wurde in der Etappe ${stageWord(d.stage)} fortgesetzt, ohne neu zu beginnen.` }),
  },
  {
    test: (t) => t === 'mission.rights_decided' || t === 'mission.rights_revoked',
    say: (d) => ({ was: `Die Vollmachten für den Auftrag wurden neu festgelegt, ${count(d.tools) || 'keine'} stehen offen.` }),
  },
  {
    test: (t) => t === 'mission.falsification_block' || t === 'mission.advance_error',
    say: () => ({
      was: 'Der Auftrag konnte die nächste Etappe nicht erreichen, weil eine Prüfung dazwischen steht.',
      dann: 'Sieh dir die Prüfung an; der Auftrag wartet auf deine Entscheidung.',
    }),
  },
  {
    test: (t) => t === 'mission.release_marker',
    say: () => ({ was: 'Der Auftrag hat die Freigabe als erreichte Etappe vermerkt.' }),
  },
  {
    test: (t) => t.startsWith('mission.'),
    say: (d) => ({ was: `Der Fortschritt des Auftrags in der Etappe ${stageWord(d.stage)} wurde festgehalten.` }),
  },

  // --- Erfahrung, Fähigkeiten, Gilde ------------------------------------
  {
    test: (t) => t === 'progression.level_up',
    say: (d) => ({
      was: `${actor(d.role)} ist auf Stufe ${Math.trunc(Number(d.level) || 1)} gestiegen.`,
      warum: 'Die Rolle hat genug Erfahrung für den nächsten Grad gesammelt.',
    }),
  },
  {
    test: (t) => t === 'skill.activated',
    say: (d) => ({ was: `${actor(d.role)} setzt die Fähigkeit ${quote(d.skillName, 40) || 'aus dem eigenen Vorrat'} ein.` }),
  },
  {
    test: (t) => t === 'skill.outjob.done',
    say: (d) => ({ was: `${actor(d.role)} hat die Fähigkeit ${quote(d.skillName, 40) || 'aus der Arbeit'} fertig geschmiedet.` }),
  },
  {
    test: (t) => t.startsWith('skill.outjob.'),
    say: (d) => ({ was: `${actor(d.role)} schmiedet aus der Arbeit eine neue Fähigkeit.` }),
  },
  {
    test: (t) => t === 'skill.fused',
    say: (d) => ({ was: `${actor(d.role)} hat ${count(d.fusedNames)} Fähigkeiten zu ${quote(d.name || d.skillName, 40) || 'einer neuen'} verschmolzen.` }),
  },
  {
    test: (t) => t === 'skill.sync_error',
    say: () => ({ was: 'Eine Fähigkeit konnte nicht festgehalten werden; der Lauf blieb davon unberührt.' }),
  },
  {
    test: (t) => t === 'skill.prefs',
    say: (d) => ({ was: `${actor(d.role)} hat festgelegt, wie eigene Fähigkeiten entstehen.` }),
  },
  {
    test: (t) => t === 'guild.select' || t === 'guild.identity',
    say: (d) => ({ was: `${actor(d.role)} wurde für diesen Auftrag aus der Gilde gewählt.` }),
  },
  {
    test: (t) => t === 'guild.team.changed',
    say: () => ({ was: 'Die Besetzung der Gilde hat sich geändert und ist nachgezogen.' }),
  },
  {
    test: (t) => t === 'guild.pool.compressed' || t === 'identity.pool.compressed',
    say: () => ({ was: 'Die Gilde wurde aufgeräumt, damit Platz für tragfähige Rollen bleibt.' }),
  },
  {
    test: (t) => t.startsWith('skill.') || t.startsWith('identity.') || t.startsWith('guild.'),
    say: (d) => ({
      was: `${actor(d.role || d.name)} hat den eigenen Stand in der Gilde nachgezogen.`,
      warum: statusWord(d.status) ? `Die Rolle meldet sich als ${statusWord(d.status)}.` : '',
    }),
  },
  {
    test: (t) => t === 'agent.spawn',
    say: (d) => ({ was: `${actor(d.role)} ist neu in der Gilde und einsatzbereit.` }),
  },
  {
    test: (t) => t === 'agent.retired',
    say: (d) => ({ was: `${actor(d.role)} ist aus dem Dienst geschieden.` }),
  },
  {
    test: (t) => t === 'role.added',
    say: (d) => ({ was: `Die Rolle ${actor(d.role || d.name)} ist neu in der Fabrik.` }),
  },
  {
    test: (t) => t === 'role.removed',
    say: () => ({ was: 'Eine Rolle ist aus der Fabrik entfernt worden.' }),
  },

  // --- Freigabe und Änderungen ------------------------------------------
  {
    test: (t) => t === 'release.ready',
    say: (d) => ({
      was: `Die Freigabe steht bereit und umfasst ${Math.trunc(Number(d.files) || 0)} Dateien.`,
      dann: 'Prüfe die Änderungen und gib frei oder lehne ab.',
    }),
  },
  {
    test: (t) => t === 'release.blocked',
    say: () => ({ was: 'Die Freigabe wurde gestoppt, weil eine Prüfung nicht bestanden ist.' }),
  },
  {
    test: (t) => t === 'release.complete',
    say: () => ({ was: 'Die Freigabe ist abgeschlossen und die Arbeit ist übernommen.' }),
  },
  {
    test: (t) => t === 'release.error' || t === 'release.prepare_error' || t === 'release.advance_error',
    say: () => ({
      was: 'Die Freigabe ist mit einem Fehler stehen geblieben.',
      dann: 'Prüfe den Stand, bevor du erneut freigibst.',
    }),
  },
  {
    test: (t) => t === 'release.conflict',
    say: () => ({ was: 'Die Freigabe passte nicht zum aktuellen Stand und wurde nicht ausgeführt.' }),
  },
  {
    test: (t) => t.startsWith('release.'),
    say: () => ({ was: 'Der Stand der Freigabe wurde nachgezogen.' }),
  },
  {
    test: (t) => t === 'patch.plan',
    say: (d) => ({ was: `Ein Änderungsvorschlag für ${Math.trunc(Number(d.files) || 0)} Dateien liegt bereit.` }),
  },
  {
    test: (t) => t === 'patch.apply',
    say: () => ({ was: 'Der Änderungsvorschlag wurde angewendet und ist jetzt Teil der Arbeit.' }),
  },
  {
    test: (t) => t === 'patch.refused',
    say: () => ({ was: 'Der Änderungsvorschlag wurde abgelehnt und nicht angewendet.' }),
  },
  {
    test: (t) => t === 'workspace.register',
    say: (d) => ({
      was: 'Ein Arbeitsbereich wurde geöffnet.',
      warum: d.readOnly ? 'Er ist nur lesbar, Änderungen brauchen eine Freigabe.' : '',
    }),
  },
  {
    test: (t) => t === 'workspace.remove',
    say: () => ({ was: 'Ein Arbeitsbereich wurde geschlossen und aus der Liste genommen.' }),
  },

  // --- Leitstand, Wiederaufnahme, Start ---------------------------------
  {
    test: (t) => t === 'manager.heartbeat',
    say: (d) => ({ was: `Der Leitstand ist wach und hält ${count(d.activity)} Meldungen im Blick.` }),
  },
  {
    test: (t) => t === 'manager.wait' || t === 'manager.wait_timeout',
    say: (d, t) => ({
      was: `${actor(d.role)} wartet auf die Antwort einer anderen Rolle.`,
      warum: t === 'manager.wait_timeout' ? 'Die Wartezeit ist überschritten, der Leitstand greift ein.' : '',
    }),
  },
  {
    test: (t) => t === 'manager.wake' || t === 'manager.activity_wake',
    say: (d) => ({ was: `${actor(d.role)} wurde geweckt, weil ${wakeReason(d)}.` }),
  },
  {
    test: (t) => t === 'manager.wake_deferred' || t === 'manager.activity_pending',
    say: (d) => ({ was: `Eine Meldung für ${actor(d.role)} bleibt liegen, bis die Rolle wieder frei ist.` }),
  },
  {
    test: (t) => t.startsWith('manager.'),
    say: (d) => ({ was: `Der Leitstand hat den Ablauf von ${actor(d.role)} nachgezogen.` }),
  },
  {
    test: (t) => t === 'daemon.unhandled_rejection',
    say: () => ({
      was: 'Ein Fehler außerhalb eines Auftrags wurde abgefangen; die Fabrik bleibt an.',
      dann: 'Sieh dir die Meldung an, wenn sich etwas verändert.',
    }),
  },
  {
    test: (t) => t.startsWith('bootstrap.'),
    say: (d) => (d.grund === 'production'
      ? { was: 'Die Fabrik startet mit dem vorhandenen Bestand; ein neuer Startbestand wurde in Produktion nicht angelegt.' }
      : d.fehler
        ? { was: 'Der Startbestand konnte nicht angelegt werden.', dann: 'Prüfe den Start, sonst bleibt die Bühne leer.' }
        : { was: 'Die Fabrik hat ihren Startbestand angelegt. Katalog, Besetzung und Team stehen.' }),
  },
  {
    test: (t) => t === 'daemon.start' || t === 'daemon.recover',
    say: (d) => ({ was: d.jobs !== undefined
      ? `Die Fabrik hat ${count(d.jobs)} offene Arbeiten nach dem Neustart übernommen.`
      : 'Die Fabrik ist gestartet und nimmt Arbeit an.' }),
  },
  {
    test: (t) => t === 'daemon.stop',
    say: () => ({ was: 'Die Fabrik ist angehalten und gibt keine Arbeit mehr aus.' }),
  },
  {
    test: (t) => t === 'daemon.boot_error' || t === 'daemon.recover_status',
    say: () => ({
      was: 'Die Fabrik konnte nicht sauber starten.',
      dann: 'Sieh dir den Startbericht an, bevor neue Aufträge laufen.',
    }),
  },
  {
    test: (t) => t === 'http.listen',
    say: () => ({ was: 'Die Fabrik ist auf diesem Rechner erreichbar und bereit für Aufträge.' }),
  },
  {
    test: (t) => t === 'recovery.error',
    say: () => ({ was: 'Die Fabrik konnte verwaiste Arbeit nicht übernehmen; sie bleibt offen.' }),
  },
  {
    test: (t) => t.startsWith('recovery.'),
    say: () => ({ was: 'Die Fabrik hat nach verwaister Arbeit gesucht und sie übernommen.' }),
  },
  {
    test: (t) => t === 'event.dispatch',
    say: (d) => ({ was: `Die Fabrik hat ${n(d.done, 'Meldung', 'Meldungen')} zugestellt und ${count(d.ignored)} übersprungen, weil sie schon erledigt waren.` }),
  },
  {
    test: (t) => t.startsWith('event.'),
    say: () => ({ was: 'Eine Meldung konnte nicht zugestellt werden; die Fabrik versucht es erneut.' }),
  },
  {
    test: (t) => t === 'capabilities.sync' || t === 'capabilities.refresh',
    say: (d) => ({
      was: 'Die Fabrik hat die Liste der Modelle und ihrer Fähigkeiten abgeglichen.',
      warum: count(d.rows || d.updated)
        ? `${areCount(d.rows || d.updated, 'Eintrag', 'Einträge')} ${isAre(d.rows || d.updated)} jetzt bekannt.`
        : '',
    }),
  },
  {
    test: (t) => t.startsWith('capabilities.'),
    say: () => ({ was: 'Der Abgleich der Modelle ist gescheitert; die Fabrik arbeitet mit dem letzten Stand.' }),
  },

  // --- Eingang, Kontext, Arbeitsteilung ---------------------------------
  {
    test: (t) => t === 'user.message',
    say: (d) => ({ was: `Du hast ${actor(d.role)} eine Nachricht geschickt.` }),
  },
  {
    test: (t) => t === 'input.classified',
    say: (d) => ({ was: `Eine Nachricht an ${actor(d.role)} ist eingeordnet und liegt bereit.` }),
  },
  {
    test: (t) => t === 'input.unclassified',
    say: (d) => ({ was: `Eine Nachricht an ${actor(d.role)} ließ sich nicht einordnen und liegt als Hinweis bereit.` }),
  },
  {
    test: (t) => t === 'input.impact',
    say: (d) => ({ was: `Die Änderung am Auftrag betrifft ${count(d.affected)} laufende Arbeiten.` }),
  },
  {
    test: (t) => t.startsWith('intake.'),
    say: () => ({ was: 'Eine Anfrage ist angenommen und einer Spur zugeordnet.' }),
  },
  {
    test: (t) => t === 'context.overflow',
    say: (d) => ({
      was: `${actor(d.role)} konnte den Auftrag nicht vollständig aufnehmen, weil er zu groß war.`,
      dann: 'Teile den Auftrag kleiner, dann passt er wieder.',
    }),
  },
  {
    test: (t) => t === 'context.recovery' || t === 'context.prompt',
    say: (d) => ({ was: `${actor(d.role)} hat den Inhalt gekürzt, damit der Auftrag in den verfügbaren Platz passt.` }),
  },
  {
    test: (t) => t === 'compression.applied',
    say: (d) => ({ was: `Die Fabrik hat ${count(d.savedBytes)} Zeichen gespart, damit der Auftrag in den Platz passt.` }),
  },
  {
    test: (t) => t === 'compression.skipped',
    say: () => ({ was: 'Die Fabrik hat nichts gekürzt, weil genug Platz war.' }),
  },
  {
    test: (t) => t === 'compression.error',
    say: () => ({ was: 'Das Kürzen ist gescheitert; der Auftrag lief unverändert weiter.' }),
  },
  {
    test: (t) => t === 'session.context',
    say: (d) => ({ was: `${actor(d.role)} hat ${count(d.notes)} Notizen für den weiteren Verlauf im Blick.` }),
  },
  {
    test: (t) => t.startsWith('session.'),
    say: () => ({ was: 'Eine Notiz konnte nicht festgehalten werden; sie fehlt im Bericht.' }),
  },
  {
    test: (t) => t === 'swarm.plan',
    say: (d) => ({ was: `Ein Schwarm aus ${n(d.jobs, 'Rolle', 'Rollen')} wurde für den Auftrag geplant.` }),
  },
  {
    test: (t) => t === 'swarm.hierarchy',
    say: () => ({ was: 'Ein Auftrag mit mehreren Ebenen wurde aufgebaut.' }),
  },
  {
    test: (t) => t === 'review.independence',
    say: () => ({ was: 'Eine Prüfung wurde gegen eine unabhängige zweite Sicht gehalten.' }),
  },
  {
    test: (t) => t === 'relation.evidence',
    say: (d) => ({ was: `${actor(d.reviewerRole || d.role)} hat ${n(d.findings, 'Befund', 'Befunde')} gegen die Arbeit gelegt.` }),
  },
  {
    test: (t) => t === 'relation.turn',
    say: (d) => ({ was: `${actor(d.role)} hat die nächste Runde der Gegenprüfung begonnen.` }),
  },
  {
    test: (t) => t === 'relation.error',
    say: () => ({ was: 'Die Gegenprüfung konnte nicht fortgesetzt werden; der Befund bleibt offen.' }),
  },
  {
    test: (t) => t === 'queue.whitelist_blocked',
    say: (d) => ({ was: `${actor(d.role)} durfte nicht starten, weil die Rolle nicht freigegeben ist.` }),
  },
  {
    test: (t) => t === 'queue.blocked_unsafe',
    say: (d) => ({ was: `${actor(d.role)} wurde nicht gestartet, weil der Auftrag unsicher ist und keinen Schreibzugriff bekommt.` }),
  },
  {
    test: (t) => t === 'job.last_run_skipped',
    say: () => ({ was: 'Der vorige Lauf wurde nicht fortgesetzt; der neue beginnt von vorn.' }),
  },
  {
    test: (t) => t === 'job.last_run_context',
    say: () => ({ was: 'Der vorige Lauf wird gelesen, damit der neue dort weitermacht, wo er aufgehoert hat.' }),
  },
  {
    test: (t) => t === 'ledger.cancel',
    say: (d) => ({ was: `${actor(d.role)} hat den Auftrag samt Folgearbeiten abgebrochen.` }),
  },
  {
    test: (t) => t === 'repair.approval_pending',
    say: (d) => ({
      was: `Eine Reparatur für ${actor(d.role)} wartet auf deine Freigabe.`,
      warum: 'Automatische Reparatur läuft nur mit deinem Opt-in oder Schreibrecht im Workspace.',
      dann: 'Gib die Reparatur frei oder lehne sie ab.',
    }),
  },
  {
    test: (t) => t === 'repair.approval_error',
    say: () => ({
      was: 'Die Reparatur-Freigabe konnte nicht vorbereitet werden.',
      dann: 'Die Arbeit bleibt stehen, bis du entscheidest.',
    }),
  },
  {
    test: (t) => t === 'repair.blocking_queued',
    say: (d) => ({ was: `Eine Reparatur für ${actor(d.role)} wurde eingereiht.` }),
  },
  {
    test: (t) => t === 'continuation.queued',
    say: (d) => ({
      was: `${actor(d.role)} setzt die offene Arbeit in einer neuen Runde fort.`,
      warum: 'Die vorige Runde blieb offen oder scheiterte am Vertrag, ohne dass die Arbeit erledigt ist.',
      dann: 'Die Fortsetzung übernimmt die bisherige Arbeit und bringt sie zu Ende.',
    }),
  },
  {
    test: (t) => t === 'continuation.limit_reached',
    say: (d) => ({
      was: `Die Fortsetzung von ${actor(d.role)} hat die erlaubte Zahl an Runden erreicht.`,
      warum: 'Weitere automatische Fortsetzungen würden die Kette endlos verlängern.',
      dann: 'Sieh dir die offene Arbeit an und entscheide über den nächsten Schritt.',
    }),
  },
  {
    test: (t) => t === 'continuation.backpressure',
    say: (d) => ({
      was: 'Die Werkstatt ist voll, neue Fortsetzungen warten erst einmal.',
      warum: `Die Warteschlange ist tief (Tiefe ${d.depth ?? '?'}); mehr offene Arbeit wuerde frische Auftraege verhungern lassen.`,
      dann: 'Sobald Plaetze frei werden, setzt der Sweep die Fortsetzungen fort.',
    }),
  },
  {
    test: (t) => t === 'continuation.approval_pending',
    say: (d) => ({
      was: `Eine Fortsetzung für ${actor(d.role)} wartet auf deine Freigabe.`,
      warum: 'Automatische Fortsetzung läuft nur mit deinem Opt-in oder Schreibrecht im Workspace.',
      dann: 'Gib die Fortsetzung frei oder lehne sie ab.',
    }),
  },
  {
    test: (t) => t === 'continuation.sweep_error',
    say: () => ({
      was: 'Die Prüfung auf offene Fortsetzungen konnte nicht abgeschlossen werden.',
      dann: 'Die offene Arbeit bleibt sichtbar und wird beim nächsten Durchgang erneut geprüft.',
    }),
  },
  {
    test: (t) => t.startsWith('battle.'),
    say: () => ({ was: 'Das Team-Meeting hat eine Runde abgeschlossen.' }),
  },
  {
    // Die Prueflauf-Zeile eines Zweigs: sie verbindet den Befund mit dem
    // Zweig, der geprueft wurde. Ohne Satz fehlte in der Spalte genau die
    // Zeile, die sagt, worauf sich der Befund bezieht.
    test: (t) => t.startsWith('github.integration_line') && t !== 'github.integration_line',
    say: () => ({
      was: 'Die Prüfung des Zweigs ist nicht abgeschlossen worden.',
      warum: 'Der Befund bleibt offen, die übrige Arbeit läuft weiter.',
    }),
  },
  {
    test: (t) => t === 'github.integration_line',
    say: () => ({
      was: 'Die Fabrik hat den Zweig gegen den Hauptstand gelegt und geprüft.',
      warum: 'Ein Zweig gilt erst als sauber, wenn er diesen Vergleich besteht.',
    }),
  },
  {
    test: (t) => t.startsWith('github.qa.'),
    say: (d) => ({ was: d.approved === false
      ? 'Die Prüfung des Zweigs wurde abgelehnt.'
      : 'Die Prüfung des Zweigs ist gelaufen.' }),
  },
  {
    // Issue-Suche der Fabrik: die Liste ist der belegbare Anfang der Arbeit,
    // erst die Auswahl macht daraus einen Auftrag.
    test: (t) => t === 'github.issues.listed',
    say: (d) => ({
      was: `Die Fabrik hat die Issues von ${d.repo || 'dem verbundenen Repository'} durchsucht${Number.isFinite(d.count) ? ` und ${d.count} Treffer gefunden` : ''}.`,
      warum: 'Die Auswahl kommt aus der GitHub-Suche, nicht aus einer Vermutung.',
    }),
  },
  {
    test: (t) => t === 'github.issue.selected',
    say: (d) => ({
      was: `Die Fabrik hat Issue ${d.repo && d.number ? `${d.repo}#${d.number}` : 'aus dem verbundenen Repository'} als Arbeitsgrundlage gewählt.`,
      warum: 'Nur ein gewähltes Issue wird zur Aufgabe, die Suche allein nicht.',
    }),
  },
  {
    test: (t) => t === 'forum.post_error',
    say: () => ({ was: 'Eine Chronik-Meldung konnte nicht geschrieben werden; der Vorgang selbst lief weiter.' }),
  },
  {
    test: (t) => t.startsWith('config.'),
    say: () => ({ was: 'Die Einstellungen der Fabrik wurden geändert und gelten ab sofort.' }),
  },
  {
    test: (t) => t === 'stage.timing',
    say: (d) => (STAGE_WORDS[String(d.stage || '')]
      ? { was: `${actor(d.role)} hat den Abschnitt „${stageWord(d.stage)}“ beendet.` }
      : { was: `${actor(d.role)} hat einen Arbeitsschritt beendet.` }),
  },
  {
    test: (t) => t === 'orchestrator.adjust',
    say: () => ({ was: 'Die Fabrik hat die Einteilung angepasst, damit der Auftrag weiterläuft.' }),
  },
  {
    test: (t) => t.endsWith('.persistent'),
    say: (d, t) => ({ was: `${actor(d.role || t.split('.')[0].replace(/_/g, '-'))} ist als fester Platz besetzt.` }),
  },
  {
    test: (t) => t === 'legacy.team' || t === 'gitqa.team',
    say: (d) => ({ was: `Das feste Team ist mit ${n(d.agents, 'Rolle', 'Rollen')} besetzt.` }),
  },
  {
    test: (t) => t === 'legacy.job',
    say: (d) => ({ was: `${actor(d.role)} hat einen Auftrag aus dem alten Stand übernommen.` }),
  },
  {
    test: (t) => t === 'contract.resolve_error',
    say: (d) => ({
      was: `${actor(d.role)} hat ein Ergebnis abgegeben, das sich nicht prüfen ließ.`,
      dann: 'Lass die Rolle das Ergebnis erneut abgeben.',
    }),
  },
  {
    test: (t) => t === 'debug.listen',
    say: () => ({
      was: 'Die Werkstatt hat eine zusätzliche Ansicht für die Fehlersuche geöffnet.',
      warum: 'Sie zeigt nur Namen und Zustände, niemals Werte.',
    }),
  },
  {
    test: (t) => t === 'debug.listen_error',
    say: () => ({
      was: 'Die zusätzliche Ansicht für die Fehlersuche konnte nicht öffnen.',
      dann: 'Prüfe die Einstellungen und starte die Werkstatt neu.',
    }),
  },
  {
    test: (t) => t === 'gacha.pull',
    say: (d) => ({
      was: `Eine Karte aus dem Kartenpool wurde gezogen${d.cardName ? ' ' + quote(d.cardName) : ''}.`,
      warum: 'Der Zug stammt aus Coins, die aus abgeschlossenen Aufträgen entstanden sind.',
    }),
  },
]

export const EVENT_FALLBACK = 'Ein Vorgang ohne Beschreibung ist eingetroffen; die Aufzeichnung nennt weder Auslöser noch Folge.'

export function narrateEventParts(ev = {}) {
  const payload = ev.payload && typeof ev.payload === 'object' ? ev.payload : ev
  const type = String(ev.type || '')
  const rule = RULES.find((entry) => entry.test(type))
  const parts = (rule && rule.say(payload, type)) || {}
  const was = text(parts.was)
  if (!was) return { was: EVENT_FALLBACK, warum: '', dann: '', gap: true }
  return { was, warum: text(parts.warum), dann: text(parts.dann), gap: false }
}

// Eine Zeile, die ohne den Rest der Seite verständlich ist.
export function narrateTraceEvent(ev = {}) {
  const parts = narrateEventParts(ev)
  return [parts.was, parts.warum, parts.dann].filter(Boolean).join(' ')
}

// Mechanische Sprachform: ein Satz mit Subjekt und Aussage, kein Rohwert.
// Rückgabe ist die Liste der Verstöße, damit Test und Messung dieselbe Regel
// benutzen statt zweier Meinungen.
const FORBIDDEN = [
  [/\b(undefined|null|NaN|n\/a)\b/i, 'Rohwert statt Aussage'],
  [/[—–]/, 'Strich als Platzhalter'],
  [/·/, 'Aufzählung statt Satz'],
  [/[{}[\]]/, 'Rohdaten im Text'],
  [/\b(job|thread|agent|session|mission|release|escalation)-\w+/i, 'Kennung im Text'],
  [/\b\d{2,5}\s?(ms|px|B)\b/, 'Messwert im Text'],
  [/\b(Session|Token|Worker|Gate|JSON|API|DB|Port|Hash|Exit|Commit|Merge|Deploy)\b/, 'Entwicklerwort im Text'],
  [/\//, 'Pfad oder Trenner im Text'],
  [/:/, 'Schlüssel-Wert-Form'],
  [/\bhttps?\b/i, 'Adresse im Text'],
]

export function eventLanguageFaults(value) {
  const line = text(value)
  if (!line) return ['leer']
  const faults = []
  if (!/^[A-ZÄÖÜ]/.test(line)) faults.push('kein Satzanfang')
  if (!/[.!]$/.test(line)) faults.push('kein Satzende')
  if (line.split(' ').length < 4) faults.push('zu kurz für eine Aussage')
  if (line.includes('  ')) faults.push('doppeltes Leerzeichen')
  // Ein Zitat ist fremder Text: Doppelpunkt, Schraegstrich oder Aufzaehlung
  // darin machen den Satz nicht zur Aufzaehlung.
  const bare = line.replace(/„[^“]*“/g, ' ')
  for (const [pattern, label] of FORBIDDEN) if (pattern.test(bare)) faults.push(label)
  return faults
}

// --- Gesprochene Zeile -----------------------------------------------------
// Buehne, Briefe und Puls zeigen Saetze aus der Arbeit — aber nie den
// Rohtext des Modells. Diese Stelle verdichtet jeden Fremdtext (Summary,
// Handoff, Aufgabe) deterministisch: saubere Prosa bleibt woertlich,
// technischer Schutt wird durch die Fakten ersetzt, die in ihm stecken —
// geteilt, fehlt noch, wie weit die Schritte sind. Kein Modell, kein Netz:
// dieselbe Eingabe ergibt denselben Satz, in jeder Ansicht gleich.

const WORD_NUMBERS = Object.freeze([
  'null', 'eins', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf',
])
const wordNumber = (value) => {
  const n = Math.trunc(Number(value) || 0)
  return n >= 0 && n < WORD_NUMBERS.length ? WORD_NUMBERS[n] : String(n)
}

// Schutt ist, was die Sprachform fuer Erzaehltexte verbietet — ohne deren
// Satzform (Anfang, Ende, Mindestlaenge), weil Status-Teile Fragmente sind.
const TEXT_DEBRIS = [
  /\b(undefined|null|NaN)\b/i,
  /[—–]/,
  /·/,
  /[{}[\]]/,
  /\b(job|thread|agent|session|mission|release|escalation)-\w+/i,
  /\b[a-z]{2,}-\d{2}\b/i,
  /\b\d{2,5}\s?(ms|px|B)\b/,
  /\b(Session|Token|Worker|Gate|JSON|API|DB|Port|Hash|Exit|Commit|Merge|Deploy)\b/,
  /\b[A-Z]{3,}\b/,
  /\.(json|mjs|cjs|js|ts|tsx|md|txt|html|css|lock|yml|yaml|toml)\b/i,
  /\d+\s*×\s*\d+/,
  /\//,
  /:/,
  /\bhttps?\b/i,
]

export function hasTextDebris(value) {
  const bare = text(value).replace(/„[^“]*“/g, ' ')
  if (!bare) return false
  return TEXT_DEBRIS.some((pattern) => pattern.test(bare))
}

// Die Fakten, die ein Rohtext ueber die Arbeit verraten kann, ohne seinen
// Wortlaut zu uebernehmen: Teilung (mit Zahl als Wort), fehlendes Blatt,
// Stand der Schritte als Bruch oder als offene Punkte.
function cozyFacts(raw) {
  const t = text(raw)
  const facts = []
  const splitCount = t.match(/(\d+)\s*(?:Teamaufträge|Teamauftraege|Teilaufträge|Aufträge|Auftraege|Pakete|Arbeitspakete|Schritte|Jobs)/i)
  if (/zerleg|teilt|atomiz|split/i.test(t)) {
    facts.push(splitCount
      ? `den Plan in ${wordNumber(splitCount[1])} kleine Pakete geteilt`
      : 'den Plan auf dem Tisch ausgebreitet und geteilt')
  } else if (splitCount) {
    facts.push(`die Arbeit in ${wordNumber(splitCount[1])} kleine Pakete geteilt`)
  }
  if (/fehlt|ENOENT|nicht gefunden|missing|existiert nicht|no such/i.test(t)) {
    facts.push('ein Blatt liegt noch nicht auf dem Tisch')
  }
  const fraction = t.match(/(\d+)\s*\/\s*(\d+)/)
  if (fraction && Number(fraction[2]) > 0) {
    const ratio = Number(fraction[1]) / Number(fraction[2])
    facts.push(ratio >= 0.6
      ? 'die meisten Schritte kennen ihren Platz'
      : 'einige Schritte suchen noch ihren Platz')
  } else if (/offen|open/i.test(t)) {
    facts.push('ein paar offene Punkte warten noch am Tisch')
  }
  return facts
}

const joinFacts = (facts) => facts.join(', ')

// Teilsatz fuer den Status-Dialog: saubere Prosa bleibt (erster Satz,
// eigenes Ende faellt weg), Schutt wird auf die Fakten verdichtet.
export function spokenClause(raw, fallback = '') {
  const t = text(raw)
  if (!t) return text(fallback)
  if (!hasTextDebris(t)) {
    const first = t.split(/(?<=[.!?])\s+/)[0].replace(/[.!?]+$/, '')
    return first ? first.charAt(0).toLowerCase() + first.slice(1) : text(fallback)
  }
  return joinFacts(cozyFacts(t)) || text(fallback)
}

// Ganzer Satz fuer Buehne, Briefe und Puls: saubere Prosa bleibt woertlich,
// Schutt wird zum ruhigen Satz aus den Fakten. Ohne Befund faellt der Satz
// ehrlich auf den Rueckgabewert zurueck, statt zu erfinden.
export function spokenSentence(raw, fallback = '') {
  const t = text(raw)
  if (!t) return text(fallback)
  if (!hasTextDebris(t)) return t
  const clause = joinFacts(cozyFacts(t))
  if (!clause) return text(fallback)
  const sentence = clause.charAt(0).toUpperCase() + clause.slice(1)
  return /[.!?]$/.test(sentence) ? sentence : `${sentence}.`
}
