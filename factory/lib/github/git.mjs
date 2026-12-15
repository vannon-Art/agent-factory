// Der eine git-Aufruf des Konnektors: execFile ohne Shell, festes Zeitbudget,
// kein Terminal-Prompt. Zwei Kopien waeren zwei Fehlerbehandlungen.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { conflict } from '../domain/errors.mjs'

const execFileAsync = promisify(execFile)

export async function git(args, cwd, { allowFailure = false, timeoutMs = 120000, env = {} } = {}) {
  try {
    const { stdout, stderr } = await execFileAsync('git', args, {
      cwd,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_PAGER: 'cat', ...env },
      timeout: Math.max(1, timeoutMs),
      windowsHide: true,
      maxBuffer: 32 * 1024 * 1024,
      encoding: 'utf8',
    })
    return { ok: true, stdout: String(stdout || '').trim(), stderr: String(stderr || '').trim() }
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
