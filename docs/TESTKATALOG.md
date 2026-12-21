# Testkatalog

Automatisch erzeugt durch `node devtools/catalog/catalog-gate.mjs --write`.
Nicht von Hand bearbeiten; das Gate prueft Bytegleichheit.

## Summen

- Testdateien: 163
- Faelle: 1355
- Pflichtfaelle: 1326
- Mutationsmanifeste: 73
- Mutanten: 1088
- Mutations-Scopes: 140
- Produktdateien: 217 (erreichbar: 148, ausgenommen: 69)
- Produktzeilen: 27529; Werkzeug-/Testdateien: 210 mit 36719 Zeilen; Legacy-Ausnahmen: 0

## Testdateien

| Datei | Tier | Faelle | Pflichtfaelle |
|---|---|---|---|
| api/api.test.mjs | fast | 14 | 14 |
| api/apply-target.test.mjs | fast | 6 | 6 |
| api/auth.test.mjs | fast | 12 | 12 |
| api/contracts.test.mjs | fast | 3 | 3 |
| api/daemon-ticker.test.mjs | fast | 3 | 3 |
| api/effort.test.mjs | fast | 5 | 5 |
| api/evolution.test.mjs | fast | 7 | 7 |
| api/explorer.test.mjs | fast | 3 | 3 |
| api/github.test.mjs | fast | 8 | 8 |
| api/graph.test.mjs | fast | 5 | 5 |
| api/hub.test.mjs | fast | 4 | 4 |
| api/integration.test.mjs | hard | 7 | 7 |
| api/missions.test.mjs | hard | 9 | 9 |
| api/pool.test.mjs | fast | 4 | 4 |
| api/request-guard.test.mjs | fast | 6 | 6 |
| api/snapshot-retry.test.mjs | fast | 1 | 1 |
| api/sse.test.mjs | fast | 7 | 7 |
| api/threads-archive.test.mjs | fast | 2 | 2 |
| api/threads-hardening.test.mjs | hard | 7 | 7 |
| api/threads.test.mjs | hard | 6 | 6 |
| api/workspace-open.test.mjs | fast | 5 | 5 |
| api/workspaces-managed.test.mjs | hard | 5 | 5 |
| api/workspaces.test.mjs | hard | 9 | 9 |
| cli/apply-fresh-home.test.mjs | fast | 1 | 1 |
| cli/mission.test.mjs | hard | 9 | 9 |
| core/config.test.mjs | fast | 13 | 13 |
| core/contract-delegation.test.mjs | fast | 4 | 4 |
| core/contract.test.mjs | fast | 22 | 20 |
| core/events.test.mjs | fast | 13 | 13 |
| core/factory-home.test.mjs | fast | 7 | 7 |
| core/graph.test.mjs | fast | 7 | 7 |
| core/keys.test.mjs | fast | 25 | 25 |
| core/paths.test.mjs | fast | 10 | 10 |
| core/projection.test.mjs | fast | 6 | 6 |
| core/status.test.mjs | fast | 12 | 10 |
| delivery/apply.test.mjs | fast | 12 | 7 |
| delivery/deliverable.test.mjs | fast | 10 | 6 |
| delivery/fs-apply.test.mjs | fast | 6 | 6 |
| delivery/report.test.mjs | fast | 16 | 11 |
| delivery/udiff.test.mjs | fast | 12 | 6 |
| devtools/affected-tests.test.mjs | fast | 7 | 7 |
| devtools/doku-zahlen.test.mjs | fast | 9 | 9 |
| devtools/failure-index.test.mjs | fast | 5 | 5 |
| devtools/gates.test.mjs | fast | 24 | 24 |
| devtools/message-gate.test.mjs | fast | 18 | 18 |
| devtools/migration-register.test.mjs | hard | 23 | 23 |
| devtools/mutation-gate.test.mjs | hard | 21 | 21 |
| devtools/test-cache.test.mjs | fast | 12 | 12 |
| devtools/test-catalog.test.mjs | hard | 8 | 8 |
| events/log.test.mjs | fast | 9 | 9 |
| evolution/dedupe.test.mjs | fast | 5 | 5 |
| evolution/history.test.mjs | fast | 4 | 4 |
| evolution/prompt-budget.test.mjs | fast | 4 | 4 |
| evolution/prompts.test.mjs | fast | 11 | 11 |
| evolution/versions.test.mjs | fast | 7 | 7 |
| meta/runner.test.mjs | hard | 26 | 26 |
| routing/router.test.mjs | fast | 6 | 6 |
| routing/window.test.mjs | fast | 13 | 13 |
| runtime/apply-target.test.mjs | fast | 4 | 4 |
| runtime/blocker-delegation.test.mjs | fast | 5 | 5 |
| runtime/chat-hardening.test.mjs | hard | 10 | 10 |
| runtime/chat-prior.test.mjs | fast | 1 | 1 |
| runtime/chat.test.mjs | fast | 7 | 7 |
| runtime/contract-compact.test.mjs | fast | 5 | 5 |
| runtime/contract-snapshots.test.mjs | fast | 1 | 1 |
| runtime/contract-truth.test.mjs | fast | 6 | 6 |
| runtime/delegation-hardening.test.mjs | fast | 10 | 10 |
| runtime/delegation-scope.test.mjs | fast | 1 | 1 |
| runtime/effort.test.mjs | fast | 13 | 13 |
| runtime/evidence.test.mjs | fast | 9 | 9 |
| runtime/evolution-store.test.mjs | hard | 13 | 13 |
| runtime/evolution.test.mjs | fast | 12 | 12 |
| runtime/execution-gate.test.mjs | fast | 8 | 8 |
| runtime/failure-delivery.test.mjs | fast | 2 | 2 |
| runtime/heartbeat.test.mjs | fast | 1 | 1 |
| runtime/hub.test.mjs | fast | 6 | 6 |
| runtime/key-failover.test.mjs | fast | 7 | 7 |
| runtime/key-pool.test.mjs | fast | 8 | 8 |
| runtime/llm-client.test.mjs | fast | 19 | 19 |
| runtime/loops.test.mjs | fast | 8 | 8 |
| runtime/mission-retry.test.mjs | fast | 8 | 8 |
| runtime/missions.test.mjs | fast | 13 | 13 |
| runtime/orchestrator.test.mjs | fast | 11 | 11 |
| runtime/phase2-wiring.test.mjs | fast | 6 | 6 |
| runtime/planning-chain.test.mjs | fast | 6 | 5 |
| runtime/provider-models.test.mjs | fast | 5 | 5 |
| runtime/provider-pool.test.mjs | fast | 16 | 16 |
| runtime/providers.test.mjs | fast | 23 | 23 |
| runtime/repair-chat.test.mjs | fast | 3 | 3 |
| runtime/repair-loop.test.mjs | fast | 7 | 7 |
| runtime/repair-review.test.mjs | fast | 5 | 5 |
| runtime/reports.test.mjs | fast | 1 | 1 |
| runtime/reproduction-proof.test.mjs | fast | 4 | 4 |
| runtime/review-independence.test.mjs | fast | 7 | 7 |
| runtime/roles.test.mjs | fast | 10 | 10 |
| runtime/service-workspaces.test.mjs | hard | 11 | 11 |
| runtime/service.test.mjs | hard | 14 | 14 |
| runtime/start-proof.test.mjs | fast | 4 | 4 |
| runtime/store-schema.test.mjs | hard | 7 | 7 |
| runtime/store.test.mjs | hard | 15 | 15 |
| runtime/threads.test.mjs | fast | 7 | 7 |
| runtime/tools.test.mjs | fast | 16 | 16 |
| runtime/turn.test.mjs | fast | 22 | 21 |
| runtime/workspaces-hardening.test.mjs | hard | 4 | 4 |
| runtime/workspaces-managed.test.mjs | hard | 5 | 5 |
| runtime/workspaces.test.mjs | hard | 15 | 15 |
| skills/contract-consistency.test.mjs | fast | 8 | 8 |
| skills/engine.test.mjs | fast | 5 | 5 |
| skills/learned-blocks.test.mjs | fast | 9 | 9 |
| skills/loader.test.mjs | fast | 12 | 12 |
| skills/model.test.mjs | fast | 14 | 14 |
| skills/one-engine.test.mjs | fast | 9 | 9 |
| skills/progression.test.mjs | fast | 14 | 14 |
| skills/run.test.mjs | fast | 12 | 12 |
| skills/select.test.mjs | fast | 10 | 10 |
| ui/api-workspace-args.test.mjs | fast | 1 | 1 |
| ui/api.test.mjs | fast | 18 | 18 |
| ui/assets.test.mjs | fast | 9 | 9 |
| ui/battle.test.mjs | fast | 5 | 5 |
| ui/cast.test.mjs | fast | 4 | 4 |
| ui/chat-followups.test.mjs | fast | 7 | 7 |
| ui/chat-projects.test.mjs | fast | 4 | 4 |
| ui/chat-surface.test.mjs | fast | 3 | 3 |
| ui/chat-trace.test.mjs | fast | 9 | 9 |
| ui/chat.test.mjs | fast | 16 | 16 |
| ui/cleanup.test.mjs | fast | 2 | 2 |
| ui/deck.test.mjs | fast | 5 | 5 |
| ui/diagnosis.test.mjs | fast | 3 | 3 |
| ui/effort.test.mjs | fast | 10 | 10 |
| ui/evolution.test.mjs | fast | 12 | 12 |
| ui/fx-pool.test.mjs | fast | 6 | 6 |
| ui/game-feel.test.mjs | fast | 8 | 8 |
| ui/game-story.test.mjs | fast | 8 | 8 |
| ui/github.test.mjs | fast | 2 | 2 |
| ui/graph.test.mjs | fast | 8 | 8 |
| ui/history.test.mjs | fast | 6 | 6 |
| ui/honest-data.test.mjs | fast | 8 | 8 |
| ui/hub.test.mjs | fast | 5 | 5 |
| ui/inspector.test.mjs | fast | 3 | 3 |
| ui/lage.test.mjs | fast | 2 | 2 |
| ui/layout-buehne.test.mjs | fast | 6 | 6 |
| ui/layout-density.test.mjs | fast | 4 | 1 |
| ui/leitstand.test.mjs | fast | 12 | 12 |
| ui/live-deltas.test.mjs | fast | 1 | 1 |
| ui/missions.test.mjs | fast | 13 | 13 |
| ui/mobile.test.mjs | fast | 7 | 7 |
| ui/pool.test.mjs | fast | 3 | 3 |
| ui/side-rail.test.mjs | fast | 1 | 1 |
| ui/sound-pool.test.mjs | fast | 4 | 4 |
| ui/sse.test.mjs | fast | 7 | 7 |
| ui/stage-context.test.mjs | fast | 8 | 8 |
| ui/stage-cues.test.mjs | fast | 11 | 11 |
| ui/stage-detail.test.mjs | fast | 5 | 5 |
| ui/stage-idle.test.mjs | fast | 9 | 9 |
| ui/stage-motion.test.mjs | fast | 14 | 14 |
| ui/stage-states.test.mjs | fast | 1 | 1 |
| ui/store.test.mjs | fast | 20 | 20 |
| ui/stream-events.test.mjs | fast | 8 | 8 |
| ui/throughput.test.mjs | fast | 1 | 1 |
| ui/trace-polish.test.mjs | fast | 9 | 9 |
| ui/training.test.mjs | fast | 1 | 1 |
| ui/workspace-restore.test.mjs | fast | 3 | 3 |
| ui/workspaces.test.mjs | fast | 14 | 14 |

