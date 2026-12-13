// Provider-/Key-Konfiguration: eigener UI-Baustein.
import { $, esc, api, toast, showError } from './core.js'
import { preferenceLabel } from '/ui/weights.js'
import { sourceLabel, verdictLabel } from '/ui/format.js'
import { githubSection, wireGithub } from './github.js'

// Der zuletzt gewaehlte Key-Slot bleibt ueber das Neu-Rendern erhalten.
let lastKeyName = ''

function money(value) {
  const number = Number(value)
  if (!Number.isFinite(number)) return '?'
  if (number === 0) return '$0'
  return '$' + (number < 0.01 ? number.toFixed(4) : number.toFixed(2))
}

// Preis nur anzeigen, wenn der Provider ihn wirklich gemeldet hat. Ein
// fehlender Preis ist kein "$0" und kostenlos ist eine eigene Kategorie.
function priceLabel(model) {
  if (model.free) return 'kostenlos'
  // Ein halber Preis ist kein Preis. Ohne beide Werte keine Zahl erfinden.
  if (model.priceIn === null || model.priceIn === undefined ||
      model.priceOut === null || model.priceOut === undefined) return 'Preis unbekannt'
  return money(model.priceIn) + ' / ' + money(model.priceOut) + ' · 1M'
}

function weightOf(model) {
  const number = Number(model.weight)
  return Number.isFinite(number) ? number : 1
}

