// GitHub-Anzeige und Loeschdialog: kleine Bausteine, die der Drawer und die
// Repository-Zeile teilen. Der Dialog ist die Zustimmung; der Server prueft
// `confirm=1` trotzdem selbst.
import { esc } from './core.js'

export function kicker(text) {
  return '<span class="gh-kicker">' + esc(text) + '</span>'
}

export function pill(text, state = '') {
  return '<span class="gh-pill' + (state ? ' ' + state : '') + '">' + esc(text) + '</span>'
}

export function commitLine(value) {
  const raw = String(value || '')
  const [hash, ...subject] = raw.split('\t')
  if (!hash) return 'kein Commit gelesen'
  return esc(hash) + (subject.length ? ' · ' + esc(subject.join(' ')) : '')
}

function worktreeLine(worktree) {
  const label = worktree.primary ? 'Haupt-Klon' : worktree.managed ? 'verwaltet' : 'extern'
  const branch = worktree.branch || (worktree.detached ? 'detached' : '?')
  return '<div class="gh-wt-row">' +
    '<span class="gh-wt-branch">' + esc(branch) + '</span>' +
    '<span class="gh-wt-label">' + esc(label) + '</span>' +
    '<span class="gh-wt-path" title="' + esc(worktree.path) + '">' + esc(worktree.path) + '</span>' +
    (worktree.managed && !worktree.primary
      ? '<button class="ghost gh-remove" data-path="' + esc(worktree.path) + '">entfernen</button>'
      : '') +
  '</div>'
}

export function paintWorktrees(container, worktrees) {
  if (!container) return
  container.innerHTML = (worktrees || []).map(worktreeLine).join('') ||
    '<span class="gh-empty">Keine Worktrees.</span>'
}

// Loeschen fragt nach: eine ausdrueckliche Zustimmung, und ein Haekchen fuer
// den Arbeitsbaum, das nicht vorausgewaehlt ist.
export function askDelete({ title = 'Wirklich löschen?', text = '', checkboxLabel = '' } = {}) {
  return new Promise((resolve) => {
    const backdrop = document.createElement('div')
    backdrop.className = 'dialog-backdrop'
    backdrop.innerHTML =
      '<div class="dialog" role="dialog" aria-modal="true" aria-labelledby="gh-delete-title">' +
        '<h2 id="gh-delete-title">' + esc(title) + '</h2>' +
        '<p>' + esc(text) + '</p>' +
        (checkboxLabel
          ? '<label class="dialog-check"><input type="checkbox" class="gh-delete-worktree"><span>' + esc(checkboxLabel) + '</span></label>'
          : '') +
        '<div class="dialog-actions">' +
          '<button type="button" class="ghost gh-delete-cancel">Abbrechen</button>' +
          '<button type="button" class="primary is-danger gh-delete-ok">Löschen</button>' +
        '</div>' +
      '</div>'
    const close = (value) => {
      backdrop.remove()
      document.removeEventListener('keydown', onKey)
      resolve(value)
    }
    const onKey = (event) => { if (event.key === 'Escape') close({ ok: false, removeWorktree: false }) }
    backdrop.addEventListener('click', (event) => {
      if (event.target === backdrop || event.target.closest('.gh-delete-cancel')) {
        close({ ok: false, removeWorktree: false })
      } else if (event.target.closest('.gh-delete-ok')) {
        close({ ok: true, removeWorktree: backdrop.querySelector('.gh-delete-worktree')?.checked === true })
      }
    })
    document.addEventListener('keydown', onKey)
    document.body.appendChild(backdrop)
    backdrop.querySelector('.gh-delete-ok')?.focus()
  })
}

// Verbindung loesen: die Route bekommt die Bestaetigung mit, der Arbeitsbaum
// nur mit Haekchen.
export async function deleteRepoFlow({ id, label, api, refresh, toast }) {
  const answer = await askDelete({
    text: `Verbindung zu ${label || id} lösen? Die Registry-Zeile wird entfernt.`,
    checkboxLabel: 'Arbeitsbaum mit entfernen',
  })
  if (!answer.ok) return false
  await api('/api/github/repos/' + encodeURIComponent(id) + '?confirm=1' + (answer.removeWorktree ? '&remove=1' : ''), { method: 'DELETE' })
  await refresh()
  toast(answer.removeWorktree ? 'Verbindung und Arbeitsbaum entfernt' : 'Verbindung entfernt · Arbeitsbaum bleibt')
  return true
}
