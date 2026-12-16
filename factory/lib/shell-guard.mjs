// Pfad- und Git-Schutz fuer die Editor-Shell. Der Editor hat Schreibrecht im Workspace; Analyse-Rollen sind read-only. Die Shell darf deshalb normale
// Dateien aendern, aber PROTECTED_PATHS bleiben unantastbar und
// WRITE_PROTECTED_PATHS sind nur lesbar. Geprueft werden die Woerter, die die
// Shell bildet (Quotes, Backslashes, $IFS, Redirektionen, git in Skripten).
// Kein Container: ein Programm, das selbst Dateien oeffnet, kann diese
// Textgrenze umgehen; die echte Geheimnisgrenze bleibt, dass Secrets nicht im
// Workspace liegen und nur ueber die Freigabe-/Release-Pfade laufen.
import path from 'node:path'
import { realpathSync } from 'node:fs'
import {
  PROTECTED_PATHS, WRITE_PROTECTED_PATHS,
  isProtectedPath, isWriteProtectedPath,
  isAbsoluteProtectedPath, isAbsoluteWriteProtectedPath,
  normalizeRelative,
} from './paths.mjs'
import { copyTargetDir } from './shell-targets.mjs'
import { gitReadOnlyAllowed } from './git-guard.mjs'

const ENV_TEMPLATES = new Set(['.env.example', '.env.sample', '.env.template'])
const GIT_DENIAL = 'Git-Schreibbefehl gesperrt: commit, push, pull, switch, reset und Co. laufen nicht über die Shell; lesende Befehle (status, log, diff, show) sind erlaubt. Veröffentlichung läuft über den Release-Service.'
const WRAPPERS = new Set(['sudo', 'env', 'command', 'exec', 'time', 'nohup', 'nice', 'builtin'])
const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh', 'ash', 'busybox', 'powershell', 'pwsh', 'cmd'])
const MUTATING = new Set([
  'rm', 'rmdir', 'touch', 'mkdir', 'tee', 'truncate', 'cp', 'mv', 'ln', 'sed', 'perl',
  'chmod', 'chown', 'patch', 'install', 'dd',
])

function tokenize(command) {
  const text = String(command ?? '')
  const tokens = []
  let word = ''
  let open = false
  let quote = ''
  const flush = () => {
    if (!open) return
    tokens.push({ type: 'word', value: word })
    word = ''
    open = false
  }
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]
    if (quote === "'") {
      if (ch === "'") quote = ''
      else word += ch
      continue
    }
    if (quote === '"') {
      if (ch === '"') { quote = ''; continue }
      if (ch === '\\') {
        const next = text[i + 1]
        if (next === undefined) { word += ch; continue }
        if (next === '\n') { i += 1; continue }
        if ('$`"\\'.includes(next)) { word += next; i += 1; continue }
        word += ch
        continue
      }
      word += ch
      continue
    }
    if (ch === '\\') {
      const next = text[i + 1]
      if (next === '\n') { i += 1; continue }
      if (next === undefined) { word += ch; open = true; continue }
      word += next
      open = true
      i += 1
      continue
    }
    if (ch === "'" || ch === '"') { quote = ch; open = true; continue }
    if (ch === '$' && (text.startsWith('${IFS}', i) || text.startsWith('$IFS', i))) {
      flush()
      i += text.startsWith('${IFS}', i) ? 5 : 3
      continue
    }
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') { flush(); continue }
    if (';&|()<>'.includes(ch)) {
      flush()
      tokens.push({ type: 'op', value: ch })
      continue
    }
    word += ch
    open = true
  }
  flush()
  return tokens
}

const SEGMENT_BREAK = new Set([';', '&', '|', '(', ')'])

function segmentsOf(tokens) {
  const segments = []
  let current = []
  for (const token of tokens) {
    if (token.type === 'op' && SEGMENT_BREAK.has(token.value)) {
      if (current.length) segments.push(current)
      current = []
      continue
    }
    current.push(token)
  }
  if (current.length) segments.push(current)
  return segments
}

