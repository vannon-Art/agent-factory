// GitHub-Konnektor: Status, OAuth-Start/Callback, Repos, Worktrees.
// Der OAuth-Callback antwortet bewusst als HTML-Seite, nicht als JSON.
import { json, bodyOf, statusFor } from '../../lib/http.mjs'
import { PORT, requireSameOrigin } from '../shared.mjs'
import { badRequest } from '../../lib/domain/errors.mjs'
import { oauthConfig, requireConfig, newState, authorizeUrl, exchangeCode } from '../../lib/github/oauth.mjs'
import {
  putState, takeState, saveConnection, dropConnection, connection, connectionToken, tokenSource, removeRepo, repoById,
  pushTarget, setPushTarget, checkFullName,
} from '../../lib/github/store.mjs'
import { whoami, listRepos as githubListRepos, listIssues, getIssue } from '../../lib/github/api.mjs'
import { ghStatus, ghToken } from '../../lib/github/gh.mjs'
import {
  branchOverview, connectRepo, connectedRepos, createPullRequest, listWorktrees,
  addWorktree, removeWorktree, removeRepoFiles, syncRepo, pushTargetFor, pushRepoBranch,
} from '../../lib/github/service.mjs'
import {
  approveForcePush, createIntegrationRun, getIntegrationRun, latestIntegrationRun,
  reviewIntegrationRun, startIntegrationRun, trustRepo,
} from '../../lib/github/integration.mjs'

// Mini-Seite fuer den OAuth-Redirect. Zwei kontrollierte Strings, aber der
// Fehlertext kann von GitHub kommen — deshalb wird escaped.
const htmlEsc = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[ch]))

function githubPage(res, code, title, text) {
  const body = '<!doctype html><meta charset="utf-8"><title>' + htmlEsc(title) + '</title>' +
    '<body style="font:16px/1.5 system-ui;padding:2rem;max-width:44rem">' +
    '<h1>' + htmlEsc(title) + '</h1><p>' + htmlEsc(text) + '</p>' +
    '<p><button onclick="window.close()">Fenster schliessen</button></p>'
  res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(body)
  return true
}

