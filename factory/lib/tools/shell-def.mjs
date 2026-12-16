// Schema der Editor-Shell; ausgelagert, damit tools/defs.mjs unter 400 Zeilen
// bleibt. Die Ausfuehrung steht in ../shell-tool.mjs.
export const SHELL_TOOL_DEF = {
  type: 'function',
  function: {
    name: 'shell',
    description: 'Fuehrt einen Shell-Befehl ueber die einheitliche Factory-Shell im Workspace aus (nur Editor): Tests, Syntaxpruefung, Build. Normale Dateiaenderungen im Workspace sind erlaubt; gesperrte Pfade und Runtime-Dateien bleiben geschuetzt, Git-/Veroeffentlichungsbefehle sind gesperrt; sanitisierte Umgebung, Timeout, Shell-Version im Ergebnis.',
    parameters: {
      type: 'object',
      properties: {
        command: { type: 'string', description: 'Shell-Befehl, z.B. python3 -m unittest discover -s tests -v oder corepack pnpm --filter wakusei test' },
        cwd: { type: 'string', description: 'Optional: Unterverzeichnis relativ zum Workspace-Root' },
      },
      required: ['command'],
    },
  },
}
