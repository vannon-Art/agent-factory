// GitHub im Drawer: Verbindung, Repository-Wahrheit und der optionale
// Git-QA-Lauf. Die Oberflaeche kennt nur Routen und Namen; Tokens bleiben
// serverseitig. Kein Merge, kein Force-Push und keine Branch-Loeschung.
import { $, esc, api, toast, showError } from './core.js'
import { kicker, pill, commitLine, paintWorktrees, deleteRepoFlow } from './github-common.js'

const JSON_HEADERS = { 'Content-Type': 'application/json' }

const RISK_LABELS = ['Basis', 'Lesen', 'Analyse', 'Push + PR', 'Manuell', 'Blockiert']
const RISK_CLASSES = ['is-base', 'is-muted', 'is-muted', 'is-ready', 'is-warn', 'is-danger']

export function githubSection({ heading = true } = {}) {
  return (heading ? '<h2>GitHub</h2>' : '') +
    '<div class="gh-console" data-section="github">' +
      '<section class="gh-account" aria-label="GitHub-Verbindung">' +
        '<span class="gh-account-mark" aria-hidden="true">GH</span>' +
        '<div class="gh-account-copy">' +
          kicker('Verbindung') +
          '<strong id="gh-status">Status wird geladen …</strong>' +
          '<small id="gh-status-detail">OAuth und lokale gh-Sitzung werden geprüft.</small>' +
        '</div>' +
        '<div class="gh-account-actions">' +
          '<button class="primary" id="gh-connect">GitHub verbinden</button>' +
          '<button class="ghost" id="gh-import">gh übernehmen</button>' +
          '<button class="ghost gh-icon" id="gh-refresh" title="Status und Branches neu laden" aria-label="Aktualisieren">↻</button>' +
          '<button class="ghost" id="gh-logout">trennen</button>' +
        '</div>' +
      '</section>' +
      '<p class="gh-hint" id="gh-hint">OAuth und lokale Sitzung werden getrennt geprüft. Tokens bleiben auf dem Server.</p>' +
      '<div id="gh-repos" class="gh-repo-list"></div>' +
      '<details class="gh-discover" id="gh-discover">' +
        '<summary>' + kicker('Weiteres Repository') + '<span>verbinden</span></summary>' +
        '<div id="gh-available"></div>' +
      '</details>' +
    '</div>'
}

function repoRow(repo) {
  const trusted = repo.factoryTrusted === true
  return '<article class="gh-repo" data-id="' + esc(repo.id) + '">' +
    '<header class="gh-repo-head">' +
      '<div class="gh-repo-title">' +
        kicker('Repository') +
        '<h3 title="' + esc(repo.fullName) + '">' + esc(repo.fullName) + '</h3>' +
      '</div>' +
      pill('verbunden', 'is-live') +
    '</header>' +
    '<div class="gh-repo-meta">' +
      '<span>Basis <b>' + esc(repo.defaultBranch) + '</b></span>' +
      '<span class="gh-sep" aria-hidden="true">·</span>' +
      '<span>Git-QA bleibt bis zum Opt-in read-only</span>' +
    '</div>' +
    '<div class="gh-toolbar">' +
      '<button class="primary gh-overview-btn">Branches &amp; PRs</button>' +
      '<button class="ghost gh-sync">Sync</button>' +
      '<button class="ghost gh-list">Worktrees</button>' +
      '<button class="ghost is-danger gh-delete-repo">Verbindung löschen</button>' +
    '</div>' +
    '<div class="gh-overview" aria-live="polite"></div>' +
    '<details class="gh-details">' +
      '<summary>Worktrees, Vertrauen und Zugang</summary>' +
      '<div class="gh-worktree-form">' +
        '<input class="gh-branch" placeholder="Branch für Worktree" autocomplete="off" aria-label="Branch für Worktree">' +
        '<button class="ghost gh-add">Worktree anlegen</button>' +
      '</div>' +
      '<div class="gh-wt"></div>' +
      '<label class="gh-switch">' +
        '<input type="checkbox" class="gh-trust"' + (trusted ? ' checked' : '') + '>' +
        '<span class="gh-switch-copy">' +
          '<b>GitHub der Factory anvertrauen</b>' +
          '<small>Erlaubt Git-QA-Pushes nur auf <code>factory/integration/&lt;branch&gt;</code>. <code>main</code> bleibt gesperrt.</small>' +
        '</span>' +
        '<span class="gh-pill gh-trust-state">' + (trusted ? 'vertraut' : 'read-only') + '</span>' +
      '</label>' +
    '</details>' +
    '<section class="gh-qa" aria-label="Git-QA">' +
      '<div class="gh-section-head">' +
        '<div>' + kicker('Git-QA') + '<strong>Optional. Standard ist read-only.</strong></div>' +
        '<span class="gh-pill">max 3 Worker</span>' +
      '</div>' +
      '<div class="gh-qa-actions">' +
        '<button class="ghost gh-plan">Plan erstellen</button>' +
        '<button class="primary gh-run" disabled>Prüfen &amp; starten</button>' +
      '</div>' +
      '<div class="gh-plan-out"><p class="gh-empty">Noch kein Plan. „Plan erstellen“ liest nur.</p></div>' +
    '</section>' +
  '</article>'
}

