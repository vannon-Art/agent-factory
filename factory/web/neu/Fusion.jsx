import React, { useEffect, useMemo, useState } from 'react'
import { fuseSkills } from './api.js'
import { nameFor } from '/ui/cast.js'

// Fusion: der Unterschied steht VOR dem Auslösen. Quelle, Ziel, Stufe, Kraft,
// freigewordene Plätze und Grund kommen aus `skillPool.fusionCandidates` der
// Progression; die Quellwerte werden gegen `pool.skills` aufgelöst. Es gibt
// keine zweite Rechnung und keine erfundenen Zahlen.
const DONE_STORE = 'af-fusion-done-v1'

function loadDone() {
  try {
    const rows = JSON.parse(sessionStorage.getItem(DONE_STORE))
    return Array.isArray(rows) ? rows.slice(-20) : []
  } catch { return [] }
}

function poolsOf(progression) {
  const rows = []
  for (const [key, entry] of Object.entries(progression?.agents || {})) {
    const pool = entry?.skillPool
    if (!pool?.agentId || !Array.isArray(pool.fusionCandidates) || !pool.fusionCandidates.length) continue
    rows.push({ key, role: entry.role || pool.role || key, agentId: pool.agentId, pool })
  }
  return rows
}

function sourcesOf(pool, candidate) {
  const skills = new Map((pool.skills || []).map((skill) => [skill.id, skill]))
  return (candidate.skillIds || []).map((id) => skills.get(id)).filter(Boolean)
}

function levelsText(sources, fallback) {
  if (!sources.length) return fallback || 'unbekannt'
  return sources.map((skill) => 'Stufe ' + skill.level + ' · Kraft ' + skill.powerValue).join(' + ')
}

function Candidate({ candidate, pool, agentId, onDone }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [result, setResult] = useState(null)
  const sources = sourcesOf(pool, candidate)
  const names = Array.isArray(candidate.sourceNames) && candidate.sourceNames.length
    ? candidate.sourceNames
    : sources.map((skill) => skill.name)
  const freed = Number(candidate.freedSlots) || 0
  const fused = Boolean(result)

  const run = async () => {
    if (!agentId) { setError('Agent-Kennung fehlt'); return }
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const answer = await fuseSkills(agentId, candidate.skillIds)
      setResult(answer)
      onDone({ candidate, result: answer, names })
    } catch (failure) {
      setError(failure.message)
    }
    setBusy(false)
  }

  return (
    <li className={'x-fusion' + (fused ? ' is-fused' : '')}>
      <div className="x-fusion-pair">
        <div className="x-fusion-side">
          <span className="x-kicker">Vorher</span>
          <b>{names.join(' + ') || 'Quelle unbekannt'}</b>
          <small>{levelsText(sources, candidate.sourceLevels?.join(' + '))}</small>
        </div>
        <div className="x-fusion-beam" aria-hidden="true"><i /><span>wird zu</span></div>
        <div className="x-fusion-side">
          <span className="x-kicker">Nachher</span>
          <b>{result?.skill?.name || candidate.targetName}</b>
          <small>
            Stufe {result?.skill?.level ?? candidate.resultingLevel ?? 'unbekannt'}
            {' · '}Kraft {result?.skill?.powerValue ?? candidate.resultingPower ?? 'unbekannt'}
            {' · '}{freed} Platz{freed === 1 ? '' : 'e'} frei
          </small>
        </div>
      </div>
      <p className="x-reason">{candidate.reason || 'Kein Grund genannt.'}</p>
      <button type="button" className="x-primary" disabled={busy || fused} onClick={run}>
        {fused ? '✓ Fusion eingetreten' : busy ? 'Fusion läuft …' : 'Fusion auslösen'}
      </button>
      {error ? <p className="x-note x-note-bad" role="status">Fusion abgelehnt: {error}</p> : null}
      {fused ? <p className="x-note x-note-ok" role="status">{result.summary || 'Fusion eingetreten.'}</p> : null}
    </li>
  )
}

export function Fusion({ progression, loading, error, onFused }) {
  const pools = useMemo(() => poolsOf(progression), [progression])
  const [done, setDone] = useState(loadDone)
  const candidates = pools.reduce((sum, entry) => sum + entry.pool.fusionCandidates.length, 0)

  useEffect(() => {
    try { sessionStorage.setItem(DONE_STORE, JSON.stringify(done.slice(-20))) } catch { /* privater Modus */ }
  }, [done])

  return (
    <section className="x-view" aria-label="Fusion">
      <header className="x-view-head">
        <div>
          <span className="x-kicker">Fusion</span>
          <h1>Was sich wirklich ändert</h1>
        </div>
        <p className="x-muted">{candidates} Paar{candidates === 1 ? '' : 'e'} bereit · {done.length} eingetreten</p>
      </header>

      {error ? <p className="x-note x-note-bad" role="status">Progression nicht lesbar: {error}</p> : null}
      {loading ? <p className="x-muted">Lade Skill-Pools …</p> : null}
      {!loading && !error && !candidates ? (
        <p className="x-empty">Keine Fusion möglich: entweder fehlen Skill-Pools in dieser Laufzeit, oder die Paare passen nicht zusammen.</p>
      ) : null}

      {pools.map((entry) => (
        <div className="x-block" key={entry.key}>
          <h2>{nameFor(entry.role)} <small>{entry.role} · {entry.pool.used ?? '?'} / {entry.pool.capacity ?? '?'} Plätze</small></h2>
          <ul className="x-fusions">
            {entry.pool.fusionCandidates.map((candidate) => (
              <Candidate
                key={entry.key + ':' + candidate.id}
                candidate={candidate}
                pool={entry.pool}
                agentId={entry.agentId}
                onDone={(payload) => {
                  setDone((rows) => [...rows, payload])
                  // Der Kandidat ist verbraucht. Sofort neu lesen statt bis zum
                  // nächsten Poll „1 Paar bereit“ neben „1 eingetreten“ zeigen.
                  onFused?.()
                }}
              />
            ))}
          </ul>
        </div>
      ))}

      <div className="x-block">
        <h2>Eingetreten <small>in dieser Sitzung</small></h2>
        {done.length ? (
          <ul className="x-done">
            {done.map((row, index) => (
              <li key={index}>
                <b>{row.result?.skill?.name || row.candidate?.targetName}</b>
                <span> Stufe {row.result?.skill?.level ?? 'unbekannt'} · Kraft {row.result?.skill?.powerValue ?? 'unbekannt'} · aus {(row.names || row.candidate?.sourceNames || []).join(' + ')}</span>
              </li>
            ))}
          </ul>
        ) : <p className="x-muted">Noch keine Fusion ausgelöst.</p>}
      </div>
    </section>
  )
}
