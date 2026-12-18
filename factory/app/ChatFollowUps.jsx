import { chatJobOutcome, followUpsForJob } from './client/chat-followups.mjs'

// Klare Signale im Chat: Ein beendeter Job wird als fertig, blockiert,
// unvollstaendig oder gescheitert benannt. Dazu erscheinen Follow-up-Knoepfe,
// die den echten Vorschlag in den Composer legen; gesendet wird nie automatisch.
export function ChatFollowUps({ job, messageStatus = 'ok', onUseFollowUp }) {
  const outcome = chatJobOutcome(job)
  if (!outcome && messageStatus !== 'error') return null
  const terminal = Boolean(outcome?.terminal)
  const followUps = terminal ? followUpsForJob(job) : []
  const tone = outcome?.tone || 'failed'
  const label = outcome?.label || 'Fehler'
  const detail = outcome?.detail || null
  if (!terminal && messageStatus !== 'error') return null
  return (
    <div className={`chat-outcome is-${tone}`} data-testid="chat-outcome" data-outcome={outcome?.key || 'error'}>
      <div className="chat-outcome-head">
        <span className="chat-outcome-badge">{label}</span>
        {detail && terminal ? <span className="chat-outcome-detail">{detail}</span> : null}
      </div>
      {followUps.length > 0 ? (
        <div className="chat-followups" role="group" aria-label="Follow-up-Vorschlaege">
          <span className="chat-followups-label">Follow-up</span>
          {followUps.map((entry) => (
            <button
              key={entry.id}
              type="button"
              className="chat-followup"
              data-followup={entry.id}
              title={entry.text}
              onClick={() => onUseFollowUp?.(entry.text)}
            >
              {entry.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}