function paintStatus(status) {
  const line = $('gh-status')
  if (!line) return
  const connected = status.connected === true
  const ghReady = status.gh?.available === true
  const configured = status.configured === true
  const repos = status.repos || []

  line.textContent = connected
    ? status.login
    : configured
      ? 'nicht verbunden'
      : ghReady
        ? 'lokale gh-Sitzung bereit'
        : 'nicht verbunden'
  const detail = $('gh-status-detail')
  if (detail) {
    const repoLabel = repos.length === 1 ? '1 Repository' : repos.length + ' Repositories'
    detail.textContent = connected
      ? 'gh: ' + (status.gh?.login || 'bereit') + ' · ' + repoLabel + ' verbunden'
      : configured
        ? 'OAuth ist eingerichtet; die Verbindung fehlt noch.'
        : ghReady
          ? 'OAuth ist nicht konfiguriert. Die lokale gh-Sitzung ist der aktive Weg.'
          : 'OAuth fehlt und gh ist nicht angemeldet.'
  }
  const hint = $('gh-hint')
  if (hint) {
    hint.textContent = connected
      ? 'Branches werden gegen die Basis gelesen. Sync ist der einzige Schreibzugriff auf das Remote.'
      : ghReady
        ? 'gh ist lokal angemeldet. „gh übernehmen“ importiert die Sitzung serverseitig, ohne Token im Browser.'
        : 'OAuth oder gh nötig. Klone und Worktrees liegen unter dem Datenverzeichnis, nie im Projekt.'
  }

  const connect = $('gh-connect')
  if (connect) {
    connect.hidden = connected
    connect.disabled = connected || !configured
    connect.title = configured ? 'OAuth-Fenster öffnen' : 'OAuth-App fehlt: GITHUB_CLIENT_ID und GITHUB_CLIENT_SECRET setzen'
  }
  const imported = $('gh-import')
  if (imported) {
    imported.hidden = connected
    imported.disabled = connected || !ghReady
    imported.title = ghReady ? 'Lokale gh-Anmeldung serverseitig übernehmen' : 'gh ist nicht verfügbar oder nicht angemeldet'
  }
  document.querySelector('.gh-account-actions')?.classList.toggle('is-connected', connected)
  const logout = $('gh-logout')
  if (logout) logout.disabled = !connected
  const refresh = $('gh-refresh')
  if (refresh) refresh.disabled = !configured && !connected && !ghReady

  const list = $('gh-repos')
  if (list) {
    list.innerHTML = repos.map(repoRow).join('') ||
      '<div class="gh-empty gh-empty-box"><b>Kein Repository verbunden.</b><span>Öffne „Weiteres Repository“ und verbinde eines.</span></div>'
    if (!repos.length) {
      const discover = $('gh-discover')
      if (discover) discover.open = true
    }
  }
}

