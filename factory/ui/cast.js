// Die Besetzung des Leitstands. Ein Pool aus dreissig Gesichtern, nicht neun
// Platzhalter: jede Rolle hat ihr eigenes Portraet, und zwei Instanzen
// derselben Rolle bekommen nicht dasselbe Gesicht. Der Pool ist gross genug
// fuer ein Board mit zwoelf Agenten und eine Gilde mit dreissig Identitaeten.
//
// Diese Datei ist die EINE Cast-Quelle: Rolle -> Name, Ton, Akzent, Portraet,
// Perspektive. Identitaetstabelle, Bericht, Manifest, Legacy-Zeilen, CSV-Seed
// und Doku leiten daraus ab; niemand fuehrt eine zweite Namensliste.
//
// Die fuenf erzaehlenden Perspektiven sind der Kern-Cast:
//   Shinon   Orchestrierung (orchestrator)
//   Vannon   Betreiber (main)
//   Lhytaria praezise Aenderungen (editor)
//   Lillith  adversariales Review (evil-twin)
//   Jenova   unabhaengiger Belegabgleich (crosscheck)
// Die uebrigen Rollen tragen eigene Gesichter mit eigener Aesthetik, aber
// dieselbe Welt: warme Werkstatt, ein Signal-Gruen, ruhige Palette.
//
// Fantasy-Register, keine Zitate: jede Figur ist eine Gattung (Sukkubus,
// Androidin, Teufelsmaedchen, Spiegelzeugin, Gargoyle, Ork, Kobold ...), keine
// bekannte Figur aus einem fremden Werk. Jedes Gesicht traegt genau drei
// Merkmale, und kein Paar teilt mehr als eines davon — das ist die Abnahme,
// nicht der Geschmack. `PORTRAIT_MARKS` ist die Quelle; `test:portraits`
// prueft Anzahl, Eindeutigkeit und Paarueberschneidung.
//
// Alias-Regel: `legacy-shinon` & Co. sind Laufzeitzeilen (Agent, Jobs, Skills,
// Evidenz), aber dieselbe Person wie ihre Kernrolle. `roleIdentity()` loest
// sie auf; Name, Ton, Akzent, Portraet und Perspektive sind identisch.
//
// Namensregel: benannte Rollen tragen ihren Personennamen, alle anderen ihre
// Gattung aus PORTRAIT_MARKS. Kein Name wird erfunden.

export const CORE = Object.freeze([
  {
    id: 'shinon', role: 'orchestrator', name: 'Shinon', tone: 'trocken',
    accent: '#6ef7c8', perspective: 'Die Orchestratorin', aliases: ['legacy-shinon'],
  },
  {
    id: 'vannon', role: 'main', name: 'Vannon', tone: 'handwerklich',
    accent: '#ffae82', perspective: 'Der Schmiedemeister', aliases: ['legacy-vannon'],
  },
  {
    id: 'lhytaria', role: 'editor', name: 'Lhytaria', tone: 'bestimmt',
    accent: '#c29bff', perspective: 'Die Edit-Expertin', aliases: ['legacy-lhytaria'],
  },
  {
    id: 'lillith', role: 'evil-twin', name: 'Lillith', tone: 'spoettisch',
    accent: '#ff5cae', perspective: 'The Evil Rein', aliases: ['legacy-lillith'],
  },
  {
    id: 'jenova', role: 'crosscheck', name: 'Jenova', tone: 'trocken',
    accent: '#78c8ff', perspective: 'Die Zeugin mit zwei Blicken', aliases: ['legacy-jenova'],
  },
])

const CORE_BY_ROLE = new Map(CORE.map((entry) => [entry.role, entry]))

// Die uebrigen Rollen mit Personennamen. Der Ton kommt hier hinein, weil der
// Status-Dialog ihn liest; das Portraet steht weiter unten in `ROLE_PORTRAIT`.
const NAMED = Object.freeze({
  'department-manager': { name: 'Aoi', tone: 'bestimmt' },
  'team-lead': { name: 'Ren', tone: 'knapp' },
  thinker: { name: 'Sora', tone: 'neugierig' },
  atomizer: { name: 'Mio', tone: 'schnell' },
  'static-analyst': { name: 'Hana', tone: 'ruhig' },
  'test-agent': { name: 'Rin', tone: 'spielerisch' },
  'art-director': { name: 'Mira', tone: 'neugierig' },
  // Reserveplatz. Seit `0.0.13l` eine Rolle mit Datei, Manager und Sitz; vorher
  // war `runner` nur ein Bild ohne Auftraggeber.
  runner: { name: 'Fenn', tone: 'ruhig' },
})

