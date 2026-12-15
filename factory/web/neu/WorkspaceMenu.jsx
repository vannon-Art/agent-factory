import React, { useEffect, useState } from 'react'
import { req, createSession, shortTime } from './api.js'

// Workspace-Menue der Kopfzeile: eine Sitzung ist ein Workspace der
// Runtime (eigene Job-/Chat-Sicht). Die Liste kommt aus /api/sessions;
// der Wechsel speichert die Kennung wie der Sitzungs-Hook und laedt neu,
// damit Status, Board und Chat dieselbe frische Sicht bekommen. Nichts
// wird erfunden: fehlt die Liste, bleibt sie sichtbar leer bzw. fehlerhaft.

function switchTo(id) {
  try { localStorage.setItem('factory.ui.session', JSON.stringify(id)) } catch { /* privater Modus */ }
  window.location.reload()
}

export function WorkspaceMenu({ sessionId }) {
  const [open, setOpen] = useState(false)
  const [rows, setRows] = useState(null)
  const [error, setError] = useState(null)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let alive = true
    setError(null)
    req('/api/sessions')
      .then((data) => { if (alive) setRows(Array.isArray(data?.sessions) ? data.sessions : []) })
      .catch((failure) => { if (alive) setError(failure.message) })
    return () => { alive = false }
  }, [open])

  const current = (rows || []).find((row) => row.id === sessionId)
  const rawLabel = current?.name || (sessionId ? String(sessionId).slice(-10) : 'Workspace')
  const label = rawLabel.length > 22 ? rawLabel.slice(0, 22) + '…' : rawLabel

  const create = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const created = await createSession(name.trim() || ('Workspace ' + new Date().toLocaleDateString('de-DE')))
      if (created?.id) switchTo(created.id)
      else setError('Antwort ohne Kennung')
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button
        type="button"
        className={'n-tech-toggle n-ws-toggle' + (open ? ' is-on' : '')}
        aria-label="Workspace wechseln"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        ◈ {label}
      </button>
      {open ? (
        <div className="n-ws-panel" role="dialog" aria-label="Workspaces (Sitzungen)">
          <div className="n-ws-head">
            <b>Workspaces</b>
            <button type="button" className="n-ghost" onClick={() => setOpen(false)}>Schließen</button>
          </div>
          {error ? <p className="n-note n-note-bad" role="status">Sitzungen nicht lesbar: {error}</p> : null}
          {rows === null && !error ? <p className="n-empty">Lade Sitzungen …</p> : null}
          {rows && rows.length ? (
            <ul className="n-ws-list">
              {rows.map((row) => (
                <li key={row.id} className={row.id === sessionId ? 'is-current' : ''}>
                  <div>
                    <b>{row.name || row.id}</b>
                    <span>{row.state === 'active' ? 'aktiv' : row.state || 'unbekannt'} · {row.jobs ?? 'unbekannt'} Jobs · {shortTime(row.createdAt) || 'Zeit unbekannt'}{row.id === sessionId ? ' · hier geöffnet' : ''}</span>
                  </div>
                  {row.id !== sessionId ? (
                    <button type="button" className="n-ghost" disabled={busy} onClick={() => switchTo(row.id)}>Öffnen</button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : rows ? <p className="n-empty">Keine Sitzungen gemeldet.</p> : null}
          <form className="n-ws-create" onSubmit={create}>
            <label htmlFor="n-ws-name">Neue Sitzung</label>
            <input id="n-ws-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Name (optional)" maxLength={60} />
            <button type="submit" className="n-primary" disabled={busy}>{busy ? 'Lege an …' : 'Anlegen und öffnen'}</button>
          </form>
        </div>
      ) : null}
    </>
  )
}
