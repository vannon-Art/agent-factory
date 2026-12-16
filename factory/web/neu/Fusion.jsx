import React, { useMemo, useState } from 'react'
import { fuseSkills } from './api.js'

// Fusion: der Unterschied steht VOR dem Ausloesen da — Quelle, Ziel, Stufe,
// Kraft, freigewordene Plaetze, Grund. Alles aus `skillPool.fusionCandidates`
// des Backends; nichts wird hier berechnet oder erfunden. Ist das Delta
// unbekannt, wird die Fusion nicht angeboten.
function poolsOf(progression) {
  const roles = progression?.roles
  const rows = []
  if (roles && typeof roles === 'object') {
    for (const [key, value] of Object.entries(roles)) {
      const pool = value?.skillPool
      if (pool) rows.push({ key, role: value?.role || key, agentId: pool.agentId || null, pool })
    }
  }
  return rows
}

const num = (value) => (value === null || value === undefined ? 'unbekannt' : String(value))

// Quellstufen aus dem echten Pool lesen, wenn der Kandidat sie nicht nennt.
const levelOf = (skills, name) => skills.find((skill) => skill.name === name)?.level

function DiffRow({ candidate, agentId, role = null, skills = [], onDone }) {
  const [state, setState] = useState('idle') // idle | fusing | fused | error
  const [error, setError] = useState(null)
  const [result, setResult] = useState(null)

  const known = candidate.resultingLevel !== null && candidate.resultingLevel !== undefined
  const fuse = async () => {
    if (!agentId) { setError('Agent-Kennung fehlt im Snapshot'); setState('error'); return }
    setState('fusing')
    setError(null)
    try {
      const answer = await fuseSkills(agentId, candidate.skillIds)
      setResult(answer)
      // Kein Komponenten-Timer: die erfolgreiche Runtime-Antwort ist das
      // Ereignis und geht sofort an den UI-Scheduler (einmalige Fusion).
      setState('fused')
      onDone({ candidate, result: answer, role })
    } catch (failure) {
      setError(failure.message)
      setState('error')
    }
  }

  return (
    <li className={'n-fusion' + (state === 'fusing' ? ' is-fusing' : '') + (state === 'fused' ? ' is-fused' : '')}>
      <div className="n-fusion-pair">
        <div className="n-fusion-side">
          <span>Vorher</span>
          <b>{(candidate.sourceNames || []).join(' + ') || 'unbekannt'}</b>
          <small>
            Stufe {(candidate.sourceLevels || (candidate.sourceNames || []).map((name) => levelOf(skills, name))).map(num).join(' + ')}
            {' · '}Kraft {(candidate.sourcePowers || []).map(num).join(' + ')}
          </small>
        </div>
        <div className="n-fusion-arrow" aria-hidden="true">→</div>
        <div className="n-fusion-side is-after">
          <span>Nachher</span>
          <b>{candidate.targetIcon || '◆'} {candidate.targetName || 'unbekannt'}</b>
          <small>Stufe {num(candidate.resultingLevel)} · Kraft {num(candidate.resultingPower)} · {num(candidate.freedSlots)} Platz frei</small>
        </div>
      </div>
      <p className="n-fusion-reason">{candidate.reason || 'Kein Grund genannt.'}{candidate.isRedundant ? ' (Redundanz)' : ''}</p>
      <p className="n-fusion-reason">Preis: die Quell-Skills gehen in der Fusion auf — keine Coins in dieser Runtime.</p>
      <div className="n-row">
        <button type="button" className="n-primary" disabled={state === 'fusing' || state === 'fused' || !known} onClick={fuse}>
          {state === 'fusing' ? 'Fusion läuft …' : state === 'fused' ? 'Verschmolzen' : 'Fusion auslösen'}
        </button>
        {!known ? <span className="n-note n-note-wait">Ergebnis unbekannt — keine Fusion ohne sichtbaren Unterschied.</span> : null}
        {state === 'fused' && result ? (
          <span className="n-note n-note-ok" role="status">
            ✓ {result.skill?.name || candidate.targetName} · Lv.{num(result.skill?.level)}
          </span>
        ) : null}
      </div>
      {error ? <p className="n-note n-note-bad" role="status">Fusion abgelehnt: {error}</p> : null}
    </li>
  )
}

export function Fusion({ progression, loading, error, onFused }) {
  const pools = useMemo(() => poolsOf(progression), [progression])
  const [done, setDone] = useState([])

  return (
    <div className="n-view">
      <section className="n-card">
        <h2>Fusion <small>Unterschied vor dem Auslösen</small></h2>
        {error ? <p className="n-note n-note-bad" role="status">Progression nicht lesbar: {error}</p> : null}
        {loading ? <p className="n-empty">Lade Skill-Pools …</p> : null}
        {!loading && !pools.length ? (
          <p className="n-empty">Keine Skill-Pools in dieser Laufzeit. Ohne echte Fähigkeiten gibt es keinen Fusionsunterschied zu zeigen.</p>
        ) : null}
        {pools.map((entry) => (
          <div key={entry.key} className="n-pool">
            <h3>{entry.role} <small>{num(entry.pool.used)} / {num(entry.pool.capacity)} Plätze · {entry.pool.fusionReady ? 'Fusion möglich' : 'Fusion noch nicht möglich'}</small></h3>
            {(entry.pool.fusionCandidates || []).length ? (
              <ul className="n-queue">
                {entry.pool.fusionCandidates.map((candidate) => (
                  <DiffRow
                    key={entry.key + ':' + candidate.id}
                    candidate={candidate}
                    agentId={entry.agentId}
                    role={entry.role}
                    skills={entry.pool.skills || []}
                    onDone={(payload) => { setDone((rows) => [...rows, payload]); onFused?.(payload) }}
                  />
                ))}
              </ul>
            ) : <p className="n-empty">Keine passenden Paare. Für eine Fusion braucht die Figur zwei Fähigkeiten aus verschiedenen Bereichen.</p>}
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
                <span> Stufe {num(row.result?.skill?.level)} · aus {(row.candidate.sourceNames || []).join(' + ')}</span>
              </li>
            ))}
          </ul>
        ) : <p className="n-empty">Noch keine Fusion in dieser Sitzung ausgelöst.</p>}
      </section>
    </div>
  )
}