// Alias-Zeilen: eigene Laufzeitrollen (Agent, Jobs, Skills, Evidenz), die auf
// denselben Eintrag zeigen. Nur diese bekommen eine Identitaetszeile und einen
// Legacy-Agenten.
export const LEGACY_ALIAS = Object.freeze(Object.fromEntries(
  CORE.flatMap((entry) => (entry.aliases || []).map((alias) => [alias, entry.role])),
))

// Alte gespeicherte Rollenwerte, die nur aufgeloest werden. Kein eigener
// Eintrag: `kuro` ist ein Wert in der Datenbank, keine zweite Person, keine
// zweite Identitaetszeile und kein zusaetzlicher Legacy-Agent. Angezeigt wird
// Shinon. Waere er in `LEGACY_ALIAS`, wuerde aus dem fuenfkoepfigen Legacy-Team
// ein sechskoepfiges — genau die Doppelperson, die hier nicht entstehen soll.
const LEGACY_ROLE_VALUES = Object.freeze({ kuro: 'orchestrator' })
const RESOLVE_ALIAS = Object.freeze({ ...LEGACY_ALIAS, ...LEGACY_ROLE_VALUES })

const ROLE_ACCENT = Object.freeze({
  'department-manager': '#a58cff',
  'team-lead': '#ff9d6e',
  thinker: '#7fb2ff',
  atomizer: '#ff9ec4',
  'static-analyst': '#a8e6cf',
  'test-agent': '#ffc9a8',
  'code-searcher': '#8ae0a8',
  'code-researcher': '#e8c79a',
  basher: '#d98c6a',
  compress: '#b9c6d8',
  distill: '#e0a95e',
  'export-mapper': '#8f9cff',
  'file-picker': '#d8b46a',
  'function-mapper': '#6ad4e0',
  gate: '#e06a5e',
  harden: '#a9b4c2',
  harvest: '#9fd66a',
  kontext: '#b08ae0',
  'post-commit': '#c9a77a',
  preflight: '#e0d06a',
  publish: '#7aa8e0',
  reason: '#b79ae0',
  'red-team': '#ff7a6e',
  synthesize: '#6ae0c0',
  'git-scout': '#8ae0a8',
  'git-rebaser': '#d98c6a',
  'git-conflict-thinker': '#b79ae0',
  'git-integrator': '#c9a77a',
  runner: '#c9b8a0',
})

// Rolle -> Identitaet. Enthaelt die Kernrollen, die benannten Nebenrollen und
// die `legacy-*`-Zeilen. Der Ton ist die Stimme, kein Berichts-Regler.
export const ROLE_CAST = Object.freeze({
  ...Object.fromEntries(Object.entries(NAMED).map(([role, entry]) => [role, {
    name: entry.name,
    tone: entry.tone,
    accent: ROLE_ACCENT[role],
  }])),
  ...Object.fromEntries(CORE.map((entry) => [entry.role, {
    name: entry.name,
    tone: entry.tone,
    accent: entry.accent,
    perspective: entry.perspective,
    portrait: entry.id,
  }])),
})

// Jede Rolle, die eine Identitaetszeile in der Datenbank bekommt: Kernrollen,
// benannte Nebenrollen und die Alias-Zeilen.
export const CAST_ROLES = Object.freeze([
  ...CORE.map((entry) => entry.role),
  ...Object.keys(NAMED),
  ...Object.keys(LEGACY_ALIAS),
])

// Namen, die eine fruehere Fassung dieser Rollen getragen hat. Die Reparatur
// in `lib/identities.mjs` raeumt Anzeigezeilen mit diesen Namen aus, damit ein
// alter Datenbestand keinen zweiten Namen weiterzeigt.
export const SUPERSEDED_NAMES = Object.freeze({
  orchestrator: Object.freeze(['Kuro']),
  editor: Object.freeze(['Yui']),
  crosscheck: Object.freeze(['Nao']),
})

