// Workspace-Verwaltung: legt verwaltete Ordner im .factory-Baum an, zeigt den
// relativen Ordner fuer den Nutzer und entfernt nur verwaltete Workspaces nach
// ausdruecklicher Bestaetigung. Fehler stehen als Alert, nie als Erfolgstext.
import { useState } from 'react'
import './workspace-manager.css'

export function WorkspaceManager({ admin }) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [pending, setPending] = useState('')
  const [message, setMessage] = useState('')
  const list = Array.isArray(admin?.workspaces) ? admin.workspaces : []
  const busy = Boolean(admin?.busy)

  async function handleCreate(event) {
    event.preventDefault()
    if (busy || typeof admin?.create !== 'function') return
    setMessage('')
    const result = await admin.create(name)
    if (result?.ok) {
      setName('')
      setMessage(`Workspace ${result.id} angelegt.`)
    }
  }

  async function handleRemove(id) {
    if (busy || typeof admin?.remove !== 'function') return
    setPending('')
    setMessage('')
    const result = await admin.remove(id)
    if (result?.ok) setMessage(`Workspace ${id} entfernt.`)
  }

  return (
    <div className="workspace-admin">
      <button type="button" className="workspace-admin-toggle" aria-expanded={open}
        onClick={() => {
          setOpen((value) => !value)
          setPending('')
          setMessage('')
          if (!open && typeof admin?.refresh === 'function') admin.refresh()
        }}>
        Workspaces
      </button>
      {open ? (
        <section className="workspace-admin-panel" aria-label="Workspace-Verwaltung">
          <form className="workspace-admin-form" onSubmit={handleCreate}>
            <label htmlFor="workspace-new-name">Neuer Workspace</label>
            <input id="workspace-new-name" name="workspace-name" autoComplete="off" type="text" value={name} disabled={busy}
              placeholder="z. B. todo-shell" maxLength={64}
              onChange={(event) => setName(event.target.value)} />
            <button type="submit" disabled={busy || !name.trim()}>Anlegen</button>
          </form>
          {admin?.error ? <p className="workspace-admin-error" role="alert">{admin.error}</p> : null}
          {message ? <p className="workspace-admin-ok" role="status">{message}</p> : null}
          <ul className="workspace-admin-list">
            {list.map((entry) => {
              const removable = entry.source === 'registry' && entry.id !== 'default'
                && !(entry.managed === true && entry.readOnly === true) && !busy
              const deletesFolder = entry.managed === true && entry.readOnly !== true
              return (
                <li key={entry.id} data-workspace={entry.id}>
                  <div className="workspace-admin-meta">
                    <strong>{entry.label || entry.id}</strong>
                    <span>{entry.readOnly ? 'nur lesen' : 'beschreibbar'}{entry.source === 'folder' ? ' · Ordner im Workspace-Verzeichnis' : ''}{entry.available ? '' : ' · nicht verfuegbar'}</span>
                    {entry.location ? <code>{entry.location}</code> : <span>externer Pfad</span>}
                  </div>
                  {removable ? (
                    pending === entry.id ? (
                      <span className="workspace-admin-confirm">
                        <button type="button" className="danger" disabled={busy}
                          onClick={() => handleRemove(entry.id)}>{deletesFolder ? 'Wirklich loeschen' : 'Wirklich abmelden'}</button>
                        <button type="button" onClick={() => setPending('')}>Abbrechen</button>
                      </span>
                    ) : (
                      <button type="button" onClick={() => { setPending(entry.id); setMessage('') }}>{deletesFolder ? 'Entfernen' : 'Abmelden'}</button>
                    )
                  ) : null}
                </li>
              )
            })}
          </ul>
        </section>
      ) : null}
    </div>
  )
}
