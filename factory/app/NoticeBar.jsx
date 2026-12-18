import { noticeRetryable, noticeTone } from './client/trace.mjs'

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
      {isError && noticeRetryable(text) && typeof onRetry === 'function' ? (
        <button type="button" className="notice-retry" onClick={onRetry}>Erneut laden</button>
      ) : null}
    </div>
  )
}
