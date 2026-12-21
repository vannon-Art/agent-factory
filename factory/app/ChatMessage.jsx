import { messageAuthorLabel, understandingFor, supersededErrorIds } from './client/chat.mjs'
import { findJobForMessage } from './client/chat-followups.mjs'
import { messageJobReference } from './client/leitstand.mjs'
import { storyStateLabel } from './client/game-story.mjs'
import { ChatFollowUps } from './ChatFollowUps.jsx'

// Inhalt einer Chat-Nachricht: Kopf, Text, Auftragsbezug, Verstanden-Zeile
// und Follow-ups. Ein alter Fehlschlag, nach dem der Thread weitergelaufen
// ist, wird als ueberholt markiert statt als aktuelle Stoerung.
export function ChatMessage({ message, messages, index, jobs, showWork, messageRole, roleLabel, onSelectRole, useFollowUp }) {
  const jobRef = messageJobReference(message, jobs)
  const job = findJobForMessage(message, jobs)
  const understanding = understandingFor(messages, index, roleLabel)
  const superseded = supersededErrorIds(messages).has(message.id)
  return (
    <div className="message-body">
      <header className="message-head">
        <strong>{messageAuthorLabel(message, roleLabel)}</strong>
        {showWork ? <span className="message-role">{messageRole}</span> : null}
        {message.status === 'error' ? (
          <span className={`badge ${superseded ? 'message-superseded' : 'state-failed'}`}
            title={superseded ? 'Dieser Fehlschlag ist durch den weiteren Verlauf abgeloest.' : undefined}>
            {superseded ? 'ueberholt' : 'Fehler'}
          </span>
        ) : null}
      </header>
      <p className="message-text">{message.text}</p>
      {understanding ? (
        <p className="message-understood" data-testid="message-understood">
          {understanding.who} hat verstanden: «{understanding.goal}»
        </p>
      ) : null}
      {jobRef.linked ? (
        <div className="message-job" data-testid="message-job">
          {jobRef.role && typeof onSelectRole === 'function' ? (
            <button
              type="button"
              className="message-job-link"
              data-testid="message-job-open"
              onClick={() => onSelectRole(jobRef.role, jobRef.jobId)}
            >
              {showWork ? jobRef.label : (jobRef.goal ? `Auftrag: ${jobRef.goal}` : 'Auftrag ansehen')}
            </button>
          ) : (
            <span>{showWork ? jobRef.label : (jobRef.goal ? `Auftrag: ${jobRef.goal}` : 'Auftrag ansehen')}</span>
          )}
          {showWork && jobRef.role ? <span className="message-job-meta">Rolle {jobRef.role}</span> : null}
          {jobRef.status ? <span className={`badge state-${jobRef.status}`}>{storyStateLabel(jobRef.status)}</span> : null}
        </div>
      ) : (
        <p className="message-job is-empty" data-testid="message-job-none">{jobRef.label}</p>
      )}
      <ChatFollowUps job={job} messageStatus={message.status || 'ok'} onUseFollowUp={useFollowUp} />
    </div>
  )
}
