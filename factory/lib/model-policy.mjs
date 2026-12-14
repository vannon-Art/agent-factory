// Provider-Politik fuer Modell-IDs. Kein Netz, kein Key, keine DB.
//
// Agnes ist ein Flash-only-Provider. Die oeffentliche Familie fuehrt
// `agnes-<version>-flash`; eine Pro-/Non-Flash-ID ist kein Katalogkandidat,
// kein Pool-Eintrag und kein Battle-Pin. Die Regel steht hier einmal, damit
// Katalog, Provider-Load, Router und Battle nicht drei verschiedene Meinungen
// ueber dieselbe ID haben.
export const AGNES_PROVIDER_ID = 'agnes'

// Bewusst eng: nur die Agnes-Flash-Familie mit Versionsnummer. Eine Pro-ID,
// eine Video-Flash-ID oder ein fremder Pfad ist keine Text-Flash-ID und wird
// abgelehnt, nicht stillschweigend umbenannt.
export const AGNES_FLASH_RE = /^agnes-\d+(?:\.\d+)*-flash$/i

export function isAgnesFlashModel(modelId) {
  return AGNES_FLASH_RE.test(String(modelId || '').trim())
}

export function assertAgnesModel(providerId, modelId) {
  if (providerId === AGNES_PROVIDER_ID && !isAgnesFlashModel(modelId)) {
    throw Object.assign(
      new Error(`Agnes akzeptiert nur Flash-Modelle (agnes-<version>-flash): ${modelId || '(leer)'}`),
      { code: 'bad_request', field: 'model' },
    )
  }
}
