#!/usr/bin/env node
// Gepaarter A/B-Lauf durch die echte lokale Runtime. Jeder Messpunkt startet
// einen frischen Daemon mit identischem Seed-Kontext und anderem Config-Profil.
// Jeder Lauf wird in history.json und calibration.jsonl festgehalten.
import { createHash } from 'node:crypto'
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { config } from './lib/store.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SETTINGS = config.optimization.measurement
const args = process.argv.slice(2)
const value = (name, fallback) => {
  const index = args.indexOf(name)
  return index >= 0 ? args[index + 1] : fallback
}
const RUNS = Math.max(1, Number(value('--runs', SETTINGS.runs)) || SETTINGS.runs)
const BASELINE = value('--baseline', 'baseline')
const CANDIDATE = value('--candidate', 'candidate')
const PROVIDER = value('--provider', SETTINGS.provider)
const MODEL = value('--model', SETTINGS.model)
const TIMEOUT = Number(value('--timeout', String(SETTINGS.timeoutMs))) || SETTINGS.timeoutMs
const OUT_DIR = path.resolve(ROOT, value('--out', SETTINGS.outputDir))
const HISTORY_PATH = path.join(OUT_DIR, 'history.json')
const CALIBRATION_PATH = path.join(OUT_DIR, 'calibration.jsonl')
const CONFIG_PATH = config.optimizationConfigFile
const CONFIG_BUNDLE = JSON.parse(readFileSync(CONFIG_PATH, 'utf8'))
const PROFILES = CONFIG_BUNDLE.optimization?.profiles || {}
const PROFILE_CONFIGS = {
  [BASELINE]: PROFILES[BASELINE],
  [CANDIDATE]: PROFILES[CANDIDATE],
}
if (!PROFILE_CONFIGS[BASELINE] || !PROFILE_CONFIGS[CANDIDATE]) {
  throw new Error('Benchmark-Profile fehlen in factory/config.json')
}
const PROFILE_HASHES = Object.fromEntries(Object.entries(PROFILE_CONFIGS).map(([name, profile]) => [
  name, createHash('sha256').update(JSON.stringify(profile)).digest('hex'),
]))
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function median(values) {
  const sorted = values.filter((value)=>value!==null&&value!==undefined&&Number.isFinite(Number(value))).map(Number).sort((a,b)=>a-b)
  if (!sorted.length) return null
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}
function mean(values) {
  const clean = values.filter((value)=>value!==null&&value!==undefined&&Number.isFinite(Number(value))).map(Number)
  return clean.length ? clean.reduce((sum,x)=>sum+x,0)/clean.length : null
}
function profileSummary(rows) {
  return {
    runs: rows.length,
    qualityPasses: rows.filter((row)=>row.qualityPass).length,
    qualityRate: rows.length ? rows.filter((row)=>row.qualityPass).length / rows.length : 0,
    medianTokens: median(rows.map((row)=>row.tokens)),
    medianPromptTokens: median(rows.map((row)=>row.promptTokens)),
    medianCompletionTokens: median(rows.map((row)=>row.completionTokens)),
    medianPromptBytes: median(rows.map((row)=>row.promptBytes)),
    medianMs: median(rows.map((row)=>row.ms)),
    meanCalls: mean(rows.map((row)=>row.calls)),
    meanProviderCallPicks: mean(rows.map((row)=>row.providerCallPicks)),
    failedRuns: rows.filter((row)=>!row.qualityPass).length,
  }
}
function readHistory() {
  try {
    const value = JSON.parse(readFileSync(HISTORY_PATH,'utf8'))
    return { runs: Array.isArray(value.runs) ? value.runs : [] }
  } catch {
    return { runs: [] }
  }
}
function direction(current, previous, epsilon) {
  if (!Number.isFinite(current) || !Number.isFinite(previous)) return 'nicht_messbar'
  if (current > previous + epsilon) return 'steigend'
  if (current < previous - epsilon) return 'sinkend'
  return 'stabil'
}
function flatten(value, prefix = '', result = {}) {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    for (const [key, nested] of Object.entries(value)) flatten(nested, prefix ? prefix + '.' + key : key, result)
  } else {
    result[prefix] = value
  }
  return result
}
function changedParameters(previous, current) {
  if (!previous) return []
  const before = flatten(previous)
  const after = flatten(current)
  return [...new Set([...Object.keys(before),...Object.keys(after)])]
    .filter((key)=>JSON.stringify(before[key])!==JSON.stringify(after[key]))
    .map((key)=>({key,previous:before[key]??null,current:after[key]??null}))
}
async function runOne(profile, repetition) {
  const runName = profile + '-' + String(repetition).padStart(2,'0')
  const child = spawn(process.execPath, [
    path.join(ROOT,'factory','benchmark-live.mjs'),
    '--run',runName,'--provider',PROVIDER,'--model',MODEL,'--timeout',String(TIMEOUT),
  ], {
    cwd:ROOT,
    env:{...process.env,FACTORY_OPTIMIZATION_PROFILE:profile},
    stdio:['ignore','pipe','pipe'],
  })
  let stdout='',stderr=''
  child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8')
  child.stdout.on('data',(chunk)=>{stdout+=chunk})
  child.stderr.on('data',(chunk)=>{stderr+=chunk})
  const code = await new Promise((resolve) => {
    let settled = false
    const finish = (value) => {
      if (settled) return
      settled = true
      resolve(Number.isInteger(value) ? value : 1)
    }
    child.once('error', (error) => { stderr += String(error?.message || error); finish(127) })
    child.once('close', finish)
  })
  const lines=stdout.trim().split(/\r?\n/)
  let result=null
  // Aufraeumen: Logzeilen vor dem Ergebnis sind kein JSON. Der letzte
  // parsebare Treffer zaehlt; der Rest ist Ausgabe des Benchmarks.
  for(let i=lines.length-1;i>=0;i-=1){try{result=JSON.parse(lines[i]);break}catch{}}
  if(!result) {
    return {
      run: runName, profile, repetition, processExit: code,
      qualityPass: false, state: 'benchmark_process_failed',
      error: 'Benchmark-Prozess lieferte kein Ergebnis-JSON',
      stderrTail: stderr.slice(-500),
      tokens: null, promptTokens: null, completionTokens: null, promptBytes: null,
      calls: null, providerCallPicks: null, ms: null,
    }
  }
  return {...result,profile,repetition,processExit:code,stderrTail:stderr.slice(-500)}
}

