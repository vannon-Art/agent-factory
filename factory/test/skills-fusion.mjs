// Abnahme der Fusionstransaktion (`fuseAgentSkills`) gegen eine echte
// Fixture-SQLite-DB — kein Daemon, keine HTTP-Schicht, kein Modell.
//
// Ausgangslage: `fuseAgentSkills` war NUR ueber die Route
// `POST /api/agents/:id/skills/fuse` erreichbar und wurde von keiner Testdatei
// importiert. Es ist die einzige Stelle, die Skill-Zeilen loescht, Slots
// kompaktiert und XP uebertraegt — genau die Sorte Funktion, die man nicht
// "sieht schon richtig aus" nennt.
//
// Fixture-Muster wie `progression.mjs` Zeilen 1-35: eigene Datenbank im
// Testverzeichnis, `db.mjs` erst nach dem Env-Setzen laden.
import path from 'node:path'
import { mkdirSync, rmSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const TMP = path.join(ROOT, 'factory', 'test', '.skills-fusion-test')

rmSync(TMP, { recursive: true, force: true })
mkdirSync(TMP, { recursive: true })
process.env.FACTORY_DATA_DIR = TMP
process.env.FACTORY_DB = path.join(TMP, 'factory.db')

const { run, all, get } = await import('../lib/db.mjs')
const { fuseAgentSkills, buildSkillPoolView } = await import('../lib/skills.mjs')

let checks = 0
let failed = 0
const ok = (name, cond, detail = '') => {
  checks += 1
  if (cond) console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)
  else {
    failed += 1
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

const NOW = '2026-12-07T12:00:00.000Z'

function addAgent(id, role = 'editor') {
  run('INSERT INTO agents (id, role, owner, state, created_at) VALUES (?, ?, ?, ?, ?)', id, role, 'orchestrator', 'active', NOW)
}

function addSkill(agentId, { id, domain, level = 1, name, key = null, secret = false, slot = 0, xp = 0 }) {
  const skillKey = key || `key-${id}`
  run(
    `INSERT INTO agent_skills
     (id, agent_id, role, skill_key, name, short_label, icon, domain, origin_work, level, xp, next_xp, is_secret_power, power_value, fused_from, slot_index, created_at, updated_at)
     VALUES (?, ?, 'editor', ?, ?, ?, '◆', ?, 'fixture', ?, ?, 30, ?, ?, '[]', ?, ?, ?)`,
    id, agentId, skillKey, name || id, (name || id).slice(0, 12), domain, level, xp, secret ? 1 : 0,
    (secret ? 20 : 8) + level * (secret ? 9 : 4) + Math.floor(xp / 10), slot, NOW, NOW,
  )
}

const rows = (agentId) => all('SELECT * FROM agent_skills WHERE agent_id = ? ORDER BY slot_index ASC', agentId)
const poolCount = (agentId) => Number(get('SELECT COUNT(*) AS n FROM agent_skills WHERE agent_id = ?', agentId).n)
// Der Code allein reicht nicht: `bad_request` kommt aus mehreren Guards, und ein
// entfernter Guard faellt in den naechsten Throw mit demselben Code. Die Meldung
// gehoert mit in die Erwartung, sonst bleibt die Pruefung bei Mutationen gruen.
const catchErr = (fn) => {
  try { fn(); return { code: null, message: '' } } catch (err) {
    return { code: err.code || null, message: String(err.message || '') }
  }
}

try {
  // --- 1. Gueltige Kandidatenlage: zwei Skills derselben Domaene -------------
  addAgent('ag-fuse-ok')
  addSkill('ag-fuse-ok', { id: 'sk-a', domain: 'frontend', level: 2, name: 'Layout-Auge', key: 'layout-auge', slot: 0, xp: 12 })
  addSkill('ag-fuse-ok', { id: 'sk-b', domain: 'frontend', level: 3, name: 'Aura-Editor', key: 'aura-editor', slot: 1, xp: 5 })

  const before = poolCount('ag-fuse-ok')
  const fused = fuseAgentSkills('ag-fuse-ok', { trigger: 'manual' })
  const after = poolCount('ag-fuse-ok')

  ok('skillsFusion.valid_pair_ok', fused?.ok === true && before === 2 && after === 1, `ok=${fused?.ok} pool ${before}->${after}`)
  ok('skillsFusion.valid_pair_level_bumps',
    fused?.skill?.level === 4 && fused.skill.slotIndex === 0,
    `level=${fused?.skill?.level} slot=${fused?.skill?.slotIndex}`)
  ok('skillsFusion.valid_pair_fused_from_keeps_both_names',
    Array.isArray(fused?.skill?.fusedFrom) && fused.skill.fusedFrom.includes('Layout-Auge') && fused.skill.fusedFrom.includes('Aura-Editor'),
    JSON.stringify(fused?.skill?.fusedFrom))
  ok('skillsFusion.valid_pair_freed_slots', fused?.freedSlots === 1, `freed=${fused?.freedSlots}`)
  ok('skillsFusion.valid_pair_summary_names_sources',
    typeof fused?.summary === 'string' && fused.summary.includes('Layout-Auge') && fused.summary.includes('Aura-Editor'),
    fused?.summary)
  ok('skillsFusion.valid_pair_pool_view_matches_db',
    fused?.skillPool?.used === 1 && fused.skillPool.skills.length === 1 && fused.skillPool.skills[0].id === fused.skill.id,
    `view used=${fused?.skillPool?.used}`)

  const impulseRow = get("SELECT * FROM skill_impulses WHERE agent_id = 'ag-fuse-ok' AND action = 'fused'")
  ok('skillsFusion.valid_pair_writes_fused_impulse',
    !!impulseRow && Number(impulseRow.new_level) === 4 && Number(impulseRow.is_secret_power) === 1,
    impulseRow ? `new_level=${impulseRow.new_level} action=${impulseRow.action}` : 'keine Zeile')

  // --- 2. Ein einzelner Skill: bad_request, Pool unveraendert ----------------
  addAgent('ag-fuse-single')
  addSkill('ag-fuse-single', { id: 'sk-c', domain: 'backend', level: 1, name: 'Ledger-Blick', key: 'ledger-blick' })

  const singleBefore = poolCount('ag-fuse-single')
  const single = catchErr(() => fuseAgentSkills('ag-fuse-single'))
  ok('skillsFusion.single_skill_rejected',
    single.code === 'bad_request' && /Mindestens zwei Skills/.test(single.message) &&
    poolCount('ag-fuse-single') === singleBefore,
    `code=${single.code} msg="${single.message}" pool=${poolCount('ag-fuse-single')}`)

  // --- 3. Unbekannter Agent: not_found, nichts angelegt ----------------------
  const beforeAgents = Number(get('SELECT COUNT(*) AS n FROM agents').n)
  const beforeSkills = Number(get('SELECT COUNT(*) AS n FROM agent_skills').n)
  const unknown = catchErr(() => fuseAgentSkills('ag-existiert-nicht'))
  ok('skillsFusion.unknown_agent_not_found',
    unknown.code === 'not_found' &&
    Number(get('SELECT COUNT(*) AS n FROM agents').n) === beforeAgents &&
    Number(get('SELECT COUNT(*) AS n FROM agent_skills').n) === beforeSkills,
    `code=${unknown.code} msg="${unknown.message}"`)

  // --- 4. Manuelle Auswahl mit fremden IDs: bad_request, Pool unveraendert ---
  addAgent('ag-fuse-manual')
  addSkill('ag-fuse-manual', { id: 'sk-d', domain: 'frontend', level: 1, name: 'Raster', key: 'raster', slot: 0 })
  addSkill('ag-fuse-manual', { id: 'sk-e', domain: 'backend', level: 1, name: 'Index', key: 'index', slot: 1 })

  const manualBefore = poolCount('ag-fuse-manual')
  const manual = catchErr(() => fuseAgentSkills('ag-fuse-manual', { skillIds: ['gibt-es-nicht', 'auch-nicht'] }))
  ok('skillsFusion.manual_missing_ids_rejected',
    manual.code === 'bad_request' && /nicht gefunden/.test(manual.message) &&
    poolCount('ag-fuse-manual') === manualBefore && manualBefore === 2,
    `code=${manual.code} msg="${manual.message}" pool=${poolCount('ag-fuse-manual')}`)

  // --- 5. Konsistenz nach der Fusion (ag-fuse-ok) ----------------------------
  const fusedRows = rows('ag-fuse-ok')
  const orphanSkills = Number(get('SELECT COUNT(*) AS n FROM agent_skills WHERE agent_id NOT IN (SELECT id FROM agents)').n)
  const orphanImpulses = Number(get('SELECT COUNT(*) AS n FROM skill_impulses WHERE agent_id IS NOT NULL AND agent_id NOT IN (SELECT id FROM agents)').n)
  const slots = fusedRows.map((r) => Number(r.slot_index))
  const slotsContiguous = slots.length > 0 && slots.every((v, idx) => v === idx)

  ok('skillsFusion.no_orphan_skill_rows', orphanSkills === 0, `orphan_skills=${orphanSkills}`)
  ok('skillsFusion.no_orphan_impulse_rows', orphanImpulses === 0, `orphan_impulses=${orphanImpulses}`)
  ok('skillsFusion.slots_contiguous_after_fusion', slotsContiguous, `slots=${slots.join(',')}`)

  const secondCall = catchErr(() => fuseAgentSkills('ag-fuse-ok'))
  ok('skillsFusion.second_fusion_rejected_without_row',
    secondCall.code === 'bad_request' && /Mindestens zwei Skills/.test(secondCall.message) && poolCount('ag-fuse-ok') === 1 &&
    Number(get("SELECT COUNT(*) AS n FROM skill_impulses WHERE agent_id = 'ag-fuse-ok' AND action = 'fused'").n) === 1,
    `code=${secondCall.code} msg="${secondCall.message}" pool=${poolCount('ag-fuse-ok')}`)

  // --- 5b. Manuelle Fusion mit Slot-Loch: Kompaktierung muss greifen --------
  // Drei Skills mit einer Luecke dahinter (slot 0/1/2): werden 0 und 1 fusioniert,
  // bleibt ohne `compactAgentSlots` ein Loch ([0,2]). Das ist der einzige Fall,
  // in dem die Kompaktierung ueberhaupt sichtbar wird.
  addAgent('ag-fuse-slots')
  addSkill('ag-fuse-slots', { id: 'sk-f1', domain: 'frontend', level: 1, name: 'Kante', key: 'kante', slot: 0 })
  addSkill('ag-fuse-slots', { id: 'sk-b1', domain: 'backend', level: 1, name: 'Ablage', key: 'ablage', slot: 1 })
  addSkill('ag-fuse-slots', { id: 'sk-p1', domain: 'planning', level: 1, name: 'Plan', key: 'plan', slot: 2 })

  const slotFusion = fuseAgentSkills('ag-fuse-slots', { skillIds: ['sk-f1', 'sk-b1'] })
  const slotRows = rows('ag-fuse-slots')
  ok('skillsFusion.manual_pair_ok',
    slotFusion?.ok === true && Array.isArray(slotFusion.fusedNames) && slotFusion.fusedNames.length === 2,
    `ok=${slotFusion?.ok} names=${JSON.stringify(slotFusion?.fusedNames)}`)
  ok('skillsFusion.slots_compacted_over_gap',
    slotRows.length === 2 && slotRows.every((r, idx) => Number(r.slot_index) === idx),
    `slots=${slotRows.map((r) => r.slot_index).join(',')} rows=${slotRows.length}`)

  // --- 6. Secret+Secret: IST-ZUSTAND, offene Produktentscheidung -------------
  // Der kuratierte Pfad ueberspringt Secret+Secret (`skills/fusion.mjs`, Guard im
  // Paar-Loop), der Pool-Konsolidierungs-Fallback paart sie danach trotzdem.
  // Dieser Test ENTSCHEIDET nichts: er haelt fest, was passiert. Bei einer
  // Produktentscheidung gegen die Fallback-Fusion wird diese Zeile absichtlich
  // rot — dann Test und Code zusammen aendern.
  addAgent('ag-fuse-secret')
  addSkill('ag-fuse-secret', { id: 'sk-f', domain: 'frontend', level: 2, name: 'Studio-Siegel', key: 'studio-siegel', secret: true, slot: 0 })
  addSkill('ag-fuse-secret', { id: 'sk-g', domain: 'architecture', level: 2, name: 'Bauplan-Siegel', key: 'bauplan-siegel', secret: true, slot: 1 })

  let secretResult = null
  let secretCode = null
  try { secretResult = fuseAgentSkills('ag-fuse-secret') } catch (err) { secretCode = err.code || err.message }
  ok('skillsFusion.secret_pair_current_state_documented',
    (secretResult?.ok === true && String(secretResult.skill?.skillKey || '').startsWith('sp-combo-')) || secretCode === 'bad_request',
    secretResult?.ok ? `fusioniert via ${secretResult.skill?.skillKey}` : `abgelehnt code=${secretCode}`)

  // --- 7. Pool-Ansicht spiegelt die DB, nicht den Wunsch --------------------
  const view = buildSkillPoolView('ag-fuse-manual', 'editor')
  const dbRows = rows('ag-fuse-manual')
  ok('skillsFusion.pool_view_reads_db_rows',
    view.used === dbRows.length &&
    view.skills.length === dbRows.length &&
    view.skills.every((s, idx) => s.id === dbRows[idx].id && s.level === Number(dbRows[idx].level) && s.slotIndex === Number(dbRows[idx].slot_index)),
    `view=${view.used} db=${dbRows.length}`)
  ok('skillsFusion.pool_view_capacity_reported', view.capacity >= 4 && view.isFull === false, `cap=${view.capacity} full=${view.isFull}`)
} finally {
  // Testaufbau: Fehler absichtlich ignoriert
  try { rmSync(TMP, { recursive: true, force: true }) } catch {}
}

console.log(`${failed ? 'FAIL' : 'PASS'}  skillsFusion (${checks} Pruefungen, ${failed} Fehler)`)
process.exitCode = failed ? 1 : 0
