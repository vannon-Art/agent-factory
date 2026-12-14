// Die Tabelle ist der Besitzer: Klassifikation, Aktion und Exit-Code an einer
// Stelle. Diese Suite haelt die Werte fest **und** den Verzicht auf eine zweite
// Klassifikation in `llm.mjs` und `job-exit.mjs` — sonst driftet die Kopie
// wieder, und niemand merkt es bis zum naechsten 503 nach einem 429.
import { readFileSync } from 'node:fs'
import { STATUS_TABLE, CODE_EXITS, attemptBudget, classifyStatus, exitForCode } from '../lib/llm/status.mjs'
import { JOB_EXIT, exitForError } from '../lib/job-exit.mjs'
import { createRunner } from './harness.mjs'

// Bootstrap aus `harness.mjs` statt eines 69. Klons.
const { ok, done } = createRunner()
const err = (code) => Object.assign(new Error('x'), { code })

// Vier Statusklassen, je eine Zeile.
ok('status.400_bad_request', classifyStatus(400).code === 'bad_request' && classifyStatus(400).action === 'fail', JSON.stringify(classifyStatus(400)))
ok('status.401_key_rejected', classifyStatus(401).code === 'key_rejected' && classifyStatus(401).action === 'rotate')
ok('status.403_key_rejected', classifyStatus(403).code === 'key_rejected')
ok('status.404_bad_request', classifyStatus(404).code === 'bad_request' && classifyStatus(404).retry === false)
ok('status.422_bad_request', classifyStatus(422).code === 'bad_request')
ok('status.429_keys_busy', classifyStatus(429).code === 'keys_busy' && classifyStatus(429).action === 'limit')
ok('status.500_retry', classifyStatus(500).code === 'provider_unavailable' && classifyStatus(500).retry === true && classifyStatus(500).park === false)
ok('status.503_not_parked', classifyStatus(503).retry === true && classifyStatus(503).park === false)
ok('status.transport_zero', classifyStatus(0).kind === 'transport' && classifyStatus(0).retry === true)
// 4xx ist ein Bereich, kein Einzelstatus: 418 muss genauso Exit 89 sein wie 400.
ok('status.unknown_4xx_is_client', classifyStatus(418).exit === 89 && classifyStatus(418).code === 'bad_request')
ok('status.non_http_is_unexpected', classifyStatus(302).kind === 'unknown' && classifyStatus(302).exit === 99)

// Exit-Codes: eine Quelle.
ok('exit.codes_89_90_91', CODE_EXITS.bad_request === 89 && CODE_EXITS.provider_unavailable === 90 && CODE_EXITS.key_rejected === 91)
ok('exit.capacity_is_3', CODE_EXITS.keys_busy === 3 && CODE_EXITS.no_key === 3)
ok('exit.job_exit_reads_table',
  exitForError(err('bad_request')) === JOB_EXIT.badRequest &&
    exitForError(err('key_rejected')) === 91 &&
    exitForError(err('provider_unavailable')) === 90 &&
    exitForError(err('keys_busy')) === 3)
ok('exit.unexpected_stays_99', exitForError(new Error('irgendwas')) === 99 && exitForCode('unbekannt') === 99)

// Rueckfall-Schutz: keine zweite Klassifikation im Baum.
const llm = readFileSync(new URL('../lib/llm.mjs', import.meta.url), 'utf8')
ok('guard.llm_has_no_status_literals',
  !/status === 401/.test(llm) && !/status === 429/.test(llm) && !/Number\(status\) >= 500/.test(llm) && /classifyStatus\(/.test(llm))
const jobExit = readFileSync(new URL('../lib/job-exit.mjs', import.meta.url), 'utf8')
ok('guard.job_exit_has_no_switch',
  !/case 'key_rejected'/.test(jobExit) && !/case 'bad_request'/.test(jobExit) && /exitForCode\(/.test(jobExit))

// Die Retry-Policy gehoert der Tabelle: Versuche, Backoff, Umlauf je Schluessel.
ok('status.retry_policy_in_table',
  classifyStatus(500).maxAttempts === 3 && classifyStatus(500).backoffMs === 250 &&
    classifyStatus(429).backoffMs === 150 && classifyStatus(400).maxAttempts === 1)
ok('status.attempt_budget_per_key',
  attemptBudget(classifyStatus(429), 2) === 2 && attemptBudget(classifyStatus(503), 2) === 3)

// Die Exit-Zahlen duerfen nicht ein zweites Mal als Literal existieren: sonst
// driftet `JOB_EXIT` gegen `CODE_EXITS`, genau wie vorher gegen 89/90/91.
ok('guard.job_exit_derives_numbers',
  JOB_EXIT.authRejected === CODE_EXITS.key_rejected &&
    JOB_EXIT.providerUnavailable === CODE_EXITS.provider_unavailable &&
    JOB_EXIT.badRequest === CODE_EXITS.bad_request &&
    JOB_EXIT.capacity === CODE_EXITS.no_key)
ok('guard.job_exit_has_no_http_literals',
  !/(authRejected|providerUnavailable|badRequest|capacity):\s*\d+/.test(jobExit))

// Die Tabelle darf keine Klasse verlieren.
// Die vier Klassen muessen erreichbar sein — auch die beiden Bereichsregeln,
// die keine eigene Tabellenzeile mehr haben.
ok('status.table_covers_four_classes',
  ['auth', 'limit', 'client', 'server'].every((kind) =>
    [400, 401, 403, 429, 500, 503].some((status) => classifyStatus(status).kind === kind)))

process.exitCode = done('status-table') ? 0 : 1
