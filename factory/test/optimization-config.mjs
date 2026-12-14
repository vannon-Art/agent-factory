// Prueft, dass alle Runtime-Tuning-Hebel aus dem ausgewaehlten Config-Profil kommen.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { config } from '../lib/store.mjs'
import { COMPRESSION_LEVELS, DEFAULT_SESSION_BUDGET, MAX_DIGEST_CHARS } from '../lib/compression/levels.mjs'
import { DEFAULT_BUDGET, MAX_NOTE_BYTES, MAX_DIGEST_BYTES, ARCHIVE_RETENTION_DAYS } from '../lib/session/model.mjs'
import { ATOMIZER_MAX_STEPS, ATOMIZER_MIN_BUDGET, ATOMIZER_MAX_GOAL_CHARS } from '../lib/atomizer/config.mjs'
import { NOTE_WEIGHTS, NOTE_HALF_LIFE_MS, PROMPT_TIERS } from '../lib/weighting.mjs'

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..','..')
const active=config.optimization
assert.ok(config.optimizationProfile in JSON.parse(readFileSync(path.join(ROOT,'factory','config.json'),'utf8')).optimization.profiles)
assert.equal(DEFAULT_SESSION_BUDGET,active.context.sessionBudgetBytes)
assert.equal(DEFAULT_BUDGET,active.context.sessionBudgetBytes)
assert.equal(MAX_NOTE_BYTES,active.context.sessionNoteMaxBytes)
assert.equal(MAX_DIGEST_BYTES,active.context.sessionDigestMaxBytes)
assert.equal(ARCHIVE_RETENTION_DAYS,active.context.archiveRetentionDays)
assert.equal(MAX_DIGEST_CHARS,active.compression.maxDigestChars)
assert.deepEqual(COMPRESSION_LEVELS,active.compression.levels)
assert.equal(ATOMIZER_MAX_STEPS,active.atomizer.maxSteps)
assert.equal(ATOMIZER_MIN_BUDGET,active.atomizer.minBudget)
assert.equal(ATOMIZER_MAX_GOAL_CHARS,active.atomizer.maxGoalChars)
assert.deepEqual(NOTE_WEIGHTS,active.scoring.noteWeights)
assert.equal(NOTE_HALF_LIFE_MS,active.scoring.noteHalfLifeMs)
assert.deepEqual(PROMPT_TIERS.map(t=>[t.id,t.share]),Object.entries(active.prompt.tierShares))

const childCode=`
  import {config} from ${JSON.stringify(new URL('../lib/store.mjs',import.meta.url).href)}
  console.log(JSON.stringify({profile:config.optimizationProfile,promptBudget:config.optimization.prompt.budgetTokens,contextMaxBytes:config.optimization.context.maxBytes,sessionBudgetBytes:config.optimization.context.sessionBudgetBytes,sessionContextBytes:config.optimization.context.sessionContextBytes,digestMaxBytes:config.optimization.context.sessionDigestMaxBytes,digestChars:config.optimization.compression.maxDigestChars,agentCompression:config.optimization.compression.levels.agent,turnCompression:config.optimization.compression.levels.turn,sessionCompression:config.optimization.compression.levels.session,noteWeights:config.optimization.scoring.noteWeights,noteHalfLifeMs:config.optimization.scoring.noteHalfLifeMs,atomizer:config.optimization.atomizer,maxProviderCalls:config.optimization.measurement.maxProviderCalls,maxTokens:config.optimization.measurement.maxTokens,runtimeMaxOutputTokens:config.optimization.measurement.runtimeMaxOutputTokens,requestTimeoutMs:config.optimization.measurement.requestTimeoutMs,minPromotionRuns:config.optimization.measurement.minPromotionRuns,trendEpsilon:config.optimization.measurement.trendEpsilon}))
`
const child=spawnSync(process.execPath,['--input-type=module','-e',childCode],{cwd:ROOT,encoding:'utf8',env:{...process.env,FACTORY_OPTIMIZATION_PROFILE:'candidate'}})
assert.equal(child.status,0,child.stderr||child.stdout)
const selected=JSON.parse(child.stdout.trim())
const source=JSON.parse(readFileSync(path.join(ROOT,'factory','config.json'),'utf8'))
const expected=source.optimization.profiles.candidate
const baseline=source.optimization.profiles.baseline
const { sessionContextBytes: candidateDigestBytes, ...candidateContextRest } = expected.context
const { sessionContextBytes: baselineDigestBytes, ...baselineContextRest } = baseline.context
assert.deepEqual(expected.prompt,baseline.prompt)
assert.deepEqual(candidateContextRest,baselineContextRest)
assert.deepEqual(expected.compression,baseline.compression)
assert.deepEqual(expected.atomizer,baseline.atomizer)
assert.deepEqual(expected.scoring,baseline.scoring)
assert.deepEqual(expected.measurement,baseline.measurement)
assert.ok(candidateDigestBytes<baselineDigestBytes)
assert.equal(selected.profile,'candidate')
assert.equal(selected.promptBudget,expected.prompt.budgetTokens)
assert.equal(selected.sessionContextBytes,expected.context.sessionContextBytes)
assert.equal(selected.digestMaxBytes,expected.context.sessionDigestMaxBytes)
assert.equal(selected.contextMaxBytes,source.optimization.profiles.baseline.context.maxBytes)
assert.equal(selected.sessionBudgetBytes,source.optimization.profiles.baseline.context.sessionBudgetBytes)
assert.equal(selected.digestMaxBytes,source.optimization.profiles.baseline.context.sessionDigestMaxBytes)
assert.equal(selected.promptBudget,source.optimization.profiles.baseline.prompt.budgetTokens)
assert.equal(selected.digestChars,source.optimization.profiles.baseline.compression.maxDigestChars)
assert.deepEqual(selected.agentCompression,source.optimization.profiles.baseline.compression.levels.agent)
assert.deepEqual(selected.turnCompression,source.optimization.profiles.baseline.compression.levels.turn)
assert.deepEqual(selected.sessionCompression,source.optimization.profiles.baseline.compression.levels.session)
assert.deepEqual(selected.noteWeights,source.optimization.profiles.baseline.scoring.noteWeights)
assert.equal(selected.noteHalfLifeMs,source.optimization.profiles.baseline.scoring.noteHalfLifeMs)
assert.deepEqual(selected.atomizer,source.optimization.profiles.baseline.atomizer)
assert.equal(selected.maxProviderCalls,expected.measurement.maxProviderCalls)
assert.equal(selected.maxTokens,expected.measurement.maxTokens)
assert.equal(selected.runtimeMaxOutputTokens,expected.measurement.runtimeMaxOutputTokens)
assert.equal(selected.requestTimeoutMs,expected.measurement.requestTimeoutMs)
assert.equal(selected.minPromotionRuns,expected.measurement.minPromotionRuns)
assert.equal(selected.trendEpsilon,expected.measurement.trendEpsilon)
assert.ok(selected.sessionContextBytes<source.optimization.profiles.baseline.context.sessionContextBytes)
for (const entry of ['factory/benchmark-live.mjs','factory/benchmark-runtime.mjs']) {
  const checked=spawnSync(process.execPath,['--check',entry],{cwd:ROOT,encoding:'utf8'})
  assert.equal(checked.status,0,checked.stderr||checked.stdout)
}
console.log('PASS  optimization-config — Profile, Prompt, Kontext, Compression, Atomizer und Scoring sind config-gebunden')