// Rollen mit eigenem Portraet. Der Schluessel ist die Job-Rolle, der Wert die
// Pool-ID. Jede aktive Rolle aus factory/jobs/*.json steht hier; `runner` ist
// der Reserveplatz fuer volle Boards.
const ROLE_PORTRAIT_EXTRA = Object.freeze({
  'department-manager': 'department-manager',
  'team-lead': 'team-lead',
  thinker: 'thinker',
  atomizer: 'atomizer',
  'art-director': 'runner', // kein eigenes Bild im Store: Reserveplatz statt Hash-Gesicht
  'static-analyst': 'static-analyst',
  'test-agent': 'test-agent',
  'code-searcher': 'code-searcher',
  'code-researcher': 'code-researcher',
  basher: 'basher',
  compress: 'compress',
  distill: 'distill',
  'export-mapper': 'export-mapper',
  'file-picker': 'file-picker',
  'function-mapper': 'function-mapper',
  gate: 'gate',
  harden: 'harden',
  harvest: 'harvest',
  kontext: 'kontext',
  'post-commit': 'post-commit',
  preflight: 'preflight',
  publish: 'publish',
  reason: 'reason',
  'red-team': 'red-team',
  synthesize: 'synthesize',
  'git-scout': 'code-searcher',
  'git-rebaser': 'basher',
  'git-conflict-thinker': 'reason',
  'git-integrator': 'post-commit',
  runner: 'runner',
})

// Kernrollen tragen ihr eigenes Gesicht, `legacy-*` traegt dasselbe. Keine
// Projektrolle leiht sich ein Kern- oder Legacy-Gesicht.
export const ROLE_PORTRAIT = Object.freeze({
  ...ROLE_PORTRAIT_EXTRA,
  ...Object.fromEntries(CORE.map((entry) => [entry.role, entry.id])),
  ...Object.fromEntries(Object.entries(LEGACY_ALIAS).map(([alias, role]) => [
    alias, CORE_BY_ROLE.get(role)?.id || role,
  ])),
})

// Die sichtbare Reihenfolge des Pools. Zuerst der Kern-Cast, dann die Rollen.
export const POOL = Object.freeze([...new Set([
  ...CORE.map((entry) => entry.id),
  ...Object.values(ROLE_PORTRAIT),
  'runner',
])])

