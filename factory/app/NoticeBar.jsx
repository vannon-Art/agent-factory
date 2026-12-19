import { noticeNeedsToken, noticeRetryable, noticeTone } from './client/trace.mjs'
import { requestToken } from './client/token.mjs'

// Hinweiszeile: Fehler erscheinen als Alert mit echtem Retry, Erfolgs- und
// Info-Meldungen als Status. Der Text kommt unveraendert aus App/API.
export function NoticeBar({ notice, onRetry }) {
  const text = typeof notice === 'string' ? notice.trim() : ''
  if (!text) return null
  const tone = noticeTone(text)
  const isError = tone === 'error'
  return (
    <div className={`notice notice-${tone}`} role={isError ? 'alert' : 'status'} data-tone={tone}>
      <span>{text}</span>
      <span className="notice-actions">
        {isError && noticeNeedsToken(text) ? (
          <button type="button" className="notice-retry notice-auth" onClick={() => requestToken()}>Token setzen</button>
        ) : null}
        {isError && noticeRetryable(text) && typeof onRetry === 'function' ? (
          <button type="button" className="notice-retry" onClick={onRetry}>Erneut laden</button>
        ) : null}
      </span>
    </div>
  )
}