export async function githubRoutes({ req, res, url, route }) {
  if (route === '/api/github/status' && req.method === 'GET') {
    const cfg = oauthConfig(PORT)
    const conn = connection()
    const gh = await ghStatus()
    json(res, 200, {
      configured: cfg.configured,
      redirectUri: cfg.redirectUri,
      scopes: cfg.scopes,
      connected: Boolean(conn),
      login: conn?.login || null,
      connectedAt: conn?.connected_at || null,
      tokenSource: tokenSource(),
      tokenEnv: tokenSource() === 'env',
      gh: { available: gh.available, login: gh.login },
      repos: connectedRepos(),
    })
    return true
  }

  // The CLI already has a local OAuth session. Import it server-side so the
  // browser never sees a token and no OAuth app has to be registered first.
  if (route === '/api/github/connect/gh' && req.method === 'POST') {
    const token = await ghToken()
    const user = await whoami({ token })
    saveConnection({ login: user.login || 'github-cli', token, scopes: 'gh-cli' })
    json(res, 200, {
      connected: true,
      login: user.login || 'github-cli',
      repos: connectedRepos(),
    })
    return true
  }

  if (route === '/api/github/oauth/start' && req.method === 'POST') {
    const cfg = requireConfig(PORT)
    const state = newState()
    putState(state)
    json(res, 200, { url: authorizeUrl({ ...cfg, state }) })
    return true
  }

  // Der Callback ist bewusst eine HTML-Seite: GitHub schickt den Browser, und
  // ein JSON-Body in einem Tab ist eine Sackgasse.
  if (route === '/api/github/oauth/callback' && req.method === 'GET') {
    const cfg = oauthConfig(PORT)
    if (!cfg.configured) {
      return githubPage(res, 409, 'Nicht konfiguriert',
        'GITHUB_CLIENT_ID und GITHUB_CLIENT_SECRET fehlen auf dem Server.')
    }
    if (!takeState(url.searchParams.get('state'))) {
      return githubPage(res, 400, 'State ungueltig',
        'Der OAuth-State ist unbekannt, verbraucht oder abgelaufen. Starte die Verbindung neu.')
    }
    try {
      const token = await exchangeCode({
        code: url.searchParams.get('code'),
        clientId: cfg.clientId,
        clientSecret: cfg.clientSecret,
        redirectUri: cfg.redirectUri,
      })
      const user = await whoami({ token: token.token })
      saveConnection({ login: user.login || 'github', token: token.token, scopes: token.scopes })
      return githubPage(res, 200, 'Verbunden',
        `GitHub-Konto ${user.login} ist verbunden. Dieses Fenster kann geschlossen werden.`)
    } catch (error) {
      return githubPage(res, statusFor(error), 'Verbindung fehlgeschlagen', String(error?.message || error))
    }
  }

  if (route === '/api/github/logout' && req.method === 'POST') {
    dropConnection()
    json(res, 200, { connected: false })
    return true
  }

  if (route === '/api/github/repos' && req.method === 'GET') {
    const token = connectionToken()
    if (!token) throw Object.assign(new Error('GitHub ist nicht verbunden'), { code: 'github_unauthorized' })
    const { repos: available, truncated } = await githubListRepos({ token })
    const linked = new Set(connectedRepos().map((repo) => repo.fullName))
    json(res, 200, {
      repos: available.map((repo) => ({ ...repo, connected: linked.has(repo.fullName) })),
      truncated,
    })
    return true
  }

  if (route === '/api/github/repos/connect' && req.method === 'POST') {
    const body = await bodyOf(req)
    const repo = await connectRepo(body.fullName)
    json(res, 200, { repo, repos: connectedRepos() })
    return true
  }

  const githubOverview = route.match(/^\/api\/github\/repos\/([^/]+)\/overview$/)
  if (githubOverview && req.method === 'GET') {
    json(res, 200, await branchOverview(decodeURIComponent(githubOverview[1])))
    return true
  }

  const githubSync = route.match(/^\/api\/github\/repos\/([^/]+)\/sync$/)
  if (githubSync && req.method === 'POST') {
    json(res, 200, await syncRepo(decodeURIComponent(githubSync[1])))
    return true
  }

  const githubPulls = route.match(/^\/api\/github\/repos\/([^/]+)\/pulls$/)
  if (githubPulls && req.method === 'POST') {
    const body = await bodyOf(req)
    const pull = await createPullRequest(decodeURIComponent(githubPulls[1]), body)
    json(res, 201, { pull })
    return true
  }

  const githubTrust = route.match(/^\/api\/github\/repos\/([^/]+)\/trust$/)
  if (githubTrust && req.method === 'POST') {
    const body = await bodyOf(req)
    json(res, 200, { repo: trustRepo(decodeURIComponent(githubTrust[1]), body.trusted === true) })
    return true
  }

  const githubLatestRun = route.match(/^\/api\/github\/repos\/([^/]+)\/integration\/latest$/)
  if (githubLatestRun && req.method === 'GET') {
    json(res, 200, { run: latestIntegrationRun(decodeURIComponent(githubLatestRun[1])) })
    return true
  }

  const githubPlan = route.match(/^\/api\/github\/repos\/([^/]+)\/integration\/plan$/)
  if (githubPlan && req.method === 'POST') {
    const body = await bodyOf(req)
    json(res, 201, { run: await createIntegrationRun(decodeURIComponent(githubPlan[1]), { maxParallel: body.maxParallel }) })
    return true
  }

  const githubRun = route.match(/^\/api\/github\/integration\/([^/]+)$/)
  if (githubRun && req.method === 'GET') {
    const run = getIntegrationRun(decodeURIComponent(githubRun[1]))
    if (!run) throw Object.assign(new Error('Git-QA-Lauf unbekannt'), { code: 'not_found' })
    json(res, 200, run)
    return true
  }

  const githubRunReview = route.match(/^\/api\/github\/integration\/([^/]+)\/review$/)
  if (githubRunReview && req.method === 'POST') {
    json(res, 200, { run: await reviewIntegrationRun(decodeURIComponent(githubRunReview[1])) })
    return true
  }

  const githubRunStart = route.match(/^\/api\/github\/integration\/([^/]+)\/start$/)
  if (githubRunStart && req.method === 'POST') {
    json(res, 202, { run: await startIntegrationRun(decodeURIComponent(githubRunStart[1])) })
    return true
  }

  // Force-Push ist eine ausdrueckliche Entscheidung: der Body nennt den
  // Remote-Branch, der ueberschrieben werden soll. Ohne diesen Eintrag pusht
  // der Lauf nicht mit `--force-with-lease` (siehe `startIntegrationRun`).
  const githubRunForce = route.match(/^\/api\/github\/integration\/([^/]+)\/force$/)
  if (githubRunForce && req.method === 'POST') {
    const body = await bodyOf(req)
    json(res, 200, {
      run: approveForcePush(decodeURIComponent(githubRunForce[1]), {
        branch: body.branch, approvedBy: body.approvedBy,
      }),
    })
    return true
  }

  const githubWorktrees = route.match(/^\/api\/github\/repos\/([^/]+)\/worktrees$/)
  if (githubWorktrees) {
    const id = decodeURIComponent(githubWorktrees[1])
    if (req.method === 'GET') {
      json(res, 200, { worktrees: await listWorktrees(id) })
      return true
    }
    if (req.method === 'POST') {
      const body = await bodyOf(req)
      const worktree = await addWorktree(id, body.branch, { create: body.create !== false })
      json(res, 200, { worktree, worktrees: await listWorktrees(id) })
      return true
    }
    if (req.method === 'DELETE') {
      const target = url.searchParams.get('path') || ''
      json(res, 200, await removeWorktree(id, target))
      return true
    }
  }

  const githubRepo = route.match(/^\/api\/github\/repos\/([^/]+)$/)
  if (githubRepo && req.method === 'DELETE') {
    requireSameOrigin(req)
    // Der Dialog in der Oberflaeche ist keine Bestaetigung. Die Route verlangt
    // sie im Request; ohne `confirm=1` passiert nichts.
    if (url.searchParams.get('confirm') !== '1') {
      throw badRequest('Loeschen braucht eine Bestaetigung im Request (confirm=1)')
    }
    const repo = repoById(decodeURIComponent(githubRepo[1]))
    // Erst die Dateien, dann die Zeile: schlaegt das Loeschen fehl, bleibt das
    // Repo sichtbar, statt als "weg" zu gelten und Dateien zu hinterlassen.
    // Entfernen der Dateien ist eine eigene Entscheidung, kein Nebeneffekt
    // von "Verbindung loesen".
    if (url.searchParams.get('remove') === '1') await removeRepoFiles(repo)
    removeRepo(repo.id)
    json(res, 200, { removed: repo.id, repos: connectedRepos() })
    return true
  }

  // Push-Ziel: sichtbar gesetzt, nicht implizit. Ohne ausdrueckliche Vorgabe
  // bleibt es der Fabrik-Zweig.
  const pushTargetRoute = route.match(/^\/api\/github\/repos\/([^/]+)\/push-target$/)
  if (pushTargetRoute) {
    const id = decodeURIComponent(pushTargetRoute[1])
    if (req.method === 'GET') {
      const repo = repoById(id)
      json(res, 200, { repoId: repo.id, branch: pushTarget(repo.id), defaultBranch: repo.default_branch })
      return true
    }
    if (req.method === 'POST') {
      requireSameOrigin(req)
      const body = await bodyOf(req)
      json(res, 200, setPushTarget(id, body.branch, { confirm: body.confirm === true }))
      return true
    }
  }

  // Ein Push aus dem Fabrik-Klon geht nur auf das gesetzte Ziel. Ein anderes
  // Ziel muss ausdruecklich gesetzt und bestaetigt sein.
  const pushRoute = route.match(/^\/api\/github\/repos\/([^/]+)\/push$/)
  if (pushRoute && req.method === 'POST') {
    requireSameOrigin(req)
    const body = await bodyOf(req)
    const target = pushTargetFor(decodeURIComponent(pushRoute[1]), {
      branch: body.branch || '', explicit: body.explicit === true,
    })
    json(res, 200, await pushRepoBranch(target.repoId, {
      branch: target.branch, explicit: target.explicit, confirm: body.confirm === true,
    }))
    return true
  }

  // Issue-Discovery fuer fremde Repos: Lesen darf anonym sein (oeffentliche
  // Repos ohne Verbindung), mit Verbindung laeuft derselbe Abruf mit Token.
  // Es gibt hier bewusst nur Lesen — Schreibwege bleiben Connect/Push.
  const githubIssueOne = route.match(/^\/api\/github\/issues\/([^/]+)$/)
  if (githubIssueOne && req.method === 'GET') {
    const fullName = checkFullName(url.searchParams.get('repo') || '')
    json(res, 200, {
      repo: fullName,
      issue: await getIssue(fullName, decodeURIComponent(githubIssueOne[1]), { token: connectionToken() || '' }),
    })
    return true
  }

  if (route === '/api/github/issues' && req.method === 'GET') {
    const fullName = checkFullName(url.searchParams.get('repo') || '')
    const issues = await listIssues(fullName, {
      token: connectionToken() || '',
      state: url.searchParams.get('state') || 'open',
      labels: url.searchParams.get('labels') || '',
      query: url.searchParams.get('q') || '',
      limit: url.searchParams.get('limit') || 20,
    })
    json(res, 200, { repo: fullName, issues })
    return true
  }

  return false
}
