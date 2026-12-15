import React, { useCallback, useEffect, useState } from 'react'
import { nameFor, portraitSrc } from '/ui/cast.js'
import { loadMissions, loadBattle, decideBattle, shortTime } from './api.js'

// Missionen und Battle: der Boss ist das Team-Meeting vor der Mission.
// Stimmen, Freigabe und Veto sind Karten mit Wirkung — jede Aktion geht an
// die echte Runtime (`/api/battles/:id/approve|veto|reopen`), kein Fake.
// Ohne Mission/Battle sagt die Ansicht das ehrlich statt zu erfinden.
// Datenweg: nur über den Adapter (api.js), keine Direktaufrufe hier.

function VoteCard({ vote }) {
  const role = vote.role || 'unbekannt'
  const value = vote.vote || vote.value || 'abstain'
  const word = value === 'approve' ? 'Ja' : value === 'reject' ? 'Nein' : 'Enthaltung'
  const symbol = value === 'approve' ? '✓' : value === 'reject' ? '✕' : '·'
  return (
    <li className={'n-vote is-' + value}>
      <img src={portraitSrc(role)} alt="" width={36} height={36} loading="lazy" decoding="async" />
      <div>
        <b>{nameFor(role)}</b>
        <span>{symbol} {word}</span>
        {vote.reason ? <p>{String(vote.reason).slice(0, 160)}</p> : null}
      </div>
    </li>
  )
}

function BattleCard({ mission, battle, onChanged }) {
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState(null)
  const status = battle?.status || 'unbekannt'
  // Server-Vertrag (buildBattle): Stimmen unter vote.ballots, Fragen unter
  // protocol.questions. Die alten Felder votes/questions gab es nie.
  const votes = Array.isArray(battle?.vote?.ballots) ? battle.vote.ballots
    : Array.isArray(battle?.votes) ? battle.votes : []
  const questions = Array.isArray(battle?.protocol?.questions) ? battle.protocol.questions
    : Array.isArray(battle?.questions) ? battle.questions : []

  const decide = useCallback(async (action) => {
    setBusy(true)
    setNote(null)
    try {
      await decideBattle(battle.id, action)
      setNote({ tone: 'ok', text: action === 'approve' ? 'Freigegeben — die Mission startet.' : action === 'veto' ? 'Veto gesetzt — die Mission startet nicht.' : 'Battle wieder geöffnet.' })
      onChanged?.()
    } catch (error) {
      setNote({ tone: 'bad', text: 'Nicht möglich: ' + error.message })
    }
    setBusy(false)
  }, [battle?.id, onChanged])

  return (
    <section className="n-card n-battle" aria-label="Battle">
      <h2>Battle <small>{mission.title || mission.id} · {status}</small></h2>
      {questions.length ? (
        <ul className="n-battle-qs">
          {questions.slice(0, 4).map((question, index) => (
            <li key={question.key || question.id || index}>
              <b>Frage {index + 1}</b>
              <p>{String(question.text || question.title || 'Fragetext fehlt').slice(0, 200)}</p>
              {question.status ? <small>{question.status === 'agreement' ? 'Einigkeit' : 'Differenz'} · {question.n ?? '?'}/{question.of ?? '?'}</small> : null}
            </li>
          ))}
        </ul>
      ) : <p className="n-empty">Keine Fragen im Battle gemeldet.</p>}
      {votes.length ? (
        <ul className="n-votes">
          {votes.map((vote, index) => <VoteCard key={vote.role || index} vote={vote} />)}
        </ul>
      ) : <p className="n-empty">Noch keine Stimme. Das Panel stimmt ab, dann entscheidest du.</p>}
      <div className="n-row">
        {status === 'awaiting_approval' ? (
          <>
            <button type="button" className="n-primary" disabled={busy} onClick={() => decide('approve')}>Freigeben</button>
            <button type="button" className="n-ghost" disabled={busy} onClick={() => decide('veto')}>Veto</button>
          </>
        ) : (
          <button type="button" className="n-ghost" disabled={busy} onClick={() => decide('reopen')}>Erneut öffnen</button>
        )}
      </div>
      {note ? <p className={'n-note n-note-' + note.tone} role="status">{note.text}</p> : null}
    </section>
  )
}

export function Missions() {
  const [missions, setMissions] = useState(null)
  const [error, setError] = useState(null)
  const [battle, setBattle] = useState(null)
  const [battleMission, setBattleMission] = useState(null)
  const [battleError, setBattleError] = useState(null)

  const refresh = useCallback(async () => {
    try {
      const data = await loadMissions()
      setMissions(Array.isArray(data?.missions) ? data.missions : [])
      setError(null)
    } catch (failure) {
      setError(failure.message)
    }
  }, [])

  useEffect(() => { void refresh() }, [refresh])

  const openBattle = useCallback(async (mission) => {
    setBattleMission(mission)
    setBattle(null)
    setBattleError(null)
    try {
      setBattle(await loadBattle(mission.id))
    } catch (failure) {
      setBattleError(failure.message)
    }
  }, [])

  return (
    <div className="n-view">
      <section className="n-card">
        <h2>Missionen <small>{missions === null ? 'lädt …' : missions.length + ' gemeldet'}</small></h2>
        {error ? <p className="n-note n-note-bad" role="status">Missionen nicht lesbar: {error}</p> : null}
        {missions && !missions.length ? (
          <p className="n-empty">Keine Mission gemeldet. Eine Mission entsteht aus einem Auftrag im Chat mit Katalog — oder sie bleibt aus, ehrlich statt erfunden.</p>
        ) : null}
        {missions?.length ? (
          <ul className="n-threads">
            {missions.map((mission) => (
              <li key={mission.id}>
                <b>{mission.title || mission.id}</b>
                <small>{mission.status || 'Status unbekannt'} · {shortTime(mission.createdAt) || 'Zeit unbekannt'}</small>
                <div className="n-row">
                  <button type="button" className="n-ghost" onClick={() => openBattle(mission)}>Battle ansehen</button>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
      {battleMission ? (
        battle
          ? <BattleCard mission={battleMission} battle={battle} onChanged={() => openBattle(battleMission)} />
          : <p className="n-note n-note-wait" role="status">{battleError ? 'Kein Battle zu dieser Mission: ' + battleError : 'Battle wird geladen …'}</p>
      ) : null}
    </div>
  )
}
