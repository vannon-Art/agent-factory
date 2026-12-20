// Projekte-Tab: Workspace-Verwaltung an einem eigenen Ort. Anlegen, oeffnen,
// im Explorer zeigen und entfernen laufen ueber die echte API; Fehler stehen
// als Alert, nie als Erfolgstext. Der aktive Workspace ist markiert.
import { useState } from 'react'
import { GitHubPanel } from './GitHubPanel.jsx'
import './workspace-manager.css'

function stateLabel(entry) {
  const parts = []
  if (entry.readOnly) parts.push('nur lesen')
  else parts.push('beschreibbar')
  if (entry.available === false) parts.push('Ordner fehlt')
  return parts.join(' · ')
}

export function WorkspacesView({ workspaces = [], workspaceId = 'default', admin, onSelect, busy = false, api = null }) {
  const [name, setName] = useState('')
  const [pending, setPending] = useState('')
  const [message, setMessage] = useState('')
  const list = Array.isArray(workspaces) ? workspaces : []
  const blocked = busy || Boolean(admin?.busy)

  async function handleCreate(event) {
    event.preventDefault()
    if (blocked || typeof admin?.create !== 'function') return
    setMessage('')
    const result = await admin.create(name)
    if (result?.ok) {
      setName('')
      setMessage(`Projekt ${result.id} angelegt.`)
    }
  }

  async function handleRemove(id) {
    if (blocked || typeof admin?.remove !== 'function') return
    setPending('')
    setMessage('')
    const result = await admin.remove(id)
    if (result?.ok) setMessage(`Projekt ${id} entfernt.`)
  }

  async function handleOpenFolder(id) {
    if (blocked || typeof admin?.open !== 'function') return
    setMessage('')
    const result = await admin.open(id)
    if (result?.ok) setMessage(`Ordner von ${id} im Explorer geoeffnet.`)
  }

  return (
    <section className="workspaces deck" data-view="workspaces">
      <form className="workspace-admin-form card" onSubmit={handleCreate}>
        <h2>Neues Projekt</h2>
        <label htmlFor="workspace-new-name">Name</label>
        <input id="workspace-new-name" name="workspace-name" autoComplete="off" type="text" value={name} disabled={blocked}
          placeholder="z. B. todo-shell" maxLength={64}
          onChange={(event) => setName(event.target.value)} />
        <button type="submit" className="primary" disabled={blocked || !name.trim()}>Anlegen</button>
      </form>

      {admin?.error ? <p className="chat-feedback is-error" role="alert">{admin.error}</p> : null}
      {message ? <p className="chat-feedback is-success" role="status">{message}</p> : null}

      <div className="deck-head">
        <h2>Projekte</h2>
        <span className="count">{list.length}</span>
      </div>
      {list.length === 0 ? (
        <p className="empty">Noch kein Projekt. Lege eines an, um dort zu arbeiten.</p>
      ) : (
        <div className="workspace-grid">
          {list.map((entry) => {
            const current = entry.id === workspaceId
            const removable = entry.source === 'registry' && entry.id !== 'default'
              && !(entry.managed === true && entry.readOnly === true) && !blocked
            const deletesFolder = entry.managed === true && entry.readOnly !== true
            return (
              <article key={entry.id} className={`workspace-card${current ? ' is-active' : ''}`} data-workspace={entry.id}>
                <header className="workspace-card-head">
                  <strong>{entry.label || entry.id}</strong>
                  {current ? <span className="badge state-complete">aktiv</span> : null}
                </header>
                <p className="workspace-card-state">{stateLabel(entry)}</p>
                {entry.location ? <p className="workspace-card-path">{entry.location}</p> : <p className="workspace-card-path">externer Pfad</p>}
                <div className="workspace-card-actions">
                  <button type="button" disabled={current || blocked} onClick={() => onSelect?.(entry.id)}>
                    {current ? 'Geoeffnet' : 'Oeffnen'}
                  </button>
                  <button type="button" disabled={blocked || entry.available === false}
                    title={entry.available === false ? 'Ordner ist nicht verfuegbar.' : 'Ordner im Explorer zeigen'}
                    onClick={() => handleOpenFolder(entry.id)}>
                    Im Explorer
                  </button>
                  {removable ? (
                    pending === entry.id ? (
                      <span className="workspace-admin-confirm">
                        <button type="button" className="danger" disabled={blocked}
                          onClick={() => handleRemove(entry.id)}>{deletesFolder ? 'Wirklich loeschen' : 'Wirklich abmelden'}</button>
                        <button type="button" onClick={() => setPending('')}>Abbrechen</button>
                      </span>
                    ) : (
                      <button type="button" onClick={() => { setPending(entry.id); setMessage('') }}>{deletesFolder ? 'Entfernen' : 'Abmelden'}</button>
                    )
                  ) : null}
                </div>
              </article>
            )
          })}
        </div>
      )}

      <GitHubPanel api={api} workspaceId={workspaceId} />
    </section>
  )
}