## Mutationsmanifeste

| Manifest | Mutanten | Scopes | Ziele |
|---|---|---|---|
| api.json | 27 | api, api/auth.test.mjs, api/evolution.test.mjs, api/request-guard.test.mjs | factory/api/auth.mjs, factory/api/evolution.mjs, factory/api/http.mjs, factory/api/request-guard.mjs, factory/api/route-helpers.mjs, factory/api/routes.mjs, factory/api/server.mjs, factory/api/sse.mjs |
| blocker-delegation.json | 6 | runtime/blocker-delegation.test.mjs | factory/runtime/blocker-delegation.mjs |
| cli.json | 8 | cli, cli/apply-fresh-home.test.mjs | factory/cli/mission.mjs |
| core.json | 27 | core, core/events.test.mjs, runtime/contract-compact.test.mjs | factory/contracts/output.json, factory/core/contract.mjs, factory/core/events.mjs, factory/core/paths.mjs, factory/core/status.mjs, factory/runtime/turn-finish.mjs |
| daemon-ticker.json | 3 | api/daemon-ticker.test.mjs | factory/api/daemon-ticker.mjs |
| delivery.json | 15 | delivery | factory/delivery/apply.mjs, factory/delivery/deliverable.mjs, factory/delivery/fs-apply.mjs, factory/delivery/report.mjs, factory/delivery/udiff.mjs |
| devtools.json | 17 | devtools, devtools/message-gate.test.mjs, devtools/mutation-gate.test.mjs | devtools/gates/commit-gate.mjs, devtools/gates/message-gate.mjs, devtools/gates/mutation-gate.mjs, devtools/gates/mutation-scope.mjs, devtools/gates/mutation-shard.mjs |
| effort.json | 20 | api/effort.test.mjs, runtime/effort.test.mjs | factory/api/effort.mjs, factory/api/routes.mjs, factory/runtime/effort.mjs, factory/runtime/loop-guard.mjs, factory/runtime/run-control.mjs, factory/runtime/service.mjs |
| events.json | 7 | events, runtime/heartbeat.test.mjs | factory/core/events.mjs, factory/events/log.mjs |
| evidence-whitelist.json | 2 | runtime/evidence.test.mjs | factory/runtime/evidence.mjs |
| evolution-dedupe.json | 9 | evolution/dedupe.test.mjs | factory/evolution/duplicates.mjs, factory/evolution/parse.mjs, factory/evolution/routine.mjs, factory/runtime/evolution-delete.mjs |
| evolution-history.json | 4 | evolution/history.test.mjs | factory/evolution/history.mjs |
| evolution-prompts.json | 16 | evolution/prompts.test.mjs, skills/learned-blocks.test.mjs | factory/evolution/blocks.mjs, factory/evolution/prompts.mjs, factory/skills/blocks.mjs, factory/skills/index.mjs, factory/skills/loader.mjs, factory/skills/select.mjs |
| evolution-routine.json | 12 | api/evolution.test.mjs, core/events.test.mjs, evolution/versions.test.mjs, runtime/evolution.test.mjs | factory/api/evolution.mjs, factory/core/events.mjs, factory/evolution/evidence.mjs, factory/evolution/parse.mjs, factory/evolution/routine.mjs, factory/evolution/service.mjs, factory/runtime/service.mjs, factory/runtime/turn.mjs |
| evolution-store.json | 10 | runtime/evolution-store.test.mjs | factory/runtime/evolution-store.mjs |
| gaps.json | 27 | core/contract.test.mjs, core/factory-home.test.mjs, runtime/contract-compact.test.mjs, runtime/contract-truth.test.mjs, runtime/delegation-hardening.test.mjs, runtime/evidence.test.mjs, runtime/orchestrator.test.mjs, runtime/providers.test.mjs, runtime/reports.test.mjs, runtime/review-independence.test.mjs, runtime/roles.test.mjs, runtime/workspaces-managed.test.mjs, skills/learned-blocks.test.mjs | factory/core/contract.mjs, factory/core/keys.mjs, factory/core/review-independence.mjs, factory/delivery/report.mjs, factory/evolution/blocks.mjs, factory/keys.example, factory/roles/editor.txt, factory/roles/gate.txt, factory/roles/orchestrator.txt, factory/roles/test-agent.txt, factory/runtime/contract-extract.mjs, factory/runtime/evidence.mjs, factory/runtime/orchestrator.mjs, factory/runtime/providers.mjs, factory/runtime/reports.mjs, factory/runtime/routing.mjs, factory/runtime/turn.mjs, factory/runtime/workspaces.mjs |
| github.json | 10 | api/github.test.mjs, ui/github.test.mjs | factory/api/github.mjs, factory/app/client/github.mjs |
| graph.json | 10 | core/graph.test.mjs | factory/core/graph.mjs |
| hub.json | 17 | api/hub.test.mjs, runtime/hub.test.mjs, ui/hub.test.mjs | factory/api/hub.mjs, factory/app/client/hub.mjs, factory/evolution/hub.mjs, factory/evolution/service.mjs |
| key-pool.json | 11 | runtime/key-failover.test.mjs, runtime/key-pool.test.mjs | factory/evolution/routine.mjs, factory/routing/router.mjs, factory/runtime/routing.mjs, factory/runtime/service.mjs |
| keys.json | 25 | core/config.test.mjs, core/keys.test.mjs | factory/core/config.mjs, factory/core/keys.mjs |
| layout.json | 31 | runtime/llm-client.test.mjs, ui/chat-followups.test.mjs, ui/lage.test.mjs, ui/layout-density.test.mjs, ui/live-deltas.test.mjs, ui/stage-states.test.mjs, ui/throughput.test.mjs | factory/app/GameStage.jsx, factory/app/LageBar.jsx, factory/app/StageClusters.jsx, factory/app/StageDetail.jsx, factory/app/StageGraph.jsx, factory/app/StageStateChips.jsx, factory/app/chat-rail.css, factory/app/client/chat-followups.mjs, factory/app/client/lage.mjs, factory/app/client/live-deltas.mjs, factory/app/client/stage-detail-parts.mjs, factory/app/client/stage-states.mjs, factory/app/client/status-text.mjs, factory/app/client/throughput.mjs, factory/app/evolution.css, factory/app/mobile.css, factory/app/stage-deck.css, factory/app/stage-detail.css, factory/app/theme.css, factory/runtime/llm-client.mjs |
| llm.json | 5 | runtime/llm-client.test.mjs | factory/runtime/llm-client.mjs |
| loops.json | 7 | runtime/loops.test.mjs | factory/runtime/loop-guard.mjs, factory/runtime/service.mjs |
| migration-register.json | 15 | devtools/migration-register.test.mjs | devtools/gates/migration-register-gate.mjs, devtools/migration/build-register.mjs, devtools/migration/register.mjs |
| mission-retry.json | 15 | core/graph.test.mjs, runtime/mission-retry.test.mjs, ui/leitstand.test.mjs | factory/app/client/leitstand.mjs, factory/core/graph.mjs, factory/runtime/errors.mjs, factory/runtime/llm-client.mjs, factory/runtime/mission-retry.mjs, factory/runtime/service.mjs, factory/runtime/turn.mjs |
| missions.json | 20 | api/missions.test.mjs, runtime/missions.test.mjs, runtime/store.test.mjs | factory/api/missions.mjs, factory/api/routes.mjs, factory/runtime/missions.mjs, factory/runtime/store.mjs |
| planning-chain.json | 8 | runtime/planning-chain.test.mjs | factory/runtime/planning-chain.mjs |
| projection.json | 8 | core/projection.test.mjs | factory/core/projection.mjs |
| prompt-budget.json | 3 | evolution/prompt-budget.test.mjs | factory/evolution/prompt-budget.mjs |
| provider-models.json | 8 | runtime/provider-models.test.mjs | factory/providers/index.json |
| repair-loop.json | 16 | runtime/delegation-hardening.test.mjs, runtime/repair-chat.test.mjs, runtime/repair-loop.test.mjs, runtime/repair-review.test.mjs | factory/runtime/chat-service.mjs, factory/runtime/orchestrator.mjs, factory/runtime/repair-plan.mjs, factory/runtime/service.mjs |
| reproduction.json | 11 | runtime/reproduction-proof.test.mjs | factory/core/contract.mjs, factory/runtime/reproduction.mjs, factory/runtime/turn-finish.mjs |
| role-guard.json | 8 | runtime/phase2-wiring.test.mjs | factory/core/roles.mjs, factory/evolution/blocks.mjs, factory/evolution/parse.mjs, factory/runtime/role-guard.mjs, factory/runtime/turn.mjs, factory/skills/blocks.mjs |
| routing.json | 13 | routing/router.test.mjs, routing/window.test.mjs | factory/routing/router.mjs, factory/routing/window.mjs |
| runner.json | 7 | meta | tests/helpers/runner-options.mjs, tests/helpers/runner-pool.mjs, tests/run.mjs |
| runtime.json | 125 | api/apply-target.test.mjs, runtime, runtime/apply-target.test.mjs, runtime/chat-hardening.test.mjs, runtime/chat-prior.test.mjs, runtime/chat.test.mjs, runtime/contract-compact.test.mjs, runtime/contract-snapshots.test.mjs, runtime/contract-truth.test.mjs, runtime/delegation-scope.test.mjs, runtime/failure-delivery.test.mjs, runtime/heartbeat.test.mjs, runtime/key-failover.test.mjs, runtime/provider-pool.test.mjs, runtime/repair-review.test.mjs, runtime/reports.test.mjs, runtime/service-workspaces.test.mjs, runtime/service.test.mjs, runtime/store-schema.test.mjs, runtime/store.test.mjs, runtime/threads.test.mjs | factory/providers/index.json, factory/runtime/apply-target.mjs, factory/runtime/chat-service.mjs, factory/runtime/chat.mjs, factory/runtime/contract-extract.mjs, factory/runtime/contract-snapshots.mjs, factory/runtime/llm-client.mjs, factory/runtime/missions.mjs, factory/runtime/orchestrator.mjs, factory/runtime/providers.mjs, factory/runtime/reports.mjs, factory/runtime/routing.mjs, factory/runtime/service-apply.mjs, factory/runtime/service.mjs, factory/runtime/store-schema.mjs, factory/runtime/store.mjs, factory/runtime/thread-store.mjs, factory/runtime/tools.mjs, factory/runtime/turn-finish.mjs, factory/runtime/turn.mjs, factory/runtime/workspace.mjs |
| skills.json | 25 | skills, skills/progression.test.mjs, skills/run.test.mjs | factory/skill/adversarial-review.md, factory/skill/output-contract.md, factory/skill/unified-diff.md, factory/skills/builtins.mjs, factory/skills/index.mjs, factory/skills/loader.mjs, factory/skills/model.mjs, factory/skills/progression.mjs, factory/skills/run.mjs, factory/skills/select.mjs |
| start-proof.json | 9 | runtime/start-proof.test.mjs | factory/runtime/start-proof.mjs, factory/runtime/turn-finish.mjs |
| test-catalog.json | 3 | devtools/test-catalog.test.mjs | devtools/catalog/build-catalog.mjs, devtools/catalog/render.mjs |
| testline.json | 54 | devtools/affected-tests.test.mjs, devtools/doku-zahlen.test.mjs, devtools/failure-index.test.mjs, devtools/gates.test.mjs, devtools/test-cache.test.mjs, devtools/test-catalog.test.mjs | .githooks/pre-push, .github/workflows/ci.yml, devtools/catalog/catalog-gate.mjs, devtools/catalog/kennzahlen.mjs, devtools/gates/doku-zahlen.mjs, devtools/gates/error-index.mjs, devtools/gates/failure-format.mjs, devtools/tools/affected-tests.mjs, devtools/tools/merge-test-cache.mjs, package.json, tests/helpers/test-cache.mjs, tests/run.mjs |
| threads.json | 22 | api/threads-archive.test.mjs, api/threads.test.mjs | factory/api/routes.mjs, factory/api/threads.mjs |
| ui-assets.json | 24 | ui/assets.test.mjs | factory/app/assetMap.mjs |
| ui-battle.json | 9 | ui/battle.test.mjs | factory/app/EvolutionView.jsx, factory/app/GameStage.jsx, factory/app/SkillFxBadge.jsx, factory/app/client/battle.mjs, factory/app/client/fx-pool.mjs, factory/app/client/mob-pool.mjs, factory/app/deck.css |
| ui-chat-surface.json | 3 | ui/chat-surface.test.mjs | factory/app/client/chat.mjs, factory/runtime/reports.mjs |
| ui-chat-trace.json | 10 | ui/chat-trace.test.mjs | factory/app/client/leitstand.mjs |
| ui-effort.json | 12 | ui/effort.test.mjs | factory/app/client/api.mjs, factory/app/client/effort.mjs, factory/app/client/leitstand.mjs, factory/app/client/store.mjs |
| ui-evolution.json | 13 | ui/evolution.test.mjs | factory/app/client/evolution.mjs |
| ui-fx-pool.json | 6 | ui/fx-pool.test.mjs | factory/app/client/fx-pool.mjs, factory/app/client/mob-pool.mjs |
| ui-game-feel.json | 15 | ui/game-feel.test.mjs | factory/app/client/game-feel.mjs |
| ui-game-story.json | 7 | ui/game-story.test.mjs | factory/app/ChronicleFeed.jsx, factory/app/client/game-story.mjs |
| ui-graph.json | 20 | ui/graph.test.mjs | factory/app/client/graph.mjs |
| ui-history.json | 9 | api/snapshot-retry.test.mjs, ui/history.test.mjs | factory/api/routes.mjs, factory/app/client/history.mjs, factory/app/client/store.mjs |
| ui-honest.json | 10 | ui/honest-data.test.mjs | factory/app/client/honest.mjs |
| ui-inspector.json | 4 | ui/inspector.test.mjs | factory/app/client/root-cause.mjs |
| ui-layout-buehne.json | 8 | ui/layout-buehne.test.mjs | factory/app/App.jsx, factory/app/EvolutionView.jsx, factory/app/StageColumn.jsx, factory/app/client/help.mjs, factory/app/index.html, factory/app/stage-deck.css, factory/app/theme.css |
| ui-missions.json | 27 | ui/missions.test.mjs | factory/app/client/api.mjs, factory/app/client/missions.mjs, factory/app/client/store.mjs |
| ui-mobile.json | 8 | ui/mobile.test.mjs | factory/app/client/mobile.mjs |
| ui-pool.json | 7 | api/pool.test.mjs, ui/pool.test.mjs | factory/api/pool.mjs, factory/app/client/pool.mjs |
| ui-sound-pool.json | 4 | ui/sound-pool.test.mjs | factory/app/client/sound-player.mjs, factory/app/client/sound-pool.mjs |
| ui-stage-context.json | 7 | ui/stage-context.test.mjs | factory/app/client/stage-context.mjs |
| ui-stage-detail.json | 7 | ui/stage-detail.test.mjs | factory/app/client/overlay.mjs |
| ui-stage.json | 16 | ui/stage-cues.test.mjs, ui/stage-idle.test.mjs, ui/stage-motion.test.mjs | factory/app/client/idle-story.mjs, factory/app/client/stage-cues.mjs, factory/app/client/stage-feed.mjs, factory/app/client/stage-graph.mjs, factory/app/client/stage-idle.mjs, factory/app/client/stage-labels.mjs, factory/app/client/stage-motion.mjs, factory/app/client/stage-webgl.mjs |
| ui-stream.json | 7 | ui/stream-events.test.mjs | factory/app/client/api.mjs, factory/app/client/sse.mjs, factory/app/client/store.mjs |
| ui-threads.json | 63 | ui, ui/api.test.mjs, ui/chat-projects.test.mjs, ui/chat.test.mjs, ui/leitstand.test.mjs | factory/app/client/api.mjs, factory/app/client/chat-projects.mjs, factory/app/client/chat.mjs, factory/app/client/leitstand.mjs, factory/app/client/store.mjs, factory/app/client/threads.mjs |
| ui-trace-polish.json | 11 | ui/trace-polish.test.mjs | factory/app/client/trace.mjs |
| ui.json | 19 | ui, ui/side-rail.test.mjs | factory/app/SideRail.jsx, factory/app/client/api.mjs, factory/app/client/sse.mjs, factory/app/client/store.mjs |
| workspaces-api.json | 11 | api/explorer.test.mjs, api/workspace-open.test.mjs, api/workspaces.test.mjs | factory/api/explorer.mjs, factory/api/routes.mjs, factory/api/workspaces.mjs |
| workspaces-managed.json | 9 | api/workspaces-managed.test.mjs, core/factory-home.test.mjs, runtime/workspaces-managed.test.mjs | factory/api/workspaces.mjs, factory/core/factory-home.mjs, factory/runtime/store-router.mjs, factory/runtime/workspaces.mjs |
| workspaces-runtime.json | 17 | core/paths.test.mjs, runtime/tools.test.mjs, runtime/workspaces-hardening.test.mjs, runtime/workspaces.test.mjs | factory/core/paths.mjs, factory/runtime/store-router.mjs, factory/runtime/workspace.mjs, factory/runtime/workspaces.mjs |
| workspaces-service.json | 11 | runtime/service-workspaces.test.mjs | factory/runtime/service-apply.mjs, factory/runtime/service-workspaces.mjs, factory/runtime/service.mjs |
| workspaces-store.json | 6 | runtime/store-schema.test.mjs | factory/runtime/store-schema.mjs |
| workspaces-ui.json | 12 | ui/workspaces.test.mjs | factory/app/client/api.mjs, factory/app/client/missions.mjs, factory/app/client/workspaces.mjs |

