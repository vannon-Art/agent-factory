import { HELP_SECTIONS } from './client/help.mjs'

// Erklaerkarte: standardmaessig eingeklappt, damit die Buehne den Platz behaelt.
// Der Text steht in client/help.mjs und wird hier nur aufklappbar gerendert.
export function HelpPanel() {
  return (
    <details className="help-panel" data-testid="help-panel">
      <summary>So arbeitet die Factory</summary>
      <dl className="help-list">
        {HELP_SECTIONS.map((section) => (
          <div key={section.id} className="help-row" data-help={section.id}>
            <dt>{section.title}</dt>
            <dd>{section.text}</dd>
          </div>
        ))}
      </dl>
    </details>
  )
}