// Drei Merkmale pro Gesicht. Wer ein Bild neu zieht, aendert hier die Merkmale
// mit — nicht stillschweigend das PNG. Die Texte beschreiben, was im Bild
// tatsaechlich zu sehen ist; sie sind keine Wunschliste.
export const PORTRAIT_MARKS = Object.freeze({
  shinon: { archetype: 'Sukkubus-Orchestratorin', marks: ['Elfenbeinhörner', 'gefaltete Fledermausflügel', 'grüne Dirigierfäden'] },
  vannon: { archetype: 'Schmiedemeister', marks: ['rußiges Stirnband', 'Schutzbrille im Haar', 'Hammer mit Funken'] },
  lhytaria: { archetype: 'Uhrwerk-Androidin', marks: ['Segmentnähte im Porzellangesicht', 'Messingzahnrad an der Schläfe', 'silberne Pinzette'] },
  lillith: { archetype: 'Teufelsmädchen', marks: ['zwei rote Hörner', 'Spatenschwanz', 'einzelner Fangzahn'] },
  jenova: { archetype: 'Spiegelzeugin', marks: ['Silberhaar mit rosafarbenem Schimmer', 'Heterochromie aus Rot und Grau', 'rot-schwarze Reißverschlussjacke'] },
  'department-manager': { archetype: 'Drachenblut-Quartiermeisterin', marks: ['Drachenschuppen-Schulter', 'bernsteinfarbene Augen', 'Buch am Gürtel'] },
  'team-lead': { archetype: 'Zwergen-Feldwebel', marks: ['Kupferbart mit Ringen', 'Signalpfeife im Mundwinkel', 'eiserner Halsreif'] },
  thinker: { archetype: 'Orakel', marks: ['milchige Augen', 'Mondsichel-Reif', 'schwebende Tintentropfen'] },
  atomizer: { archetype: 'Alchemistin', marks: ['Messingbrille mit grünen Gläsern', 'Brandnarbe an der Schläfe', 'Glasretorte'] },
  'static-analyst': { archetype: 'Runenleserin', marks: ['Runen auf der Wange', 'Kette aus Rechenpfennigen', 'schwerer Foliant'] },
  'test-agent': { archetype: 'Golem-Tüftlerin', marks: ['Lehmgolem auf der Schulter', 'Meißel in der Hand', 'geflickte Schürze'] },
  'code-searcher': { archetype: 'Spurenleserin', marks: ['Federkapuze', 'Narbe über der Nase', 'Messingfernrohr'] },
  'code-researcher': { archetype: 'Archivmagier', marks: ['Halbmondbrille', 'Eule auf der Schulter', 'Tintenfinger'] },
  basher: { archetype: 'Ork-Schmied', marks: ['Stoßzähne', 'graugrüne Haut', 'Eisenkette'] },
  compress: { archetype: 'Gargoyle', marks: ['einzelnes Stirnhorn', 'grün glühende Steinrisse', 'gefaltete Steinflügel'] },
  distill: { archetype: 'Hexe', marks: ['Spitzhut mit Amuletten', 'schwarze Katze', 'Kupferkessel'] },
  'export-mapper': { archetype: 'Kartograf', marks: ['Sternkarte', 'Messingsextant', 'Narbe an der Braue'] },
  'file-picker': { archetype: 'Schlüsselmeisterin', marks: ['Rabenfederumhang', 'Schlüsselring', 'weiße Haarsträhne'] },
  'function-mapper': { archetype: 'Spinnmagierin', marks: ['Mottenflügel hinter den Ohren', 'Silberfäden', 'Nadel am Gürtel'] },
  gate: { archetype: 'Torwächter-Troll', marks: ['moosgrüne Steinhaut', 'übergroßer Tor-Schlüssel', 'Handlaterne'] },
  harden: { archetype: 'Walküre', marks: ['geflügelter Helm', 'blonder Zopf', 'Rundschild auf dem Rücken'] },
  harvest: { archetype: 'Druidin', marks: ['Hirschgeweih', 'Moosumhang', 'Schale mit leuchtenden Samen'] },
  kontext: { archetype: 'Sphinx', marks: ['Löwenohren', 'Federkranz', 'Schriftrolle'] },
  'post-commit': { archetype: 'Zeitmönch', marks: ['Uhr-Tätowierung am Kopf', 'Sanduhr am Hals', 'Zahnrad-Rosenkranz'] },
  preflight: { archetype: 'Greifenreiterin', marks: ['Feder-Schulterplatte', 'Fliegerbrille', 'Windnarbe'] },
  publish: { archetype: 'Herold', marks: ['Federhut', 'Messingtrompete', 'Wappenrock mit grünem Zeichen'] },
  reason: { archetype: 'Vampirgelehrter', marks: ['hoher Stehkragen', 'blasse Haut', 'Kelch mit dunklem Rot'] },
  'red-team': { archetype: 'Schattenassassine', marks: ['rote Halbmaske', 'zwei Dolche', 'zerrissener roter Schal'] },
  synthesize: { archetype: 'Chimärenbeschwörerin', marks: ['verschiedenfarbige Augen', 'zwei schwebende Leuchtkugeln', 'genähter Lederkragen'] },
  runner: { archetype: 'Kobold-Bote', marks: ['große Fledermausohren', 'Ledertasche über der Brust', 'geschuppte Unterarme'] },
})

// Neun feste Rollenplaetze fuer Team- und Wachstumsleisten. Reihenfolge und
// Rollen bleiben, weil die Leisten danach gruppieren; nur Name und Gesicht
// kommen aus derselben Cast-Quelle.
export const CAST = Object.freeze([
  'orchestrator',
  'department-manager',
  'team-lead',
  'thinker',
  'atomizer',
  'editor',
  'crosscheck',
  'static-analyst',
  'test-agent',
].map((role) => ({
  role,
  name: nameFor(role),
  accent: accentFor(role),
  portrait: portraitById(ROLE_PORTRAIT[role]),
})))

