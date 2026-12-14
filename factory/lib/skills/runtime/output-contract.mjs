// Skill `output-contract` als Skript: genau ein CONTRACT-Block, letzter Block,
// mit role/status/summary/evidence und vollstaendigem Board.
// Die Runtime prueft damit die Ausgabe, bevor sie einen Job als complete bucht.
import {
  CONTRACT_STATUS, asText, isStringArray, nonEmptyString, result, violation,
} from './_shared.mjs'

export const meta = {
  id: 'output-contract',
  file: 'factory/skill/output-contract.md',
  purpose: 'Genau ein maschinenlesbarer Abschlussblock mit Board und Evidenz.',
  roles: ['*'],
}

const CONTRACT_BLOCK = /CONTRACT:\s*```(?:json)?\s*([\s\S]*?)```/gi

/** Alle CONTRACT-Bloecke; der letzte ist der gueltige. */
export function contractBlocks(text) {
  const blocks = []
  CONTRACT_BLOCK.lastIndex = 0
  let match = CONTRACT_BLOCK.exec(String(text || ''))
  while (match) {
    blocks.push(match[1].trim())
    match = CONTRACT_BLOCK.exec(String(text || ''))
  }
  return blocks
}

function parseContract(raw) {
  try {
    const value = JSON.parse(raw)
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null
  } catch {
    return null
  }
}

export function run(input = {}) {
  const text = asText(input)
  const out = []
  const blocks = contractBlocks(text)
  if (!blocks.length) {
    return result('output-contract', { status: 'invalid_output', contract: null, board: null },
      [violation('output-contract', 'missing_block', 'kein CONTRACT-Block')])
  }
  if (blocks.length > 1) {
    out.push(violation('output-contract', 'multiple_blocks', `${blocks.length} CONTRACT-Bloecke`))
  }
  const contract = parseContract(blocks[blocks.length - 1])
  if (!contract) {
    out.push(violation('output-contract', 'json', 'CONTRACT ist kein gueltiges JSON'))
    return result('output-contract', { status: 'invalid_output', contract: null, board: null }, out)
  }
  if (!nonEmptyString(contract.role)) out.push(violation('output-contract', 'role', 'role fehlt'))
  if (nonEmptyString(input.role) && contract.role !== input.role) {
    out.push(violation('output-contract', 'role_mismatch', `${contract.role} statt ${input.role}`))
  }
  if (!CONTRACT_STATUS.includes(contract.status)) {
    out.push(violation('output-contract', 'status', `status ${contract.status || '(leer)'} ungueltig`))
  }
  if (!nonEmptyString(contract.summary)) out.push(violation('output-contract', 'summary', 'summary fehlt'))
  if (!Array.isArray(contract.evidence)) {
    out.push(violation('output-contract', 'evidence', 'evidence fehlt oder ist kein Array'))
  } else {
    for (const [index, entry] of contract.evidence.entries()) {
      const where = `evidence[${index}]`
      if (!entry || typeof entry !== 'object') {
        out.push(violation('output-contract', 'evidence_entry', where))
        continue
      }
      if (!nonEmptyString(entry.path)) out.push(violation('output-contract', 'evidence_path', where))
      if (entry.line !== undefined && entry.line !== null) {
        const line = Number(entry.line)
        if (!Number.isInteger(line) || line < 1) out.push(violation('output-contract', 'evidence_line', `${where}: ${entry.line}`))
        if (!nonEmptyString(entry.note)) out.push(violation('output-contract', 'evidence_note', where))
      }
    }
    if (input.evidenceRequired === true && contract.evidence.length === 0) {
      out.push(violation('output-contract', 'evidence_required', 'Evidenzpflicht, Liste ist leer'))
    }
  }
  const board = contract.board
  if (!board || typeof board !== 'object' || Array.isArray(board)) {
    out.push(violation('output-contract', 'board', 'board fehlt'))
  } else {
    for (const field of ['openTasks', 'knownIssues', 'checked']) {
      if (!isStringArray(board[field])) out.push(violation('output-contract', `board_${field}`, `${field} fehlt`))
    }
    if (!nonEmptyString(board.state)) out.push(violation('output-contract', 'board_state', 'state fehlt'))
    if (!nonEmptyString(board.summary)) out.push(violation('output-contract', 'board_summary', 'summary fehlt'))
    if (typeof board.handoff !== 'string') out.push(violation('output-contract', 'board_handoff', 'handoff fehlt'))
    // `checked` nennt eine andere Rolle, sobald es fremde Statuszeilen gibt.
    if (Array.isArray(input.checkedRoles) && input.checkedRoles.length > 0) {
      const checked = Array.isArray(board.checked) ? board.checked : []
      if (!input.checkedRoles.some((role) => checked.includes(role))) {
        out.push(violation('output-contract', 'board_checked', `keine fremde Rolle in checked (${input.checkedRoles.join(', ')})`))
      }
    }
    if (Array.isArray(input.forbiddenChecked) && Array.isArray(board.checked)) {
      for (const role of board.checked) {
        if (input.forbiddenChecked.includes(role)) {
          out.push(violation('output-contract', 'board_checked_unknown', role))
        }
      }
    }
  }
  return result('output-contract', {
    status: contract.status || null,
    contract,
    board: board || null,
  }, out)
}
