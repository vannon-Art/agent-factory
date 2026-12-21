import { useCallback, useEffect, useRef, useState } from 'react'
import {
  errorMessage, evolutionCounts, formatTimestamp, initialSelection, modelOptions,
  normalizeEvolution, noteSummary, phaseSummary, providerBadges, providerOptions, sourceLabel,
  statusLabel, validateSelection,
} from './client/evolution.mjs'
import './evolution.css'
import SkillFxBadge from './SkillFxBadge.jsx'
import { TrainingView } from './TrainingView.jsx'
// Evolution-Routine: sichtbar getrennt von der Projektarbeit. Alle Werte
// kommen aus GET /api/evolution; die Modellwahl schreibt per PUT und zeigt
// Erfolg erst nach bestaetigter Antwort. Keine Keys, keine erfundenen Daten.
function Badge({ tone = 'neutral', children }) { return <span className={`evo-badge evo-badge-${tone}`}>{children}</span> }
function Empty({ children }) { return <p className="evo-empty">{children}</p> }

function RunCard({ run }) {
  const summary = phaseSummary(run)
  const created = formatTimestamp(run.createdAt), updated = formatTimestamp(run.updatedAt)
  const tone = run.status === 'failed' ? 'bad' : (run.status === 'complete' ? 'good' : 'warn')
  return (
    <li className={`evo-run evo-run-${run.status}`} data-run-id={run.id}>
      <div className="evo-run-head">
        <Badge tone={tone}>{statusLabel(run.status)}</Badge>
        <code className="evo-id">{run.id}</code>
        {created ? <time className="evo-time">{created}</time> : null}
      </div>
      <p className="evo-run-task">{run.task || 'Noch kein Auftrag formuliert.'}</p>
      {run.error ? <p className="evo-run-error" role="alert">{run.error}</p> : null}
      <div className="evo-run-meta">
        <span>{run.providerId || run.model ? `${run.providerId || 'unbekannt'}/${run.model || 'unbekannt'}` : 'kein Modell vermerkt'}</span>
        {run.triggerJobId ? <span>Job <code>{run.triggerJobId}</code></span> : null}
        {updated && updated !== created ? <span>aktualisiert {updated}</span> : null}
      </div>
      {summary ? (
        <details className="evo-details">
          <summary>Phasen ansehen</summary>
          <p>{summary}</p>
        </details>
      ) : null}
    </li>
  )
}

