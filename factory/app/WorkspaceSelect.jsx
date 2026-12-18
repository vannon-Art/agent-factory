// Workspace-Auswahl der Kopfzeile: zeigt nur die ehrlichen Felder aus der API
// (ID, Label, readOnly, available), nie Host-Pfade. Die Auswahl meldet nur die
// neue ID; Snapshot und SSE laedt die App fuer diesen Workspace neu.
export function WorkspaceSelect({ workspaces = [], value = '', onChange, busy = false }) {
  const list = Array.isArray(workspaces) ? workspaces : []
  const current = typeof value === 'string' ? value : ''
  const known = list.some((entry) => entry && entry.id === current)
  function handleChange(event) {
    const next = event.target.value
    if (typeof onChange === 'function') onChange(next)
  }
  return (
    <label className="workspace-picker" htmlFor="workspace-select">
      <span>Workspace</span>
      <select
        id="workspace-select" name="workspace"
        aria-label="Workspace"
        value={current}
        onChange={handleChange}
        disabled={Boolean(busy) || list.length === 0}
      >
        {list.map((entry) => (
          <option key={entry.id} value={entry.id}>
            {entry.label || entry.id}{entry.readOnly ? ' (nur lesen)' : ''}{entry.available === false ? ' (nicht verfuegbar)' : ''}
          </option>
        ))}
        {current && !known ? <option value={current}>{current}</option> : null}
      </select>
    </label>
  )
}
