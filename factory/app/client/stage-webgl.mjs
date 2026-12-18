// WebGL-Linienschicht der Buehne: echte Kanten als leuchtende Baender. Der
// Zustand faerbt die Linie (laufend kraeftig, fertig gedimmt, gescheitert
// dunkelrot); es gibt keine Dauer-Lauflinie und kein Paket im Shader. Der
// Shader blendet neue Kanten einmal vom Absender zum Empfaenger ein. Ohne
// WebGL oder bei Context-Verlust uebernimmt SVG/CSS als Fallback.
const COLORS = Object.freeze({
  mission_job: [0.78, 0.64, 1.0],
  job_role: [0.47, 0.8, 1.0],
  thread_job: [1.0, 0.64, 0.78],
  job_deliverable: [0.43, 0.97, 0.78],
  relation: [0.96, 0.91, 0.82],
})
const FAILED_COLOR = Object.freeze([0.64, 0.14, 0.14])
const FLOATS = 11
const SEGMENTS = 36

export function stageEdgeColor(edge) {
  const base = COLORS[edge?.type] || COLORS.relation
  const state = edge?.state || 'idle'
  if (state === 'failed') return FAILED_COLOR.slice()
  const factor = state === 'running' ? 1 : state === 'done' ? 0.55 : 0.62
  return base.map((value) => Math.min(1, value * factor))
}

const VERTEX = `
precision mediump float;
attribute vec2 aPos; attribute vec2 aNormal; attribute float aCorner;
attribute float aProgress; attribute vec3 aColor; attribute float aBirth; attribute float aFlow;
uniform vec2 uSize;
varying float vAcross; varying float vProgress; varying vec3 vColor; varying float vBirth; varying float vFlow;
void main() {
  float width = 2.0 + 0.75 * aFlow;
  vec2 pos = aPos + aNormal * aCorner * width;
  vec2 clip = (pos / uSize) * 2.0 - 1.0;
  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
  vAcross = aCorner; vProgress = aProgress; vColor = aColor; vBirth = aBirth; vFlow = aFlow;
}`

const FRAGMENT = `
precision mediump float;
varying float vAcross; varying float vProgress; varying vec3 vColor; varying float vBirth; varying float vFlow;
uniform float uTime; uniform float uInstant;
void main() {
  float across = abs(vAcross);
  float core = smoothstep(1.0, 0.05, across);
  float glow = smoothstep(1.0, 0.38, across) * 0.5;
  float grow = clamp((uTime - vBirth) / 0.85, 0.0, 1.0);
  float reveal = mix(grow, 1.0, uInstant);
  float mask = 1.0 - smoothstep(reveal - 0.02, reveal + 0.02, vProgress);
  float alpha = (core * (0.36 + 0.18 * vFlow) + glow * 0.5) * mask;
  gl_FragColor = vec4(vColor * (0.82 + 0.18 * vFlow), clamp(alpha, 0.0, 1.0));
}`

function compile(gl, type, source) {
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader)
    return null
  }
  return shader
}

function createProgram(gl) {
  const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX)
  const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT)
  if (!vertex || !fragment) {
    if (vertex) gl.deleteShader?.(vertex)
    if (fragment) gl.deleteShader?.(fragment)
    return null
  }
  const program = gl.createProgram()
  if (!program) {
    gl.deleteShader?.(vertex)
    gl.deleteShader?.(fragment)
    return null
  }
  gl.attachShader(program, vertex)
  gl.attachShader(program, fragment)
  gl.linkProgram(program)
  gl.deleteShader?.(vertex)
  gl.deleteShader?.(fragment)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram?.(program)
    return null
  }
  return program
}

