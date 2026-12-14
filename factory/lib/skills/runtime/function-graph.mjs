// Skill `function-graph` als Skript: belegter statischer Graph. Jede Kante
// braucht eine Quelle; unbekannte Ziele bleiben `unknown`, nicht erfunden.
import {
  asText, isPositiveInt, isRelativePath, parseJsonOutput, result, violation,
} from './_shared.mjs'

export const meta = {
  id: 'function-graph',
  file: 'factory/skill/function-graph.md',
  purpose: 'Statischer, belegter Aufrufgraph mit Knoten, Kanten und Frontier.',
  roles: ['function-mapper', 'static-analyst'],
}

const STATUS = ['complete', 'partial', 'blocked']
const RELATIONS = ['direct_call', 'callback_registration', 'event_binding', 'dispatch', 'unknown']
const MAX_NODES = 100

export function run(input = {}) {
  const out = []
  const { value, error } = parseJsonOutput(asText(input))
  if (error) {
    return result('function-graph', { status: 'invalid_output', nodes: [], edges: [], truncated: false },
      [violation('function-graph', 'json', error)])
  }
  if (!STATUS.includes(value.status)) out.push(violation('function-graph', 'status', `status ${value.status || '(leer)'}`))
  if (value.evidence_mode !== 'static') {
    out.push(violation('function-graph', 'evidence_mode', `evidence_mode ${value.evidence_mode || '(leer)'} ist nicht static`))
  }
  if (value.max_depth !== undefined && (!Number.isInteger(Number(value.max_depth)) || Number(value.max_depth) < 1)) {
    out.push(violation('function-graph', 'max_depth', String(value.max_depth)))
  }
  const nodes = Array.isArray(value.nodes) ? value.nodes : null
  if (!nodes) {
    out.push(violation('function-graph', 'nodes', 'nodes fehlt'))
    return result('function-graph', { status: value.status || null, nodes: [], edges: [], truncated: false }, out)
  }
  const ids = new Set()
  for (const [index, node] of nodes.entries()) {
    const where = node?.id || `nodes[${index}]`
    if (!node?.id) out.push(violation('function-graph', 'node_id', where))
    else if (ids.has(node.id)) out.push(violation('function-graph', 'node_duplicate', node.id))
    else ids.add(node.id)
    if (!node?.symbol) out.push(violation('function-graph', 'node_symbol', where))
    if (!isRelativePath(node?.path)) out.push(violation('function-graph', 'node_path', where))
    if (!isPositiveInt(node?.line)) out.push(violation('function-graph', 'node_line', where))
  }
  const edges = Array.isArray(value.edges) ? value.edges : null
  if (!edges) out.push(violation('function-graph', 'edges', 'edges fehlt'))
  for (const [index, edge] of (edges || []).entries()) {
    const where = `edges[${index}]`
    if (!ids.has(edge?.from)) out.push(violation('function-graph', 'edge_from', `${where}: ${edge?.from || '(leer)'}`))
    if (!ids.has(edge?.to)) out.push(violation('function-graph', 'edge_to', `${where}: ${edge?.to || '(leer)'}`))
    if (!RELATIONS.includes(edge?.relation)) out.push(violation('function-graph', 'relation', `${where}: ${edge?.relation}`))
    if (!isRelativePath(edge?.source?.path) || !isPositiveInt(edge?.source?.line)) {
      out.push(violation('function-graph', 'edge_source', where))
    }
  }
  const truncated = nodes.length > MAX_NODES || value.truncated === true
  if (nodes.length > MAX_NODES) {
    out.push(violation('function-graph', 'over_limit', `${nodes.length} Knoten, Grenze ${MAX_NODES}`))
  }
  for (const field of ['unresolved_edges', 'frontier', 'warnings']) {
    if (value[field] !== undefined && !Array.isArray(value[field])) {
      out.push(violation('function-graph', field, `${field} ist kein Array`))
    }
  }
  return result('function-graph', {
    status: value.status || null,
    scope: value.scope || '',
    evidence_mode: value.evidence_mode || null,
    max_depth: value.max_depth ?? 3,
    truncated,
    nodes: nodes.slice(0, MAX_NODES),
    edges: Array.isArray(value.edges) ? value.edges : [],
    unresolved_edges: Array.isArray(value.unresolved_edges) ? value.unresolved_edges : [],
    frontier: Array.isArray(value.frontier) ? value.frontier : [],
    warnings: Array.isArray(value.warnings) ? value.warnings : [],
  }, out)
}
