// Loeschen fragt nach: der Dialog traegt Ziel und Art, die Bestaetigung geht
// erst danach an den Store (und mit `confirm=1` an den Server).
import React, { useState } from 'react'
import { DeleteDialog } from './DeleteDialog.jsx'

export function usePendingDelete(store) {
  const [pending, setPending] = useState(null)
  const askWorkspace = (entry) => setPending({
    kind: 'workspace',
    id: entry.id,
    text: `Workspace „${entry.label || entry.id}“ aus der Registry entfernen?`,
    // Die Wahl gehoert dem Nutzer: der Baum faellt nur mit gesetztem Haekchen.
    checkboxLabel: `Ordner „${entry.folder || entry.label || entry.id}“ lokal mitlöschen — endgültig, kein Papierkorb.`,
  })
  const askSession = (session) => setPending({
    kind: 'session',
    id: session.id,
    text: `Session „${session.name || session.id}“ endgueltig loeschen? Verlauf, Notizen und Auftraege werden entfernt. Workspace und Projektdateien bleiben unberuehrt.`,
  })
  const confirm = async ({ removeWorktree = false } = {}) => {
    const target = pending
    setPending(null)
    if (!target) return
    if (target.kind === 'workspace') await store.removeWorkspace(target.id, { confirm: true, deleteTree: removeWorktree === true })
    else await store.deleteArchivedSession(target.id, { confirm: true })
  }
  const dialog = (
    <DeleteDialog
      open={Boolean(pending)}
      title="Wirklich löschen?"
      text={pending?.text || ''}
      checkboxLabel={pending?.checkboxLabel || ''}
      onCancel={() => setPending(null)}
      onConfirm={confirm}
    />
  )
  return { askWorkspace, askSession, dialog }
}