const startedAt=new Date().toISOString()
const runId='runtime-'+startedAt.replace(/[:.]/g,'-')
const history=readHistory()
const previous=history.runs.filter((entry)=>entry.provider===PROVIDER&&entry.model===MODEL).at(-1) || null
const rows={[BASELINE]:[],[CANDIDATE]:[]}
for(let repetition=1;repetition<=RUNS;repetition+=1){
  const order=repetition%2?[BASELINE,CANDIDATE]:[CANDIDATE,BASELINE]
  for(const profile of order){
    const result=await runOne(profile,repetition)
    rows[profile].push(result)
    console.log(result.qualityPass?'PASS  '+profile+' #'+repetition:'FAIL  '+profile+' #'+repetition
      +' state='+ (result.state||'?')+' exit='+(result.exit??'?')+' tokens='+(result.tokens??'?')
      +' (in='+(result.promptTokens??'?')+' out='+(result.completionTokens??'?')+')'
      +' calls='+(result.providerCallPicks??'?')+' ms='+(result.ms??'?'))
    if(result.err) console.error('       '+profile+': '+String(result.err).slice(0,240))
  }
}
const baseline=profileSummary(rows[BASELINE])
const candidate=profileSummary(rows[CANDIDATE])
const tokenReduction=baseline.medianTokens>0&&candidate.medianTokens!==null?(baseline.medianTokens-candidate.medianTokens)/baseline.medianTokens:null
const promptReduction=baseline.medianPromptTokens>0&&candidate.medianPromptTokens!==null?(baseline.medianPromptTokens-candidate.medianPromptTokens)/baseline.medianPromptTokens:null
const qualityNoRegression=candidate.qualityRate>=baseline.qualityRate
const resourcesImproved=tokenReduction!==null&&tokenReduction>0
const verdict=qualityNoRegression&&resourcesImproved?'candidate-vorteilhaft':!qualityNoRegression?'candidate-zurueckweisen-qualitaetsverlust':'kein-belegter-vorteil'
const minPromotionRuns=Math.max(1,Number(SETTINGS.minPromotionRuns)||3)
const epsilon=Number(SETTINGS.trendEpsilon)
const nextStepPct=Math.round(Number(SETTINGS.nextStepDownRatio)*100)
const rollbackStepPct=Math.round(Number(SETTINGS.rollbackStepUpRatio)*100)
const tokenTrend=previous?direction(tokenReduction,previous.deltas?.tokenReduction,epsilon):'neue_reihe'
const qualityTrend=previous?direction(candidate.qualityRate,previous.profiles?.[CANDIDATE]?.qualityRate,epsilon):'neue_reihe'
const promotionAllowed=verdict==='candidate-vorteilhaft'
  && RUNS>=minPromotionRuns
  && candidate.failedRuns===0
  && baseline.failedRuns===0
  && qualityTrend!=='sinkend'
