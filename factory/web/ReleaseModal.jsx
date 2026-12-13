import React, { useEffect, useRef, useState } from 'react'
import { releaseStateLabel } from '/ui/release-domain.js'
import { useStoreSelector } from './useStoreSelector.js'

export function ReleaseModal({ store }) {
  const release = useStoreSelector(store, store.selectors.release)
  const closeBtnRef = useRef(null)
  const returnElRef = useRef(null)
  const prevOpenRef = useRef(false)
  const [commitMsg, setCommitMsg] = useState('')

  const cur = release.current
  useEffect(() => {
    if (cur) setCommitMsg(cur.commitMessage || cur.evidence || '')
  }, [cur?.id, cur?.commitMessage, cur?.evidence])

  useEffect(() => {
    const wasOpen = prevOpenRef.current
    if (!wasOpen && release.open) {
      const trigger = release.returnToId ? document.getElementById(release.returnToId) : document.activeElement
      returnElRef.current = trigger && trigger !== document.body && typeof trigger.focus === 'function' ? trigger : null
      if (release.returnToId) closeBtnRef.current?.focus?.()
    } else if (wasOpen && !release.open) {
      const back = returnElRef.current && document.contains(returnElRef.current)
        ? returnElRef.current
        : document.getElementById('release-open')
      returnElRef.current = null
      if (back && typeof back.focus === 'function') back.focus()
      else document.activeElement?.blur?.()
    }
    prevOpenRef.current = release.open
  }, [release.open, release.returnToId])

  const canPr = Boolean(cur?.branch && cur?.base && cur.branch !== cur.base)
  const metaText = cur ? [
    `${cur.scopeType}:${cur.scopeId}`,
    cur.sessionId ? `session ${cur.sessionId}` : '',
    cur.mode === 'autonomous' ? 'autonom' : 'manuell',
    cur.branch ? `branch ${cur.branch}` : '',
    cur.remote ? `remote ${cur.remote}` : '',
    `${cur.jobCount} Schritte`,
    `${cur.fileCount} Dateien`,
  ].filter(Boolean).join(' · ') : '—'

  const handleAction = async (action) => {
    if (release.busy || !cur) return
    if (action === 'close') { store.closeReleaseModal(); return }
    if (action === 'refresh') { await store.prepareRelease(); return }
    const pushed = (cur.operations || []).some((entry) => entry.action === 'push' && entry.status === 'ok')
    const actions = action === 'retry'
      ? (cur.prUrl ? ['merge'] : pushed ? ['pr'] : ['commit', 'push'])
      : action === 'push'
        ? ['commit', 'push']
        : action === 'pr'
          ? (cur.state === 'awaiting_pr' ? ['pr'] : ['commit', 'push', 'pr'])
          : (cur.state === 'awaiting_pr' ? ['pr', 'merge'] : ['commit', 'push', 'pr', 'merge'])
    await store.approveRelease(actions, commitMsg)
  }

  return (
    <div
      className={'release-overlay' + (release.open ? ' open' : '')}
      id="release-modal"
      aria-hidden={release.open ? 'false' : 'true'}
      role="dialog"
      aria-modal="true"
      aria-labelledby="release-title"
      onClick={(e) => {
        if (e.target.id === 'release-modal') store.closeReleaseModal()
      }}
    >
      <div className="release-window">
        <header>
          <div>
            <span className="label">Release-Gate</span>
            <h2 id="release-title">{cur ? `Freigabe · ${releaseStateLabel(cur.state)}` : 'Freigabe'}</h2>
          </div>
          <button ref={closeBtnRef} className="ghost" type="button" id="release-close" onClick={() => store.closeReleaseModal()}>
            später
          </button>
        </header>
        <div className="release-body">
          <div className="release-queue" id="release-queue">
            {release.queueError ? (
              <div className="meta">
                Freigaben nicht lesbar — Stand unbekannt ({release.queueError}). Neuer Versuch beim naechsten Poll.
              </div>
            ) : release.queue.map((row) => (
              <button
                key={row.id}
                type="button"
                data-release-id={row.id}
                className={cur?.id === row.id ? 'active' : undefined}
                onClick={() => store.openReleaseById(row.id, { returnToId: 'release-open' })}
              >
                {`${row.scopeType || '?'} · ${releaseStateLabel(row.state)} · ${String(row.evidence || row.id).slice(0, 52)}`}
              </button>
            ))}
          </div>
          <div className="release-meta" id="release-meta">{metaText}</div>
          <div className="release-evidence" id="release-evidence">{cur?.evidence || 'Keine Destill-Evidenz.'}</div>
          <div className="release-controls">
            <label className="label">Ton
              <select
                id="release-tone"
                aria-label="Destill-Ton"
                value={cur?.tone || 'sachlich'}
                onChange={(e) => store.setReleaseTone(e.target.value).catch((err) => store.showToast('Ton nicht gespeichert: ' + err.message))}
              >
                <option value="sachlich">sachlich</option>
                <option value="knapp">knapp</option>
                <option value="sarkastisch">sarkastisch</option>
              </select>
            </label>
            <label className="label">Modus
              <select
                id="release-mode"
                aria-label="Release-Modus"
                value={release.config?.mode ?? ''}
                onChange={(e) => store.setReleaseMode(e.target.value).catch((err) => store.showToast('Modus nicht gespeichert: ' + err.message))}
              >
                {release.config?.mode === '' ? <option value="">Modus unbekannt (nicht lesbar)</option> : null}
                <option value="manual">manuell</option>
                <option value="autonomous">autonom (Push, PR bleibt Pflicht)</option>
              </select>
            </label>
          </div>
          <div className="release-diffstat" id="release-diffstat">
            {cur ? `${cur.diffStat || 'Keine Diffstatistik'}${cur.diffTruncated ? ' · Diff gekuerzt: Commit blockiert, bitte Aenderungen aufteilen' : ''}${cur.error ? ` · ${cur.error}` : ''}` : '—'}
          </div>
          <pre className="release-diff" id="release-diff">
            {cur ? (cur.diff || '(kein Diff — Arbeitsbaum sauber oder bereits gepusht)') : 'Diff wird geladen…'}
          </pre>
          <label className="release-commit-label" htmlFor="release-commit">
            Commit-Nachricht (nur bei ungepushtem Arbeitsstand)
          </label>
          <input
            id="release-commit"
            maxLength={180}
            placeholder="Eine Zeile; der Body wird aus Evidenz und Diff erzeugt"
            value={commitMsg}
            onChange={(e) => setCommitMsg(e.target.value)}
          />
          <div className={'release-status' + (release.statusBad ? ' bad' : '')} id="release-status" role="status">
            {release.status}
          </div>
          <div className="release-actions" id="release-actions">
            {cur?.state === 'ready' ? (
              <>
                <button className="primary" type="button" disabled={release.busy} data-rel-action="push" onClick={() => handleAction('push')}>Push</button>
                <button
                  type="button"
                  disabled={release.busy || !canPr}
                  title={canPr ? undefined : `Arbeitsbranch fehlt: PR braucht einen Branch ungleich ${cur.base || 'main'}`}
                  data-rel-action="pr"
                  onClick={() => handleAction('pr')}
                >
                  Push + PR
                </button>
                <button type="button" disabled={release.busy || !canPr} data-rel-action="merge" onClick={() => handleAction('merge')}>
                  Push + PR + Merge
                </button>
              </>
            ) : cur?.state === 'awaiting_pr' ? (
              <>
                <button className="primary" type="button" disabled={release.busy} data-rel-action="pr" onClick={() => handleAction('pr')}>
                  PR erstellen · abschließen
                </button>
                <button type="button" disabled={release.busy} data-rel-action="merge" onClick={() => handleAction('merge')}>
                  PR + Merge
                </button>
              </>
            ) : cur?.state === 'blocked' || cur?.state === 'failed' ? (
              <>
                <button className="primary" type="button" disabled={release.busy} data-rel-action="refresh" onClick={() => handleAction('refresh')}>
                  Stand neu einlesen
                </button>
                <button type="button" disabled={release.busy} data-rel-action="retry" onClick={() => handleAction('retry')}>
                  Erneut versuchen
                </button>
                <button type="button" data-rel-action="close" onClick={() => handleAction('close')}>schließen</button>
              </>
            ) : (
              <button type="button" data-rel-action="close" onClick={() => handleAction('close')}>schließen</button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
