import React from 'react'

// Seitenwechsel der Buehne. Reine Darstellung: Seite, Anzahl und Rueckruf
// kommen von aussen. Kein Wissen ueber Agenten, Jobs oder Layout.
export function AgentPager({ page = 0, pages = 1, total = 0, pageSize = 9, onPage = () => {} }) {
  if (pages <= 1) return null
  const from = page * pageSize + 1
  const to = Math.min(total, (page + 1) * pageSize)
  return (
    <div className="pn-pager" role="group" aria-label="Agenten-Seite">
      <button
        type="button"
        onClick={() => onPage(Math.max(0, page - 1))}
        disabled={page <= 0}
        aria-label="Vorherige Agenten"
      >‹</button>
      <span>{from}–{to} von {total}</span>
      <button
        type="button"
        onClick={() => onPage(Math.min(pages - 1, page + 1))}
        disabled={page >= pages - 1}
        aria-label="Naechste Agenten"
      >›</button>
    </div>
  )
}
