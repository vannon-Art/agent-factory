import React, { useEffect, useMemo, useRef, useState } from 'react'
import { shallowEqual } from '/ui/store-selectors.js'
import { buildScene } from '/ui/l4-scene.js'
import { archetypeFor, identity } from '/ui/characters.js'
import { assignPortraits, canonicalRole, nameFor } from '/ui/cast.js'
import { H, W } from '/ui/graph-geometry.js'
import { HEALTH_STATES } from '/ui/swarm-health.js'
import { SITUATION_META, roomSrc, situationFor, stateCutForPool } from '../assets.js'
import { RoomStage } from './RoomStage.jsx'
import { SkillFxLayer } from './SkillFx.jsx'

const HEALTH = new Map(HEALTH_STATES.map((state) => [state.id, state]))

// Ein Ort fuer die Uhr: die Szene bleibt stehen, die Situation kippt nur,
// wenn die Minute es verlangt. Sonst wuerde jeder Poll einen Wipe ausloesen.
function useSituation(jobs) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(timer)
  }, [])
  return useMemo(() => situationFor(now, jobs), [now, jobs])
}

function percent(value, total) {
  return `${((Number(value) || 0) / total) * 100}%`
}

// Die Buehne ist flacher als ihr viewBox, wenn das Panel wenig Hoehe hat.
// Die unteren Figuren duerfen nicht unter dem Rand verschwinden.
function stageTop(value, total) {
  // Unten bleibt die Sprechzone frei: die Buehnenkarte liegt ueber der
  // Tischkante, nicht ueber den Figuren.
  const ratio = Math.min(0.72, Math.max(0.18, (Number(value) || 0) / total))
  return `${ratio * 100}%`
}

function Wire({ from, to, state = 'idle', live = false }) {
  if (!from || !to) return null
  return (
    <line
      x1={from.x}
      y1={from.y}
      x2={to.x}
      y2={to.y}
      className={'pn-wire is-' + state + (live ? ' is-live' : '')}
    />
  )
}

function ServicePlate({ x, y, kind, label, detail, title }) {
  // Plaketten sitzen an festen Punkten der Buehnenfassung. Ohne Klammer
  // schneidet der Arenarand sie an — sichtbar als halbe Zeile am oberen Rand.
  // Und ohne echte Koordinaten landen sie bei 0,0: `DAEMON`/`PROVIDER` tragen
  // dx/dy bzw. px/py, nicht x/y.
  //
  // Die Klammer allein reicht nicht: die Plakette ist zentriert und etwa 60 px
  // breit. Bei 900 px sind das 18 % der 334-px-Arena, also lief sie bei 86 %
  // rechts 4 % heraus (gemessen: `.pn-arena` 347 px Inhalt in 334 px). Am Rand
  // wird deshalb mit der Kante statt mit der Mitte verankert.
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
  const cx = clamp((Number(x) / W) * 100, 0, 100)
  const cy = clamp((Number(y) / H) * 100, 0, 100)
  const alignX = cx > 78 ? 'right' : cx < 22 ? 'left' : 'center'
  const alignY = cy > 74 ? 'bottom' : cy < 26 ? 'top' : 'center'
  const place = {}
  if (alignX === 'right') place.right = `${100 - cx}%`
  else place.left = `${cx}%`
  if (alignY === 'bottom') place.bottom = `${100 - cy}%`
  else place.top = `${cy}%`
  return (
    <div
      className={'pn-service is-' + kind + ' is-x-' + alignX + ' is-y-' + alignY}
      style={place}
      aria-label={title ? `${label}: ${detail} (${title})` : `${label}: ${detail}`}
      title={title || undefined}
    >
      <span className="pn-service-dot" aria-hidden="true" />
      <b>{label}</b>
      <i>{detail}</i>
    </div>
  )
}

