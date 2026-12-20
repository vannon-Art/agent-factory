// Zustands-Leiste der Buehne: echte Zaehler je Zustand. Ein Klick hebt nur die
// Knoten mit diesem Zustand hervor, ein zweiter Klick (oder "alle zeigen")
// hebt den Filter auf - der Graph wird damit selbst zur Infoflaeche.
export function StageStateChips({ chips = [], value = '', onChange }) {
  const list = Array.isArray(chips) ? chips : []
  if (list.length === 0) return null
  return (
    <div className="stage-state-chips" role="group" aria-label="Zustaende auf der Buehne"
      data-testid="stage-state-chips" data-filter={value || 'all'}>
      <span className="stage-toolbar-label">Zustand</span>
      {list.map((chip) => (
        <button
          key={chip.id}
          type="button"
          className={`stage-state-chip is-${chip.id}${value === chip.id ? ' is-selected' : ''}`}
          aria-pressed={value === chip.id}
          data-state={chip.id}
          data-count={chip.count}
          title={`${chip.count} Knoten ${chip.label} · Klick hebt hervor, erneuter Klick loest`}
          onClick={() => onChange?.(value === chip.id ? '' : chip.id)}
        >
          <span className="stage-state-dot" aria-hidden="true" />
          {chip.label}
          <span className="stage-state-count">{chip.count}</span>
        </button>
      ))}
      {value ? (
        <button type="button" className="stage-state-clear" onClick={() => onChange?.('')}>alle zeigen</button>
      ) : null}
    </div>
  )
}
