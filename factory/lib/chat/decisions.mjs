// Chat-Entscheidungen: eine Absicht im Chat trifft auf genau eine offene
// Frage. Die Muster je Werkzeug liegen bei den Werkzeugen (`mission/rights.mjs`,
// `factory-tool.mjs`, `intake/catalog-store.mjs`); diese Datei waehlt nur, was
// gerade offen ist.
//
// Reihenfolge: Rechte vor Freigaben. Rechte gehoeren vor den Lauf, Freigaben
// in den Lauf. Gibt es mehrere offene Fragen, entscheidet die Runtime nichts:
// "ja" auf drei Fragen ist keine Antwort, sondern ein Ratespiel.
import { baseIntent } from './intent.mjs'
import { listRights, decideRightsFromChat } from '../mission/rights.mjs'
import { listPermissions, decidePermissionFromChat } from '../factory-tool.mjs'
import { decideCatalogFromChat, latestDraftCatalog } from '../intake/catalog-store.mjs'

export async function decideChatIntents({ sessionId, text, deps = {} } = {}) {
  if (!sessionId) return null
  const intent = (deps.baseIntent || baseIntent)(text)
  if (!intent.kind) return null

  const rightsOfSession = (deps.listRights || listRights)({ sessionId, status: 'pending' })
  if (rightsOfSession.length) {
    const missions = [...new Set(rightsOfSession.map((entry) => entry.missionId).filter(Boolean))]
    if (missions.length > 1) {
      return {
        kind: intent.kind,
        scope: 'rights',
        reply: `Es sind Rechte fuer ${missions.length} Laeufe offen. Bitte nenne den Lauf; ich entscheide nicht fuer alle gleichzeitig.`,
      }
    }
    const result = await (deps.decideRights || decideRightsFromChat)({ missionId: missions[0] || '', text })
    if (result) return { ...result, scope: 'rights' }
  }

  // Vor dem Lauf steht der Katalog: "ja" dort gibt die Fragen frei, nicht ein
  // Terminalkommando.
  const draft = (deps.latestDraft || latestDraftCatalog)(sessionId)
  if (draft) {
    const result = (deps.decideCatalog || decideCatalogFromChat)(draft.id, text)
    if (result) return { ...result, scope: 'catalog' }
  }

  const pending = (deps.listPermissions || listPermissions)({ sessionId, status: 'pending' })
  if (pending.length) {
    const result = await (deps.decidePermission || decidePermissionFromChat)({ sessionId, text })
    if (result) return { ...result, scope: 'permission' }
  }

  return null
}
