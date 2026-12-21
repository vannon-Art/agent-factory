// Git- und GitHub-Panel im Projekte-Tab: zeigt den echten Zustand des aktiven
// Workspace (Branch, Remote, gh-Anmeldung), startet die OAuth-Anmeldung ueber
// gh und faehrt die Branch-Pipeline mit ehrlichen Schritten.
import { useCallback, useEffect, useState } from 'react'
import { branchNameError, commitMessageError, factoryBranchName, githubStateLabel, githubView, pipelineSummary } from './client/github.mjs'
import { workspaceErrorMessage } from './client/workspaces.mjs'

export function GitHubPanel({ api, workspaceId = 'default' }) {
  const [status, setStatus] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [hint, setHint] = useState('')
  const [branch, setBranch] = useState(() => factoryBranchName({ workspaceId }))
  const [message, setMessage] = useState('')
  const [result, setResult] = useState(null)

  const load = useCallback(async () => {
    if (!api || typeof api.getGithub !== 'function') return
    setLoading(true)
    setError('')
    try {
      setStatus(await api.getGithub(workspaceId))
    } catch (err) {
      setStatus(null)
      setError(workspaceErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [api, workspaceId])

  useEffect(() => { load() }, [load])

  const view = githubView(status)
  const pipeline = result ? pipelineSummary(result) : null
  const branchError = branch.trim() ? branchNameError(branch) : ''
  const messageError = message ? commitMessageError(message) : ''

  async function connect() {
    if (!api || busy) return
    setBusy('connect')
    setError('')
    setHint('')
    try {
      const out = await api.connectGithub(workspaceId)
      setHint(out?.hint || 'Anmeldung gestartet; danach Status neu pruefen.')
    } catch (err) {
      setError(`Verbindung nicht gestartet: ${workspaceErrorMessage(err)}`)
    } finally {
      setBusy('')
    }
  }

  async function runPipeline(event) {
    event.preventDefault()
    if (!api || busy) return
    if (branchError || messageError) { setError(branchError || messageError); return }
    setBusy('pipeline')
    setError('')
    setHint('')
    setResult(null)
    try {
      setResult(await api.runBranchPipeline(workspaceId, { branch: branch.trim(), message: message.trim() }))
      await load()
    } catch (err) {
      setError(`Pipeline nicht gelaufen: ${workspaceErrorMessage(err)}`)
    } finally {
      setBusy('')
    }
  }

  return (
    <section className="card github-panel" data-testid="github-panel" aria-label="Git und GitHub">
      <div className="github-head">
        <div>
          <h2>Git und GitHub</h2>
          <p className="github-project">Projekt: {workspaceId}</p>
        </div>
        <button type="button" onClick={load} disabled={loading || Boolean(busy)}>Status neu pruefen</button>
      </div>

      {loading ? <p className="github-state" role="status">Status wird gelesen …</p> : null}
      {error ? <p className="chat-feedback is-error" role="alert">{error}</p> : null}
      {hint ? <p className="chat-feedback is-success" role="status">{hint}</p> : null}

      {!loading && status ? (
        <div className="github-status">
          <p className="github-state">{githubStateLabel(view)}</p>
          <dl className="github-facts">
            <div><dt>Branch</dt><dd>{view.branch || 'unbekannt'}</dd></div>
            <div><dt>Remote</dt><dd>{view.remote || 'kein origin'}</dd></div>
            <div><dt>Aenderungen</dt><dd>{view.dirty === null ? 'unbekannt' : view.dirty ? 'offen' : 'sauber'}</dd></div>
            <div><dt>gh</dt><dd>{view.ghInstalled ? (view.authenticated ? `angemeldet${view.ghUser ? ` als ${view.ghUser}` : ''}` : 'nicht angemeldet') : 'nicht installiert'}</dd></div>
          </dl>
          {view.ghInstalled && !view.authenticated ? (
            <button type="button" className="primary" disabled={Boolean(busy)} onClick={connect}>
              Mit GitHub verbinden
            </button>
          ) : null}
        </div>
      ) : null}

      <form className="github-pipeline" onSubmit={runPipeline}>
        <h3>Branch-Pipeline</h3>
        <p className="github-hint">Preflight, Branch anlegen oder wechseln, Aenderungen committen, Branch pushen. Ohne eigene Eingabe nimmt die Pipeline einen Wegwerf-Branch factory/…, damit main und dein Arbeitsbranch unberuehrt bleiben; du kannst den Namen jederzeit aendern.</p>
        <label>
          <span>Branch (leer = Wegwerf-Branch der Factory)</span>
          <input id="github-branch" name="github-branch" autoComplete="off" type="text" value={branch}
            placeholder={factoryBranchName({ workspaceId })} maxLength={80}
            onChange={(event) => setBranch(event.target.value)} />
        </label>
        <label>
          <span>Commit-Nachricht</span>
          <input id="github-message" name="github-message" autoComplete="off" type="text" value={message}
            placeholder="Was hat sich geaendert?" maxLength={200}
            onChange={(event) => setMessage(event.target.value)} />
        </label>
        <button type="submit" className="primary" disabled={Boolean(busy) || !message.trim()}>
          {busy === 'pipeline' ? 'Laeuft …' : 'Branch-Pipeline starten'}
        </button>
      </form>

      {pipeline ? (
        <div className="github-steps" data-testid="github-pipeline-result" data-ok={pipeline.ok ? 'true' : 'false'}>
          <p className="github-state">
            {pipeline.ok ? `Fertig: ${pipeline.passed}/${pipeline.total} Schritte gruen.` : `Gestoppt: ${pipeline.passed}/${pipeline.total} Schritte gruen.`}
            {pipeline.branch ? ` Branch ${pipeline.branch}.` : ''}
          </p>
          <ol className="github-step-list">
            {pipeline.steps.map((entry) => (
              <li key={entry.id} className={`github-step ${entry.ok ? 'is-ok' : 'is-bad'}`}>
                <strong>{entry.label}</strong>
                {entry.detail ? <span>{entry.detail}</span> : null}
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </section>
  )
}