export function createStageLineRenderer(canvas) {
  if (!canvas || typeof canvas.getContext !== 'function') return null
  const options = { alpha: true, antialias: true, premultipliedAlpha: false, preserveDrawingBuffer: true }
  let gl = null
  try {
    gl = canvas.getContext('webgl', options) || canvas.getContext('webgl2', options)
  } catch {
    gl = null
  }
  if (!gl) return null
  const program = createProgram(gl)
  if (!program) return null
  const isWebgl2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext
  const uintOk = isWebgl2 || Boolean(gl.getExtension('OES_element_index_uint'))
  const attr = {
    pos: gl.getAttribLocation(program, 'aPos'),
    normal: gl.getAttribLocation(program, 'aNormal'),
    corner: gl.getAttribLocation(program, 'aCorner'),
    progress: gl.getAttribLocation(program, 'aProgress'),
    color: gl.getAttribLocation(program, 'aColor'),
    birth: gl.getAttribLocation(program, 'aBirth'),
    flow: gl.getAttribLocation(program, 'aFlow'),
  }
  const uniforms = {
    size: gl.getUniformLocation(program, 'uSize'),
    time: gl.getUniformLocation(program, 'uTime'),
    instant: gl.getUniformLocation(program, 'uInstant'),
  }
  const vertexBuffer = gl.createBuffer()
  const indexBuffer = gl.createBuffer()
  let indexCount = 0
  let viewWidth = 1000
  let viewHeight = 620
  let lastKey = ''
  let disposed = false

  function setEdges(edges, width, height, births = []) {
    if (disposed || !vertexBuffer || !indexBuffer) return false
    const list = Array.isArray(edges) ? edges.slice(0, uintOk ? 500 : 250) : []
    viewWidth = Number(width) || viewWidth
    viewHeight = Number(height) || viewHeight
    const key = [
      viewWidth, viewHeight,
      ...list.map((edge, index) => `${edge?.id || index}:${edge?.type || ''}:${edge?.state || ''}:${(edge?.curve || []).join(',')}:${Number(births[index]) || 0}`),
    ].join('|')
    if (key === lastKey) return true
    lastKey = key
    const verts = []
    const indices = []
    list.forEach((edge, edgeIndex) => {
      const curve = Array.isArray(edge?.curve) ? edge.curve : null
      if (!curve || curve.length !== 8) return
      const [p0x, p0y, p1x, p1y, p2x, p2y, p3x, p3y] = curve
      const color = stageEdgeColor(edge)
      const birth = Number(births[edgeIndex]) || 0
      const flow = edge?.state === 'running' ? 1 : 0
      const base = verts.length / FLOATS
      for (let i = 0; i <= SEGMENTS; i += 1) {
        const t = i / SEGMENTS
        const u = 1 - t
        const x = u * u * u * p0x + 3 * u * u * t * p1x + 3 * u * t * t * p2x + t * t * t * p3x
        const y = u * u * u * p0y + 3 * u * u * t * p1y + 3 * u * t * t * p2y + t * t * t * p3y
        const tx = 3 * u * u * (p1x - p0x) + 6 * u * t * (p2x - p1x) + 3 * t * t * (p3x - p2x)
        const ty = 3 * u * u * (p1y - p0y) + 6 * u * t * (p2y - p1y) + 3 * t * t * (p3y - p2y)
        const length = Math.hypot(tx, ty) || 1
        const nx = -ty / length
        const ny = tx / length
        for (const corner of [-1, 1]) {
          verts.push(x, y, nx, ny, corner, t, color[0], color[1], color[2], birth, flow)
        }
      }
      for (let i = 0; i < SEGMENTS; i += 1) {
        const a = base + i * 2
        const b = a + 1
        const c = a + 2
        const d = a + 3
        indices.push(a, b, c, c, b, d)
      }
    })
    indexCount = indices.length
    if (!indexCount) return true
    gl.useProgram(program)
    gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.DYNAMIC_DRAW)
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer)
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, uintOk ? new Uint32Array(indices) : new Uint16Array(indices), gl.DYNAMIC_DRAW)
    const stride = FLOATS * 4
    const bind = (location, size, offset) => {
      if (location < 0) return
      gl.enableVertexAttribArray(location)
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, offset * 4)
    }
    bind(attr.pos, 2, 0)
    bind(attr.normal, 2, 2)
    bind(attr.corner, 1, 4)
    bind(attr.progress, 1, 5)
    bind(attr.color, 3, 6)
    bind(attr.birth, 1, 9)
    bind(attr.flow, 1, 10)
    return true
  }

  function draw(time = 0, { instant = false } = {}) {
    if (disposed) return false
    if (gl.isContextLost?.()) return false
    const dpr = Math.min(typeof window !== 'undefined' && window.devicePixelRatio ? window.devicePixelRatio : 1, 2)
    const cssW = canvas.clientWidth || 0
    const cssH = canvas.clientHeight || 0
    if (!cssW || !cssH) return false
    const w = Math.max(1, Math.round(cssW * dpr))
    const h = Math.max(1, Math.round(cssH * dpr))
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    gl.viewport(0, 0, w, h)
    gl.disable(gl.DEPTH_TEST)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    // Ohne Kanten bleibt das Canvas leer; alte Linien duerfen nicht stehen bleiben.
    if (!indexCount) return true
    gl.useProgram(program)
    gl.uniform2f(uniforms.size, viewWidth, viewHeight)
    gl.uniform1f(uniforms.time, Number(time) || 0)
    gl.uniform1f(uniforms.instant, instant ? 1 : 0)
    gl.drawElements(gl.TRIANGLES, indexCount, uintOk ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, 0)
    return true
  }

  function dispose() {
    if (disposed) return
    disposed = true
    indexCount = 0
    lastKey = ''
    try {
      if (gl.deleteBuffer) {
        gl.deleteBuffer(vertexBuffer)
        gl.deleteBuffer(indexBuffer)
      }
      gl.deleteProgram?.(program)
    } catch {
      // Ein bereits verlorener Kontext darf das Aufraeumen nicht sprengen.
    }
  }

  return { setEdges, draw, dispose }
}
