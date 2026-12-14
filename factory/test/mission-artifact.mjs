// Vergleichsartefakt: eine Datei mit Pfad, nicht Prosa. Geprueft wird der
// Schreiber, der Pfadschutz, das Ueberschreiben statt Duplizieren und die
// Rollengrenze — kein Editor, kein Daemon.
import { mkdtempSync, existsSync, readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { rm } from 'node:fs/promises'

const dir = mkdtempSync(path.join(os.tmpdir(), 'factory-artifact-'))
process.env.FACTORY_DB = path.join(dir, 'artifact.db')
process.env.FACTORY_WORKERS = '0'

const {
  ARTIFACT_ROOT, artifactPath, artifactSlug, clearArtifacts, writeComparisonArtifact,
} = await import('../lib/mission/artifact.mjs')
const { resolveCapabilities, toolDefsFor } = await import('../lib/tools/defs.mjs')
const { closeDb } = await import('../lib/db.mjs')

const results = []
const ok = (name, condition, detail = '') => {
  results.push({ name, ok: Boolean(condition) })
  console.log(`${condition ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`)
}
const throws = (fn) => {
  try { fn(); return null } catch (error) { return error.message }
}
// Der Schreiber ist async: ein synchrones try/catch faengt nur den Sync-Teil und
// haette den Test gruen gemeldet, obwohl der Aufruf abgelehnt wurde.
const rejects = async (fn) => {
  try { await fn(); return null } catch (error) { return error.message }
}

const jobId = 'job-artifact-test-1'

try {
  // 1. Schreiben erzeugt eine Datei mit Kopf und Inhalt.
  const first = await writeComparisonArtifact({
    jobId,
    role: 'red-team',
    title: 'Offener Punkt: Scope ohne Dateipfad',
    body: 'Der Plan nennt keinen Pfad. Gegenbeleg: docs/ARCHITEKTUR.md:1.',
  })
  ok('artifact.write_creates_file', existsSync(path.join(ARTIFACT_ROOT, jobId, `${first.slug}.md`)), first.path)
  const text = readFileSync(path.join(ARTIFACT_ROOT, jobId, `${first.slug}.md`), 'utf8')
  ok('artifact.header_names_job_and_role',
    text.startsWith('# Offener Punkt: Scope ohne Dateipfad') && text.includes(`- Job: ${jobId}`) && text.includes('- Rolle: red-team'),
    text.split('\n').slice(0, 4).join(' | ').slice(0, 140))
  ok('artifact.body_kept', text.includes('docs/ARCHITEKTUR.md:1') && first.bytes > 0, `${first.bytes} Bytes`)

  // 2. Gleicher Slug ueberschreibt, statt zu duplizieren.
  const second = await writeComparisonArtifact({
    jobId, role: 'red-team', title: 'Offener Punkt: Scope ohne Dateipfad', body: 'Neu: der Pfad ist jetzt belegt.', slug: first.slug,
  })
  const files = readdirSync(path.join(ARTIFACT_ROOT, jobId))
  ok('artifact.same_slug_overwrites', second.overwritten === true && files.length === 1, `${files.length} Datei(en)`)
  ok('artifact.overwrite_replaces_body',
    readFileSync(path.join(ARTIFACT_ROOT, jobId, `${first.slug}.md`), 'utf8').includes('Neu: der Pfad ist jetzt belegt.'))

  // 3. Ein Slug ist kein Pfad. Ausbruch wird neu gebaut, nicht bereinigt.
  ok('artifact.slug_has_no_separators', !artifactSlug('../../etc/passwd').includes('/'), artifactSlug('../../etc/passwd'))
  const escaped = artifactPath(jobId, '../../etc/passwd')
  ok('artifact.slug_stays_in_root', escaped.full.startsWith(ARTIFACT_ROOT), escaped.rel)

  // 4. Eine Job-ID mit Pfadanteil wird abgewiesen.
  ok('artifact.bad_job_id_rejected', Boolean(throws(() => artifactPath('../evil', 'x'))), String(throws(() => artifactPath('../evil', 'x'))).slice(0, 100))
  const emptyBody = await rejects(() => writeComparisonArtifact({ jobId, title: 'leer', body: '  ' }))
  const emptyTitle = await rejects(() => writeComparisonArtifact({ jobId, title: '', body: 'x' }))
  ok('artifact.empty_body_rejected', Boolean(emptyBody) && Boolean(emptyTitle), `${emptyBody} / ${emptyTitle}`)

  // 5. Rollengrenze: nur die widerlegenden Rollen, kein Editor.
  const reviewCaps = resolveCapabilities({ role: 'red-team' })
  const editorCaps = resolveCapabilities({ role: 'editor' })
  ok('artifact.granted_to_red-team', reviewCaps.tools.includes('write_comparison_artifact'), reviewCaps.capabilities.join(','))
  ok('artifact.denied_to_editor', !editorCaps.tools.includes('write_comparison_artifact'), editorCaps.capabilities.join(','))
  ok('artifact.def_for_review_role',
    toolDefsFor('red-team').some((def) => def.function?.name === 'write_comparison_artifact') &&
    !toolDefsFor('editor').some((def) => def.function?.name === 'write_comparison_artifact'))
  ok('artifact.def_requires_title_and_body', (() => {
    const def = toolDefsFor('crosscheck').find((entry) => entry.function?.name === 'write_comparison_artifact')
    const required = def?.function?.parameters?.required || []
    return required.includes('title') && required.includes('body')
  })())

  // 6. Aufraeumen entfernt genau diesen Job.
  const cleared = await clearArtifacts(jobId)
  ok('artifact.clear_removes_job_dir', cleared.removed === true && !existsSync(path.join(ARTIFACT_ROOT, jobId)), JSON.stringify(cleared))
  ok('artifact.clear_is_idempotent', (await clearArtifacts(jobId)).removed === false)
} finally {
  // Ohne Close haelt SQLite die Datei; unter Windows scheitert das Loeschen dann.
  closeDb()
  await rm(dir, { recursive: true, force: true })
  await clearArtifacts(jobId)
}

const failed = results.filter((entry) => !entry.ok).length
console.log(`\nArtefakt-Pruefungen: ${results.length - failed}/${results.length} gruen`)
process.exit(failed ? 1 : 0)