// Die Buehne ist PNG-first: Raum und Requisiten liegen als Ebenen unter den
// Figuren, die Figuren sind Bilder mit Namensschild, die Kanten sind SVG.
// Es gibt keine zweite Zeichensprache mehr (kein Studio, kein WebGL, keine
// zwei Renderer fuer dieselbe Szene).
export function SwarmStage({ store, stageBridge }) {
  const snap = useMemo(() => store.selectors.stage(store.getState()), [])
  const [view, setView] = useState(snap)
  const [now, setNow] = useState(() => Date.now())
  // Wer gezeigt wird, ist die Ausnahme. Der Rest tritt zurueck, statt mit
  // sechs gleich lauten Namensschildern um dieselbe Aufmerksamkeit zu ringen.
  const [hovered, setHovered] = useState(null)
  const stageRef = useRef(null)
  const depthFrame = useRef(0)
  const depthNext = useRef({ x: 0, y: 0 })
  // Tiefe ist Ansicht, nicht Datenlage: hoechstens +/-1 aus der Zeigerlage,
  // ein Frame pro Bewegung, kein Zustand im Store.
  const setDepth = (x, y) => {
    const el = stageRef.current
    if (!el?.style?.setProperty) return
    el.style.setProperty('--pn-dx', x.toFixed(3))
    el.style.setProperty('--pn-dy', y.toFixed(3))
  }
  const onStagePointer = (event) => {
    if (view.reducedMotion || view.qualityTier === 'not') return
    const rect = event.currentTarget.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    depthNext.current = {
      x: ((event.clientX - rect.left) / rect.width - 0.5) * 2,
      y: ((event.clientY - rect.top) / rect.height - 0.5) * 2,
    }
    if (depthFrame.current) return
    depthFrame.current = requestAnimationFrame(() => {
      depthFrame.current = 0
      setDepth(depthNext.current.x, depthNext.current.y)
    })
  }
  const resetStageDepth = () => {
    if (depthFrame.current) cancelAnimationFrame(depthFrame.current)
    depthFrame.current = 0
    depthNext.current = { x: 0, y: 0 }
    setDepth(0, 0)
  }
  useEffect(() => {
    if (view.reducedMotion || view.qualityTier === 'not') resetStageDepth()
  }, [view.reducedMotion, view.qualityTier])
  useEffect(() => () => {
    if (depthFrame.current) cancelAnimationFrame(depthFrame.current)
  }, [])

  useEffect(() => {
    setView(store.selectors.stage(store.getState()))
    const unsubscribe = store.subscribeSelector(store.selectors.stage, (next) => setView(next), shallowEqual)
    const timer = setInterval(() => setNow(Date.now()), 15_000)
    return () => {
      unsubscribe()
      clearInterval(timer)
    }
  }, [store])

  const status = view.status || { jobs: [], agents: [] }
  const scene = useMemo(
    () => buildScene(status, view.routing || { keys: [] }, view.board || { threads: [] }, { ...view, recentEvents: view.recentEvents || [] }, now),
    [status, view, now],
  )
  const situation = useSituation(status.jobs || [])
  const situationLabel = SITUATION_META[situation]?.label || situation

  const portraits = useMemo(() => assignPortraits(status.agents || []), [status.agents])

  const owner = { x: 58, y: H / 2 }
  const keys = view.routing?.keys || []
  const totalRpm = keys.reduce((sum, key) => sum + (key.rpm || 0), 0)
  const limit = Math.max(1, keys.reduce((sum, key) => sum + (key.learnedLimit || 0), 0))

  const nodes = scene.nodes || []
  const known = nodes.every((node) => scene.posOf.get(node.id))
  // Dieselbe Rolle darf mehrfach auftreten; zwei Instanzen tragen aber denselben
  // Namen und waeren ohne Zusatz Klone. Die erste bleibt schlicht, jede weitere
  // nennt ihren Sitz: `seat`/`slot` aus dem Szenenknoten, sonst die Reihenfolge
  // der Knoten derselben Rolle in dieser Szene.
  const seatTagOf = new Map()
  const nodesByRole = new Map()
  for (const node of nodes) {
    const list = nodesByRole.get(node.role) || []
    list.push(node)
    nodesByRole.set(node.role, list)
  }
  for (const list of nodesByRole.values()) {
    if (list.length < 2) continue
    // Auch die erste Instanz nennt ihren Sitz: sonst steht sie ohne Etikett
    // neben „Sitz 2“ und „Sitz 3“, und der Leser haelt sie fuer die Rolle
    // selbst statt fuer eine von drei Figuren.
    list.forEach((node, index) => {
      // `seat`/`slot` sind 0-basiert; angezeigt wird der Sitz ab 1.
      const raw = Number(node.seat ?? node.slot)
      const seat = Number.isFinite(raw) ? (raw < 1 ? raw + 1 : raw) : index + 1
      seatTagOf.set(node.id, 'Sitz ' + seat)
    })
  }

  // Das Rollenetikett ist die Gattung, ausser die Figur heisst selbst so
  // (dann stuende sie zweimal da).
  const roleLabelOf = (role) => {
    const archetype = archetypeFor(role)
    return archetype && archetype !== nameFor(role) ? archetype : ''
  }

  const openAgent = (agentId) => {
    if (!agentId) return
    store.openAgentDossier(agentId, null).catch((error) => store.showToast('Agent nicht lesbar: ' + error.message))
  }

  return (
    <div
      ref={stageRef}
      className="pn-stage"
      onPointerMove={onStagePointer}
      onPointerLeave={resetStageDepth}
      onPointerCancel={resetStageDepth}
      data-room-state={situation}
      data-nodes={nodes.length}
      data-hover={hovered || undefined}
      data-live={scene.currentJob ? '1' : '0'}
    >
      {/* Der Raum liegt zweimal: unscharf als Flaeche hinter allem, scharf in
          der Arena. Die Arena haelt das Schnittverhaeltnis der Buehnenfassung,
          damit Figuren und Kanten bei jeder Panelbreite dort bleiben, wo sie
          hingehoeren, statt auseinandergezogen zu werden. */}
      <div className="pn-stage-bleed" aria-hidden="true">
        <img src={roomSrc(situation)} alt="" draggable="false" onError={(event) => { event.currentTarget.parentElement.style.display = 'none' }} />
      </div>
      <div className="pn-arena">
      <RoomStage situation={situation} reducedMotion={Boolean(view.reducedMotion)} />

      <svg
        className="pn-wires"
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        {known ? nodes.map((node) => (
          <Wire key={'owner-' + node.id} from={owner} to={scene.posOf.get(node.id)} state={scene.swarmHealth?.byAgentId?.get(node.id)?.state || 'idle'} live={Boolean(scene.currentJob)} />
        )) : null}
        <SkillFxLayer
          nodes={known ? nodes : []}
          posOf={scene.posOf}
          jobs={status.jobs || []}
          progression={view.progression}
          recentEvents={view.recentEvents || []}
          now={now}
        />

        {known ? [...scene.pairs].map(([key, edge]) => {
          const [roleA, roleB] = key.split('|')
          const fromId = scene.nodeOfRole.get(roleA)
          const toId = scene.nodeOfRole.get(roleB)
          return (
            <Wire
              key={'pair-' + key}
              from={scene.posOf.get(fromId)}
              to={scene.posOf.get(toId)}
              state={edge.state}
            />
          )
        }) : null}
      </svg>

      {/* Die Plakette ist 104 px breit und sitzt bei 5,47 % der Breite. Auf
          einer 358-px-Arena ragt sie ohne Klammer links heraus (gemessen:
          17 px bei 74 px Breite). Die Klammer haelt sie mit ihrer halben
          Breite im Bild. */}
      <div
        className="pn-owner"
        style={{ left: `clamp(52px, ${percent(owner.x, W)}, calc(100% - 52px))`, top: stageTop(owner.y, H) }}
      >
        <span className="pn-owner-face" aria-hidden="true">
          <img src={identity('orchestrator').portrait} alt="" draggable="false" />
        </span>
        <span className="pn-owner-copy">
          <b>{identity('orchestrator').name}</b>
          <i>Orchestrator</i>
          <em>{scene.currentJob ? 'fuehrt ' + (scene.currentJob.role || 'einen Lauf') : 'bereit'}</em>
        </span>
      </div>

      {known ? nodes.map((node) => {
        const pool = portraits.get(node.id) || null
        const ident = identity(node.role, pool)
        const state = scene.swarmHealth?.byAgentId?.get(node.id)?.state || 'idle'
        const face = faceForNode(ident, pool, state)
        const stateMeta = HEALTH.get(state) || HEALTH.get('idle')
        const dimmed = view.healthFilter && state !== view.healthFilter
        const focused = view.focusAgent === node.id
        return (
          <button
            key={node.id}
            type="button"
            className={'pn-node' + (dimmed ? ' is-dim' : '') + (focused ? ' is-focus' : '') + (hovered === node.id ? ' is-hover' : '')}
            data-agent={node.id}
            data-role={node.role}
            data-cast={canonicalRole(node.role)}
            data-state={state}
            style={{ left: percent(scene.posOf.get(node.id).x, W), top: stageTop(scene.posOf.get(node.id).y, H), '--ring': ident.accent }}
            onClick={() => openAgent(node.id)}
            onPointerDown={(event) => {
              // Die Buehne sortiert ihre Figuren waehrend des Drucks neu (900 ms
              // steps). Ohne Zeigerfang wandert die Figur unter dem Finger weg,
              // der Klick landet auf der Flaeche und nichts oeffnet. Der Fang
              // haelt den Zeiger bis zum Loslassen an dieser Figur — der erste
              // Klick oeffnet, auch wenn die Figur danach ihre Lage aendert.
              try { event.currentTarget.setPointerCapture?.(event.pointerId) } catch {}
            }}
            onPointerEnter={() => { setHovered(node.id); stageBridge?.setPointerTarget?.(node.id) }}
            onPointerLeave={() => { setHovered(null); stageBridge?.setPointerTarget?.(null) }}
            onFocus={() => { setHovered(node.id); stageBridge?.setPointerTarget?.(node.id) }}
            onBlur={() => { setHovered(null); stageBridge?.setPointerTarget?.(null) }}
            title={[ident.name, roleLabelOf(node.role), seatTagOf.get(node.id), stateMeta.label].filter(Boolean).join(' · ')}
            aria-label={[ident.name, roleLabelOf(node.role), seatTagOf.get(node.id), stateMeta.label].filter(Boolean).join(', ')}
          >
            <span className="pn-face">
              <img src={face} alt="" draggable="false" />
              <span className={'pn-state-dot is-' + state} aria-hidden="true" />
            </span>
            {/* Zwei Schichten, klar getrennt: der Name gehoert der Figur, das
                Etikett der Rolle (Gattung) und ihrem Sitz. Der Zustand steht
                rechts. Die Gildenfigur mit eigenem Namen (Galeiel, Yaraara …)
                erscheint in der Halle, nicht hier — sonst raet der Leser, welche
                der beiden Zeilen die Person ist. */}
            <span className="pn-plate">
              {/* Sichtbar: Figur und Sitz. Die Gattung steht im Titel und im
                  aria-Label, nicht auf der Plakette — „Runenleserin · Sitz 2“
                  wurde bei 160 px zu „Runen…“ abgeschnitten, und eine halbe
                  Zeile ist keine Auskunft. */}
              <b>{ident.name}{seatTagOf.has(node.id) ? ' · ' + seatTagOf.get(node.id) : ''}</b>
              <em className={'pn-word is-' + state}>{stateMeta.label}</em>
            </span>
          </button>
        )
      }) : null}

      {!nodes.length ? (
        <p className="pn-empty">Keine Agenten im Werk. Die Buehne bleibt leer, bis Arbeit da ist.</p>
      ) : null}

      <ServicePlate
        x={scene.dx}
        y={scene.dy}
        kind="daemon"
        label="Daemon"
        detail={!Number.isFinite(scene.ratio) || scene.ratio <= 0 ? 'ruht' : 'Auslastung ' + Math.round(scene.ratio * 100) + ' %'}
      />
      <ServicePlate
        x={scene.px}
        y={scene.py}
        kind="provider"
        label="Provider"
        // Der Modellname steht in der Kopfzeile und im Titel; auf der Buehne
        // wuerde er nur abgeschnitten. Hier zaehlt der Atem, nicht der Name.
        detail={`${totalRpm} von ${limit} Anfragen`}
        title={scene.activeModel || 'kein Modell'}
      />

      <span className="pn-situation" title="Situation der Buehne (Uhr und letzter Fehlschlag)">
        {situationLabel}
      </span>
      </div>
    </div>
  )
}

// Zustandsbild nur fuer die fuenf Kernfiguren; alle anderen tragen ihr
// Produktionsportraet. Lieber ein ehrliches Portraet als ein falsches Gesicht.
function faceForNode(ident, pool, state) {
  if (!pool) return ident.portrait
  return stateCutForPool(pool, state) || ident.portrait
}