function riskMeta(branch) {
  if (branch.isBase) return { label: 'Basis', state: 'is-base', level: 0 }
  if (branch.conflict) return { label: 'Konflikt', state: 'is-danger', level: 2 }
  if (Number(branch.deletedFiles) > 0) return { label: 'Löschung', state: 'is-warn', level: 4 }
  if (Number(branch.ahead) > 0) return { label: 'bereit', state: 'is-ready', level: 3 }
  return { label: 'leer', state: 'is-muted', level: 1 }
}

function pullBadge(pull) {
  if (!pull) return ''
  if (pull.merged) return '<span class="gh-pill is-muted">PR #' + esc(pull.number) + ' merged</span>'
  if (pull.state === 'open') {
    return '<a class="gh-pr-link" href="' + esc(pull.htmlUrl) + '" target="_blank" rel="noopener">PR #' +
      esc(pull.number) + ' <span aria-hidden="true">↗</span></a>'
  }
  return '<span class="gh-pill is-muted">PR #' + esc(pull.number) + ' closed</span>'
}

function paintOverview(container, data) {
  if (!container) return
  if (!data || !Array.isArray(data.branches)) {
    container.innerHTML = '<p class="gh-empty">Keine Branch-Daten.</p>'
    return
  }
  const branches = data.branches
  const pulls = data.pulls || []
  const openPulls = pulls.filter((pull) => pull.state === 'open')
  const rows = branches.map((branch) => {
    const risk = riskMeta(branch)
    const pull = branch.pull
      ? pullBadge(branch.pull)
      : branch.isBase
        ? '<span class="gh-empty">Baseline</span>'
        : Number(branch.ahead) > 0
          ? '<button class="ghost gh-pr" data-branch="' + esc(branch.name) + '" data-base="' + esc(data.baseBranch) + '">PR</button>'
          : '<span class="gh-empty">kein PR</span>'
    return '<div class="gh-branch-row' + (branch.isBase ? ' is-base' : '') + '">' +
      '<div class="gh-branch-main">' +
        '<span class="gh-branch-mark" aria-hidden="true">' + (branch.worktree ? '◉' : '⌁') + '</span>' +
        '<div><b title="' + esc(branch.name) + '">' + esc(branch.name) + '</b>' +
          '<small title="' + esc(branch.lastCommit) + '">' + commitLine(branch.lastCommit) + '</small></div>' +
      '</div>' +
      '<div class="gh-branch-delta">' +
        '<span class="is-ahead">+' + esc(branch.ahead) + '</span>' +
        '<span class="is-behind">−' + esc(branch.behind) + '</span>' +
        '<small>' + esc(branch.changedFiles) + ' Datei(en)</small>' +
      '</div>' +
      '<div class="gh-risk-cell"><span class="gh-pill ' + risk.state + '">' + esc(risk.label) + '</span>' +
        (Number(branch.deletedFiles) > 0 ? '<small>' + esc(branch.deletedFiles) + ' gelöscht</small>' : '') +
      '</div>' +
      '<div class="gh-row-action">' + pull + '</div>' +
    '</div>'
  }).join('')
  const pullList = openPulls.length
    ? '<div class="gh-pull-list"><div class="gh-kicker">Offene Pull Requests</div>' +
        openPulls.map((pull) => '<a class="gh-pull-row" href="' + esc(pull.htmlUrl) + '" target="_blank" rel="noopener">' +
          '<span>#' + esc(pull.number) + '</span>' +
          '<b title="' + esc(pull.title) + '">' + esc(pull.title || 'ohne Titel') + '</b>' +
          '<small>' + esc(pull.head) + ' → ' + esc(pull.base) + '</small>' +
          '<span class="gh-pull-open" aria-hidden="true">↗</span>' +
        '</a>').join('') + '</div>'
    : ''
  const branchLabel = branches.length === 1 ? 'Branch' : 'Branches'
  const pullLabel = openPulls.length === 1 ? 'offener PR' : 'offene PRs'
  container.innerHTML =
    '<div class="gh-section-head">' +
      '<div>' + kicker('Branches & Pull Requests') +
        '<strong>' + esc(branches.length) + ' ' + branchLabel + ' · ' + esc(openPulls.length) + ' ' + pullLabel + '</strong></div>' +
      pill('max ' + esc(data.maxParallel || 3) + ' parallel') +
    '</div>' +
    '<div class="gh-branch-table" role="table" aria-label="Branches">' +
      '<div class="gh-table-head" role="row">' +
        '<span>Branch</span><span>Stand</span><span>Risiko</span><span>PR</span>' +
      '</div>' +
      (rows || '<p class="gh-empty">Keine Branches.</p>') +
    '</div>' + pullList
}

