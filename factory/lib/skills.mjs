// Skill-Pool-, Lernimpuls- und Secret-Power-Fusionssystem.
// Baut evolutionaer auf progression_ledger, jobs, mission_stages und agents auf:
// jede abgeschlossene Arbeit erzeugt einen nachvollziehbaren Lernimpuls,
// waechst rollenspezifisch in einem gecappten Pool (4-6 Slots) und buendelt
// redundante oder synergetische Skills zu einer staerkeren "Secret Power".
//
// Diese Datei ist nur noch der Barrel: die Implementierung liegt in
// ./skills/*.mjs, aufgeteilt nach Domaene (Katalog, Sanitizer, Klassifikation,
// Fusion, Impulse, Aktivierungen, Outjob, Matching). Alle bisherigen Importe
// `from './lib/skills.mjs'` bleiben gueltig.
//
// Bewusst KEIN `export *`: Katalogtabellen (SKILL_CATALOG, CROSS_FUSION_RECIPES,
// SAME_DOMAIN_FUSION, DOMAIN_KEYWORDS) und die Helfer in `shared.mjs` sind
// modulintern, weil sie nie Teil der oeffentlichen Flaeche waren. Wer sie
// braucht, importiert aus dem Untermodul — und das ist dann eine bewusste
// Entscheidung, kein Unfall.
export {
  DOMAIN_META,
  ROLE_AFFINITIES,
  ANIMATION_PRESETS,
  ANIMATION_SHAPES,
  ANIMATION_TRAILS,
  DEFAULT_DOMAIN_ANIMATIONS,
} from './skills/catalog.mjs'

export {
  sanitizeSkillPromptLabel,
  sanitizeSkillDirective,
  defaultAnimationSpecForDomain,
  sanitizeAnimationSpec,
} from './skills/sanitize.mjs'

export {
  roleAffinity,
  preferredDirectionLabels,
  skillNextXpForLevel,
  resolvePoolCapacity,
  classifyWorkDomain,
  selectSkillSpec,
  computeWorkDifficulty,
} from './skills/classify.mjs'

export { findFusionCandidates } from './skills/fusion.mjs'

export {
  syncSkillImpulses,
  buildSkillPoolView,
  fuseAgentSkills,
  setAgentAutoFuse,
} from './skills/impulse.mjs'

export { recentSkillActivations } from './skills/activations.mjs'

export { consolidateSelfImprovementSkills, recentSkillImpulses } from './skills/consolidation.mjs'

export {
  collectAgentSkillOutjobContext,
  buildSkillOutjobMessages,
} from './skills/outjob-context.mjs'

export {
  parseSkillOutjobResponse,
  applyOutjobSkillResult,
} from './skills/outjob-apply.mjs'

export { matchAndInjectSkillsForJob } from './skills/match.mjs'

export { computeAgentWorkMetrics, listAgentComboStats, recordAgentWorkTelemetry } from './skill-telemetry.mjs'

export {
  SPECIALIZATION_CATALOGS,
  detectWorkSpecialization,
} from './skills/specializations.mjs'

export {
  importSkillPackage,
  listPackages,
  packageById,
  packageGuidanceForTask,
} from './skills/importer.mjs'

export { registerRuntimeModule, dynamicSkillIds } from './skills/runtime/index.mjs'
