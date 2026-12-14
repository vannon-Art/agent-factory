import React, { useMemo, useState } from 'react'
import { fuseSkills } from './api.js'

// Fusion: der Unterschied steht VOR dem Ausloesen da — Quelle, Ziel, Stufe,
// Kraft, freigewordene Plaetze, Grund. Alles aus `skillPool.fusionCandidates`
// des Backends; nichts wird hier berechnet oder erfunden. Nach dem Ausloesen
// steht dasselbe Paar als eingetretenes Ergebnis daneben.
function poolsOf(progression) {
  const roles = progression?.roles
  const rows = []
  if (roles && typeof roles === 'object') {
    for (const [key, value] of Object.entries(roles)) {
      const pool = value?.profile?.skillPool || value?.skillPool
      if (pool) rows.push({ key, role: value?.role || key, agentId: pool.agentId || value?.agentId || null, pool })
    }
  }
  return rows
}

function DiffRow({ candidate, agentId, onDone }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const fuse = async () => {
    if (!agentId) { setError('Agent-Kennung fehlt im Snapshot'); return }
    setBusy(true)
    setError(null)
    try {
      const result = await fuseSkills(agentId, candidate.skillIds)
      onDone({ candidate, result })
    } catch (failure) {
      setError(failure.message)
    }
    setBusy(false)
  }

  return (
    <li className="n-fusion">
      <div className="n-fusion-before">
        <span className="n-fusion-label">Vorher</span>
        <b>{candidate.sourceNames.join(' + ')}</b>
        <small>Stufe {candidate.sourceLevels?.join(' + ') || 'unbekannt'} · Kraft {candidate.sourcePowers?.join(' + ') || 'unbekannt'}</small>
      </div>
      <div className="n-fusion-arrow" aria-hidden="true">→</div>
      <div className="n-fusion-after">
        <span className="n-fusion-label">Nachher</span>
        <b>{candidate.targetIcon || '⚡'} {candidate.targetName}</b>
        <small>
          Stufe {candidate.resultingLevel ?? 'unbekannt'} · Kraft {candidate.resultingPower ?? 'unbekannt'}
          {' · '}{candidate.freedSlots ?? '?'} Platz frei
        </small>
      </div>
      <p className="n-fusion-reason">{candidate.reason || 'Kein Grund genannt.'}{candidate.isRedundant ? ' (Redundanz)' : ''}</p>
      <button type="button" className="n-primary" disabled={busy} onClick={fuse}>
        {busy ? 'Fusion läuft …' : 'Fusion auslösen'}
      </button>
      {error ? <p className="n-note n-note-bad" role="status">Fusion abgelehnt: {error}</p> : null}
    </li>
  )
}

export function Fusion({ progression, loading, error }) {
  const pools = useMemo(() => poolsOf(progression), [progression])
  const [done, setDone] = useState([])
  const candidates = pools.flatMap((entry) => (entry.pool.fusionCandidates || []).map((candidate) => ({ ...candidate, entry })))

  return (
    <div className="n-view">
      <section className="n-card">
        <h2>Fusion <small>Unterschied vor dem Auslösen</small></h2>
        {error ? <p className="n-note n-note-bad" role="status">Progression nicht lesbar: {error}</p> : null}
        {loading ? <p className="n-note">Lade Skill-Pools …</p> : null}
        {!loading && !pools.length ? (
          <p className="n-note">Keine Skill-Pools in dieser Laufzeit. Ohne echte Skills gibt es keinen Fusionsunterschied zu zeigen.</p>
        ) : null}
        {pools.map((entry) => (
          <div key={entry.key} className="n-pool">
            <h3>{entry.role} <small>{(entry.pool.used ?? '?') + ' / ' + (entry.pool.capacity ?? '?')} Plätze</small></h3>
            {(entry.pool.fusionCandidates || []).length ? (
              <ul className="n-fusion-list">
                {entry.pool.fusionCandidates.map((candidate) => (
                  <DiffRow
                    key={entry.key + ':' + candidate.id}
                    candidate={candidate}
                    agentId={entry.agentId}
                    onDone={(payload) => setDone((rows) => [...rows, payload])}
                  />
                ))}
              </ul>
            ) : <p className="n-note">Keine passenden Paare. Die Fusion bleibt zu.</p>}
          </div>
        ))}
      </section>

      <section className="n-card">
        <h2>Eingetreten <small>{done.length} in dieser Sitzung</small></h2>
        {done.length ? (
          <ul className="n-done-list">
            {done.map((row, index) => (
              <li key={index}>
                <b>{row.result?.skill?.name || row.candidate.targetName}</b>
                <span> Stufe {row.result?.skill?.level ?? 'unbekannt'} · aus {row.candidate.sourceNames.join(' + ')}</span>
              </li>
            ))}
          </ul>
        ) : <p className="n-note">Noch keine Fusion in dieser Sitzung ausgelöst.</p>}
      </section>
    </div>
  )
}