const RUN_STATE_LABELS = {
  planned: 'Geplant', approved: 'Freigegeben', needs_review: 'Prüfung nötig',
  needs_approval: 'Force-Freigabe nötig',
  blocked: 'Blockiert', running: 'Läuft', complete: 'Fertig', partial: 'Teilweise', skipped: 'Übersprungen',
}

function runStateLabel(state) {
  return RUN_STATE_LABELS[state] || 'Unbekannt'
}

function planState(state) {
  if (state === 'approved') return 'is-ready'
  if (state === 'needs_review' || state === 'planned' || state === 'needs_approval') return 'is-warn'
  if (state === 'blocked' || state === 'partial') return 'is-danger'
  if (state === 'complete' || state === 'running') return 'is-live'
  return 'is-muted'
}

function paintPlan(container, run) {
  if (!container) return
  const repo = container.closest('.gh-repo')
  const start = repo?.querySelector('.gh-run')
  if (!run) {
    container.innerHTML = '<p class="gh-empty">Noch kein Plan. „Plan erstellen“ liest nur.</p>'
    if (start) { start.disabled = true; start.textContent = 'Prüfen & starten' }
    return
  }
  const blocked = (run.branches || []).some((row) => Number(row.risk_level) >= 4)
  if (start) {
    const closed = ['complete', 'partial', 'blocked', 'running'].includes(run.state)
    start.disabled = closed || blocked
    start.textContent = blocked ? 'Blockiert' : closed ? 'Lauf beendet' : run.state === 'approved' ? 'Starten' : 'Prüfen & starten'
    start.title = blocked ? 'Stufe 4/5 blockiert. Das Team entscheidet.' : ''
  }
  const blockedReview = Number(run.review?.level) >= 4
  const reviewTitle = blockedReview
    ? 'Teamentscheidung nötig'
    : run.review?.approved ? 'Modellprüfung freigegeben' : 'Modellprüfung nicht freigegeben'
  const review = run.review && run.review.reason
    ? '<div class="gh-review ' + (run.review.approved ? 'is-ready' : 'is-danger') + '">' +
        '<span class="gh-review-mark" aria-hidden="true">' + (run.review.approved ? '✓' : '!') + '</span>' +
        '<div><b>' + esc(reviewTitle) + '</b>' +
          '<span>' + esc(run.review.reason) + '</span></div>' +
      '</div>'
    : '<div class="gh-review is-warn"><span class="gh-review-mark" aria-hidden="true">…</span>' +
        '<div><b>Modellprüfung steht aus</b><span>Der Plan ist noch nicht bewertet.</span></div></div>'
  const rows = (run.branches || []).map((row) => {
    const level = Number(row.risk_level) || 0
    return '<div class="gh-plan-row">' +
      '<div class="gh-plan-branch"><b title="' + esc(row.branch) + '">' + esc(row.branch) + '</b>' +
        '<small>' + esc(row.ahead) + ' ahead · ' + esc(row.changed_files) + ' Datei(en) · ' + esc(runStateLabel(row.state)) + '</small></div>' +
      '<span class="gh-pill ' + (RISK_CLASSES[level] || 'is-muted') + '">Stufe ' + esc(level) + ' · ' +
        esc(RISK_LABELS[level] || '?') + '</span>' +
      (row.pr_number ? '<span class="gh-pr-link">PR #' + esc(row.pr_number) + '</span>' : '') +
    '</div>'
  }).join('')
  container.innerHTML =
    '<div class="gh-plan-head">' +
      '<span class="gh-pill ' + planState(run.state) + '">' + esc(runStateLabel(run.state)) + '</span>' +
      '<span>Basis ' + esc(run.baseBranch) + ' · max ' + esc(run.maxParallel) + ' parallel</span>' +
    '</div>' +
    review +
    '<div class="gh-plan-list">' + rows + '</div>' +
    (run.branches?.length ? '' : '<p class="gh-empty">Keine remote Branches im Plan.</p>')
}