function programName(word) {
  // Kommandosubstitution faellt fuer den Namensvergleich weg — dieselbe
  // Regel wie `programName` in hooks.mjs (`git$(echo)` ist `git`,
  // `` `git` `` ist `git`). Nur fuehrende Zeichen zu streichen liesse
  // Backtick-Substitution in Argumentposition unerkannt.
  const bare = String(word ?? '').replace(/\$\([^)]*\)|`[^`]*`/g, '').replace(/^[`$]+/, '')
  const base = bare.split(/[\\/]/).pop() || ''
  return base.toLowerCase().replace(/\.(exe|cmd|bat)$/i, '')
}

function parseSegment(segment) {
  const words = []
  const writes = []
  for (let i = 0; i < segment.length; i += 1) {
    const token = segment[i]
    if (token.type === 'op' && (token.value === '<' || token.value === '>')) {
      const op = token.value
      while (segment[i + 1]?.type === 'op' && (segment[i + 1].value === '>' || segment[i + 1].value === '|')) i += 1
      if (words.length && /^\d+$/.test(words[words.length - 1])) words.pop()
      const next = segment[i + 1]
      const target = next?.type === 'word' ? next.value : ''
      if (next?.type === 'word') i += 1
      if (op === '>' && target) writes.push(target)
      continue
    }
    if (token.type === 'word') words.push(token.value)
  }
  return { words, writes }
}

function commandAt(words) {
  let index = 0
  while (index < words.length) {
    const word = words[index]
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(word)) { index += 1; continue }
    const name = programName(word)
    if (!WRAPPERS.has(name)) return { program: name, index, words }
    index += 1
    while (index < words.length && words[index].startsWith('-')) index += 1
  }
  return null
}

// Kommandosubstitution laeuft vor dem Befehl, der sie enthaelt:
// `` echo `git log` `` und `echo $(git log)` fuehren `git` aus, auch wenn
// das erste Wort `echo` heisst. Dieselbe Regel wie `substitutionsOf` in
// hooks.mjs — der Guard darf hier nicht blinder sein als der Publish-Filter.
function substitutionsOf(text) {
  const source = String(text ?? '')
  const found = []
  for (let i = 0; i < source.length; i += 1) {
    if (source[i] === '`') {
      const end = source.indexOf('`', i + 1)
      if (end > i) {
        found.push(source.slice(i + 1, end))
        i = end
      }
      continue
    }
    if (source[i] === '$' && source[i + 1] === '(') {
      let depth = 0
      for (let j = i + 1; j < source.length; j += 1) {
        if (source[j] === '(') depth += 1
        else if (source[j] === ')') {
          depth -= 1
          if (depth === 0) {
            found.push(source.slice(i + 2, j))
            i = j
            break
          }
        }
      }
    }
  }
  return found
}

function hasForbiddenGit(command, depth = 0) {
  if (depth > 4) return false
  for (const inner of substitutionsOf(command)) {
    if (hasForbiddenGit(inner, depth + 1)) return true
  }
  for (const segment of segmentsOf(tokenize(command))) {
    const { words } = parseSegment(segment)
    const cmd = commandAt(words)
    if (!cmd) continue
    if (cmd.program === 'git' && !gitReadOnlyAllowed(words, cmd.index)) return true
    if (!SHELLS.has(cmd.program)) continue
    const args = words.slice(cmd.index + 1)
    const flagAt = args.findIndex((arg) => /^-[a-z]*c[a-z]*$/i.test(arg) || /^\/c$/i.test(arg) || arg === '-Command')
    if (flagAt < 0 || args[flagAt + 1] === undefined) continue
    const nested = cmd.program === 'cmd' || cmd.program === 'powershell' || cmd.program === 'pwsh'
      ? args[flagAt + 1]
      : args.slice(flagAt + 1).join(' ')
    if (hasForbiddenGit(nested, depth + 1)) return true
  }
  return false
}

