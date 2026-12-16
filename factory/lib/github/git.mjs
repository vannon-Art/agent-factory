// Der eine git-Aufruf des Konnektors: execFile ohne Shell, festes Zeitbudget,
// kein Terminal-Prompt. Zwei Kopien waeren zwei Fehlerbehandlungen.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { conflict } from '../domain/errors.mjs'

const execFileAsync = promisify(execFile)

// Authorization per Header, nicht in der URL: ein Token in der Clone-URL
// landet in `.git/config` und in jeder Fehlermeldung. `http.extraheader` gilt
// nur fuer diesen einen Aufruf und wird nicht gespeichert. GitHub akzeptiert
// diese Basic-Form fuer App- und OAuth-Tokens.
export function gitAuthArgs(token) {
  if (!token) return []
  const basic = Buffer.from(`x-access-token:${token}`, 'utf8').toString('base64')
  return ['-c', `http.extraheader=AUTHORIZATION: basic ${basic}`]
}

export async function git(args, cwd, { allowFailure = false, timeoutMs = 120000, env = {}, trim = true } = {}) {
  try {
    const { stdout, stderr } = await execFileAsync('git', args, {
      cwd,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_PAGER: 'cat', ...env },
      timeout: Math.max(1, timeoutMs),
      windowsHide: true,
      maxBuffer: 32 * 1024 * 1024,
      encoding: 'utf8',
    })
    // `trim: false` gehoert dem Aufrufer (Patch-Diff): Ein getrimmter Diff
    // verliert seine letzte Zeile/End-Newline, und git apply meldet den
    // ansonsten gueltigen Patch als korrupt. Default bleibt trimmen,
    // weil alle anderen Aufrufer die kurze Stdout-Form erwarten.
    return { ok: true, stdout: trim ? String(stdout || '').trim() : String(stdout || ''), stderr: String(stderr || '').trim() }
  } catch (error) {
    const output = {
      ok: false,
      stdout: String(error.stdout || '').trim(),
      stderr: String(error.stderr || '').trim(),
    }
    if (!allowFailure) {
      throw conflict(`git ${args[0]}: ${output.stderr || output.stdout || error.message}`)
    }
    return output
  }
}
