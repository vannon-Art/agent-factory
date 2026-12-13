// Loeschen fragt nach. Eine ausdrueckliche Zustimmung, und ein Haekchen fuer
// den Arbeitsbaum, das nicht vorausgewaehlt ist. Ohne Zustimmung passiert
// nichts; die Serverroute prueft die Bestaetigung zusaetzlich im Request.
import React, { useEffect, useRef, useState } from 'react'

export function DeleteDialog({
  open,
  title = 'Wirklich löschen?',
  text = '',
  checkboxLabel = '',
  confirmLabel = 'Löschen',
  onCancel,
  onConfirm,
}) {
  const [checked, setChecked] = useState(false)
  const confirmRef = useRef(null)
  useEffect(() => {
    if (!open) return
    setChecked(false)
    confirmRef.current?.focus()
  }, [open])
  if (!open) return null
  return (
    <div className="dialog-backdrop" role="presentation" onClick={onCancel}>
      <div
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-dialog-title"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 id="delete-dialog-title">{title}</h2>
        {text ? <p>{text}</p> : null}
        {checkboxLabel ? (
          <label className="dialog-check">
            <input
              type="checkbox"
              checked={checked}
              onChange={(event) => setChecked(event.target.checked)}
            />
            <span>{checkboxLabel}</span>
          </label>
        ) : null}
        <div className="dialog-actions">
          <button type="button" className="ghost" onClick={onCancel}>Abbrechen</button>
          <button
            type="button"
            className="primary is-danger"
            ref={confirmRef}
            onClick={() => onConfirm({ removeWorktree: checked })}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}

export default DeleteDialog
