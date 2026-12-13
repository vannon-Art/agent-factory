import React, { useEffect, useState } from 'react'

// Freigaben und Arbeitsregel-Anfragen im Chat: eigener Ladezyklus, eigene
// Entscheidungen. Aus dem OrchestratorChatPanel geschnitten (Modularisierung
// unter dem LOC-Deckel) — die Entscheidungswege bleiben dieselben.
export function ApprovalsPanel({ store, selectedSessionId, scopeAll }) {
  const [approvals, setApprovals] = useState({ pending: [], grants: [], contracts: [] })

  const loadApprovals = async () => {
    if (!selectedSessionId || scopeAll) { setApprovals({ pending: [], grants: [], contracts: [] }); return }
    try {
      const query = '?sessionId=' + encodeURIComponent(selectedSessionId)
      const [perm, contract] = await Promise.all([
        store.api('/api/permissions' + query).catch(() => ({ pending: [], grants: [] })),
        store.api('/api/contract-requests' + query).catch(() => ({ requests: [] })),
      ])
      setApprovals({
        pending: perm.pending || [],
        grants: perm.grants || [],
        contracts: (contract.requests || []).filter((entry) => entry.status === 'pending'),
      })
    // Bestand: eine unbrauchbare Antwort faellt auf die leere Liste; das Panel bleibt bedienbar.
    } catch {}
  }

  useEffect(() => {
    void loadApprovals()
    if (!selectedSessionId) return undefined
    const timer = setInterval(() => { void loadApprovals() }, 6000)
    return () => clearInterval(timer)
  }, [selectedSessionId, scopeAll])

  const decide = async (id, decision, scope = 'once') => {
    try {
      await store.api('/api/permissions/' + encodeURIComponent(id) + '/decision', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision, scope }),
      })
      store.showToast(decision === 'allow' ? (scope === 'always' ? 'dauerhaft erlaubt' : 'einmal erlaubt') : 'abgelehnt')
      await loadApprovals()
    } catch (error) { store.showToast('Freigabe fehlgeschlagen: ' + error.message) }
  }

  const decideContract = async (id, decision) => {
    try {
      await store.api('/api/contract-requests/' + encodeURIComponent(id) + '/decision', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision }),
      })
      store.showToast(decision === 'allow' ? 'Arbeitsregel angepasst' : 'Anpassung abgelehnt')
      await store.refreshAll()
      await loadApprovals()
    } catch (error) { store.showToast('Entscheidung fehlgeschlagen: ' + error.message) }
  }

  if (scopeAll || (!approvals.pending.length && !approvals.contracts.length)) return null

  return (
    <div className="orch-approvals">
      {approvals.pending.map((entry) => (
        <div key={entry.id} className="orch-approval">
          <div className="orch-approval-head">
            <b>Zugriff nötig</b>
            <span>{entry.workspace || '/project'} · {entry.commandKey}</span>
          </div>
          <p>{entry.reason || 'Ich brauche diesen Befehl, um den nächsten Schritt auszuführen.'}</p>
          <details><summary>Befehl anzeigen</summary><code>{entry.command}</code></details>
          <div className="orch-approval-actions">
            <button type="button" className="primary" onClick={() => decide(entry.id, 'allow', 'once')}>Einmal erlauben</button>
            <button type="button" onClick={() => decide(entry.id, 'allow', 'always')}>Dauerhaft für {entry.commandKey}</button>
            <button type="button" className="danger" onClick={() => decide(entry.id, 'deny')}>Ablehnen</button>
          </div>
        </div>
      ))}
      {approvals.contracts.map((entry) => (
        <div key={entry.id} className="orch-approval is-contract">
          <div className="orch-approval-head"><b>Arbeitsregel anpassen?</b><span>{entry.impact?.workShape || 'Mission'}</span></div>
          <p>{entry.reason}</p>
          <div className="orch-approval-actions">
            <button type="button" className="primary" onClick={() => decideContract(entry.id, 'allow')}>Anpassung erlauben</button>
            <button type="button" className="danger" onClick={() => decideContract(entry.id, 'deny')}>Ablehnen</button>
          </div>
        </div>
      ))}
    </div>
  )
}