const SLOT = new Map(CAST.map((entry, index) => [entry.role, index]))
const HASH_FALLBACKS = 12 // Palette fuer unbekannte Rollen
const REPORT_TONE = Object.freeze({
  trocken: 'sachlich',
  bestimmt: 'knapp',
  knapp: 'knapp',
  neugierig: 'sachlich',
  schnell: 'knapp',
  handwerklich: 'warm',
  spoettisch: 'sarkastisch',
  ruhig: 'sachlich',
  spielerisch: 'warm',
})

function hashOf(value) {
  const text = String(value ?? '')
  let hash = 0
  for (const char of text) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
  return hash
}

// `legacy-shinon` -> `orchestrator`. Unbekannte Rollen bleiben, wie sie sind.
export function canonicalRole(role) {
  const key = String(role || '').trim().toLowerCase()
  return RESOLVE_ALIAS[key] || key
}

// Derselbe Rollenname ergibt denselben Slot. Kein Math.random: ein Reload
// darf kein neues Gesicht wuerfeln.
export function slotFor(role) {
  const key = String(role || '')
  const fixed = SLOT.get(key)
  if (fixed !== undefined) return fixed
  return hashOf(key) % CAST.length
}

export function poolIdFor(role) {
  const key = canonicalRole(role)
  return ROLE_PORTRAIT[key] || POOL[hashOf(key) % POOL.length]
}

// Neutrales Rollen-Glyph fuer Pools ohne freigegebenes Produktionsbild.
// Erzeugt im Code (kein Laden zur Laufzeit, kein geliehenes Gesicht).
// Funktionsdeklaration statt Konstante: portraitById wird beim Modulaufbau
// (Zeile ~255, Cast-Listen) schon gerufen — eine Konstante waere im TDZ.
function unreleasedGlyph() {
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">'
    + '<rect width="512" height="512" fill="#241a10"/>'
    + '<circle cx="256" cy="256" r="150" fill="none" stroke="#caa76d" stroke-width="14"/>'
    + '<text x="256" y="324" text-anchor="middle" font-family="Georgia, serif" font-size="200" fill="#ecdfc2">?</text>'
    + '</svg>',
  )
}

export function portraitById(poolId) {
  const id = POOL.includes(poolId) ? poolId : 'runner'
  // Jenova: kein Store-Lock (nur Prototyp). Die UI zeigt trotzdem ihr
  // vorhandenes Bild agent-jenova.png (stylefill) — ausdrueckliche
  // Entscheidung des Eigentuemers vom 2026-12-15: sichtbare Figur statt
  // Glyph, wie bis gestern. Status bleibt prototype (ASSET-CREDITS.md), bei Store-Freigabe bleibt dieser Pfad richtig.
  return '/ui/agent-' + id + '.png'
}

export function portraitSrc(role) {
  return portraitById(poolIdFor(role))
}

export function accentFor(role) {
  const key = canonicalRole(role)
  return ROLE_CAST[key]?.accent || ROLE_ACCENT[key] || ['#6ef7c8', '#c29bff', '#ffae82', '#78c8ff', '#ff9ec4', '#a8e6cf',
    '#ffe08a', '#d8b4ff', '#ffc9a8', '#8ae0a8', '#b9c6d8', '#e0a95e'][hashOf(key) % HASH_FALLBACKS]
}

export function nameFor(role) {
  const key = canonicalRole(role)
  // Ohne Personennamen traegt die Figur ihre Gattung, nicht die Rollen-Kennung.
  return ROLE_CAST[key]?.name || PORTRAIT_MARKS[ROLE_PORTRAIT[key]]?.archetype || String(role || '')
}

export function toneFor(role) {
  return ROLE_CAST[canonicalRole(role)]?.tone || 'trocken'
}

// Der Bericht ist kein zweiter Ton: er uebersetzt die Cast-Stimme in die
// vier Register, die der Bericht kennt (sachlich, knapp, warm, sarkastisch).
export function toneForReport(role) {
  return REPORT_TONE[toneFor(role)] || 'sachlich'
}

export function aliasesFor(role) {
  const core = canonicalRole(role)
  return Object.entries(LEGACY_ALIAS)
    .filter(([, target]) => target === core)
    .map(([alias]) => alias)
}

