import React from 'react'
import { agentProfileFor } from '/ui/job-report.js'
import { Avatar } from './Avatar.jsx'
import { useStoreSelector } from './useStoreSelector.js'

function short(value, max = 42) {
  const text = String(value || '').replace(/\s+/g, ' ').trim()
  return text.length > max ? text.slice(0, max - 1).replace(/\s+\S*$/, '') + '…' : text
}

export function ReportShelf({ store }) {
  const archive = useStoreSelector(store, store.selectors.reportArchive)
  if (!archive.length) return null

  return (
    <section className="report-shelf" id="report-shelf" aria-label="Werk- und Zwischenberichte im Büro">
      <div className="report-shelf-head">
        <span className="report-shelf-dot" aria-hidden="true" />
        <b>Berichte</b>
        <span>im Büro</span>
        <span className="report-shelf-hint">bei Entscheidung, Befund, Hindernis, Prüfung oder Abnahme</span>
      </div>
      <div className="report-shelf-list">
        {archive.map((entry) => {
          const profile = agentProfileFor(entry.role || 'agent')
          const agentName = entry.agentName || profile.name
          return (
            <button
              key={entry.id}
              type="button"
              className={`report-shelf-card is-${entry.statusTone || 'ok'}`}
              onClick={() => store.openArchivedReport(entry.id)}
              title={`${agentName} · ${entry.title} · ${entry.statusLabel || ''}`}
            >
              <Avatar role={entry.portraitRole || profile.portraitRole || entry.role || 'agent'} size={26} />
              <span className="report-shelf-copy">
                <b>{short(entry.title, 46)}</b>
                <small>{agentName} · {entry.statusLabel || (entry.kind === 'compression' ? 'Zwischenbericht' : 'Bericht')}</small>
              </span>
            </button>
          )
        })}
      </div>
    </section>
  )
}
