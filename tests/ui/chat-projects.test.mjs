// Pflichtfaelle fuer Chats je Projekt: aktive und archivierte Threads trennen,
// echte Aktivitaet aus verlinkten Jobs ableiten und die 30-Tage-Frist des
// Archivs ehrlich benennen. Keine erfundenen Zustaende, keine DOM-Naehe.
import { test, eq, ok, notOk, throws } from '../helpers/harness.mjs'
import {
  ARCHIVE_RETENTION_DAYS,
  ARCHIVE_RETENTION_MS,
  archiveRemainingDays,
  archiveRetentionLabel,
  archivedAtOf,
  projectChats,
  splitThreads,
  threadActivity,
} from '../../factory/app/client/chat-projects.mjs'

export const required = [
  'ui.chat_projects.split_active_and_archived',
  'ui.chat_projects.activity_from_linked_jobs',
  'ui.chat_projects.archive_retention_window',
  'ui.chat_projects.project_block_label',
]

const DAY = 24 * 60 * 60 * 1000

test('ui.chat_projects.split_active_and_archived', () => {
  eq(ARCHIVE_RETENTION_DAYS, 30)
  eq(ARCHIVE_RETENTION_MS, 30 * DAY)
  eq(archivedAtOf({ archivedAt: 5000 }), 5000)
  eq(archivedAtOf({ archivedAt: 0 }), null)
  eq(archivedAtOf({}), null)
  const { active, archived } = splitThreads([
    { id: 'alt', title: 'Alt', updatedAt: 10, archivedAt: 5000 },
    { id: 'neu', title: 'Neu', updatedAt: 30 },
    { id: 'mitten', title: 'Mitten', updatedAt: 20 },
    { id: '   ', title: 'Kaputt' },
    null,
  ])
  eq(active.map((thread) => thread.id), ['neu', 'mitten'])
  eq(archived.map((thread) => thread.id), ['alt'])
  ok(archived[0].archivedAt === 5000)
  eq(splitThreads('keine Liste'), { active: [], archived: [] })
})

test('ui.chat_projects.activity_from_linked_jobs', () => {
  const jobs = [
    { id: 'job-lauf', state: 'running' },
    { id: 'job-wartet', state: 'queued' },
    { id: 'job-block', state: 'blocked' },
    { id: 'job-fail', state: 'failed' },
    { id: 'job-fertig', state: 'complete' },
  ]
  const thread = (messages) => ({ id: 't1', updatedAt: 100, messages })
  eq(threadActivity(thread([{ jobId: 'job-lauf' }]), jobs).key, 'busy')
  eq(threadActivity(thread([{ jobId: 'job-lauf' }]), jobs).label, 'laeuft')
  eq(threadActivity(thread([{ jobId: 'job-wartet' }]), jobs).label, 'wartet auf Einsatz')
  eq(threadActivity(thread([{ jobId: 'job-block' }]), jobs).key, 'attention')
  eq(threadActivity(thread([{ jobId: 'job-fail' }]), jobs).label, 'gescheitert')
  eq(threadActivity(thread([{ jobId: 'job-fertig', status: 'error' }]), jobs).key, 'attention')
  const quiet = threadActivity(thread([{ jobId: 'job-fertig', status: 'ok', text: 'Fertig.' }]), jobs)
  eq(quiet.key, 'quiet')
  eq(quiet.at, 100)
  eq(threadActivity(thread([]), jobs).label, 'noch kein Wort')
  eq(threadActivity(thread([{ jobId: 'job-weg' }]), jobs).key, 'quiet', 'unbekannter Job erfindet keine Aktivitaet')
  notOk(threadActivity(null, jobs).key === 'busy')
})

test('ui.chat_projects.archive_retention_window', () => {
  const archivedAt = 1_000_000
  eq(archiveRemainingDays(archivedAt, archivedAt), 30)
  eq(archiveRemainingDays(archivedAt, archivedAt + 29 * DAY), 1)
  eq(archiveRemainingDays(archivedAt, archivedAt + 30 * DAY), 0)
  eq(archiveRemainingDays(null, archivedAt), null)
  eq(archiveRetentionLabel(archivedAt, archivedAt), 'noch 30 Tage bis zur History')
  eq(archiveRetentionLabel(archivedAt, archivedAt + 29 * DAY), 'noch 1 Tag bis zur History')
  eq(archiveRetentionLabel(archivedAt, archivedAt + 31 * DAY), 'geht in die History')
  eq(archiveRetentionLabel(undefined, archivedAt), '')
  eq(archiveRemainingDays(archivedAt, 'kaputt') < 0, true, 'ungueltiger Zeitstempel faellt auf jetzt zurueck')
})

test('ui.chat_projects.project_block_label', () => {
  const threads = [
    { id: 'offen', title: 'Offen', role: 'editor', updatedAt: 30, messages: [{ jobId: 'job-lauf' }] },
    { id: 'alt', title: 'Alt', role: 'editor', updatedAt: 10, archivedAt: 4000, messages: [] },
  ]
  const jobs = [{ id: 'job-lauf', state: 'running' }]
  const block = projectChats({ workspace: { id: 'todo', label: 'Todo' }, threads, jobs })
  eq(block.id, 'todo')
  eq(block.label, 'Todo')
  eq(block.active.map((entry) => entry.thread.id), ['offen'])
  eq(block.active[0].activity.key, 'busy')
  eq(block.archived.map((entry) => entry.thread.id), ['alt'])
  const fallback = projectChats({ workspaceId: 'default' })
  eq(fallback.label, 'default')
  eq(fallback.active, [])
  eq(fallback.archived, [])
})
