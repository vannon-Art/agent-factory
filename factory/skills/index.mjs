// Die EINE Skill-Engine: eine Fassade fuer Loader, Matcher und Validator-Runner.
// Aufrufer sehen nur `list`, `resolve`, `select`, `run` und `reload`.
import { loadLibrary } from './loader.mjs'
import { BUILTIN_SKILLS } from './builtins.mjs'
import { selectSkills } from './select.mjs'
import { runValidators } from './run.mjs'

export function createSkillEngine(options = {}) {
  const settings = {
    libraryDir: options.libraryDir ?? 'factory/skill',
    rolesDir: options.rolesDir ?? 'factory/roles',
    builtins: options.builtins ?? BUILTIN_SKILLS,
  }
  let registry = loadLibrary(settings)
  const engine = {
    get registry() {
      return registry
    },
    list: () => registry.list(),
    resolve: (ref) => registry.resolve(ref),
    reload: () => {
      registry = loadLibrary(settings)
      return registry.list().length
    },
    select: (context, opts) => selectSkills(registry, context, opts),
    run: (skills, output, opts) => runValidators(skills, output, opts),
  }
  return engine
}

export * from './model.mjs'
export * from './loader.mjs'
export * from './select.mjs'
export * from './run.mjs'
export * from './progression.mjs'
export { BUILTIN_SKILLS } from './builtins.mjs'
