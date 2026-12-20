// Bestandszahlen fuer den Doku-Marker: werden rein aus dem Baum gelesen,
// damit niemand Events, Tabs, Rollen, Skills, Assets oder Grenzen von Hand
// zaehlt. Fehlt eine Quelle oder ein Anker (z. B. Testfixture), bleibt der
// Wert null und der Marker zeigt "—" statt einer stillen Null.
import fs from 'node:fs'
import path from 'node:path'

const readText = (root, rel) => {
  const file = path.join(root, rel)
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n') : ''
}

function walk(dir, ext, out = []) {
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full, ext, out)
    else if (entry.name.endsWith(ext)) out.push(full)
  }
  return out
}

function safe(fn) {
  try {
    const value = fn()
    return value === undefined ? null : value
  } catch {
    return null
  }
}

function intMatch(text, pattern) {
  const match = text.match(pattern)
  return match ? Number(match[1]) : null
}

function sliceBetween(text, start, end) {
  const from = text.indexOf(start)
  if (from < 0) return null
  const to = end ? text.indexOf(end, from + start.length) : text.length
  if (to < 0) return null
  return text.slice(from, to)
}

function countMatches(block, pattern) {
  if (block === null) return null
  const count = (block.match(pattern) || []).length
  return count > 0 ? count : null
}

function countExt(assetDir, ext) {
  if (!fs.existsSync(assetDir)) return null
  const count = walk(assetDir, ext).length
  return count > 0 ? count : null
}

function effortCapsFrom(text) {
  const block = sliceBetween(text, 'export function profileLimits', 'export function estimateGoalSize')
  if (block === null) return null
  const caps = [...block.matchAll(/maxGenerations:\s*(\d+)/g)].map((match) => Number(match[1]))
  return caps.length === 3 ? caps.join('/') : null
}

export function collectKennzahlen(root) {
  const ci = readText(root, '.github/workflows/ci.yml')
  const events = readText(root, 'factory/core/events.mjs')
  const sideRail = readText(root, 'factory/app/SideRail.jsx')
  const missions = readText(root, 'factory/runtime/missions.mjs')
  const failure = readText(root, 'devtools/gates/failure-format.mjs')
  const locCap = readText(root, 'devtools/gates/loc-cap.mjs')
  const workspaces = readText(root, 'factory/runtime/workspaces.mjs')
  const archive = readText(root, 'factory/app/client/chat-projects.mjs')
  const history = readText(root, 'factory/evolution/history.mjs')
  const budget = readText(root, 'factory/evolution/prompt-budget.mjs')
  const effort = readText(root, 'factory/runtime/effort.mjs')
  const contract = readText(root, 'factory/core/contract.mjs')
  const register = readText(root, 'devtools/migration/register.mjs')
  const schema = readText(root, 'factory/runtime/store-schema.mjs')
  const providers = readText(root, 'factory/providers/index.json')
  const assetDir = path.join(root, 'factory/app/public/assets')
  const eventsBlock = sliceBetween(events, 'const SPECS = Object.freeze({', 'export const EVENT_TYPES')
  const tabsBlock = sliceBetween(sideRail, 'const TABS = [', '\n]')
  const stagesBlock = sliceBetween(missions, 'export const MISSION_STAGES', 'export const STAGE_ROLES')
  const failureBlock = sliceBetween(failure, 'export const FAILURE_CODES', 'export function formatFailure')
  const shardBlock = ci.match(/shard:\s*\[([^\]]+)\]/)
  return {
    events: countMatches(eventsBlock, /^\s*'[^']+':\s*\{/gm),
    tabs: countMatches(tabsBlock, /\{\s*id:/g),
    roles: safe(() => {
      const dir = path.join(root, 'factory/roles')
      if (!fs.existsSync(dir)) return null
      const count = fs.readdirSync(dir).filter((name) => name.endsWith('.txt')).length
      return count > 0 ? count : null
    }),
    skills: safe(() => {
      const dir = path.join(root, 'factory/skill')
      if (!fs.existsSync(dir)) return null
      const count = walk(dir, '.md').length
      return count > 0 ? count : null
    }),
    providers: safe(() => {
      if (!providers) return null
      const parsed = JSON.parse(providers)
      const list = Array.isArray(parsed) ? parsed : Object.keys(parsed.providers || parsed)
      return list.length > 0 ? list.length : null
    }),
    stages: countMatches(stagesBlock, /'[a-z-]+'/g),
    schemaVersion: safe(() => intMatch(schema, /export const STORE_SCHEMA_VERSION = (\d+)/)),
    errorCodes: countMatches(failureBlock, /^\s*E_[A-Z0-9_]+:/gm),
    migrationPaths: safe(() => intMatch(register, /EXPECTED_PATH_COUNT = (\d+)/)),
    shards: safe(() => (shardBlock ? shardBlock[1].split(',').filter((part) => part.trim()).length : null)),
    nodePin: safe(() => fs.readFileSync(path.join(root, '.node-version'), 'utf8').trim() || null),
    locProduct: safe(() => intMatch(locCap, /export const PRODUCT_MAX = (\d+)/)),
    locTooling: safe(() => intMatch(locCap, /export const TOOLING_MAX = (\d+)/)),
    maxWorkspaces: safe(() => intMatch(workspaces, /export const MAX_WORKSPACES = (\d+)/)),
    archiveDays: safe(() => intMatch(archive, /export const ARCHIVE_RETENTION_DAYS = (\d+)/)),
    historyDays: safe(() => intMatch(history, /export const HISTORY_RETENTION_DAYS = (\d+)/)),
    budgetRounds: safe(() => intMatch(budget, /export const PROMPT_BUDGET_MIN_ROUNDS = (\d+)/)),
    delegationLimit: safe(() => intMatch(contract, /export const DELEGATION_LIMIT = (\d+)/)),
    effortCaps: effortCapsFrom(effort),
    png: countExt(assetDir, '.png'),
    woff2: countExt(assetDir, '.woff2'),
    wav: countExt(assetDir, '.wav'),
  }
}