const previousCandidate=previous?.profileSnapshots?.[CANDIDATE]||null
const parameterChanges=changedParameters(previousCandidate,PROFILE_CONFIGS[CANDIDATE])
let calibration
if(!qualityNoRegression||candidate.failedRuns>0||baseline.failedRuns>0){
  calibration={
    decision:'zurueckweisen',
    reason:'Qualitaet faellt oder mindestens ein Kandidatenlauf scheitert.',
    nextAdjustment:'Kandidatenprofil nicht aktivieren. Letzte Aenderung zuruecknehmen und nur den betroffenen Kontext-/Kompressionshebel einzeln erneut pruefen.',
  }
}else if(qualityTrend==='sinkend'){
  calibration={
    decision:'qualitaetstrend_warnung',
    reason:'Die Kandidatenqualitaet sinkt gegenueber dem letzten Lauf, auch wenn sie noch nicht unter Baseline liegt.',
    nextAdjustment:'Keine weitere Verengung. Session-Kontextbudget um ' + rollbackStepPct + ' % erhoehen und denselben A/B-Lauf erneut messen.',
  }
}else if(!resourcesImproved){
  calibration={
    decision:'kein_ressourcenvorteil',
    reason:'Der Kandidat reduziert die gemeldeten Gesamt-Tokens nicht.',
    nextAdjustment:'Keine Promotion. Session-Kontextbudget um ' + rollbackStepPct + ' % erhoehen oder die letzte Kompressionsaenderung zuruecknehmen; danach denselben A/B-Lauf wiederholen.',
  }
}else if(tokenTrend==='sinkend'){
  calibration={
    decision:'trend_umkehren',
    reason:'Tokenersparnis gegenueber dem vorherigen Benchmark ist gesunken.',
    nextAdjustment:'Letzte Kandidatenanpassung isoliert zuruecknehmen. Falls die Qualitaet stabil bleibt, den zuletzt gesenkten Kontextwert um ' + rollbackStepPct + ' % anheben.',
  }
}else if(tokenTrend==='steigend'){
  calibration={
    decision:'vorsichtig_fortsetzen',
    reason:'Tokenersparnis steigt bei nicht sinkender Qualitaet.',
    nextAdjustment:'Kandidat unveraendert behalten und in der naechsten Iteration genau einen Kontextwert um ' + nextStepPct + ' % senken. Erst danach erneut paarweise messen.',
  }
}else{
  calibration={
    decision:'stabilisieren',
    reason:'Der Vorteil ist positiv, aber gegenueber dem Vorlauf nicht weiter gestiegen oder es gibt noch keinen Vorlauf.',
    nextAdjustment:'Kandidat nicht weiter verengen. Wiederholungen auf mindestens ' + minPromotionRuns + ' halten und dieselbe Profilrevision erneut messen.',
  }
}
const report={
  runId,startedAt,finishedAt:new Date().toISOString(),provider:PROVIDER,model:MODEL,repetitionsPerProfile:RUNS,
  profiles:{[BASELINE]:baseline,[CANDIDATE]:candidate},
  profileHashes:PROFILE_HASHES,
  profileSnapshots:PROFILE_CONFIGS,
  deltas:{tokenReduction,promptTokenReduction:promptReduction,qualityRate:candidate.qualityRate-baseline.qualityRate},
  trends:{tokenSavings:tokenTrend,quality:qualityTrend,comparedWithRun:previous?.runId||null},
  changedParameters:parameterChanges,
  calibration,
  verdict,
  promotionAllowed,
  previousRunId:previous?.runId||null,
  runs:rows,
}
mkdirSync(OUT_DIR,{recursive:true})
const jsonPath=path.join(OUT_DIR,runId+'.json')
const mdPath=path.join(OUT_DIR,runId+'.md')
const pct=(x)=>x===null?'n/a':(x*100).toFixed(1)+' %'
const changes=parameterChanges.length
  ? parameterChanges.map((entry)=>'- `'+entry.key+'`: `'+JSON.stringify(entry.previous)+'` → `'+JSON.stringify(entry.current)+'`')
  : ['- Keine Profilparameter gegen den letzten Lauf geaendert.']
