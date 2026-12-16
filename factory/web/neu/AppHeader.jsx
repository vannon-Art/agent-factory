import React from 'react'
import { WorkspaceMenu } from './WorkspaceMenu.jsx'
import { GachaMenu } from './GachaMenu.jsx'

// Kopfzeile der Werkstatt: Marke, Lage, Navigation und Aktionen. Die Werte
// und Zustände kommen aus NeuApp; diese Komponente rendert nur, was sie
// bekommt, und hält die Shell unter der LOC-Grenze.
export function AppHeader({
  runningCount, waitingCount, blocked, s, connection, swarm, missionStage, frictionWord,
  coins, view, onView, techOpen, onTechToggle, settingsOpen, onSettingsToggle,
  sessionId, recording, recordCount, onRecordToggle, onDownloadScript,
}) {
  const avgLevel = typeof swarm?.avgLevel === 'number' ? swarm.avgLevel.toFixed(1) : swarm?.avgLevel
  // Wartend aus genau einer Quelle: global die DB-Zählung (queue),
  // in der Session die gefilterte Listenlänge — nie die Summe aus
  // beiden, das zählte dieselben Jobs doppelt.
  const waitingShown = !sessionId && Number.isFinite(Number(s?.queue)) ? Number(s.queue) : waitingCount
  return (
    <header className="n-head">
      <div className="n-brand">
        <span className="n-mark">Werkstatt</span>
        <span className={'n-live n-live-' + connection}><i aria-hidden="true" />{connection === 'live' ? 'live' : connection === 'offline' ? 'offline' : 'prüft'}</span>
      </div>
      <div className="n-situation" aria-label="Lage">
        <span><b>{runningCount}</b> in Arbeit</span>
        <span><b>{waitingShown}</b> wartend</span>
        <span className={blocked ? 'is-bad' : ''}><b>{blocked}</b> blockiert</span>
        {swarm ? <span><b>{swarm.totalXp ?? 'unbekannt'}</b> XP · Level {avgLevel ?? 'unbekannt'}</span> : null}
        {missionStage !== null && missionStage !== undefined ? <span>Stufe <b>{missionStage}</b> von 7</span> : null}
        <span>Stimmung <b>{frictionWord}</b></span>
        {s?.run ? <span title={'Laufende Runtime-Sitzung: ' + s.run}>Run <b>{String(s.run)}</b></span> : null}
        <GachaMenu balance={coins.data?.balance ?? null} />
      </div>
      <nav className="n-head-nav" aria-label="Hauptnavigation">
        {[
          ['Übersicht', 'chat', () => onView('chat'), 'Bühne und Feed'],
          ['Agenten', 'figures', () => onView('figures'), 'Agentenpool'],
          ['Jobs', 'quests', () => onView('quests'), 'Warteschlange und Aufträge'],
          ['Netzwerk', 'missions', () => onView('missions'), 'Missionen und Battles der Agenten'],
          ['Fusion', 'fusion', () => onView('fusion'), 'Figuren fusionieren'],
          ['Forum', 'forum', () => onView('forum'), 'Forum und Chronik'],
        ].map(([label, id, action, hint]) => (
          <button key={id} type="button" className={view === id ? 'is-on' : ''} aria-current={view === id ? 'page' : undefined} aria-label={label + ': ' + hint} onClick={action}>{label}</button>
        ))}
        {/* Tracing/Konfiguration stehen als Technik/Einstellungen in den
            Kopf-Aktionen — dieselben Schalter hier doppelt (und jede
            Ansicht ohne Kopf-Gegenstueck wirkte aktivlos) war der Defekt. */}
      </nav>
      <div className="n-head-actions">
        <WorkspaceMenu sessionId={sessionId} />
        <button
          type="button"
          className={'n-tech-toggle' + (settingsOpen ? ' is-on' : '')}
          aria-label="Einstellungen"
          aria-expanded={settingsOpen}
          onClick={onSettingsToggle}
        >
          Einstellungen
        </button>
        <button
          type="button"
          className={'n-tech-toggle' + (techOpen ? ' is-on' : '')}
          aria-label="Technik"
          aria-expanded={techOpen}
          onClick={onTechToggle}
        >
          Technik
        </button>
        {recording ? (
          <>
            <button
              type="button"
              className="n-tech-toggle is-on"
              aria-pressed={recording}
              aria-label={`Aufnahme läuft, ${recordCount} Schritte. Erneut klicken zum Stoppen.`}
              onClick={onRecordToggle}
            >
              {`● ${recordCount}`}
            </button>
            <button type="button" className="n-tech-toggle" onClick={onDownloadScript}>
              Skript laden
            </button>
          </>
        ) : null}
      </div>
    </header>
  )
}