async function loadPlan(row) {
  const box = row?.querySelector('.gh-plan-out')
  if (!box) return
  try {
    const data = await api('/api/github/repos/' + encodeURIComponent(row.dataset.id) + '/integration/latest')
    if (data.run) {
      row.dataset.runId = data.run.id
      paintPlan(box, data.run)
    } else {
      paintPlan(box, null)
    }
  } catch (error) {
    paintPlan(box, null)
    showError(error, 'Git-QA-Plan')
  }
}

async function loadOverview(row) {
  const box = row?.querySelector('.gh-overview')
  if (!box) return
  box.innerHTML = '<div class="gh-skeleton" aria-label="Branches werden geladen"><span></span><span></span><span></span></div>'
  try {
    const data = await api('/api/github/repos/' + encodeURIComponent(row.dataset.id) + '/overview')
    paintOverview(box, data)
    if (!row.dataset.runId) await loadPlan(row)
  } catch (error) {
    box.innerHTML = '<p class="gh-empty">Branch-Daten nicht lesbar.</p>'
    showError(error, 'GitHub-Übersicht')
  }
}

async function refresh() {
  try {
    const status = await api('/api/github/status')
    paintStatus(status)
    await Promise.all([...document.querySelectorAll('.gh-repo')].map((row) => loadOverview(row)))
  } catch (error) {
    showError(error, 'GitHub-Status')
  }
}

async function loadAvailable() {
  const box = $('gh-available')
  if (!box) return
  box.innerHTML = '<p class="gh-empty">Repositories werden geladen …</p>'
  try {
    const data = await api('/api/github/repos')
    box.innerHTML = (data.repos || []).map((repo) =>
      '<div class="gh-available-row"><div><b>' + esc(repo.fullName) + '</b>' +
        '<small>' + (repo.private ? 'privat' : 'öffentlich') + ' · ' + esc(repo.defaultBranch) + '</small></div>' +
        (repo.connected
          ? pill('verbunden', 'is-live')
          : '<button class="ghost gh-connect-repo" data-name="' + esc(repo.fullName) + '">verbinden</button>') +
      '</div>').join('') || '<p class="gh-empty">Keine Repositories sichtbar.</p>'
    if (data.truncated) box.innerHTML += '<p class="gh-empty">Liste bei 500 Repositories gekappt.</p>'
  } catch (error) {
    box.innerHTML = ''
    showError(error, 'Repository-Liste')
  }
}

function openPrComposer(row, branch, base, anchor) {
  row.querySelector('.gh-pr-compose')?.remove()
  const composer = document.createElement('div')
  composer.className = 'gh-pr-compose'
  composer.dataset.branch = branch
  composer.dataset.base = base
  composer.innerHTML =
    '<div class="gh-pr-compose-head"><b>Pull Request</b><span>' + esc(branch) + ' → ' + esc(base) + '</span></div>' +
    '<input class="gh-pr-title" value="Integration: ' + esc(branch) + '" aria-label="PR-Titel">' +
    '<div class="gh-pr-compose-actions"><button class="primary gh-pr-save">PR erstellen</button>' +
      '<button class="ghost gh-pr-cancel">Abbrechen</button></div>'
  const target = anchor?.closest('.gh-branch-row') || row.querySelector('.gh-branch-table')
  if (target) target.after(composer)
  else row.append(composer)
  composer.querySelector('.gh-pr-title')?.focus()
}