export function EvolutionView({ api, workspaceId }) {
  const [view, setView] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selection, setSelection] = useState({ providerId: '', model: '' })
  const [saving, setSaving] = useState(false)
  const [feedback, setFeedback] = useState(null)
  const guard = useRef(0)

  const load = useCallback(async () => {
    const requestId = guard.current + 1
    guard.current = requestId
    setLoading(true); setError(''); setFeedback(null)
    if (!api || typeof api.getEvolution !== 'function') {
      setError('Evolution-API ist in dieser Oberflaeche nicht eingebunden.'); setLoading(false); return
    }
    try {
      const out = await api.getEvolution(workspaceId)
      if (guard.current !== requestId) return
      const normalized = normalizeEvolution(out)
      setView(normalized)
      setSelection(initialSelection(normalized.config))
      setLoading(false)
    } catch (err) {
      if (guard.current !== requestId) return
      setError(errorMessage(err))
      setLoading(false)
    }
  }, [api, workspaceId])

  useEffect(() => {
    load()
    return () => { guard.current += 1 }
  }, [load])

  const providers = providerOptions(view?.config)
  const models = modelOptions(view?.config, selection.providerId)
  const selectedProvider = providers.find((entry) => entry.id === selection.providerId) || null
  const counts = evolutionCounts(view)

  function chooseProvider(providerId) {
    const next = providers.find((entry) => entry.id === providerId) || null
    const model = next ? (next.models.includes(next.defaultModel) ? next.defaultModel : (next.models[0] || '')) : ''
    setSelection({ providerId, model }); setFeedback(null)
  }

  async function saveModel(event) {
    event.preventDefault()
    if (saving) return
    const check = validateSelection(view?.config, selection.providerId, selection.model)
    if (!check.ok) { setFeedback({ kind: 'error', text: check.error }); return }
    if (!api || typeof api.setEvolutionModel !== 'function') {
      setFeedback({ kind: 'error', text: 'Evolution-API ist in dieser Oberflaeche nicht eingebunden.' }); return
    }
    setSaving(true); setFeedback(null)
    try {
      const out = await api.setEvolutionModel({
        providerId: selection.providerId, model: selection.model, workspace: workspaceId,
      })
      const nextConfig = out?.config || out?.evolution?.config
      if (!nextConfig) throw Object.assign(new Error('Antwort ohne Konfiguration'), { code: 'invalid_response' })
      const merged = normalizeEvolution({ ...(view || {}), config: nextConfig })
      setView(merged); setSelection(initialSelection(merged.config))
      setFeedback({ kind: 'success', text: `Routine-Modell gespeichert: ${selection.providerId}/${selection.model}.` })
    } catch (err) {
      setFeedback({ kind: 'error', text: errorMessage(err) })
    } finally { setSaving(false) }
  }

  return (
    <section className="evolution-view" data-testid="evolution-view" aria-label="Evolution-Routine">
      <header className="evo-head">
        <div>
          <p className="evo-eyebrow">Getrennt von der Projektarbeit</p>
          <h2>Evolution-Routine</h2>
          <p className="evo-lead">Lernt nach jedem Turn aus echten Spuren: Phase 1 prueft Dossier und Anomalien, Phase 2 schreibt getrennte Prompt- und Skill-Bausteine. Sie arbeitet neben der Projektarbeit, nicht in ihr.</p>
        </div>
        <Badge tone="routine">Routine</Badge>
      </header>

      {loading ? <p className="evo-state" role="status">Evolution-Zustand wird geladen …</p> : null}
      {error ? (
        <div className="evo-error" role="alert">
          <p>{error}</p>
          <button type="button" className="evo-button" onClick={load}>Erneut laden</button>
        </div>
      ) : null}

      {!loading && !error && view ? (
        <>
          <form className="evo-config card" onSubmit={saveModel}>
            <div className="evo-config-head">
              <div>
                <h3>Routine-Modell</h3>
                <p className="evo-hint">
                  Aktuell: <strong>{view.config.providerId || 'kein Anbieter'}/{view.config.model || 'kein Modell'}</strong>
                  {' '}· Quelle: {sourceLabel(view.config.source)}
                </p>
              </div>
              <span className="evo-count">{providers.length} Anbieter</span>
            </div>
            {providers.length === 0 ? <Empty>Keine konfigurierten Anbieter fuer die Routine gemeldet.</Empty> : (
              <div className="evo-form-row">
                <label>
                  <span>Anbieter</span>
                  <select id="evolution-provider" name="evolution-provider" data-testid="evolution-provider" value={selection.providerId}
                    onChange={(event) => chooseProvider(event.target.value)} disabled={saving}>
                    {providers.map((provider) => (
                      <option key={provider.id} value={provider.id}>
                        {provider.name} ({provider.id}){provider.keyCount > 0 ? ` · ${provider.keyCount} ${provider.keyCount === 1 ? 'Key' : 'Keys'}` : ''}{provider.available ? '' : ' · kein Key'}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>Modell</span>
                  <select id="evolution-model" name="evolution-model" data-testid="evolution-model" value={selection.model}
                    onChange={(event) => { setSelection((prev) => ({ ...prev, model: event.target.value })); setFeedback(null) }}
                    disabled={saving || models.length === 0}>
                    {models.map((model) => <option key={model} value={model}>{model}</option>)}
                  </select>
                </label>
                <button type="submit" className="primary evo-save" data-testid="evolution-save"
                  disabled={saving || models.length === 0}>
                  {saving ? 'Speichert …' : 'Modell speichern'}
                </button>
              </div>
            )}
            {selectedProvider ? (
              <p className="evo-provider-meta">
                {selectedProvider.name}: {providerBadges(selectedProvider).join(' · ')}
                {selectedProvider.available ? '' : ' — Speichern ist moeglich, ein Lauf braucht aber einen Key.'}
              </p>
            ) : null}
            {feedback ? (
              <p className={`evo-feedback ${feedback.kind === 'error' ? 'is-error' : 'is-success'}`}
                data-testid="evolution-feedback" role={feedback.kind === 'error' ? 'alert' : 'status'}>
                {feedback.text}
              </p>
            ) : null}
          </form>

          <div className="evo-stats" aria-label="Bestand der Routine">
            <div><strong>{counts.runs}</strong><span>Laeufe</span></div>
            <div><strong>{counts.promptBlocks}</strong><span>Prompt-Bausteine</span></div>
            <div><strong>{counts.skillBlocks}</strong><span>Skill-Bausteine</span></div>
            <div><strong>{counts.intents}</strong><span>Intents</span></div>
            <div><strong>{counts.notes}</strong><span>Notizen</span></div>
          </div>

          <TrainingView view={view} />

          <section className="evo-section card" data-testid="evolution-runs" aria-label="Routine-Laeufe">
            <div className="evo-section-head"><h3>Laeufe</h3><span className="evo-count">{view.runs.length}</span></div>
            {view.runs.length === 0 ? (
              <Empty>Noch kein Routine-Lauf. Nach dem naechsten Projekt- oder Chat-Turn erscheint hier einer.</Empty>
            ) : (
              <ul className="evo-run-list">{view.runs.map((run) => <RunCard key={run.id} run={run} />)}</ul>
            )}
          </section>

          <div className="evo-grid">
            <section className="evo-section card" data-testid="evolution-prompt-blocks" aria-label="Prompt-Bausteine">
              <div className="evo-section-head"><h3>Prompt-Bausteine</h3><span className="evo-count">{view.promptBlocks.length}</span></div>
              {view.promptBlocks.length === 0 ? <Empty>Noch keine Prompt-Bausteine gelernt.</Empty> : (
                <ul className="evo-card-list">
                  {view.promptBlocks.map((block) => (
                    <li key={block.id} className="evo-block">
                      <div className="evo-block-head">
                        <strong>{block.title}</strong>
                        <Badge>{block.role} · {block.part}</Badge>
                      </div>
                      <p>{block.body}</p>
                      <div className="evo-run-meta">
                        <span>Gewicht {block.weight ?? '—'}</span>
                        {block.source ? <span>Quelle {block.source}</span> : null}
                        <code className="evo-id">{block.id}</code>
                      </div>
                      {block.evidence ? <p className="evo-evidence">Beleg: {block.evidence}</p> : null}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="evo-section card" data-testid="evolution-skill-blocks" aria-label="Skill-Bausteine">
              <div className="evo-section-head"><h3>Skill-Bausteine</h3><span className="evo-count">{view.skillBlocks.length}</span></div>
              {view.skillBlocks.length === 0 ? <Empty>Noch keine Skill-Bausteine gelernt.</Empty> : (
                <ul className="evo-card-list">
                  {view.skillBlocks.map((block) => (
                    <li key={block.id} className="evo-block">
                      <div className="evo-block-head">
                        <strong>{block.title}</strong>
                        <SkillFxBadge skillId={block.skillId} />
                      </div>
                      <p>{block.body}</p>
                      <div className="evo-run-meta">
                        <span>Rollen: {block.roles.length ? block.roles.join(', ') : 'alle'}</span>
                        <span>Stufen: {block.stages.length ? block.stages.join(', ') : 'alle'}</span>
                        <span>Gewicht {block.weight ?? '—'}</span>
                      </div>
                      {block.evidence ? <p className="evo-evidence">Beleg: {block.evidence}</p> : null}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <div className="evo-grid">
            <section className="evo-section card" data-testid="evolution-intents" aria-label="Dynamische Intents">
              <div className="evo-section-head"><h3>Intents</h3><span className="evo-count">{view.intents.length}</span></div>
              {view.intents.length === 0 ? <Empty>Noch keine dynamischen Intents.</Empty> : (
                <ul className="evo-card-list">
                  {view.intents.map((intent) => (
                    <li key={intent.id} className="evo-block">
                      <div className="evo-block-head">
                        <strong>{intent.title}</strong>
                        <Badge>{intent.role} · {intent.stage}</Badge>
                      </div>
                      {intent.rationale ? <p>{intent.rationale}</p> : null}
                      <div className="evo-run-meta">
                        <span>Skill {intent.skillId || '—'}</span>
                        <span>Teil {intent.part || '—'}</span>
                        <span>Gewicht {intent.weight ?? '—'}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="evo-section card" data-testid="evolution-notes" aria-label="Routine-Notizen">
              <div className="evo-section-head"><h3>Notizen</h3><span className="evo-count">{view.notes.length}</span></div>
              {view.notes.length === 0 ? <Empty>Noch keine Routine-Notizen.</Empty> : (
                <ul className="evo-card-list">
                  {view.notes.map((note) => (
                    <li key={note.id} className="evo-block">
                      <div className="evo-block-head">
                        <strong>{note.kind}</strong>
                        {formatTimestamp(note.createdAt) ? <time className="evo-time">{formatTimestamp(note.createdAt)}</time> : null}
                      </div>
                      <p className="evo-note-content">{noteSummary(note.content)}</p>
                      {note.runId ? <div className="evo-run-meta"><span>Lauf <code>{note.runId}</code></span></div> : null}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </>
      ) : null}
    </section>
  )
}