function candidateParts(value) {
  const raw = String(value ?? '')
  const parts = new Set()
  const add = (item) => {
    const clean = String(item || '').trim()
    if (clean) parts.add(clean)
  }
  add(raw)
  const eq = raw.indexOf('=')
  if (eq > 0) add(raw.slice(eq + 1))
  for (const part of raw.split(/[,;'"`()[\]{}:=]/)) add(part)
  for (const part of raw.split(/\s+/)) add(part)
  for (const part of [...parts]) add(part.replace(/^\$\{?(?:PWD|OLDPWD)\}?[\\/]/i, ''))
  return [...parts]
}

function insideRoot(root, full) {
  const rel = path.relative(root, full)
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))
}

function realNearest(full) {
  let current = full
  for (let i = 0; i < 64; i += 1) {
    try {
      const real = realpathSync(current)
      const rest = path.relative(current, full)
      return rest ? path.join(real, rest) : real
    } catch {
      const parent = path.dirname(current)
      if (parent === current) break
      current = parent
    }
  }
  return ''
}

function segmentRegex(entry) {
  const escaped = entry.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(?:^|[\\\\/])${escaped}(?:[\\\\/]|$)`, process.platform === 'win32' ? 'i' : '')
}

const PROTECTED_PATTERNS = PROTECTED_PATHS.map((entry) => ({ entry, re: segmentRegex(entry) }))

function envLiteral(value) {
  return String(value || '').replace(/\\/g, '/').split('/')
    .some((part) => part === '.env' || (part.startsWith('.env.') && !ENV_TEMPLATES.has(part)))
}

function relOf(root, full) {
  return normalizeRelative(path.relative(root, full).split(path.sep).join('/'))
}

function protectedCandidate(candidate, { rootAbs, rootReal, cwdAbs }) {
  const normalized = String(candidate || '').replace(/\\/g, '/')
  if (!normalized) return ''
  const viaPattern = PROTECTED_PATTERNS.find(({ re }) => re.test(normalized))
  if (viaPattern) return viaPattern.entry
  if (envLiteral(normalized)) return '.env'
  const full = path.resolve(cwdAbs, candidate)
  if (insideRoot(rootAbs, full)) {
    const rel = relOf(rootAbs, full)
    if (isProtectedPath(rel)) return rel
  }
  // Absolute Liste nur ausserhalb; ein Klon unter factory/data ist innen geschuetzt.
  if (!insideRoot(rootAbs, full) && isAbsoluteProtectedPath(full)) return relOf(rootAbs, full) || full
  const real = realNearest(full)
  if (real) {
    if (insideRoot(rootReal, real)) {
      const rel = relOf(rootReal, real)
      if (isProtectedPath(rel)) return rel
    } else if (!insideRoot(rootAbs, full)) {
      if (isAbsoluteProtectedPath(real)) return relOf(rootAbs, real) || real
    } else {
      // Symlink-Bruch (kein Klon-Fall): wie resolveSafe in tools.mjs sperren.
      return relOf(rootAbs, real) || real
    }
  }
  return ''
}

function writeProtectedCandidate(candidate, { rootAbs, rootReal, cwdAbs }) {
  const normalized = String(candidate || '').replace(/\\/g, '/')
  if (!normalized) return ''
  const full = path.resolve(cwdAbs, candidate)
  if (insideRoot(rootAbs, full)) {
    const rel = relOf(rootAbs, full)
    if (isWriteProtectedPath(rel)) return rel
  }
  if (!insideRoot(rootAbs, full) && isAbsoluteWriteProtectedPath(full)) return relOf(rootAbs, full) || full
  const real = realNearest(full)
  if (real) {
    if (insideRoot(rootReal, real)) {
      const rel = relOf(rootReal, real)
      if (isWriteProtectedPath(rel)) return rel
    } else if (!insideRoot(rootAbs, full)) {
      if (isAbsoluteWriteProtectedPath(real)) return relOf(rootAbs, real) || real
    } else {
      // Symlink aus dem Baum heraus: als Schreibziel immer sperren.
      return relOf(rootAbs, real) || real
    }
  }
  return ''
}

function wildcardProtected(value, kind) {
  const raw = String(value || '')
  if (!/[*?[]/.test(raw)) return ''
  const prefix = raw.split(/[*?[]/)[0].replace(/[\\/]+$/, '')
  const rel = normalizeRelative(prefix.replace(/\\/g, '/'))
  const list = kind === 'write' ? WRITE_PROTECTED_PATHS : PROTECTED_PATHS
  if (!rel || rel === '.') {
    if (/^\./.test(raw.trim())) return list.find((entry) => entry.startsWith('.')) || ''
    if (kind === 'write') return list.find((entry) => !entry.includes('/')) || ''
    return ''
  }
  return list.find((entry) => entry === rel || entry.startsWith(`${rel}/`) || rel.startsWith(`${entry}/`)) || ''
}

function writeTargets(tokens) {
  const targets = []
  for (const segment of segmentsOf(tokens)) {
    const { words, writes } = parseSegment(segment)
    targets.push(...writes)
    const cmd = commandAt(words)
    if (!cmd || !MUTATING.has(cmd.program)) continue
    const args = words.slice(cmd.index + 1).filter((word) => !word.startsWith('-'))
    if (cmd.program === 'dd') {
      for (const arg of words) if (/^of=/i.test(arg)) targets.push(arg.slice(3))
      continue
    }
    if (cmd.program === 'cp' || cmd.program === 'ln') {
      // `-t` nennt das Ziel explizit; das letzte Argument ist dann Quelle.
      const targetDir = copyTargetDir(words, cmd.index)
      if (targetDir) targets.push(targetDir)
      else if (args.length >= 2) targets.push(args[args.length - 1])
      continue
    }
    if (cmd.program === 'mv') { targets.push(...args); continue }
    if (cmd.program === 'sed' || cmd.program === 'perl') {
      const inPlace = words.some((word, i) => i > cmd.index && (/^-[a-z]*i/.test(word) || word === '--in-place'))
      if (inPlace) targets.push(...args)
      continue
    }
    targets.push(...args)
  }
  return targets
}

function protectedCwd(cwd, rootAbs, rootReal) {
  const full = path.resolve(rootAbs, cwd || '.')
  if (insideRoot(rootAbs, full)) {
    const rel = relOf(rootAbs, full)
    if (isProtectedPath(rel)) return rel
  }
  if (!insideRoot(rootAbs, full) && isAbsoluteProtectedPath(full)) return full
  const real = realNearest(full)
  if (real) {
    if (insideRoot(rootReal, real)) {
      const rel = relOf(rootReal, real)
      if (isProtectedPath(rel)) return rel
    }
    if (!insideRoot(rootReal, real) && isAbsoluteProtectedPath(real)) return real
  }
  return ''
}

export function shellCommandDenial({ command = '', cwd = '.', root = process.cwd(), blockGit = true } = {}) {
  const commandText = String(command ?? '')
  if (!commandText.trim()) return ''
  const rootAbs = path.resolve(root || process.cwd())
  let rootReal = rootAbs
  try { rootReal = realpathSync(rootAbs) } catch { rootReal = rootAbs }
  const cwdFull = path.resolve(rootAbs, String(cwd || '.'))
  if (!insideRoot(rootAbs, cwdFull)) return 'cwd ausserhalb des Workspaces'
  const badCwd = protectedCwd(String(cwd || '.'), rootAbs, rootReal)
  if (badCwd) return `Pfad ist gesperrt: ${badCwd}`
  if (blockGit && hasForbiddenGit(commandText)) return GIT_DENIAL
  const tokens = tokenize(commandText)
  const ctx = { rootAbs, rootReal, cwdAbs: cwdFull }
  for (const token of tokens) {
    if (token.type !== 'word') continue
    for (const candidate of candidateParts(token.value)) {
      const blocked = protectedCandidate(candidate, ctx) || wildcardProtected(candidate, 'read')
      if (blocked) return `Pfad ist gesperrt: ${blocked}`
    }
  }
  for (const target of writeTargets(tokens)) {
    for (const candidate of candidateParts(target)) {
      const blocked = protectedCandidate(candidate, ctx) || wildcardProtected(candidate, 'read')
      if (blocked) return `Pfad ist gesperrt: ${blocked}`
      const writeBad = writeProtectedCandidate(candidate, ctx) || wildcardProtected(candidate, 'write')
      if (writeBad) return `Runtime-Datei ist schreibgeschuetzt: ${writeBad}`
    }
  }
  return ''
}