export async function wireGithub() {
  const repos = $('gh-repos')
  const available = $('gh-available')
  if (!repos || !available) return

  $('gh-connect').addEventListener('click', async () => {
    // Das Fenster synchron oeffnen: nach einem await blockt Chromium den
    // Popup und der Button waere tot. Die URL wird nachgereicht.
    const popup = window.open('', '_blank', 'width=520,height=720')
    try {
      const data = await api('/api/github/oauth/start', { method: 'POST', headers: JSON_HEADERS, body: '{}' })
      if (popup) popup.location = data.url
      toast('GitHub-Fenster geoeffnet; danach „aktualisieren“ druecken')
    } catch (error) {
      if (popup) popup.close()
      showError(error, 'GitHub verbinden')
    }
  })
  $('gh-import').addEventListener('click', async () => {
    try {
      const data = await api('/api/github/connect/gh', { method: 'POST', headers: JSON_HEADERS, body: '{}' })
      toast('gh verbunden als ' + (data.login || 'github'))
      await refresh()
      await loadAvailable()
    } catch (error) {
      showError(error, 'gh verbinden')
    }
  })
  $('gh-refresh').addEventListener('click', async () => {
    await refresh()
    await loadAvailable()
  })
  $('gh-logout').addEventListener('click', async () => {
    try {
      await api('/api/github/logout', { method: 'POST', headers: JSON_HEADERS, body: '{}' })
      if (available) available.innerHTML = ''
      await refresh()
      toast('GitHub getrennt')
    } catch (error) {
      showError(error, 'GitHub trennen')
    }
  })
  $('gh-discover')?.addEventListener('toggle', (event) => {
    if (event.target.open) void loadAvailable()
  })

  repos.addEventListener('change', async (event) => {
    const box = event.target.closest('.gh-trust')
    if (!box) return
    const row = box.closest('.gh-repo')
    try {
      await api('/api/github/repos/' + encodeURIComponent(row.dataset.id) + '/trust', {
        method: 'POST', headers: JSON_HEADERS,
        body: JSON.stringify({ trusted: box.checked }),
      })
      const state = row.querySelector('.gh-trust-state')
      if (state) state.textContent = box.checked ? 'vertraut' : 'read-only'
      toast(box.checked ? 'Git-QA vertraut diesem Repository' : 'Git-QA bleibt read-only')
    } catch (error) {
      box.checked = !box.checked
      showError(error, 'Git-QA-Vertrauen')
    }
  })

  repos.addEventListener('click', async (event) => {
    const row = event.target.closest('.gh-repo')
    if (!row) return
    const id = row.dataset.id
    try {
      if (event.target.closest('.gh-add')) {
        const branch = row.querySelector('.gh-branch')?.value.trim() || ''
        const data = await api('/api/github/repos/' + encodeURIComponent(id) + '/worktrees',
          { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ branch }) })
        const details = row.querySelector('.gh-details')
        if (details) details.open = true
        paintWorktrees(row.querySelector('.gh-wt'), data.worktrees)
        toast('Worktree: ' + data.worktree.branch)
      } else if (event.target.closest('.gh-list')) {
        const data = await api('/api/github/repos/' + encodeURIComponent(id) + '/worktrees')
        const details = row.querySelector('.gh-details')
        if (details) details.open = true
        paintWorktrees(row.querySelector('.gh-wt'), data.worktrees)
      } else if (event.target.closest('.gh-sync')) {
        const button = event.target.closest('.gh-sync')
        button.disabled = true
        button.textContent = 'Sync …'
        try {
          await api('/api/github/repos/' + encodeURIComponent(id) + '/sync',
            { method: 'POST', headers: JSON_HEADERS, body: '{}' })
          await loadOverview(row)
          toast('Branches synchronisiert')
        } finally {
          button.disabled = false
          button.textContent = 'Sync'
        }
      } else if (event.target.closest('.gh-overview-btn')) {
        await loadOverview(row)
      } else if (event.target.closest('.gh-plan')) {
        const data = await api('/api/github/repos/' + encodeURIComponent(id) + '/integration/plan',
          { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ maxParallel: 3 }) })
        row.dataset.runId = data.run.id
        paintPlan(row.querySelector('.gh-plan-out'), data.run)
        row.querySelector('.gh-plan-out')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
        toast('QA-Plan erstellt')
      } else if (event.target.closest('.gh-run')) {
        const runId = row.dataset.runId || ''
        if (!runId) { toast('Erst QA-Plan erstellen'); return }
        const checked = await api('/api/github/integration/' + encodeURIComponent(runId) + '/review', {
          method: 'POST', headers: JSON_HEADERS, body: '{}',
        })
        paintPlan(row.querySelector('.gh-plan-out'), checked.run)
        if (checked.run.state !== 'approved') {
          showError(new Error(checked.run.review?.reason || 'Modellprüfung nicht bestanden'), 'Git-QA-Prüfung')
          return
        }
        if (!window.confirm('Git-QA jetzt ausführen? Es werden nur neue Integrationsbranches gepusht, nie main geändert.')) return
        const data = await api('/api/github/integration/' + encodeURIComponent(runId) + '/start', {
          method: 'POST', headers: JSON_HEADERS, body: '{}',
        })
        paintPlan(row.querySelector('.gh-plan-out'), data.run)
        await loadOverview(row)
        toast('Git-QA: ' + runStateLabel(data.run.state))
      } else if (event.target.closest('.gh-pr')) {
        const button = event.target.closest('.gh-pr')
        openPrComposer(row, button.dataset.branch || '', button.dataset.base || '', button)
      } else if (event.target.closest('.gh-pr-cancel')) {
        event.target.closest('.gh-pr-compose')?.remove()
      } else if (event.target.closest('.gh-pr-save')) {
        const composer = event.target.closest('.gh-pr-compose')
        const title = composer?.querySelector('.gh-pr-title')?.value.trim() || ''
        if (!title) { toast('PR-Titel fehlt'); return }
        const data = await api('/api/github/repos/' + encodeURIComponent(id) + '/pulls', {
          method: 'POST', headers: JSON_HEADERS,
          body: JSON.stringify({
            head: composer.dataset.branch, base: composer.dataset.base, title,
            body: 'Erstellt aus der Factory-Branch-Übersicht.',
          }),
        })
        composer.remove()
        toast('PR #' + data.pull.number + ' erstellt')
        await loadOverview(row)
      } else if (event.target.closest('.gh-delete-repo')) {
        await deleteRepoFlow({
          id,
          label: row.querySelector('.gh-repo-title h3')?.textContent || id,
          api, refresh, toast,
        })
      } else if (event.target.closest('.gh-remove')) {
        const target = event.target.closest('.gh-remove').dataset.path
        await api('/api/github/repos/' + encodeURIComponent(id) + '/worktrees?path=' + encodeURIComponent(target),
          { method: 'DELETE' })
        const data = await api('/api/github/repos/' + encodeURIComponent(id) + '/worktrees')
        paintWorktrees(row.querySelector('.gh-wt'), data.worktrees)
        toast('Worktree entfernt')
      }
    } catch (error) {
      showError(error, 'GitHub')
    }
  })

  available.addEventListener('click', async (event) => {
    const button = event.target.closest('.gh-connect-repo')
    if (!button) return
    try {
      await api('/api/github/repos/connect',
        { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ fullName: button.dataset.name }) })
      await refresh()
      await loadAvailable()
      toast('Repository verbunden: ' + button.dataset.name)
    } catch (error) {
      showError(error, 'Repository verbinden')
    }
  })

  await refresh()
}
