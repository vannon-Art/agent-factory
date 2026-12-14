// GitHub CLI bridge. The CLI already owns a local OAuth session; the daemon
// only borrows the token for one server-side request. The token never reaches
// the browser, a trace, or a log line.
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
let cached = null

function parseLogin(text) {
  const match = String(text || '').match(/account\s+([A-Za-z0-9_.-]+)/i)
  return match ? match[1] : ''
}

async function runGh(args, timeoutMs = 15000) {
  try {
    const { stdout, stderr } = await execFileAsync('gh', args, {
      env: { ...process.env, GH_PROMPT_DISABLED: '1', GIT_TERMINAL_PROMPT: '0' },
      timeout: timeoutMs,
      windowsHide: true,
      maxBuffer: 1024 * 1024,
      encoding: 'utf8',
    })
    return { ok: true, stdout: String(stdout || '').trim(), stderr: String(stderr || '').trim() }
  } catch (error) {
    return {
      ok: false,
      stdout: String(error?.stdout || '').trim(),
      stderr: String(error?.stderr || '').trim(),
      error: String(error?.message || error),
    }
  }
}

export async function ghToken() {
  const result = await runGh(['auth', 'token'])
  if (!result.ok || !result.stdout) {
    throw Object.assign(new Error('gh ist nicht verbunden. Zuerst `gh auth login` im Terminal ausfuehren.'), {
      code: 'github_gh_unavailable',
    })
  }
  return result.stdout.split(/\r?\n/)[0].trim()
}

export async function ghStatus() {
  if (cached && Date.now() - cached.at < 10000) return cached.value
  const status = await runGh(['auth', 'status'])
  const token = await runGh(['auth', 'token'])
  const value = {
    available: Boolean(token.ok && token.stdout),
    login: parseLogin(status.stdout || status.stderr) || null,
    reason: token.ok ? '' : 'gh fehlt oder ist nicht angemeldet',
  }
  cached = { at: Date.now(), value }
  return value
}