## Begruendet ausgenommene Produktdateien

| Datei | Grund | Owner |
|---|---|---|
| factory/api/main.mjs | Prozess-Einstieg des Daemons; Module werden direkt getestet. | runtime |
| factory/app/App.jsx | UI-Komponente, wird nur im Browser-Bundle gerendert; Node-Tests pruefen Client-Module. | ui |
| factory/app/BattleHud.jsx | UI-Komponente, wird nur im Browser-Bundle gerendert; Node-Tests pruefen Client-Module. | ui |
| factory/app/ChatArchive.jsx | UI-Komponente, wird nur im Browser-Bundle gerendert; Node-Tests pruefen Client-Module und Verdrahtung. | ui |
| factory/app/ChatEffort.jsx | UI-Komponente, wird nur im Browser-Bundle gerendert; Node-Tests pruefen Client-Module. | ui |
| factory/app/ChatFollowUps.jsx | UI-Komponente, wird nur im Browser-Bundle gerendert; Node-Tests pruefen Client-Module. | ui |
| factory/app/ChatMessage.jsx | UI-Komponente, wird nur im Browser-Bundle gerendert; Node-Tests pruefen Client-Module. | ui |
| factory/app/ChatStartHint.jsx | UI-Komponente, wird nur im Browser-Bundle gerendert; Node-Tests pruefen Client-Module und Verdrahtung. | ui |
| factory/app/ChatView.jsx | UI-Komponente, wird nur im Browser-Bundle gerendert; Node-Tests pruefen Client-Module. | ui |
| factory/app/ChronicleFeed.jsx | UI-Komponente, wird nur im Browser-Bundle gerendert; Node-Tests pruefen Client-Module. | ui |
| factory/app/EventStream.jsx | UI-Komponente, wird nur im Browser-Bundle gerendert; Node-Tests pruefen Client-Module. | ui |
| factory/app/EvolutionRunCard.jsx | UI-Komponente, wird nur im Browser-Bundle gerendert; Node-Tests pruefen Client-Module. | ui |
| factory/app/EvolutionView.jsx | UI-Komponente, wird nur im Browser-Bundle gerendert; Node-Tests pruefen Client-Module. | ui |
| factory/app/GameHud.jsx | UI-Komponente, wird nur im Browser-Bundle gerendert; Node-Tests pruefen Client-Module. | ui |
| factory/app/GameStage.jsx | UI-Komponente, wird nur im Browser-Bundle gerendert; Node-Tests pruefen Client-Module. | ui |
| factory/app/GitHubPanel.jsx | UI-Komponente, wird nur im Browser-Bundle gerendert; Node-Tests pruefen Client-Module und Verdrahtung. | ui |
| factory/app/HelpPanel.jsx | UI-Komponente, wird nur im Browser-Bundle gerendert; Node-Tests pruefen Client-Module. | ui |
| factory/app/HubView.jsx | UI-Komponente, wird nur im Browser-Bundle gerendert; Node-Tests pruefen Client-Module. | ui |
| factory/app/InspectorDrawer.jsx | UI-Komponente, wird nur im Browser-Bundle gerendert; Node-Tests pruefen Client-Module. | ui |
| factory/app/LageBar.jsx | UI-Komponente, wird nur im Browser-Bundle gerendert; Node-Tests pruefen Client-Module und Verdrahtung. | ui |
| factory/app/MissionHistory.jsx | UI-Komponente, wird nur im Browser-Bundle gerendert; Node-Tests pruefen Client-Module. | ui |
| factory/app/MissionsView.jsx | UI-Komponente, wird nur im Browser-Bundle gerendert; Node-Tests pruefen Client-Module. | ui |
| factory/app/NoticeBar.jsx | UI-Komponente, wird nur im Browser-Bundle gerendert; Node-Tests pruefen Client-Module. | ui |
| factory/app/PaneDrawer.jsx | UI-Komponente, wird nur im Browser-Bundle gerendert; Node-Tests pruefen Client-Module. | ui |
| factory/app/PoolPanel.jsx | UI-Komponente, wird nur im Browser-Bundle gerendert; Node-Tests pruefen Client-Module. | ui |
| factory/app/RootCauseCard.jsx | UI-Komponente, wird nur im Browser-Bundle gerendert; Node-Tests pruefen Client-Module. | ui |
| factory/app/SideRail.jsx | UI-Komponente, wird nur im Browser-Bundle gerendert; Node-Tests pruefen Client-Module. | ui |
| factory/app/SkillFxBadge.jsx | UI-Komponente, wird nur im Browser-Bundle gerendert; Node-Tests pruefen Client-Module und Verdrahtung. | ui |
| factory/app/StageClusters.jsx | UI-Komponente ohne Node-Import; Verdrahtung und testid in tests/ui/layout-density.test.mjs. | ui |
| factory/app/StageColumn.jsx | UI-Komponente, wird nur im Browser-Bundle gerendert; Node-Tests pruefen Client-Module. | ui |
| factory/app/StageDetail.jsx | UI-Komponente, wird nur im Browser-Bundle gerendert; Node-Tests pruefen Client-Module. | ui |
| factory/app/StageDetailSections.jsx | UI-Komponente, wird nur im Browser-Bundle gerendert; Node-Tests pruefen Client-Module und Verdrahtung. | ui |
| factory/app/StageDetailSpuren.jsx | UI-Komponente, wird nur im Browser-Bundle gerendert; Node-Tests pruefen Client-Module. | ui |
| factory/app/StageGraph.jsx | UI-Komponente, wird nur im Browser-Bundle gerendert; Node-Tests pruefen Client-Module. | ui |
| factory/app/StageIdleStory.jsx | UI-Komponente, wird nur im Browser-Bundle gerendert; Node-Tests pruefen Client-Module. | ui |
| factory/app/StageNodes.jsx | UI-Komponente, wird nur im Browser-Bundle gerendert; Node-Tests pruefen Client-Module. | ui |
| factory/app/StageStateChips.jsx | UI-Komponente ohne Node-Import; Verdrahtung und testid in tests/ui/stage-states.test.mjs. | ui |
| factory/app/StageSubpanels.jsx | UI-Komponente, wird nur im Browser-Bundle gerendert; Node-Tests pruefen Client-Module. | ui |
| factory/app/StageTooltip.jsx | UI-Komponente, wird nur im Browser-Bundle gerendert; Node-Tests pruefen Client-Module. | ui |
| factory/app/TopBar.jsx | UI-Komponente, wird nur im Browser-Bundle gerendert; Node-Tests pruefen Client-Module. | ui |
| factory/app/TrainingView.jsx | UI-Komponente, wird nur im Browser-Bundle gerendert; Node-Tests pruefen Client-Module und Verdrahtung. | ui |
| factory/app/WorkspaceSelect.jsx | UI-Komponente, wird nur im Browser-Bundle gerendert; Node-Tests pruefen Client-Module. | ui |
| factory/app/WorkspacesView.jsx | UI-Komponente, wird nur im Browser-Bundle gerendert; Node-Tests pruefen Client-Module und Verdrahtung. | ui |
| factory/app/chat-rail.css | Stylesheet ohne Node-Import; visuelle Abnahme im Browser. | ui |
| factory/app/chat.css | Stylesheet ohne Node-Import; visuelle Abnahme im Browser. | ui |
| factory/app/client/use-chat-drawer.mjs | Wird nur aus JSX/App-Baum geladen, nicht von Node-Tests importiert. | ui |
| factory/app/client/use-live-delta.mjs | Wird nur aus JSX/App-Baum geladen, nicht von Node-Tests importiert. | ui |
| factory/app/client/use-thread-archive.mjs | Wird nur aus JSX/App-Baum geladen, nicht von Node-Tests importiert. | ui |
| factory/app/client/use-workspace-admin.mjs | Wird nur aus JSX/App-Baum geladen, nicht von Node-Tests importiert. | ui |
| factory/app/deck.css | Stylesheet ohne Node-Import; visuelle Abnahme im Browser. | ui |
| factory/app/evolution.css | Stylesheet ohne Node-Import; visuelle Abnahme im Browser. | ui |
| factory/app/history.css | Stylesheet ohne Node-Import; visuelle Abnahme im Browser. | ui |
| factory/app/hub.css | Stylesheet ohne Node-Import; visuelle Abnahme im Browser. | ui |
| factory/app/inspector.css | Stylesheet fuer Root-Cause-Karte und Inspector-Drawer; visuelle Abnahme im Browser. | ui |
| factory/app/lage.css | Stylesheet ohne Node-Import; visuelle Abnahme im Browser, Zusicherungen in tests/ui/lage.test.mjs. | ui |
| factory/app/main.jsx | UI-Komponente, wird nur im Browser-Bundle gerendert; Node-Tests pruefen Client-Module. | ui |
| factory/app/mobile.css | Stylesheet ohne Node-Import; visuelle Abnahme im Browser. | ui |
| factory/app/stage-deck.css | Stylesheet-Ergaenzung fuer Zustands-Chips; visuelle Zuordnung ueber CSS-Klassen-Nachweise im Test. | ui |
| factory/app/stage-detail.css | Stylesheet ohne Node-Import; visuelle Abnahme im Browser. | ui |
| factory/app/stage-graph-motion.css | Stylesheet fuer Graph-Zoom und Ebenen-Eingangsanimation; visuelle Abnahme im Browser. | ui |
| factory/app/stage-graph.css | Stylesheet ohne Node-Import; visuelle Abnahme im Browser. | ui |
| factory/app/story.css | Stylesheet fuer Spiel-HUD und Arbeit-zeigen-Schranke; visuelle Abnahme im Browser. | ui |
| factory/app/style.css | Stylesheet ohne Node-Import; visuelle Abnahme im Browser. | ui |
| factory/app/theme.css | Stylesheet ohne Node-Import; visuelle Abnahme im Browser. | ui |
| factory/app/useStageDirector.js | Wird nur aus JSX/App-Baum geladen, nicht von Node-Tests importiert. | ui |
| factory/app/views.jsx | UI-Komponente, wird nur im Browser-Bundle gerendert; Node-Tests pruefen Client-Module. | ui |
| factory/app/workspace-manager.css | Stylesheet ohne Node-Import; visuelle Abnahme im Browser. | ui |
| factory/events/index.mjs | Barrel-Export; Tests importieren die Module direkt. | runtime |
| factory/runtime/index.mjs | Barrel-Export; Tests importieren die Module direkt. | runtime |

