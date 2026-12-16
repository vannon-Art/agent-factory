// Ausfuehrung der Discovery-Werkzeuge. Der Handler loest das Repository aus
// dem Auftrag (Mission) oder aus einem expliziten owner/repo. Der Trace nennt
// Liste und Auswahl; damit ist die Issue-Wahl belegbar und nicht nur Prosa.
import { all, get } from '../db.mjs'
import { trace } from '../trace.mjs'

function resolveRepo(args, context) {
  return import('../github/store.mjs').then(({ findRepo, repoById }) => {
    if (args.repo) {
      const found = findRepo(args.repo)
      if (found) return found
      // Ein explizit gesetztes, aber unbekanntes Repo darf nicht still auf
      // Job-Bindung oder das einzige registrierte Repo fallen — das laese
      // ein fremdes Repository, waehrend der Aufrufer ein anderes meinte.
      throw new Error(`GitHub-Repository unbekannt: ${args.repo}`)
    }
    if (context.jobId) {
      const job = get('SELECT mission_id, repo_id FROM jobs WHERE id = ?', context.jobId)
      // Direktbindung zuerst: ein Job mit repo-Feld nennt sein Repository in
      // der eigenen Zeile, auch ohne Mission und ohne Workspace-Registrierung.
      if (job?.repo_id) return repoById(job.repo_id)
      const mission = job?.mission_id ? get('SELECT repo_id FROM missions WHERE id = ?', job.mission_id) : null
      if (mission?.repo_id) return repoById(mission.repo_id)
    }
    const repos = all('SELECT id, full_name, default_branch, local_path FROM github_repos ORDER BY full_name')
    if (repos.length === 1) return repos[0]
    throw new Error('GitHub-Repository nicht eindeutig; repo als owner/repo angeben')
  })
}

export async function runGithubTool(name, args = {}, context = {}) {
  const [{ listIssues, getIssue }, { connectionToken }] = await Promise.all([
    import('../github/api.mjs'),
    import('../github/store.mjs'),
  ])
  const repo = await resolveRepo(args, context)
  const token = connectionToken() || undefined
  if (name === 'github_issues') {
    const issues = await listIssues(repo.full_name, {
      token, state: args.state, labels: args.labels, query: args.query, limit: args.limit,
    })
    await trace('github.issues.listed', {
      repo: repo.full_name,
      state: args.state || 'open',
      query: String(args.query || ''),
      labels: String(args.labels || ''),
      count: issues.length,
      numbers: issues.map((issue) => issue.number).slice(0, 20),
      jobId: context.jobId || null,
    })
    return { repo: repo.full_name, state: args.state || 'open', query: String(args.query || ''), count: issues.length, issues }
  }
  const issue = await getIssue(repo.full_name, args.number, { token })
  await trace('github.issue.selected', {
    repo: repo.full_name,
    number: issue.number,
    title: issue.title,
    url: issue.htmlUrl,
    state: issue.state,
    labels: issue.labels,
    jobId: context.jobId || null,
  })
  return issue
}
