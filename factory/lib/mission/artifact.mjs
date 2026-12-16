// Temporäre Vergleichsartefakte fuer die Falsifizierung.
//
// Ein Artefakt ist ein Beleg auf Zeit. Es existiert, damit ein offener Punkt
// gegen den Plan gestellt werden kann, und es verschwindet, wenn der Job
// abgeschlossen ist. Deshalb liegt es NICHT im Workspace (dort waere es Arbeit,
// die jemand aufraeumen muss) und nicht unter `factory/state` (dort ist es laut
// `paths.mjs` gesperrt). Der Ort ist ein tmp-Baum, den der Guard erlaubt.
//
// Kein Rueckimport in den Tool-Kern: diese Datei kennt nur Pfade und Dateien,
// die Ausfuehrung haengt in `tools.mjs`.
import path from 'node:path'
import { mkdir, writeFile, rm, stat } from 'node:fs/promises'
import { ROOT } from '../store.mjs'
import { isAbsoluteWriteProtectedPath, isWriteProtectedPath } from '../paths.mjs'

export const ARTIFACT_ROOT = path.join(ROOT, 'factory', 'workspaces', 'tmp', 'artifacts')
export const ARTIFACT_MAX_BYTES = 200_000
export const ARTIFACT_SLUG_MAX = 60

// Job-IDs sind Dateinamen hier. Ein `..` oder ein Slash waere ein Pfadsegment,
// kein Name — dieselbe Grenze wie beim Rest des Werkzeugkastens.
const JOB_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,90}$/

const UMLAUTE = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss', Ä: 'ae', Ö: 'oe', Ü: 'ue' }

// Ein Slug ist die einzige Stelle, an der ein Modell den Dateinamen bestimmt.
// Deshalb wird er nicht bereinigt, sondern neu gebaut: nur a-z, 0-9 und '-'.
export function artifactSlug(value, fallback = 'vergleich') {
  const text = String(value || '')
    .toLowerCase()
    .replace(/[äöüß]/g, (ch) => UMLAUTE[ch] || ch)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, ARTIFACT_SLUG_MAX)
    .replace(/-+$/g, '')
  return text || fallback
}

function safeJobId(jobId) {
  const id = String(jobId || '').trim()
  if (!JOB_ID_RE.test(id) || id.includes('..')) {
    throw new Error(`Artefakt braucht eine gueltige Job-ID, nicht "${id.slice(0, 40) || '(leer)'}"`)
  }
  return id
}

// Zielpfad inklusive Guard. Der Pfad wird gebaut, nicht uebernommen: ein
// gesperrter Baum kann so gar nicht erst erreicht werden.
export function artifactPath(jobId, slug = 'vergleich') {
  const id = safeJobId(jobId)
  const name = artifactSlug(slug)
  const full = path.join(ARTIFACT_ROOT, id, `${name}.md`)
  const inside = path.relative(ARTIFACT_ROOT, full)
  if (inside.startsWith('..') || path.isAbsolute(inside)) {
    throw new Error('Artefaktpfad ausserhalb des tmp-Baums')
  }
  const rel = path.relative(ROOT, full).split(path.sep).join('/')
  if (isWriteProtectedPath(rel) || isAbsoluteWriteProtectedPath(full)) {
    throw new Error(`Artefaktpfad ist gesperrt: ${rel}`)
  }
  return { full, rel, slug: name }
}

export async function writeComparisonArtifact({ jobId, role = '', title = '', body = '', slug = '' } = {}) {
  const name = String(title || '').trim()
  if (!name) throw new Error('Artefakt braucht einen Titel')
  const text = String(body || '')
  if (!text.trim()) throw new Error('Artefakt braucht einen Inhalt')
  const bytes = Buffer.byteLength(text, 'utf8')
  if (bytes > ARTIFACT_MAX_BYTES) {
    throw new Error(`Artefakt zu gross: ${bytes} Bytes, maximal ${ARTIFACT_MAX_BYTES}`)
  }
  const target = artifactPath(jobId, slug || name)
  const existed = await stat(target.full).then(() => true).catch(() => false)
  await mkdir(path.dirname(target.full), { recursive: true })
  const header = [
    `# ${name}`,
    '',
    `- Job: ${safeJobId(jobId)}`,
    `- Rolle: ${String(role || '-')}`,
    `- Stand: ${new Date().toISOString()}`,
    '',
    '---',
    '',
  ].join('\n')
  const content = `${header}${text.trimEnd()}\n`
  await writeFile(target.full, content, 'utf8')
  return {
    path: target.rel,
    slug: target.slug,
    bytes: Buffer.byteLength(content, 'utf8'),
    overwritten: existed,
  }
}

// Ein Artefakt ist temporaer, aber die Aufbewahrung ist keine Entscheidung des
// Modells. Diese Funktion wird nirgends automatisch aufgerufen: der Betreiber
// raeumt auf, wenn er den Vergleich nicht mehr braucht.
export async function clearArtifacts(jobId) {
  const id = safeJobId(jobId)
  const dir = path.join(ARTIFACT_ROOT, id)
  const existed = await stat(dir).then((info) => info.isDirectory()).catch(() => false)
  if (!existed) return { jobId: id, removed: false }
  await rm(dir, { recursive: true, force: true })
  return { jobId: id, removed: true }
}
