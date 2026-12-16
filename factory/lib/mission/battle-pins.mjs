// Pin-Auswahl fuer die Battle-Besetzung. Ein Provider mit vollem Cooldown
// oder ohne freien Slot wuerde den Aufruf in die Key-Warteschleife schicken;
// eines der fuenf Panel-Mitglieder blockiert dann die ganze Runde. Geparkte
// Modelle (5xx-Serie) fallen ebenso aus, solange es gesunde Alternativen gibt.
import { providerCapacity, rpmLimitFor } from '../router.mjs'
import { healthKey } from '../routing/model-health.mjs'
import { isAgnesFlashModel } from '../model-policy.mjs'

export function pickBattlePinRoute(routes = [], { used = new Set(), health = {} } = {}) {
  const list = Array.isArray(routes) ? routes : []
  const candidates = list.filter((entry) => entry?.model?.id
    && !used.has(entry.model.id)
    && !(entry.providerId === 'agnes' && !isAgnesFlashModel(entry.model.id)))
  if (!candidates.length) return null
  const capacityOk = (entry) => {
    if (!entry?.providerId) return false
    const cap = providerCapacity(entry.providerId, rpmLimitFor(entry.providerId))
    return cap.keyCount === 0 ? true : (cap.freeSlots > 0 && !cap.tpmSaturated)
  }
  const healthy = (entry) => !health[healthKey(entry.providerId, entry.model?.id)]?.parked
  const ready = candidates.filter((entry) => capacityOk(entry) && healthy(entry))
  if (ready.length) return ready[0]
  const healthyOnly = candidates.filter(healthy)
  return healthyOnly.length ? healthyOnly[0] : candidates[0]
}