export async function openConfig(focusProvider) {
  try {
    // Eine Zahl, eine Quelle: `/api/config` liefert `poolTotals` aus derselben
    // Zaehlung wie `/api/pool`. Die Zeile wird in `paintPool()` bei jeder
    // Aenderung neu geschrieben; vorher stand sie einmal beim Oeffnen im DOM
    // und log danach weiter "0 / 0", waehrend die Liste "1 im Pool" zeigte.
    const cfg = await api('/api/config')
    const strategy = String(cfg.routeStrategy || 'spread')
    const providers = cfg.providers || []
    const selected = providers.find((p) => p.id === (focusProvider || cfg.provider?.id)) || providers[0] || {}
    const models = selected.models || []
    const selectedModel = (cfg.provider?.id === selected.id ? cfg.model : selected.defaultModel) || models[0]?.id || ''
    const selectedModelCtx = models.find((m) => m.id === selectedModel)?.contextWindow
    const selectedBase = selected.id === cfg.provider?.id ? (cfg.provider?.baseUrl || selected.baseUrl) : selected.baseUrl
    // Nur Keys des gewaehlten Providers anbieten; fremde Keys gehoeren nicht
    // an dessen Base-URL und werden auch serverseitig abgewiesen.
    const keyNames = [...new Set(selected.keyEnv || [])]
    const defaultKey = (selected.keyEnv || []).find((name) => cfg.keys.some((k) => k.name === name && k.set)) || ''
    const wantedKey = keyNames.includes(lastKeyName) ? lastKeyName : defaultKey
    const options = '<option value=""' + (wantedKey ? '' : ' selected') + '>ohne Key (lokal)</option>' + keyNames.map((name) => {
      const k = cfg.keys.find((x) => x.name === name) || { name, set: false, count: 0 }
      return '<option value="' + esc(name) + '"' + (name === wantedKey ? ' selected' : '') + '>' + esc(name) + ' · ' + (k.set ? esc(k.source || 'gesetzt') : 'leer') + '</option>'
    }).join('')
    // Der Datalist wird beim Pool-Paint neu gefuellt; sonst fehlt ein frisch
    // gefundenes Modell im aktiven Modellfeld bis zum erneuten Oeffnen.
    const modelList = '<datalist id="cfg-model-list"></datalist>'
    // Ein Pool-Modell traegt Gewicht und Entfernen; ein Kandidat nur "+ Pool".
    const poolRow = (model, inPool) => {
      const weight = weightOf(model)
      const stale = model.stale === true
      const off = stale || weight <= 0
      const label = preferenceLabel(weight)
      const stateLabel = !inPool ? '—' : stale ? 'nicht gemeldet' : label.off ? 'aus' : label.label
      const context = model.contextWindow ? model.contextWindow + ' Kontext' : 'Kontext unbekannt'
      return '<div class="pool-row' + (inPool && off ? ' is-off' : '') + '" data-id="' + esc(model.id) + '" data-pool="' + (inPool ? '1' : '0') + '">' +
        '<span class="pool-main"><b class="pool-id" title="' + esc(model.id) + '">' + esc(model.id) + '</b>' +
        '<span class="pool-meta">' + esc(priceLabel(model)) + ' · ' + esc(context) + '</span></span>' +
        '<span class="pool-state' + (stale ? ' is-stale' : off ? ' is-off' : '') + '"' + (stale ? ' title="vom Provider nicht mehr gemeldet; + Pool mit Gewicht reaktiviert"' : '') + '>' + esc(stateLabel) + '</span>' +
        '<span class="pool-act">' + (inPool
          ? '<input class="pool-weight" data-model="' + esc(model.id) + '" type="number" min="0" max="10" step="0.5" value="' + esc(String(weight)) + '" aria-label="Gewicht ' + esc(model.id) + '">' +
            '<button class="ghost pool-remove" data-model="' + esc(model.id) + '" title="aus dem Pool nehmen">×</button>'
          : '<button class="ghost pool-add" data-model="' + esc(model.id) + '" title="in den Pool aufnehmen">+ Pool</button>') +
        '</span></div>'
    }
    // Free bleibt eine eigene Kategorie, in beiden Zonen.
    const poolGroup = (section, label, list) => list.length
      ? '<div class="cfg-pool-group" data-section="' + section + '" data-group="' + esc(label) + '">' +
        '<div class="pool-group-label">' + esc(label) + ' · ' + list.length + '</div>' +
        list.map((model) => poolRow(model, section === 'pool')).join('') + '</div>'
      : ''
    const poolSection = (section, title, list) => {
      const free = list.filter((model) => model.free)
      const paid = list.filter((model) => !model.free)
      return '<section class="pool-section" data-section="' + section + '">' +
        '<h3 class="pool-title">' + esc(title) + ' <span>' + list.length + '</span></h3>' +
        (list.length
          ? poolGroup(section, 'kostenlos', free) + poolGroup(section, 'bezahlt / Preis unbekannt', paid)
          : '<div class="meta">nichts</div>') +
        '</section>'
    }
    const state = { models, filter: '', poolTotals: cfg.poolTotals || null }
    // Die Zeile nennt bei gefuelltem Pool zusaetzlich den Anteil des aktiven
    // Providers. So widersprechen sich Kopfzahl und Abschnitt nicht, wenn
    // mehrere Provider Modelle beitragen.
    const poolCrossLine = (totals, providerName) => {
      if (!totals) return 'Pool gesamt: nicht lesbar'
      const head = 'Pool gesamt: ' + totals.enabled + ' / ' + totals.models + ' Modelle routbar · ' +
        totals.providers + ' Provider · ' + totals.free + ' kostenlos'
      if (!totals.models) {
        return head + ' — kein Modell im Pool; geroutet wird nichts, bis ein Modell über + Pool aufgenommen ist.'
      }
      return head + ' · davon ' + (totals.activeProviderPool ?? 0) + ' in ' + (providerName || totals.activeProvider || 'diesem Provider')
    }
    const providerModels = (view) => ((view.providers || []).find((p) => p.id === selected.id) || {}).models || []
    const matchesFilter = (model) => {
      const query = state.filter.trim().toLowerCase()
      if (!query) return true
      return model.id.toLowerCase().includes(query) ||
        priceLabel(model).toLowerCase().includes(query) ||
        (model.free && ('kostenlos'.includes(query) || 'free'.includes(query)))
    }
    const request = (path, payload) => api(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: selected.id, ...payload }),
    })
    const saveModels = async (payload, message) => {
      try {
        const result = await request('/api/config/models', payload)
        state.models = providerModels(result)
        state.poolTotals = result.poolTotals || state.poolTotals
        paintPool()
        toast(message)
        return true
      } catch (error) {
        showError(error, 'Modell')
        return false
      }
    }
    function bindPool() {
      document.querySelectorAll('.pool-weight').forEach((input) => {
        input.addEventListener('change', async () => {
          const model = input.getAttribute('data-model')
          const raw = input.value.trim()
          // Nur echte Dezimalzahlen: Number() frisst sonst '0x5' als 5 und
          // '1e1' als 10, und das Feld zeigt danach eine Zahl, die niemand
          // eingegeben hat.
          const weight = /^\d+(\.\d+)?$/.test(raw) ? Number(raw) : NaN
          // Ein geleertes Feld ist keine 0. Sonst pausiert ein versehentlicher
          // Blur das Modell und der Toast behauptet noch Erfolg.
          if (!Number.isFinite(weight) || weight < 0 || weight > 10) {
            input.value = String(weightOf(state.models.find((entry) => entry.id === model)))
            toast('Gewicht unverändert (0–10): ' + model)
            return
          }
          const saved = await saveModels({ model, weight }, 'Gewicht gespeichert: ' + model)
          // Ein Fehlschlag darf keine Zahl im Feld lassen, die der Server nie
          // hatte. state.models ist nach dem Fehler unveraendert.
          if (!saved) input.value = String(weightOf(state.models.find((entry) => entry.id === model)))
        })
      })
      document.querySelectorAll('.pool-add').forEach((button) => {
        button.addEventListener('click', async () => {
          const model = button.getAttribute('data-model')
          await saveModels({ model, pool: true }, 'im Pool: ' + model)
        })
      })
      document.querySelectorAll('.pool-remove').forEach((button) => {
        button.addEventListener('click', async () => {
          const model = button.getAttribute('data-model')
          try {
            const result = await request('/api/config/models/remove', { model })
            state.models = providerModels(result)
            state.poolTotals = result.poolTotals || state.poolTotals
            paintPool()
            toast('aus dem Pool: ' + model)
          } catch (error) {
            showError(error, 'Entfernen')
          }
        })
      })
    }
    function paintModelList() {
      const datalist = $('cfg-model-list')
      if (!datalist) return
      datalist.innerHTML = state.models.map((model) => {
        const hint = [priceLabel(model), model.contextWindow ? model.contextWindow + ' Kontext' : ''].filter(Boolean).join(' · ')
        return '<option value="' + esc(model.id) + '">' + esc(hint) + '</option>'
      }).join('')
    }
    function paintPool() {
      const poolModels = state.models.filter((model) => model.pool === true)
      const candidates = state.models.filter((model) => model.pool !== true)
      $('cfg-pool-list').innerHTML =
        poolSection('pool', 'im Pool', poolModels.filter(matchesFilter)) +
        poolSection('available', 'verfügbar', candidates.filter(matchesFilter))
      const freeCount = state.models.filter((model) => model.free).length
      $('cfg-pool-count').textContent = poolModels.length + ' im Pool · ' + candidates.length + ' verfügbar · ' + freeCount + ' kostenlos'
      // Dieselbe Frische wie die Liste: die Kopfzeile wird aus demselben
      // Antwortkoerper geschrieben wie die Zeile darunter.
      const cross = $('cfg-pool-cross')
      if (cross) cross.textContent = poolCrossLine(state.poolTotals, selected.name)
      paintModelList()
      bindPool()
    }
    $('drawer-title').textContent = 'Modelle & Schlüssel'
    $('drawer-body').innerHTML =
      '<div class="kv">' +
        '<span>Provider</span><span>' + esc(selected.name || '—') + (selected.free ? ' · kostenlos' : '') + '</span>' +
        '<span>Modell</span><span>' + esc(selectedModel) + '</span>' +
        '<span>Keys aktiv</span><span>' + esc(String(cfg.effective)) + '</span>' +
      '</div>' +
      '<h2>Provider</h2>' +
      '<div class="cfgbox">' +
        '<select id="cfg-provider" aria-label="Provider">' + providers.map((p) =>
          '<option value="' + esc(p.id) + '"' + (p.id === selected.id ? ' selected' : '') + (p.retired ? ' disabled' : '') + '>' + esc(p.name) +
          (p.retired ? ' · stillgelegt' : p.auth === 'none' ? ' · lokal' : p.available ? ' · Key' : ' · kein Key') + '</option>').join('') + '</select>' +
        '<input id="cfg-model" list="cfg-model-list" value="' + esc(selectedModel) + '" placeholder="Modellname">' + modelList +
        '<input id="cfg-base" value="' + esc(selectedBase || '') + '" placeholder="Base-URL (nur custom)"' + (selected.id === 'custom' ? '' : ' readonly') + '>' +
        '<div class="cfgrow"><button class="primary" id="cfg-provider-save"' + (selected.retired ? ' disabled' : '') + '>aktivieren</button></div>' +
        '<div class="meta">' + (selected.retired ? 'stillgelegt, nicht aktivierbar' : selected.auth === 'none' ? 'lokal, kein Key nötig · Erreichbarkeit ungeprüft' : selected.available ? 'Key vorhanden' : 'kein Key hinterlegt') +
        ' · ' + (selected.free ? 'kostenlos' : 'kostenpflichtig') + ' · ' + esc(String(selectedModelCtx ?? selected.contextWindow ?? '?')) + ' Kontext' +
        (selected.source ? ' · Quelle ' + esc(sourceLabel(selected.source)) : '') + '</div>' +
        '<div class="meta">' + esc(selected.notes || '') + '</div>' +
        (cfg.modelValid === false && selected.id === cfg.provider?.id ? '<div class="meta">Modell nicht im Pool; aktiv ist ' + esc(cfg.model) + '</div>' : '') +
      '</div>' +
      '<h2>Modell-Pool</h2>' +
      '<div class="cfgbox">' +
        '<div class="cfgrow"><button class="primary" id="cfg-models-fetch"' + (selected.retired ? ' disabled' : '') + '>Modelle laden (live)</button>' +
        '<span class="meta" id="cfg-pool-count">' + esc(String(models.length)) + ' im Katalog</span></div>' +
        '<p class="meta">„Modelle laden“ fragt den Anbieter. In den Pool kommt ein Modell erst über <b>+ Pool</b>. Gewicht 0 pausiert, 1 ist neutral, 10 ist das Maximum. Geroutet wird nur, was im Pool liegt und Gewicht &gt; 0 hat. Preise erscheinen, wenn der Anbieter sie liefert; kostenlos ist eine eigene Kategorie.</p>' +
        '<div class="cfgrow"><label class="meta" for="cfg-strategy">Router</label>' +
        '<select id="cfg-strategy" aria-label="Router-Strategie">' +
          '<option value="spread"' + (strategy === 'spread' ? ' selected' : '') + '>gestreut — Pool aller Provider</option>' +
          '<option value="pinned"' + (strategy === 'pinned' ? ' selected' : '') + '>fest — Modell im aktiven Provider</option>' +
        '</select></div>' +
        '<p class="meta">gestreut verteilt auf den Pool aller Provider. fest hält das Modell oben. Ein festes Job-Modell gewinnt weiterhin.</p>' +
        '<p class="meta" id="cfg-pool-cross">' + esc(poolCrossLine(state.poolTotals, selected.name)) + '</p>' +
        '<div class="cfg-add">' +
          '<div class="pool-group-label">Modell manuell hinzufügen</div>' +
          '<input id="cfg-new-model" placeholder="Modellname, z. B. anbieter/modell" autocomplete="off">' +
          '<input id="cfg-new-ctx" type="number" min="1" placeholder="Kontextfenster (optional)">' +
          '<label class="meta"><input id="cfg-new-free" type="checkbox"> kostenlos</label>' +
          '<div class="cfgrow"><button class="ghost" id="cfg-model-add">hinzufügen</button></div>' +
        '</div>' +
        '<input id="cfg-model-filter" placeholder="Pool filtern (Name, Preis, kostenlos)" autocomplete="off">' +
        '<div id="cfg-pool-list" class="pool-list"></div>' +
      '</div>' +
      githubSection() +
      '<h2 id="model-keys">Schlüssel</h2>' +
      '<p class="meta">Schlüssel gehören zum Modellbestand: hier setzen, testen und entfernen. Der Strom zeigt nur Key-Ereignisse als Miniatur; die Vorschau liegt in der Routing-Bühne.</p>' +
      '<div class="hist">' + cfg.keys.map((k) =>
        '<div class="hist-row"><b>' + esc(k.name) + '</b><span>' + (k.set ? 'gesetzt' : k.blocked ? 'blockiert' : 'leer') + '</span><span>' +
        esc(sourceLabel(k.source)) + '</span><span>' + esc(String(k.count)) + '</span></div>').join('') + '</div>' +
      '<h2>Setzen</h2>' +
      '<div class="cfgbox">' +
        '<select id="cfg-name" aria-label="Schlüsselname">' + options + '</select>' +
        '<div id="cfg-key-list" class="key-list"></div>' +
        '<input id="cfg-value" type="password" autocomplete="off" placeholder="Ein Key pro Feld">' +
        '<div class="cfgrow"><button class="primary" id="cfg-add">+ ADD</button>' +
        '<button class="ghost" id="cfg-test">testen</button>' +
        '<button class="ghost" id="cfg-del">Feld leeren</button></div>' +
        '<div class="meta" id="cfg-key-hint"></div>' +
        '<pre id="cfg-out" class="meta"></pre>' +
      '</div>' +
      '<div class="meta" style="margin-top:10px">Angezeigt werden nur die gespeicherten Schlüssel, keine fremden Umgebungswerte. „testen“ ist ein echter Aufruf: Modelle plus ein Token; ein eingetippter Wert wird geprüft und nicht gespeichert. Werte erscheinen nie.</div>'
    $('drawer').classList.add('open')
    $('drawer').setAttribute('aria-hidden', 'false')
    paintPool()
    const out = $('cfg-out')
    $('cfg-provider').addEventListener('change', () => openConfig($('cfg-provider').value))
    $('cfg-provider-save').addEventListener('click', async () => {
      const provider = $('cfg-provider').value
      const model = $('cfg-model').value.trim()
      const baseUrl = $('cfg-base').value.trim()
      try {
        const result = await api('/api/config/provider', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ provider, model, baseUrl: provider === 'custom' ? baseUrl : '' }) })
        toast(result.blocked
          ? 'Gespeichert, aber die Umgebung überschreibt: ' + result.active
          : result.routable === false
            ? 'Provider aktiv, Modell aber pausiert (Gewicht 0): ' + result.active
            : 'Provider aktiv: ' + result.active)
        openConfig(provider)
      } catch (error) {
        showError(error, 'Provider')
      }
    })
    // Die Strategie ist ein echter Routing-Schalter, keine Anzeige. Sie wird
    // ins Overlay geschrieben; ein gesetzter Prozesswert gewinnt und wird im
    // Toast benannt, statt still ignoriert zu werden.
    $('cfg-strategy').addEventListener('change', async () => {
      const wanted = $('cfg-strategy').value
      try {
        const result = await api('/api/config/strategy', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ strategy: wanted }),
        })
        toast(result.blocked
          ? 'Gespeichert, aber die Umgebung überschreibt: ' + result.strategy
          : 'Router: ' + result.strategy)
        openConfig(selected.id)
      } catch (error) {
        showError(error, 'Router-Strategie')
      }
    })
    $('cfg-models-fetch').addEventListener('click', async () => {
      const button = $('cfg-models-fetch')
      button.disabled = true
      button.textContent = 'lade Modelle …'
      try {
        const result = await request('/api/config/models/fetch')
        state.models = providerModels(result)
        paintPool()
        const fetched = result.fetched
        const stale = fetched.stale ? ', ' + fetched.stale + ' nicht mehr gemeldet' : ''
        toast('Live: ' + fetched.total + ' gemeldet (' + fetched.added + ' neu, ' + fetched.updated + ' aktualisiert' + stale + ') · ' + fetched.pool + ' im Pool')
      } catch (error) {
        showError(error, 'Fetch')
      } finally {
        button.disabled = false
        button.textContent = 'Modelle laden (live)'
      }
    })
    $('cfg-model-add').addEventListener('click', async () => {
      const model = $('cfg-new-model').value.trim()
      if (!model) { toast('Modell-ID fehlt'); return }
      const contextWindow = Number($('cfg-new-ctx').value)
      const saved = await saveModels({
        model,
        pool: true,
        ...(Number.isFinite(contextWindow) && contextWindow > 0 ? { contextWindow } : {}),
        free: $('cfg-new-free').checked,
      }, 'im Pool: ' + model)
      if (saved) $('cfg-new-model').value = ''
    })
    $('cfg-model-filter').addEventListener('input', () => {
      state.filter = $('cfg-model-filter').value
      paintPool()
    })
    const renderKeyList = () => {
      const name = $('cfg-name').value
      lastKeyName = name
      const slot = (cfg.keys || []).find((k) => k.name === name) || {}
      const count = Number(slot.overlayCount || 0)
      const total = Math.min(10, Number(selected.total || 0))
      const list = $('cfg-key-list')
      const chips = []
      for (let i = 0; i < count; i += 1) {
        chips.push('<span class="key-chip">Key ' + (i + 1) + '<button type="button" data-key-remove="' + i + '" title="Schlüssel ' + (i + 1) + ' entfernen">×</button></span>')
      }
      if (!count) chips.push('<span class="key-chip empty">keine gespeicherten Schlüssel</span>')
      list.innerHTML = chips.join('')
      list.querySelectorAll('[data-key-remove]').forEach((button) => {
        button.addEventListener('click', async () => {
          const index = Number(button.getAttribute('data-key-remove'))
          if (!name) return
          try {
            await api('/api/config/key/remove', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, index }) })
            lastKeyName = name
            toast('Schlüssel ' + (index + 1) + ' entfernt: ' + name)
            openConfig(selected.id)
          } catch (error) {
            showError(error, 'Key entfernen')
          }
        })
      })
      $('cfg-key-hint').textContent = total >= 10
        ? 'Mehr als 10 Schlüssel pro Provider gehen nicht (' + count + ' in diesem Feld). Entferne zuerst einen.'
        : count + ' gespeicherte Schlüssel in diesem Feld · ' + total + ' / 10 pro Provider · ein Schlüssel pro Feld.'
      $('cfg-add').disabled = total >= 10
    }
    renderKeyList()
    $('cfg-name').addEventListener('change', renderKeyList)
    $('cfg-add').addEventListener('click', async () => {
      const name = $('cfg-name').value
      if (!name) { toast('Kein Key-Name ausgewählt'); return }
      const value = $('cfg-value').value.trim()
      if (!value) { toast('Wert fehlt'); return }
      try {
        await api('/api/config/key/add', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, value }) })
        $('cfg-value').value = ''
        lastKeyName = name
        toast('hinzugefügt: ' + name)
        openConfig(selected.id)
      } catch (error) {
        showError(error, 'Key hinzufuegen')
      }
    })
    $('cfg-test').addEventListener('click', async () => {
      const name = $('cfg-name').value
      out.textContent = 'teste ' + name + ' …'
      try {
        const value = $('cfg-value').value.trim()
        const payload = { name, provider: selected.id, model: $('cfg-model').value.trim() }
        if (value) payload.value = value
        const result = await api('/api/config/test', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
        out.textContent = 'Prüfung: ' + verdictLabel(result.verdict) + (result.source ? ' · ' + sourceLabel(result.source) : '')
        // Einzelprüfungen (Check-Namen, Millisekunden, Rohdetails) sind Diagnose.
        console.info('Key-Prüfung', name, result.checks)
      } catch (error) {
        out.textContent = 'Prüfung nicht möglich'; showError(error, 'Schlüssel')
      }
    })
    $('cfg-del').addEventListener('click', async () => {
      const name = $('cfg-name').value
      if (!name) { toast('Kein Key-Name ausgewählt'); return }
      try {
        await api('/api/config/key/' + encodeURIComponent(name), { method: 'DELETE' })
        toast('entfernt: ' + name)
        openConfig()
      } catch (error) {
        showError(error, 'Entfernen')
      }
    })
    void wireGithub()
  } catch (error) {
    showError(error, 'Konfiguration nicht lesbar')
  }
}
