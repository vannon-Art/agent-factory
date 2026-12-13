// Schritt-Hook eines laufenden Modellaufrufs: Lebenszeichen, Board-Notizen,
// Freigabe, Nutzerkanal und Abbruchwunsch. Er haengt seine Notiz an dieselbe
// Message-Liste, die der Aufruf gerade liest.
import { get } from '../../db.mjs'
import { trace } from '../../trace.mjs'
import { freshBoardNotes, freshApprovalNote } from '../../board-context.mjs'
import { inboxNote } from '../manager.mjs'
import { renewLease } from '../recovery.mjs'

export function makeStepHook(turn) {
  return async () => {
    // Jeder Hop ist ein Lebenszeichen. Ohne Renewal waere ein langer,
    // gesunder Lauf fuer den Reconciler ein toter Besitzer.
    renewLease(turn.job.id)
    const parts = []
    const board = freshBoardNotes(turn.job, turn.seenNotes)
    if (board) parts.push(board)
    const approval = freshApprovalNote(turn.job, turn.seenApprovals)
    if (approval) parts.push(approval)
    // Der Nutzerkanal wirkt auch mid-turn, nicht erst beim Resume. Was die
    // Assembly schon zugestellt hat, ist hier gesperrt.
    const inbox = inboxNote(turn.job.id, turn.inboxDeliveredIds)
    if (inbox) parts.push(inbox)
    // Abbruch kann waehrend des Laufs angefordert werden. Wir koennen den
    // laufenden Provider-Call nicht abschneiden, aber der Job endet danach
    // als cancelled statt als Erfolg.
    if (Number(get('SELECT cancel_requested FROM jobs WHERE id = ?', turn.job.id)?.cancel_requested || 0) === 1) {
      parts.push('ABBRUCH ANGEFORDERT vom Nutzer. Beende die Arbeit jetzt: kein neuer Job, keine Reparatur. Liefere einen Contract mit status invalid_output und dem Grund "vom Nutzer abgebrochen".')
    }
    const note = parts.length ? parts.join('\n\n') : null
    // Auch in die aeussere Retry-Historie, nicht nur in die Kopie dieses Chats.
    if (note) {
      turn.messages.push({ role: 'user', content: note })
      await trace('midturn.note', { jobId: turn.job.id, role: turn.job.role, quellen: parts.length, zeichen: note.length })
    }
    return note
  }
}
