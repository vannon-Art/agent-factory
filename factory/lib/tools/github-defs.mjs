// Discovery-Werkzeuge fuer GitHub-Issues. Eigene Datei, damit
// `tools/defs.mjs` unter der 400-Zeilen-Grenze bleibt und die
// Capability-Tabelle dieselbe Quelle wie die Definitionen hat.
export const GITHUB_TOOL_CAPABILITY = Object.freeze({
  github_issues: 'read',
  github_issue: 'read',
})

export const GITHUB_TOOL_DEFS = [
  {
    type: 'function',
    function: {
      name: 'github_issues',
      description: 'Discovery: listet Issues des verbundenen GitHub-Repos. query sucht repo-weit; ohne query kommen die neuesten Issues. Pull Requests werden gefiltert.',
      parameters: {
        type: 'object',
        properties: {
          repo: { type: 'string', description: 'Optional: owner/repo; sonst das Repository der Mission' },
          query: { type: 'string', description: 'Optional: Suchbegriffe, z.B. "rate limiter"' },
          state: { type: 'string', enum: ['open', 'closed', 'all'], description: 'Issue-Status (Standard open)' },
          labels: { type: 'string', description: 'Optional: ein Label-Name' },
          limit: { type: 'integer', description: 'Maximale Treffer (1-50, Standard 20)' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'github_issue',
      description: 'Waehlt ein Issue nach Nummer, liefert Titel/Body/Labels und schreibt die Auswahl als Trace-Beleg.',
      parameters: {
        type: 'object',
        properties: {
          repo: { type: 'string', description: 'Optional: owner/repo; sonst das Repository der Mission' },
          number: { type: 'integer', description: 'Issue-Nummer aus github_issues' },
        },
        required: ['number'],
      },
    },
  },
]