// Eine Zeile, alle Ableitungen. `legacy` sagt, ob die Rolle eine Alias-Zeile
// ist; die Identitaetsfelder sind fuer Kern und Alias gleich.
export function roleIdentity(role) {
  const raw = String(role || '').trim()
  const canonical = canonicalRole(raw)
  const entry = ROLE_CAST[canonical] || null
  return {
    role: raw,
    canonicalRole: canonical,
    name: nameFor(raw),
    tone: entry?.tone || 'trocken',
    accent: entry?.accent || accentFor(raw),
    portrait: poolIdFor(raw),
    perspective: entry?.perspective || '',
    legacy: raw !== canonical && Boolean(entry),
  }
}

export function castEntry(role) {
  return CAST[slotFor(role)]
}

// Instanz-Zuweisung. Rolle zuerst: die erste Instanz einer Rolle traegt das
// Rollengesicht, jede weitere weicht deterministisch auf einen freien Platz aus.
// Derselbe Agent behaelt sein Gesicht ueber Reloads, und keine zwei sichtbaren
// Agenten teilen sich eines, solange der Pool reicht.
//
// Reihenfolge ist der Sitz, nicht der Hash der Identitaets-ID: sortiert man nach
// `gld_…`, bekam eine zweite Instanz derselben Rolle das Rollengesicht und der
// niedrigste Sitz ein fremdes. Sichtbar war das ein Sitz mit falschem Portraet.
// Der Sitz heisst je nach Quelle `seat` (Pool-Zeilen) oder `slot` (Team-Zeilen
// aus `guild/snapshot.mjs`); beide werden gelesen, damit ein Aufrufer ohne
// `seat` nicht still wieder nach ID sortiert.
export function assignPortraits(agents = []) {
  const taken = new Set()
  const assignment = new Map()
  const seen = new Set()
  const ordered = []
  for (const entry of agents) {
    const id = typeof entry === 'string' ? entry : String(entry?.id ?? '')
    const role = typeof entry === 'string' ? '' : String(entry?.role ?? '')
    const seat = typeof entry === 'string' ? 0 : Number(entry?.seat ?? entry?.slot) || 0
    if (!id || seen.has(id)) continue
    seen.add(id)
    ordered.push({ id, role, seat })
  }
  ordered.sort((a, b) => (a.seat - b.seat) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))

  // Durchlauf 1: das Rollengesicht, wenn es noch frei ist.
  const rest = []
  for (const entry of ordered) {
    const index = POOL.indexOf(ROLE_PORTRAIT[entry.role])
    if (index >= 0 && !taken.has(index)) {
      taken.add(index)
      assignment.set(entry.id, POOL[index])
    } else {
      rest.push(entry)
    }
  }

  // Durchlauf 2: Kollisionen und unbekannte Rollen. Eine zweite Instanz nimmt
  // zuerst die Reserve, statt sich das Gesicht einer fremden Rolle zu leihen.
  const RESERVE = POOL.indexOf('runner')
  for (const entry of rest) {
    const start = ROLE_PORTRAIT[entry.role] ? RESERVE : hashOf(entry.id) % POOL.length
    for (let step = 0; step < POOL.length; step += 1) {
      const index = (start + step) % POOL.length
      if (taken.has(index)) continue
      taken.add(index)
      assignment.set(entry.id, POOL[index])
      break
    }
  }
  return assignment
}

// P9: Avatar-Zustandsbranch. Die Personen kommen aus CORE -> ROLE_CAST.
// Zustandsbilder existieren nur fuer die vier Kernfiguren mit Store-Lock
// (Shinon, Vannon, Lhytaria, Lillith); alle anderen Rollen zeigen ihr Portraet.
const AVATAR_ROLES = Object.freeze([
  'orchestrator', 'legacy-shinon', 'main', 'legacy-vannon', 'editor', 'legacy-lhytaria', 'evil-twin', 'legacy-lillith',
])

export function avatarPersonaFor(role) {
  const raw = String(role || '')
  if (!AVATAR_ROLES.includes(raw)) return null
  const identity = roleIdentity(raw)
  return Object.freeze({
    id: identity.portrait,
    role: raw,
    name: identity.name,
    accent: identity.accent,
    perspective: identity.perspective,
  })
}

export const AVATAR_PERSONAS = Object.freeze(Object.fromEntries(
  AVATAR_ROLES.map((role) => [role, avatarPersonaFor(role)]),
))