const md=[
  '# Runtime-Konfigurationsbenchmark '+runId,'',
  'Zeit: '+report.finishedAt+' · Provider: `'+PROVIDER+'` · Modell: `'+MODEL+'` · Wiederholungen je Profil: '+RUNS,'',
  '| Profil | Qualitäts-Pässe | Median Tokens gesamt | Median Input-Tokens | Median Output-Tokens | Median ms | Calls im Mittel |',
  '| --- | ---: | ---: | ---: | ---: | ---: | ---: |',
  ...[BASELINE,CANDIDATE].map((name)=>{const entry=report.profiles[name];return '| '+name+' | '+entry.qualityPasses+'/'+entry.runs+' | '+(entry.medianTokens??'n/a')+' | '+(entry.medianPromptTokens??'n/a')+' | '+(entry.medianCompletionTokens??'n/a')+' | '+(entry.medianMs??'n/a')+' | '+(entry.meanProviderCallPicks??'n/a')+' |'}),
  '',
  'Token-Reduktion: **'+pct(tokenReduction)+'** · Input-Token-Reduktion: **'+pct(promptReduction)+'** · Qualitätsdelta: **'+pct(report.deltas.qualityRate)+'**',
  'Trend Tokensparen: **'+tokenTrend+'** · Trend Qualität: **'+qualityTrend+'** · Vorlauf: '+(previous?.runId||'keiner'),'',
  '## Kalibrierungsprotokoll','',
  'Entscheidung: **'+calibration.decision+'**',
  'Grund: '+calibration.reason,
  'Nächster Schritt: '+calibration.nextAdjustment,'',
  '## Profiländerungen seit dem vorherigen Lauf','',
  ...changes,'',
  'Profilwechsel freigegeben: **'+(promotionAllowed?'ja':'nein')+'**',
  'Freigabe erfordert einen positiven Tokenvorteil, kein Qualitätsdelta nach unten,',
  'null fehlgeschlagene Läufe, kein sinkender Qualitätstrend und mindestens '+minPromotionRuns+' Wiederholungen pro Profil.','',
  'Ein Qualitäts-Pass verlangt terminalen Erfolg, Exit 0, Team-Lead-Contract,',
  'Datei-Evidenz, erhaltenen Session-Sentinel, genau einen read_job_result-Aufruf,',
  'drei read_file-Aufrufe, keine Delegation, gemeldete Usage und den Call-Deckel.','',
  'Live-Rohdaten mit Prompt-Bytes, Stage-Events, Werkzeugfolge und Contract',
  'liegen im JSON. Mock- und Stub-Läufe sind kein Live-Nachweis.','',
].join('\n')
writeFileSync(jsonPath,JSON.stringify(report,null,2)+'\n','utf8')
writeFileSync(mdPath,md,'utf8')
history.runs.push({
  runId,finishedAt:report.finishedAt,provider:PROVIDER,model:MODEL,
  profiles:report.profiles,profileHashes:PROFILE_HASHES,
  profileSnapshots:PROFILE_CONFIGS,deltas:report.deltas,
  trends:report.trends,calibration,verdict,promotionAllowed,
})
history.runs=history.runs.slice(-Math.max(1,Number(SETTINGS.historyLimit)||50))
writeFileSync(HISTORY_PATH,JSON.stringify(history,null,2)+'\n','utf8')
appendFileSync(CALIBRATION_PATH,JSON.stringify({
  runId,at:report.finishedAt,provider:PROVIDER,model:MODEL,
  profileHashes:PROFILE_HASHES,changedParameters:parameterChanges,
  trends:report.trends,metrics:report.deltas,calibration,promotionAllowed,
})+'\n','utf8')
console.log('BENCH  '+runId+' — '+verdict+' — Trend '+tokenTrend)
console.log('REPORT '+path.relative(ROOT,mdPath))
console.log('JSON   '+path.relative(ROOT,jsonPath))
console.log('HISTORY '+path.relative(ROOT,HISTORY_PATH))
console.log('CALIBRATION '+path.relative(ROOT,CALIBRATION_PATH))
if(!promotionAllowed) process.exitCode=1
