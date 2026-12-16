// Eine gemeinsame Pfadliste: der Werkzeug-Guard (Alltag, ohne Container) und
// die Test-Kopie (Sandbox) lesen dieselbe Quelle. Getrennt gepflegte Listen
// waren der Grund, warum `secrets` in der Kopie fehlte und im Alltagspfad
// offen blieb. Wer hier etwas ergaenzt, schuetzt beide Pfade gleichzeitig.
import path from 'node:path'
import { ROOT } from './store.mjs'

// Immer gesperrt: nie lesen, nie schreiben, nie kopieren. Pfade relativ zum
// Repo-Root, ohne fuehrenden Slash.
export const PROTECTED_PATHS = Object.freeze([
  // `.env`-Varianten deckt isEnvFile() ab; hier stehen nur die Pfade, die
  // kein Dateiname allein ausdrueckt.
  '.agents/.cloud-attachments',
  // Historie und Guard-Evidenz sind kein Modell-Eingang.
  '.git',
  'factory/state',
  'factory/data',
  'factory/test/.tmp',
  'factory/secrets',
  // W ist der read-only Workspace. E (`factory/workspaces/edit`) bleibt
  // bewusst schreibbar; gesperrt wird nur der read-only Zweig.
  'factory/workspaces/W',
])

// Nur schreibgeschuetzt, nicht lesegeschuetzt: Agenten duerfen den eigenen
// Werkzeug-/Freigabekern lesen, aber nicht umschreiben. Der Mensch im optionalen
// IDE-Adapter (Rolle `host`) bleibt davon ausgenommen.
export const WRITE_PROTECTED_PATHS = Object.freeze([
  '.github',
  '.githooks',
  'package.json',
  'package-lock.json',
  'factory/config.json',
  'factory/contracts',
  'factory/hooks',
  'factory/jobs',
  'factory/mcp.mjs',
  'factory/providers',
  'factory/ui',
  'factory/lib/db.mjs',
  'factory/lib/dispatch.mjs',
  'factory/lib/factory-tool.mjs',
  'factory/lib/shell-guard.mjs',
  'factory/lib/shell-policy.mjs',
  'factory/lib/shell-runtime.mjs',
  'factory/lib/shell-tool.mjs',
  'factory/lib/domain/contract.mjs',
  'factory/lib/domain/hierarchy.mjs',
  'factory/lib/hooks.mjs',
  'factory/lib/llm.mjs',
  // Die Missionslogik ist die Abbruchbedingung des Laufs: Gate, Stufen und
  // Plan entscheiden, wann ein Job stoppt. Wer sie umschreibt, hebt die
  // Grenze auf, die ihn prueft — dieselbe Regel wie bei `factory/lib/tools`.
  'factory/lib/mission.mjs',
  'factory/lib/mission',
  'factory/lib/orchestrator.mjs',
  'factory/lib/paths.mjs',
  'factory/lib/release-service.mjs',
  'factory/lib/self-repair.mjs',
  'factory/lib/tools.mjs',
  // Die Werkzeugdefinitionen sind die Faehigkeitsgrenze selbst: wer sie
  // umschreibt, kann Rollen Werkzeuge geben, die der Guard nicht kennt.
  'factory/lib/tools',
  // Die Gewichtung rechnet die Skalen, nach denen Rollen und Notizen bewertet
  // werden. Ein Job mit Schreibrecht darf seine eigene Bewertung nicht
  // umdefinieren.
  'factory/lib/weighting.mjs',
  'factory/roles',
  'factory/server.mjs',
  'skill',
])

// Reine Walk-Pfade (Suche/Verzeichnislauf): dasselbe Wissen wie
// COPY_ONLY_SKIPS, deshalb eine Funktion statt einer zweiten Liste in tools.mjs.
export function isWalkSkipped(value) {
  return isCopySkipped(value)
}

// Zusaetzlich nur fuer die Test-Kopie: Historie, Abhaengigkeiten und
// Werkzeugzustaende gehoeren nicht in eine Sandbox-Kopie.
export const COPY_ONLY_SKIPS = Object.freeze([
  '.git',
  'node_modules',
  '.freebuff',
])

const foldAbsolute = (value) => (process.platform === 'win32' ? value.toLowerCase() : value)
const ABS_PROTECTED = Object.freeze(PROTECTED_PATHS.map((entry) => foldAbsolute(path.resolve(ROOT, entry))))
const ABS_WRITE_PROTECTED = Object.freeze(WRITE_PROTECTED_PATHS.map((entry) => foldAbsolute(path.resolve(ROOT, entry))))

function insideAbsolute(roots, value) {
  const full = foldAbsolute(path.resolve(String(value || '')))
  return roots.some((root) => full === root || full.startsWith(root + path.sep))
}

// Die relativen Listen gelten fuer den Workspace-Root. Ein Workspace kann aber
// ausserhalb des Repos oder oberhalb davon liegen; dann darf derselbe reale
// Pfad nicht allein wegen einer anderen relativen Sicht lesbar werden.
export function isAbsoluteProtectedPath(value) {
  if (!value) return false
  return insideAbsolute(ABS_PROTECTED, value)
}

export function isAbsoluteWriteProtectedPath(value) {
  if (!value) return false
  return insideAbsolute(ABS_WRITE_PROTECTED, value)
}

export function normalizeRelative(value) {
  const clean = String(value || '').replace(/\\/g, '/').replace(/^\.\//, '')
  return clean.replace(/\/+$/, '')
}

function matches(rel, prefix) {
  return rel === prefix || rel.startsWith(`${prefix}/`)
}

// Jede `.env`-Datei ist geschuetzt, auch eine neue Variante. Vorlagen ohne
// Secrets (`.env.example`, `.env.sample`, `.env.template`) bleiben lesbar.
const ENV_TEMPLATES = new Set(['.env.example', '.env.sample', '.env.template'])
function isEnvFile(rel) {
  return rel.split('/').some((segment) => segment === '.env' ||
    (segment.startsWith('.env.') && !ENV_TEMPLATES.has(segment)))
}

export function isProtectedPath(value) {
  const rel = normalizeRelative(value)
  if (!rel) return false
  if (isEnvFile(rel)) return true
  return PROTECTED_PATHS.some((prefix) => matches(rel, prefix))
}

export function isWriteProtectedPath(value) {
  const rel = normalizeRelative(value)
  if (!rel) return false
  return WRITE_PROTECTED_PATHS.some((prefix) => matches(rel, prefix))
}

export function isCopySkipped(value) {
  const rel = normalizeRelative(value)
  if (!rel) return false
  if (isProtectedPath(rel)) return true
  return COPY_ONLY_SKIPS.some((prefix) => matches(rel, prefix))
}
